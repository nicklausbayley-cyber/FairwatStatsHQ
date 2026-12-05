-- Executed after the exact candidate migration on disposable PostgreSQL.
do $$
declare fixture_count integer;
begin
  select count(*) into fixture_count from public.round_holes
    where fir_miss_direction is null and gir_miss_direction is null;
  if fixture_count <> 4 then raise exception 'Historical rows were rewritten or lost'; end if;
  if not (select relrowsecurity from pg_class where oid='public.round_holes'::regclass) then
    raise exception 'RLS was disabled';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='round_holes' and policyname='fixture_team_only') then
    raise exception 'Existing policy was removed';
  end if;
  update public.round_holes set fir_miss_direction='left', gir_miss_direction='short' where id=1;
  update public.round_holes set gir_miss_direction='long' where id=2;
  update public.round_holes set fir_miss_direction='right', gir_miss_direction='right' where id=1;
  update public.round_holes set gir_miss_direction='left' where id=1;
  begin
    update public.round_holes set fir_miss_direction='short' where id=1;
    raise exception 'Invalid FIR direction accepted';
  exception when check_violation then null; end;
  begin
    update public.round_holes set fir=false, fir_miss_direction='left' where id=2;
    raise exception 'Par-3 FIR direction accepted';
  exception when check_violation then null; end;
  begin
    update public.round_holes set gir_miss_direction='long' where id=3;
    raise exception 'GIR hit and direction accepted';
  exception when check_violation then null; end;
  begin
    update public.round_holes set fir_miss_direction='left' where id=3;
    raise exception 'FIR hit and direction accepted';
  exception when check_violation then null; end;
  begin
    update public.round_holes set gir_miss_direction='short' where id=4;
    raise exception 'Unknown GIR with direction accepted';
  exception when check_violation then null; end;
  begin
    update public.round_holes set gir_miss_direction='diagonal' where id=1;
    raise exception 'Invalid GIR direction accepted';
  exception when check_violation then null; end;
  update public.round_holes set fir=true, gir=true, fir_miss_direction=null, gir_miss_direction=null where id=1;
  if not exists (select 1 from public.round_holes where id=1 and fir and gir and fir_miss_direction is null and gir_miss_direction is null) then
    raise exception 'Changing misses to hits did not clear direction';
  end if;
end $$;
-- Prove the existing policy still isolates the added fields.
create role shot_fixture_reader nologin;
grant usage on schema public to shot_fixture_reader;
grant select, update on public.round_holes to shot_fixture_reader;
set role shot_fixture_reader;
do $$
begin
  if (select count(*) from public.round_holes) <> 3 then
    raise exception 'Cross-team row visible';
  end if;
  if exists (select 1 from public.round_holes where team_id=2) then
    raise exception 'Cross-team direction visible';
  end if;
  update public.round_holes set gir_miss_direction='right' where team_id=2;
  if found then raise exception 'Cross-team direction update allowed'; end if;
end $$;
reset role;
select 'PASS: migration, legacy rows, valid and invalid directions, and retained RLS' as result;
