-- Candidate for disposable verification. No legacy table or record is rewritten.
begin;
create table public.team_course_library (
  team_id uuid not null references public.teams(id) on delete cascade,
  provider text not null,
  provider_course_id text not null,
  linked_course_id uuid references public.courses(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key(team_id,provider,provider_course_id),
  foreign key(provider,provider_course_id) references public.course_library_courses(provider,provider_course_id)
);
-- One optional manual-course association per team. Same name is not an identity.
create unique index team_course_library_manual_link_idx on public.team_course_library(team_id,linked_course_id) where linked_course_id is not null;
create index team_course_library_reference_idx on public.team_course_library(provider,provider_course_id);
create index team_course_library_manual_fk_idx on public.team_course_library(linked_course_id) where linked_course_id is not null;
alter table public.team_course_library enable row level security;
revoke all on public.team_course_library from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.team_course_library to service_role;

-- All reads are team-scoped and actor-checked, including service callers.
-- A linked course's ID/name is exposed only while it remains in this team.
create function public.team_library_list(p_actor uuid,p_team uuid,p_provider text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_result jsonb;
begin
 if not exists(select 1 from public.profiles p where p.id=p_actor and
   ((p.role='player' and p.team_id=p_team) or (p.role in ('coach','admin') and exists(
     select 1 from public.staff_team_access a where a.user_id=p.id and a.team_id=p_team and a.role in ('coach','admin')))))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'course',v.payload||jsonb_build_object('versionId',v.id),
   'linkedCourseId',m.id,'linkedCourseName',m.name
 ) order by v.payload->>'courseName',f.provider_course_id),'[]'::jsonb)
 into v_result from public.team_course_library f
 join public.course_library_courses c using(provider,provider_course_id)
 join public.course_library_versions v on v.id=c.latest_version_id
 left join public.courses m on m.id=f.linked_course_id and m.team_id=f.team_id
 where f.team_id=p_team and f.provider=p_provider;
 return v_result;
end $$;

-- Save never replaces a manual course, never clears an existing link, and
-- never inserts a duplicate favorite. Linking/unlinking are explicit actions.
create function public.team_library_change(p_actor uuid,p_team uuid,p_provider text,p_course_id text,p_action text,p_manual_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 if p_action='remove' then
   delete from public.team_course_library where team_id=p_team and provider=p_provider and provider_course_id=p_course_id;
 elsif p_action='save' then
   if not exists(select 1 from public.course_library_courses where provider=p_provider and provider_course_id=p_course_id) then
     raise exception 'Course is not stored in the library' using errcode='22023'; end if;
   insert into public.team_course_library(team_id,provider,provider_course_id) values(p_team,p_provider,p_course_id)
     on conflict(team_id,provider,provider_course_id) do nothing;
 elsif p_action='link' then
   if p_manual_id is not null and not exists(select 1 from public.courses where id=p_manual_id and team_id=p_team)
     then raise exception 'Manual course belongs to another team' using errcode='42501'; end if;
   update public.team_course_library set linked_course_id=p_manual_id
     where team_id=p_team and provider=p_provider and provider_course_id=p_course_id;
   if not found then raise exception 'Save the course before linking' using errcode='22023'; end if;
 else raise exception 'Invalid library action' using errcode='22023';
 end if;
 return true;
end $$;
revoke all on function public.team_library_list(uuid,uuid,text), public.team_library_change(uuid,uuid,text,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.team_library_list(uuid,uuid,text), public.team_library_change(uuid,uuid,text,text,text,uuid) to service_role;
commit;
