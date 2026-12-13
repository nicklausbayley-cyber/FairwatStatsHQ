\set ON_ERROR_STOP on
do $$
declare t text; r text; n integer;
begin
 foreach t in array array['course_library_courses','course_library_versions','course_library_daily_usage','team_course_library','offseason_rounds'] loop
  if not exists(select 1 from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'Missing row security for %',t; end if;
  if has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'Anonymous table access %',t; end if;
  if has_table_privilege('authenticated','public.'||t,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'Unexpected direct client writes %',t; end if;
  if t<>'offseason_rounds' and has_table_privilege('authenticated','public.'||t,'SELECT') then raise exception 'Unexpected direct reference read %',t; end if;
 end loop;
 for r in select p.oid::regprocedure::text from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and (p.proname like 'course_library_%' or p.proname like 'library_%' or p.proname like 'team_library_%' or p.proname='offseason_save') loop
  if has_function_privilege('anon',r,'EXECUTE') or has_function_privilege('authenticated',r,'EXECUTE') then raise exception 'Unexpected public RPC access %',r; end if;
  if not has_function_privilege('service_role',r,'EXECUTE') then raise exception 'Missing service access %',r; end if;
 end loop;
 if exists(select 1 from public.events where library_version_id is not null or library_scorecard is not null) or exists(select 1 from public.rounds where library_version_id is not null or library_scorecard is not null) then raise exception 'Existing records were silently converted'; end if;
 if exists(select 1 from public.course_library_courses) or exists(select 1 from public.offseason_rounds) or exists(select 1 from public.team_course_library) then raise exception 'Release populated data unexpectedly'; end if;
end $$;
\echo PASS: release grants, RLS, new tables empty, no existing rows converted
