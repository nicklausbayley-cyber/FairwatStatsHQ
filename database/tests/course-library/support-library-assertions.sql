\set ON_ERROR_STOP on
-- Standalone disposable database only. Run after the release-seed and support setup.
begin;
grant select on public.teams,public.profiles,public.staff_team_access,public.courses,public.course_holes,public.events,public.rounds,public.round_holes to service_role;
grant update on public.courses to service_role;
grant select,insert on public.support_audit_logs to service_role;
insert into auth.users(id,email,email_confirmed_at) values
 ('bbbbbbbb-0000-4000-8000-000000000001','ci-support@example.invalid',now()),
 ('bbbbbbbb-0000-4000-8000-000000000002','ci-nonsupport@example.invalid',now()),
 ('bbbbbbbb-0000-4000-8000-000000000003','ci-unconfirmed@example.invalid',null);
insert into private.support_readers(user_id) values('bbbbbbbb-0000-4000-8000-000000000001'),('bbbbbbbb-0000-4000-8000-000000000003');
insert into public.teams(id,name) values('bbbbbbbb-0000-4000-8000-000000000004','Other rehearsal school');
insert into public.courses(id,team_id,name) values('bbbbbbbb-0000-4000-8000-000000000005','bbbbbbbb-0000-4000-8000-000000000004','Other school manual course');
-- Force one audit insert to fail, proving the favorite is rolled back with it.
alter table public.support_audit_logs add constraint ci_reject_audit check (details->>'providerCourseId' is distinct from 'suptest2');
do $$
declare fn text; role_name text;
begin
 foreach fn in array array['public.support_library_list(uuid,uuid,text)','public.support_library_change(uuid,uuid,text,text,text,uuid)'] loop
  foreach role_name in array array['anon','authenticated'] loop
   if has_function_privilege(role_name,fn,'EXECUTE') then raise exception 'Client can call support RPC'; end if;
  end loop;
  if not has_function_privilege('service_role',fn,'EXECUTE') then raise exception 'Missing server RPC grant'; end if;
 end loop;
end $$;
set local role service_role;
do $$
declare a uuid:='bbbbbbbb-0000-4000-8000-000000000001';
 bad uuid:='bbbbbbbb-0000-4000-8000-000000000002';
 unconfirmed uuid:='bbbbbbbb-0000-4000-8000-000000000003';
 t uuid:='aaaaaaaa-0000-4000-8000-000000000003';
 other uuid:='bbbbbbbb-0000-4000-8000-000000000004';
 manual uuid:='aaaaaaaa-0000-4000-8000-000000000006';
 other_manual uuid:='bbbbbbbb-0000-4000-8000-000000000005';
 coach uuid:='aaaaaaaa-0000-4000-8000-000000000001';
 v uuid; v2 uuid; snapshot jsonb; after_snapshot jsonb; result jsonb;
