-- Reviewed release bundle for rehearsal. Do not apply to production until rollout approval.
-- Apply the whole file as one transaction; no legacy rows are migrated or replaced.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- BEGIN COMPONENT: course-library-storage
-- Candidate only. Apply to disposable CI database, not production.
-- Reference data only; no account, team, player or round fields in shared records.
create table public.course_library_versions (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('fixture','golfcourseapi')),
  provider_course_id text not null check (provider_course_id ~ '^[a-zA-Z0-9]{8}$'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  search_text text not null,
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  created_at timestamptz not null default clock_timestamp(),
  unique(provider, provider_course_id, content_hash),
  unique(provider, provider_course_id, id),
  check (payload->>'provider' is not distinct from provider),
  check (payload->>'providerCourseId' is not distinct from provider_course_id),
  check (jsonb_typeof(payload->'tees') is not distinct from 'array')
);
create table public.course_library_courses (
  provider text not null,
  provider_course_id text not null,
  latest_version_id uuid not null,
  last_seen_at timestamptz not null default clock_timestamp(),
  primary key(provider,provider_course_id),
  foreign key(provider,provider_course_id,latest_version_id)
    references public.course_library_versions(provider,provider_course_id,id)
);
create table public.course_library_daily_usage (
  utc_day date primary key,
  attempts integer not null check(attempts between 0 and 9000),
  last_attempt timestamptz not null
);
alter table public.course_library_versions enable row level security;
alter table public.course_library_courses enable row level security;
alter table public.course_library_daily_usage enable row level security;
revoke all on public.course_library_versions, public.course_library_courses, public.course_library_daily_usage from public, anon, authenticated, service_role;
grant select,insert on public.course_library_versions to service_role;
grant select,insert,update on public.course_library_courses, public.course_library_daily_usage to service_role;

