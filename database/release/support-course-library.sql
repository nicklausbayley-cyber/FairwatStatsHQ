-- Additive support-only library access. Apply after course-library.sql and
-- the existing support-course-actor-permissions.sql. No new support accounts.
begin;
set local lock_timeout='10s';
set local statement_timeout='120s';

create function public.support_library_list(p_actor uuid,p_team uuid,p_provider text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_name text; v_rows jsonb; v_manual jsonb;
begin
 if private.support_actor_email(p_actor) is null then
   raise exception 'Support actor is not authorized' using errcode='42501';
 end if;
 if p_provider is null or p_provider not in ('golfcourseapi','fixture') then raise exception 'Invalid course source' using errcode='22023'; end if;
 select name into v_name from public.teams where id=p_team;
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'course',v.payload||jsonb_build_object('versionId',v.id),
   'linkedCourseId',m.id,'linkedCourseName',m.name
 ) order by v.payload->>'courseName',f.provider_course_id),'[]'::jsonb)
 into v_rows from public.team_course_library f
 join public.course_library_courses c using(provider,provider_course_id)
 join public.course_library_versions v on v.id=c.latest_version_id
 left join public.courses m on m.id=f.linked_course_id and m.team_id=f.team_id
 where f.team_id=p_team and f.provider=p_provider;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id),'[]'::jsonb)
 into v_manual from public.courses where team_id=p_team;
 return jsonb_build_object('teamName',v_name,'rows',v_rows,'manualCourses',v_manual);
end $$;

create function public.support_library_change(p_actor uuid,p_team uuid,p_provider text,p_course_id text,p_action text,p_manual_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_email text; v_version uuid; v_before jsonb; v_after jsonb; v_changed boolean:=false;
begin
 v_email:=private.support_actor_email(p_actor);
 if v_email is null then raise exception 'Support actor is not authorized' using errcode='42501'; end if;
 if p_team is null or not exists(select 1 from public.teams where id=p_team) then raise exception 'Team not found' using errcode='22023'; end if;
 if p_provider is null or p_provider not in ('golfcourseapi','fixture') or p_course_id is null or p_course_id !~ '^[a-zA-Z0-9]{8}$' or p_action is null or p_action not in ('save','link','remove') or (p_manual_id is not null and p_action<>'link') then
   raise exception 'Invalid support library action' using errcode='22023'; end if;
 select latest_version_id into v_version from public.course_library_courses where provider=p_provider and provider_course_id=p_course_id;
 if not found then raise exception 'Course is not stored in the library' using errcode='22023'; end if;
 select to_jsonb(f) into v_before from public.team_course_library f
 where team_id=p_team and provider=p_provider and provider_course_id=p_course_id for update;
 if p_action='save' then
   insert into public.team_course_library(team_id,provider,provider_course_id)
   values(p_team,p_provider,p_course_id) on conflict(team_id,provider,provider_course_id) do nothing
   returning to_jsonb(team_course_library) into v_after;
   v_changed:=found;
 elsif p_action='link' then
   if v_before is null then raise exception 'Save the course before linking' using errcode='22023'; end if;
   if p_manual_id is not null then
     perform 1 from public.courses where id=p_manual_id and team_id=p_team for share;
     if not found then raise exception 'Manual course belongs to another team' using errcode='42501'; end if;
   end if;
   update public.team_course_library set linked_course_id=p_manual_id
   where team_id=p_team and provider=p_provider and provider_course_id=p_course_id and linked_course_id is distinct from p_manual_id
   returning to_jsonb(team_course_library) into v_after;
   v_changed:=found;
 else
   delete from public.team_course_library where team_id=p_team and provider=p_provider and provider_course_id=p_course_id
   returning to_jsonb(team_course_library) into v_before;
   v_changed:=found;
 end if;
 if v_changed then
   insert into public.support_audit_logs(actor_id,actor_email,team_id,action,target_id,details)
   values(p_actor,v_email,p_team,'course_library.'||p_action,v_version,
     jsonb_build_object('provider',p_provider,'providerCourseId',p_course_id,'before',v_before,'after',v_after));
 end if;
 return true;
end $$;

revoke all on function public.support_library_list(uuid,uuid,text),public.support_library_change(uuid,uuid,text,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.support_library_list(uuid,uuid,text),public.support_library_change(uuid,uuid,text,text,text,uuid) to service_role;
comment on function public.support_library_change(uuid,uuid,text,text,text,uuid) is 'Support actor verified by existing private allowlist; save/link/remove only team shortcuts with atomic audit. No changes to manual courses or historical scores.';
notify pgrst,'reload schema';
commit;
