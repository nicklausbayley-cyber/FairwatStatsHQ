-- Candidate only. Apply to disposable CI database, not production.
-- Reference data only; no account, team, player or round fields in shared records.
begin;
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
commit;
