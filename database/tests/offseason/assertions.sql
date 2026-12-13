-- Disposable harness only; all writes rolled back.
\set ON_ERROR_STOP on
begin;
do $$
begin
  if has_table_privilege('authenticated','public.offseason_rounds','INSERT,UPDATE,DELETE') or
    has_function_privilege('authenticated','public.offseason_save(uuid,uuid,uuid,jsonb)','EXECUTE') or
    has_table_privilege('anon','public.offseason_rounds','SELECT') or
    has_function_privilege('anon','public.offseason_save(uuid,uuid,uuid,jsonb)','EXECUTE') then
    raise exception 'Unexpected direct write or anonymous access';
  end if;
end $$;
set local role service_role;
do $$
declare payload jsonb; v_id uuid; old_count integer;
begin
  select count(*) into old_count from public.rounds;
  payload:=jsonb_build_object('classification','off_season','playerId','55555555-5555-4555-8555-555555555555','playedOn','2026-12-12','holes',9,'score',42,'par',36);
  v_id:=public.offseason_save('33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555',payload);
  if not exists(select 1 from public.offseason_rounds where id=v_id and not counts_toward_lineup and classification='off_season') then raise exception 'Invalid development row'; end if;
  if (select count(*) from public.rounds)<>old_count then raise exception 'Official scores changed'; end if;
  begin
    perform public.offseason_save('33333333-3333-4333-8333-333333333333','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','66666666-6666-4666-8666-666666666666',payload);
    raise exception 'Cross-team player save was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.offseason_save('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555',payload);
    raise exception 'Unassigned coach save was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.offseason_save('33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555',payload||'{"eventId":"fictional"}'::jsonb);
    raise exception 'Event linkage was allowed';
  exception when check_violation then null;
  end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$ begin if (select count(*) from public.offseason_rounds)<>1 then raise exception 'Own player read failed'; end if; end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin if (select count(*) from public.offseason_rounds)<>1 then raise exception 'Assigned coach read failed'; end if; end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin if (select count(*) from public.offseason_rounds)<>0 then raise exception 'Unassigned coach can read development data'; end if; end $$;
reset role;
rollback;
\echo PASS: off-season writes remain separate from official scores and enforce player/team access
