-- Disposable local test only.
\set ON_ERROR_STOP on
begin;
do $$
declare role_name text; table_name text; fn text;
begin
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('course_library_versions','course_library_courses','course_library_daily_usage') and c.relrowsecurity)<>3 then raise exception 'Missing RLS'; end if;
  foreach role_name in array array['anon','authenticated'] loop
    foreach table_name in array array['course_library_versions','course_library_courses','course_library_daily_usage'] loop
      if has_table_privilege(role_name,'public.'||table_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'Unexpected table privilege: % %',role_name,table_name; end if;
    end loop;
    foreach fn in array array['course_library_save(text,text,text,text,jsonb)','course_library_search(text,text)','course_library_detail(text,text)','course_library_reserve(integer)'] loop
      if has_function_privilege(role_name,'public.'||fn,'EXECUTE') then raise exception 'Unexpected RPC privilege: % %',role_name,fn; end if;
    end loop;
  end loop;
  if has_table_privilege('service_role','public.course_library_versions','UPDATE,DELETE,TRUNCATE') then raise exception 'Versions must be append-only for application role'; end if;
end $$;
set local role service_role;
do $$
declare v_first uuid; v_again uuid; v_next uuid; v_other uuid; result jsonb;
  original jsonb := '{"provider":"fixture","providerCourseId":"test0001","courseName":"Fictional Pine Golf","tees":[{"name":"White","category":"male"},{"name":"White","category":"female"}]}'::jsonb;
  revised jsonb;
begin
  v_first := public.course_library_save('fixture','test0001',repeat('a',64),'fictionalpinegolf examplecity',original);
  v_again := public.course_library_save('fixture','test0001',repeat('a',64),'fictionalpinegolf examplecity',original);
  if v_first is distinct from v_again then raise exception 'Duplicate reference version'; end if;
  revised := jsonb_set(original,'{tees,0,name}','"Blue"');
  v_next := public.course_library_save('fixture','test0001',repeat('b',64),'fictionalpinegolf examplecity',revised);
  if v_next=v_first then raise exception 'New content must create a version'; end if;
  if (select payload from public.course_library_versions where id=v_first) is distinct from original then raise exception 'Historical version changed'; end if;
  result := public.course_library_detail('fixture','test0001');
  if result->>'versionId' is distinct from v_next::text or jsonb_array_length(result->'tees')<>2 then raise exception 'Latest version/tee variants wrong'; end if;
  v_other := public.course_library_save('fixture','test0002',repeat('c',64),'fictionalpinegolf othercity',jsonb_set(original,'{providerCourseId}','"test0002"'));
  if v_other=v_next then raise exception 'Distinct course identity collapsed'; end if;
  if jsonb_array_length(public.course_library_search('fixture','fictionalpine'))<>2 then raise exception 'Same-name search did not preserve separate course IDs'; end if;
  if public.course_library_search('golfcourseapi','fictionalpine')<>'[]'::jsonb or public.course_library_detail('golfcourseapi','test0001') is not null then raise exception 'Fixture leaked into live namespace'; end if;
  if public.course_library_reserve(0) or public.course_library_reserve(9001) then raise exception 'Invalid quota accepted'; end if;
  if not public.course_library_reserve(2) then raise exception 'Initial reservation denied'; end if;
  if public.course_library_reserve(2) then raise exception 'Burst was not blocked'; end if;
  perform pg_sleep(1.05);
  if not public.course_library_reserve(2) then raise exception 'Second reservation denied'; end if;
  perform pg_sleep(1.05);
  if public.course_library_reserve(2) then raise exception 'Daily cap exceeded'; end if;
end $$;
reset role;
rollback;
\echo PASS: restricted RPCs, append-only versions, separate course identities, fixture isolation and daily quota