begin
 select jsonb_build_array(
   (select jsonb_agg(to_jsonb(c) order by id) from public.courses c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.course_holes c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.events c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.rounds c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.round_holes c),
   (select jsonb_agg(to_jsonb(c) order by user_id,team_id) from public.staff_team_access c)
 ) into snapshot;
 v:=public.course_library_save('fixture','suptest1',repeat('a',64),'support test','{"provider":"fixture","providerCourseId":"suptest1","courseName":"Support test","tees":[]}'::jsonb);
 v2:=public.course_library_save('fixture','suptest2',repeat('b',64),'audit test','{"provider":"fixture","providerCourseId":"suptest2","courseName":"Audit test","tees":[]}'::jsonb);
 begin perform public.support_library_list(bad,t,'fixture'); raise exception 'Unauthorized list accepted'; exception when insufficient_privilege then null; end;
 begin perform public.support_library_change(bad,t,'fixture','suptest1','save',null); raise exception 'Unauthorized write accepted'; exception when insufficient_privilege then null; end;
 begin perform public.support_library_change(unconfirmed,t,'fixture','suptest1','save',null); raise exception 'Unconfirmed actor accepted'; exception when insufficient_privilege then null; end;
 begin perform public.support_library_change(a,t,'golfcourseapi','suptest1','save',null); raise exception 'Wrong provider accepted'; exception when invalid_parameter_value then null; end;
 if not public.support_library_change(a,t,'fixture','suptest1','save',null) then raise exception 'Save failed'; end if;
 if not public.support_library_change(a,t,'fixture','suptest1','save',null) then raise exception 'Idempotent save failed'; end if;
 result:=public.support_library_list(a,t,'fixture');
 if jsonb_array_length(result->'rows')<>1 or result->'rows'->0->'course'->>'versionId' is distinct from v::text then raise exception 'Saved reference missing'; end if;
 if jsonb_array_length(public.team_library_list(coach,t,'fixture'))<>1 then raise exception 'Coach cannot see support-created shortcut'; end if;
 if jsonb_array_length(public.support_library_list(a,other,'fixture')->'rows')<>0 then raise exception 'Cross-team shortcut leak'; end if;
 begin perform public.support_library_change(a,t,'fixture','suptest1','link',other_manual); raise exception 'Cross-team manual link accepted'; exception when insufficient_privilege then null; end;
 perform public.support_library_change(a,t,'fixture','suptest1','link',manual);
 perform public.support_library_change(a,t,'fixture','suptest1','save',null);
 if (select linked_course_id from public.team_course_library where team_id=t and provider='fixture' and provider_course_id='suptest1') is distinct from manual then raise exception 'Manual association lost'; end if;
 if public.support_library_list(a,t,'fixture')->'rows'->0->>'linkedCourseName' is distinct from 'Existing 18-hole course' then raise exception 'Manual name missing'; end if;
 perform public.support_library_change(a,t,'fixture','suptest1','link',null);
 perform public.support_library_change(a,other,'fixture','suptest1','save',null);
 perform public.support_library_change(a,t,'fixture','suptest1','remove',null);
 perform public.support_library_change(a,t,'fixture','suptest1','remove',null);
 if jsonb_array_length(public.support_library_list(a,t,'fixture')->'rows')<>0 or jsonb_array_length(public.support_library_list(a,other,'fixture')->'rows')<>1 then raise exception 'Remove affected wrong school'; end if;
 if (select count(*) from public.support_audit_logs where actor_id=a and action like 'course_library.%')<>5 then raise exception 'Missing or duplicate audit entries'; end if;
 if exists(select 1 from public.support_audit_logs where actor_id=a and (actor_email<>'ci-support@example.invalid' or target_id<>v or details->>'providerCourseId'<>'suptest1')) then raise exception 'Incorrect audit actor/reference'; end if;
 if not exists(select 1 from public.support_audit_logs where actor_id=a and team_id=t and action='course_library.link' and details->'after'->>'linked_course_id'=manual::text) then raise exception 'Missing link audit'; end if;
 begin perform public.support_library_change(a,t,'fixture','suptest2','save',null); raise exception 'Audit failure did not reject mutation'; exception when check_violation then null; end;
 if exists(select 1 from public.team_course_library where team_id=t and provider_course_id='suptest2') then raise exception 'Audit failure left an unaudited shortcut'; end if;
 select jsonb_build_array(
   (select jsonb_agg(to_jsonb(c) order by id) from public.courses c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.course_holes c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.events c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.rounds c),
   (select jsonb_agg(to_jsonb(c) order by id) from public.round_holes c),
   (select jsonb_agg(to_jsonb(c) order by user_id,team_id) from public.staff_team_access c)
 ) into after_snapshot;
 if after_snapshot is distinct from snapshot then raise exception 'Legacy course, scoring or membership records changed'; end if;
end $$;
reset role;
rollback;
\echo PASS: support actor checks, audited idempotent save/link/remove, coach visibility, cross-school isolation, audit failure rollback, original records unchanged