-- Atomic deduplication and current pointer. No UPDATE or DELETE grant on versions.
create function public.course_library_save(p_provider text,p_course_id text,p_hash text,p_search text,p_payload jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.course_library_versions(provider,provider_course_id,content_hash,search_text,payload)
    values(p_provider,p_course_id,p_hash,p_search,p_payload)
    on conflict(provider,provider_course_id,content_hash) do nothing
    returning id into v_id;
  if v_id is null then
    select id into strict v_id from public.course_library_versions
      where provider=p_provider and provider_course_id=p_course_id and content_hash=p_hash;
  end if;
  insert into public.course_library_courses(provider,provider_course_id,latest_version_id)
    values(p_provider,p_course_id,v_id)
    on conflict(provider,provider_course_id) do update set latest_version_id=excluded.latest_version_id,last_seen_at=clock_timestamp();
  return v_id;
end $$;
create function public.course_library_search(p_provider text,p_query text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(s.summary),'[]'::jsonb)
  from (
    select v.payload - 'tees' as summary
    from public.course_library_courses c
    join public.course_library_versions v on v.id=c.latest_version_id
    where c.provider=p_provider and char_length(p_query) between 3 and 80
      and position(p_query in v.search_text)>0
    order by v.payload->>'courseName',v.provider_course_id
    limit 25
  ) s
$$;
create function public.course_library_detail(p_provider text,p_course_id text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select v.payload || jsonb_build_object('versionId',v.id)
  from public.course_library_courses c join public.course_library_versions v on v.id=c.latest_version_id
  where c.provider=p_provider and c.provider_course_id=p_course_id
$$;

-- One atomic counter shared by application instances. UTC reset, conservative
-- one request per second, fail closed. External calls using the same key are
-- not observed; the upstream provider remains the authoritative quota.
create function public.course_library_reserve(p_cap integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare v_now timestamptz := clock_timestamp(); v_day date; v_count integer;
begin
  if p_cap is null or p_cap<1 or p_cap>9000 then return false; end if;
  v_day := (v_now at time zone 'UTC')::date;
  insert into public.course_library_daily_usage(utc_day,attempts,last_attempt)
    values(v_day,1,v_now)
    on conflict(utc_day) do update set attempts=course_library_daily_usage.attempts+1,last_attempt=excluded.last_attempt
      where course_library_daily_usage.attempts<p_cap
        and course_library_daily_usage.last_attempt<=excluded.last_attempt-interval '1 second'
    returning attempts into v_count;
  return v_count is not null;
end $$;
revoke all on function public.course_library_save(text,text,text,text,jsonb), public.course_library_search(text,text),
  public.course_library_detail(text,text), public.course_library_reserve(integer) from public, anon, authenticated, service_role;
grant execute on function public.course_library_save(text,text,text,text,jsonb), public.course_library_search(text,text),
  public.course_library_detail(text,text), public.course_library_reserve(integer) to service_role;
-- END COMPONENT: course-library-storage

-- BEGIN COMPONENT: library-event-round-storage
-- Candidate for disposable local verification only. Apply after course library storage and staff membership.
alter table public.events add column library_version_id uuid references public.course_library_versions(id),
 add column library_scorecard jsonb,
 add constraint event_library_snapshot_valid check (
   (library_version_id is null and library_scorecard is null) or
   (library_version_id is not null and jsonb_typeof(library_scorecard)='object'
    and (library_scorecard->>'versionId') is not distinct from library_version_id::text
    and course_id is null and hole_selection is not null and hole_selection is not distinct from library_scorecard->>'selection')
 );
alter table public.rounds add column library_version_id uuid references public.course_library_versions(id),
 add column library_scorecard jsonb,
 add constraint round_library_snapshot_valid check (
   (library_version_id is null and library_scorecard is null) or
   (library_version_id is not null and jsonb_typeof(library_scorecard)='object'
    and (library_scorecard->>'versionId') is not distinct from library_version_id::text
    and jsonb_array_length(library_scorecard->'holes') is not distinct from holes)
 );
create index events_library_version_idx on public.events(library_version_id) where library_version_id is not null;
create index rounds_library_version_idx on public.rounds(library_version_id) where library_version_id is not null;

-- Read a specific immutable version, not whatever version happens to be latest.
create function public.course_library_version(p_version uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select payload || jsonb_build_object('versionId',id) from public.course_library_versions where id=p_version
$$;

-- All callers are service-only application functions, after server reconstruction.
-- Check the identity and exact stored hole configuration again in the database.
create function public.library_assert_card(p_card jsonb)
returns uuid language plpgsql stable security invoker set search_path='' as $$
declare v_id uuid; v_payload jsonb; v_tee jsonb; v_holes jsonb; v_selection text; v_n integer; v_start integer; v_end integer;
begin
 v_id:=(p_card->>'versionId')::uuid;
 select payload into v_payload from public.course_library_versions where id=v_id;
 if v_payload is null or p_card->>'provider' is distinct from v_payload->>'provider'
   or p_card->>'providerCourseId' is distinct from v_payload->>'providerCourseId'
   or p_card->>'courseName' is distinct from v_payload->>'courseName' then raise exception 'Invalid reference version' using errcode='22023'; end if;
 select value into v_tee from jsonb_array_elements(v_payload->'tees') where value->>'key'=p_card->>'teeKey';
 if v_tee is null or jsonb_array_length(v_tee->'issues') is distinct from 0 or
   p_card->>'teeName' is distinct from v_tee->>'name' or p_card->>'category' is distinct from v_tee->>'category'
 then raise exception 'Invalid rated tee' using errcode='22023'; end if;
 v_n:=jsonb_array_length(v_tee->'holes'); v_selection:=p_card->>'selection';
 if v_n not in (9,18) or v_selection is null or v_selection not in ('front_9','back_9','full_18') or (v_n=9 and v_selection<>'front_9')
 then raise exception 'Invalid hole selection' using errcode='22023'; end if;
 v_start:=case when v_selection='back_9' then 10 else 1 end;
 v_end:=case when v_selection='front_9' then 9 else 18 end;
 select jsonb_agg(value order by ord) into v_holes from jsonb_array_elements(v_tee->'holes') with ordinality as h(value,ord) where ord between v_start and v_end;
 if p_card->'holes' is distinct from v_holes or jsonb_array_length(v_holes) is distinct from v_end-v_start+1
 then raise exception 'Scorecard layout differs from reference' using errcode='22023'; end if;
 return v_id;
end $$;

create function public.library_create_event(p_actor uuid,p_team uuid,p_name text,p_type public.event_type,p_date date,p_card jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_version uuid; v_season uuid;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 if p_name is null or length(trim(p_name)) not between 1 and 200 or p_date is null then raise exception 'Invalid event' using errcode='22023'; end if;
 v_version:=public.library_assert_card(p_card);
 select id into v_season from public.seasons where team_id=p_team and is_active order by created_at desc,id limit 1;
 if v_season is null then raise exception 'An active season is required for a library event' using errcode='22023'; end if;
 insert into public.events(team_id,season_id,name,event_type,event_date,course_name,hole_selection,location,library_version_id,library_scorecard)
 values(p_team,v_season,trim(p_name),p_type,p_date,concat(p_card->>'courseName',' — ',p_card->>'teeName',' (',p_card->>'category',')'),p_card->>'selection',
 nullif(concat_ws(', ',p_card->'location'->>'city',p_card->'location'->>'state'),''),v_version,p_card)
 returning id into v_id;
 return v_id;
end $$;

-- Save one official round and its hole details atomically; never write to the
-- off-season table. Actor/team and the event's own season are rechecked here.
create function public.library_save_round(p_actor uuid,p_team uuid,p_player uuid,p_event uuid,p_card jsonb,p_payload jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_version uuid; v_season uuid; v_event public.events%rowtype; v_holes jsonb; v_layout jsonb; v_count integer; v_score integer; v_par integer;
begin
 if not exists(select 1 from public.players pl join public.profiles p on p.id=p_actor where pl.id=p_player and pl.team_id=p_team and pl.status='active' and
 ((p.role='player' and p.team_id=p_team and pl.profile_id=p.id) or (p.role in ('coach','admin') and exists(select 1 from public.staff_team_access a where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin')))))
 then raise exception 'Unauthorized player' using errcode='42501'; end if;
 if p_payload->>'classification' is distinct from 'in_season' or p_payload->>'playerId' is distinct from p_player::text
 then raise exception 'Invalid round classification' using errcode='22023'; end if;
 v_version:=public.library_assert_card(p_card);
 if p_event is not null then
   select * into v_event from public.events where id=p_event and team_id=p_team for share;
   if not found or v_event.library_version_id is distinct from v_version or v_event.library_scorecard is distinct from p_card
     or v_event.event_date is distinct from (p_payload->>'playedOn')::date
   then raise exception 'Round does not match saved event scorecard' using errcode='22023'; end if;
   v_season:=v_event.season_id;
 else
   select id into v_season from public.seasons where team_id=p_team and is_active order by created_at desc,id limit 1;
 end if;
 if v_season is null or not exists(select 1 from public.seasons where id=v_season and team_id=p_team)
 then raise exception 'An assigned season is required for an in-season round' using errcode='22023'; end if;
 v_holes:=p_payload->'holeEntries';
 if jsonb_typeof(v_holes) is distinct from 'array' then raise exception 'Missing hole scores' using errcode='22023'; end if;
 select count(*),sum((h->>'score')::integer),sum((h->>'par')::integer),
   jsonb_agg(jsonb_build_object('holeNumber',h->'holeNumber','par',h->'par','handicap',h->'handicap','yardage',h->'yardage') order by ord)
 into v_count,v_score,v_par,v_layout from jsonb_array_elements(v_holes) with ordinality x(h,ord);
 if v_count not in (9,18) or v_layout is distinct from p_card->'holes' or v_score is distinct from (p_payload->>'score')::integer or
   v_par is distinct from (p_payload->>'par')::integer or v_count is distinct from (p_payload->>'holes')::integer or
   exists(select 1 from jsonb_array_elements(v_holes) h where (h->>'score')::integer not between 1 and 99 or h->>'score' is null)
 then raise exception 'Invalid hole scores or totals' using errcode='22023'; end if;
 insert into public.rounds(team_id,season_id,event_id,player_id,submitted_by,played_on,holes,score,par,putts,fairways_hit,fairways_possible,greens_in_regulation,gir_possible,penalties,three_putts,notes,library_version_id,library_scorecard)
 values(p_team,v_season,p_event,p_player,p_actor,(p_payload->>'playedOn')::date,v_count,v_score,v_par,
 (p_payload->>'putts')::integer,(p_payload->>'fairwaysHit')::integer,(p_payload->>'fairwaysPossible')::integer,
 (p_payload->>'greensInRegulation')::integer,(p_payload->>'girPossible')::integer,(p_payload->>'penalties')::integer,(p_payload->>'threePutts')::integer,p_payload->>'notes',v_version,p_card)
 returning id into v_id;
 insert into public.round_holes(team_id,round_id,player_id,event_id,hole_number,par,handicap,score,putts,fir,gir,fir_miss_direction,gir_miss_direction,penalty)
 select p_team,v_id,p_player,p_event,(h->>'holeNumber')::integer,(h->>'par')::integer,(h->>'handicap')::integer,(h->>'score')::integer,
 (h->>'putts')::integer,(h->>'fir')::boolean,(h->>'gir')::boolean,h->>'firMissDirection',h->>'girMissDirection',(h->>'penalty')::integer
 from jsonb_array_elements(v_holes) h;
 return v_id;
end $$;

-- The old authenticated write paths must not bypass the new immutable reference.
-- Privileged server functions own reference writes. Ordinary legacy records stay unchanged.
create function public.guard_library_reference() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
   if TG_TABLE_NAME in ('events','rounds') then
     if TG_OP<>'INSERT' and OLD.library_version_id is not null then
       if TG_TABLE_NAME='rounds' and TG_OP='UPDATE' then
         if to_jsonb(OLD)-'counts_toward_lineup'=to_jsonb(NEW)-'counts_toward_lineup' then return NEW; end if;
       end if;
       raise exception 'Use the library-aware management workflow' using errcode='42501';
     end if;
     if TG_OP<>'DELETE' and NEW.library_version_id is not null then raise exception 'Use the library-aware submission workflow' using errcode='42501'; end if;
     if TG_TABLE_NAME='rounds' and TG_OP<>'DELETE' then
       if exists(select 1 from public.events e where e.id=NEW.event_id and e.library_version_id is not null) then raise exception 'Use the saved event scorecard' using errcode='42501'; end if;
     end if;
   elsif TG_TABLE_NAME='round_holes' then
     if TG_OP<>'INSERT' then
       if exists(select 1 from public.rounds r where r.id=OLD.round_id and r.library_version_id is not null) then raise exception 'Library scorecard is locked' using errcode='42501'; end if;
     end if;
     if TG_OP<>'DELETE' then
       if exists(select 1 from public.rounds r where r.id=NEW.round_id and r.library_version_id is not null) then raise exception 'Library scorecard is locked' using errcode='42501'; end if;
     end if;
   end if;
 end if;
 if TG_OP='DELETE' then return OLD; end if;
 return NEW;
end $$;
create trigger library_event_guard before insert or update or delete on public.events for each row execute function public.guard_library_reference();
create trigger library_round_guard before insert or update or delete on public.rounds for each row execute function public.guard_library_reference();
create trigger library_hole_guard before insert or update or delete on public.round_holes for each row execute function public.guard_library_reference();

revoke all on function public.course_library_version(uuid),public.library_assert_card(jsonb),public.library_create_event(uuid,uuid,text,public.event_type,date,jsonb),public.library_save_round(uuid,uuid,uuid,uuid,jsonb,jsonb),public.guard_library_reference() from public,anon,authenticated,service_role;
grant execute on function public.course_library_version(uuid),public.library_assert_card(jsonb),public.library_create_event(uuid,uuid,text,public.event_type,date,jsonb),public.library_save_round(uuid,uuid,uuid,uuid,jsonb,jsonb) to service_role;
-- END COMPONENT: library-event-round-storage

-- BEGIN COMPONENT: team-course-library
-- Candidate for disposable verification. No legacy table or record is rewritten.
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
-- END COMPONENT: team-course-library

-- BEGIN COMPONENT: offseason-development
-- Candidate only. Apply to disposable CI/local Supabase, never hosted production.
-- Separate storage prevents all existing rounds/round_holes queries (including
-- all-season fallback and lineup rankings) from including development rounds.
create table public.offseason_rounds (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  submitted_by uuid references public.profiles(id) on delete set null,
  played_on date not null,
  holes integer not null check(holes in (9,18)),
  score integer not null check(score between holes and holes*99),
  par integer check(par between holes*3 and holes*6),
  classification text generated always as ('off_season'::text) stored,
  counts_toward_lineup boolean generated always as (false) stored,
  payload jsonb not null check(jsonb_typeof(payload)='object'),
  created_at timestamptz not null default now(),
  check(payload->>'classification' is not distinct from 'off_season'),
  check(payload->>'playerId' is not distinct from player_id::text),
  check(payload->>'playedOn' is not distinct from played_on::text),
  check(payload->>'holes' is not distinct from holes::text),
  check(payload->>'score' is not distinct from score::text),
  check(payload->>'par' is not distinct from par::text),
  check(not(payload ?| array['eventId','seasonId','countsTowardLineup','teamId']))
);
create index offseason_rounds_team_date_idx on public.offseason_rounds(team_id,played_on desc,id);
create index offseason_rounds_player_date_idx on public.offseason_rounds(player_id,played_on desc,id);
alter table public.offseason_rounds enable row level security;
revoke all on public.offseason_rounds from public,anon,authenticated,service_role;
grant select on public.offseason_rounds to authenticated;
grant select,insert on public.offseason_rounds to service_role;
create policy "Off-season staff and own player reads" on public.offseason_rounds
  for select to authenticated using (
    public.is_team_staff(team_id)
    or (public.is_team_member(team_id) and exists(
      select 1 from public.players p
      where p.id=offseason_rounds.player_id and p.team_id=offseason_rounds.team_id and p.profile_id=(select auth.uid())
    ))
  );

-- Only the authenticated application server may call this. It independently
-- verifies the actor and active target player against current membership.
-- No season, event or official round write occurs.
create function public.offseason_save(p_actor uuid,p_team uuid,p_player uuid,p_payload jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  if not exists(
    select 1 from public.players p join public.profiles actor on actor.id=p_actor
    where p.id=p_player and p.team_id=p_team and p.status='active'
      and ((actor.role='player' and actor.team_id=p_team and p.profile_id=actor.id)
        or (actor.role in ('coach','admin') and exists(
          select 1 from public.staff_team_access sta where sta.user_id=actor.id and sta.team_id=p_team and sta.role in ('coach','admin')
        )))
  ) then raise exception 'Unauthorized off-season player' using errcode='42501'; end if;
  insert into public.offseason_rounds(team_id,player_id,submitted_by,played_on,holes,score,par,payload)
    values(p_team,p_player,p_actor,(p_payload->>'playedOn')::date,(p_payload->>'holes')::integer,
      (p_payload->>'score')::integer,(p_payload->>'par')::integer,p_payload)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.offseason_save(uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.offseason_save(uuid,uuid,uuid,jsonb) to service_role;
-- END COMPONENT: offseason-development

-- BEGIN COMPONENT: library-record-management
-- Candidate for disposable database verification, after reference and off-season schema.

-- Management is service-only, with independent membership checks at the
-- database boundary. The original reference versions are never modified.
create function public.library_manage_event(p_actor uuid,p_team uuid,p_id uuid,p_action text,p_patch jsonb,p_card jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; card jsonb; v_version uuid; v_date date; v_type public.event_type; v_name text;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select * into e from public.events where id=p_id and team_id=p_team and library_version_id is not null for update;
 if not found then raise exception 'Library event not found' using errcode='P0002'; end if;
 if p_action='delete' then
   if exists(select 1 from public.rounds where event_id=e.id) then raise exception 'Event has submitted scores' using errcode='23514'; end if;
   delete from public.events where id=e.id;
 elsif p_action='update' then
   v_name:=trim(p_patch->>'name'); v_type:=(p_patch->>'eventType')::public.event_type; v_date:=(p_patch->>'eventDate')::date;
   if v_name is null or length(v_name) not between 1 and 200 or v_type is null or v_date is null then raise exception 'Invalid event metadata' using errcode='22023'; end if;
   card:=coalesce(p_card,e.library_scorecard);
   v_version:=public.library_assert_card(card);
   if (v_date is distinct from e.event_date or card is distinct from e.library_scorecard) and exists(select 1 from public.rounds where event_id=e.id)
   then raise exception 'Scored event date and scorecard are locked' using errcode='23514'; end if;
   update public.events set name=v_name,event_type=v_type,event_date=v_date,
     library_version_id=v_version,library_scorecard=card,hole_selection=card->>'selection',
     course_name=concat(card->>'courseName',' — ',card->>'teeName',' (',card->>'category',')'),
     location=case when card=e.library_scorecard then e.location else nullif(concat_ws(', ',card->'location'->>'city',card->'location'->>'state'),'') end
     where id=e.id;
 else raise exception 'Invalid management action' using errcode='22023'; end if;
 return true;
end $$;

create function public.library_manage_round(p_actor uuid,p_team uuid,p_id uuid,p_action text,p_payload jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.rounds%rowtype; entries jsonb; layout jsonb; n integer; n_updated integer; total integer; par_total integer;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select * into r from public.rounds where id=p_id and team_id=p_team and library_version_id is not null for update;
 if not found then raise exception 'Library round not found' using errcode='P0002'; end if;
 if p_action='delete' then
   delete from public.rounds where id=r.id; -- FK cascades only this round's hole rows.
   return true;
 end if;
 if p_action is distinct from 'update' or p_payload->>'classification' is distinct from 'in_season'
   or p_payload->>'playerId' is distinct from r.player_id::text or p_payload->>'playedOn' is distinct from r.played_on::text
   or p_payload->'course'->'scorecard' is distinct from r.library_scorecard
 then raise exception 'Round identity and scorecard are locked' using errcode='22023'; end if;
 perform public.library_assert_card(r.library_scorecard);
 entries:=p_payload->'holeEntries';
 if jsonb_typeof(entries) is distinct from 'array' then raise exception 'Missing scorecard' using errcode='22023'; end if;
 select count(*),sum((h->>'score')::integer),sum((h->>'par')::integer),
 jsonb_agg(jsonb_build_object('holeNumber',h->'holeNumber','par',h->'par','handicap',h->'handicap','yardage',h->'yardage') order by ord)
 into n,total,par_total,layout from jsonb_array_elements(entries) with ordinality x(h,ord);
 if n is distinct from r.holes or layout is distinct from r.library_scorecard->'holes'
   or total is distinct from (p_payload->>'score')::integer or par_total is distinct from (p_payload->>'par')::integer
   or exists(select 1 from jsonb_array_elements(entries) h where h->>'score' is null or (h->>'score')::integer not between 1 and 99)
 then raise exception 'Invalid hole scores' using errcode='22023'; end if;
 -- Update the original hole rows, preserving their identity and layout.
 update public.round_holes h set score=(v->>'score')::integer,putts=(v->>'putts')::integer,
   fir=(v->>'fir')::boolean,gir=(v->>'gir')::boolean,
   fir_miss_direction=v->>'firMissDirection',gir_miss_direction=v->>'girMissDirection',penalty=(v->>'penalty')::integer
 from jsonb_array_elements(entries) v
 where h.round_id=r.id and h.team_id=p_team and h.player_id=r.player_id
 and h.hole_number=(v->>'holeNumber')::integer and h.par=(v->>'par')::integer
 and h.handicap is not distinct from (v->>'handicap')::integer;
 get diagnostics n_updated=row_count;
 if n_updated<>n or (select count(*) from public.round_holes where round_id=r.id)<>n then raise exception 'Saved hole layout changed' using errcode='23514'; end if;
 -- Derive all summary metrics from the edited rows rather than browser totals.
 update public.rounds set score=total,par=par_total,
 putts=(select case when count(putts)=n then sum(putts)::integer else null end from public.round_holes where round_id=r.id),
 penalties=(select case when count(penalty)=n then sum(penalty)::integer else null end from public.round_holes where round_id=r.id),
 three_putts=(select case when count(putts)=n then count(*) filter(where putts>=3)::integer else null end from public.round_holes where round_id=r.id),
 fairways_hit=(select case when count(fir) filter(where par<>3)>0 then count(*) filter(where par<>3 and fir is true)::integer else null end from public.round_holes where round_id=r.id),
 fairways_possible=(select nullif(count(fir) filter(where par<>3),0)::integer from public.round_holes where round_id=r.id),
 greens_in_regulation=(select case when count(gir)>0 then count(*) filter(where gir is true)::integer else null end from public.round_holes where round_id=r.id),
 gir_possible=(select nullif(count(gir),0)::integer from public.round_holes where round_id=r.id),
 notes=p_payload->>'notes' where id=r.id;
 return true;
end $$;

grant update,delete on public.offseason_rounds to service_role;
create function public.library_manage_offseason(p_actor uuid,p_team uuid,p_id uuid,p_action text,p_payload jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.offseason_rounds%rowtype;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select * into r from public.offseason_rounds where id=p_id and team_id=p_team and jsonb_typeof(payload->'course'->'scorecard')='object' for update;
 if not found then raise exception 'Library development round not found' using errcode='P0002'; end if;
 if p_action='delete' then
   delete from public.offseason_rounds where id=r.id;
 elsif p_action='update' then
   if p_payload->>'classification' is distinct from 'off_season' or p_payload->>'playerId' is distinct from r.player_id::text
     or p_payload->>'playedOn' is distinct from r.played_on::text or p_payload->>'holes' is distinct from r.holes::text
     or p_payload->'course' is distinct from r.payload->'course'
     or jsonb_array_length(p_payload->'holeEntries') is distinct from r.holes
   then raise exception 'Development identity and layout are locked' using errcode='22023'; end if;
   perform public.library_assert_card(r.payload->'course'->'scorecard');
   update public.offseason_rounds set payload=p_payload,score=(p_payload->>'score')::integer,par=(p_payload->>'par')::integer where id=r.id;
 else raise exception 'Invalid management action' using errcode='22023'; end if;
 return true;
end $$;

revoke all on function public.library_manage_event(uuid,uuid,uuid,text,jsonb,jsonb),public.library_manage_round(uuid,uuid,uuid,text,jsonb),public.library_manage_offseason(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.library_manage_event(uuid,uuid,uuid,text,jsonb,jsonb),public.library_manage_round(uuid,uuid,uuid,text,jsonb),public.library_manage_offseason(uuid,uuid,uuid,text,jsonb) to service_role;
-- END COMPONENT: library-record-management
notify pgrst, 'reload schema';
commit;
