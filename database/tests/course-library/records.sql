\set ON_ERROR_STOP on
-- Isolated local PostgreSQL only. All fictional records roll back.
begin;
-- Grant only in this disposable harness, never run broad grants on hosted Supabase.
grant select,insert,update,delete on public.teams,public.profiles,public.players,public.seasons,public.events,public.rounds,public.round_holes to service_role;
grant select on public.teams,public.profiles,public.players,public.seasons,public.events,public.rounds,public.round_holes to authenticated;
grant insert,update,delete on public.events,public.rounds,public.round_holes to authenticated;
insert into auth.users(id) values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
insert into public.teams(id,name) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Fictional A'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Fictional B');
insert into public.profiles(id,team_id,role,full_name,email) values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','coach','Coach A','a@example.invalid'),
 ('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','player','Player A','b@example.invalid'),
 ('33333333-3333-4333-8333-333333333333','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','coach','Coach B','c@example.invalid');
insert into public.staff_team_access(user_id,team_id,role) values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','coach'),
 ('33333333-3333-4333-8333-333333333333','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','coach');
insert into public.players(id,team_id,profile_id,first_name,last_name) values
 ('44444444-4444-4444-8444-444444444444','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','Fictional','Player');
insert into public.seasons(id,team_id,name,is_active) values
 ('55555555-5555-4555-8555-555555555555','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Season One',true),
 ('66666666-6666-4666-8666-666666666666','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Season Two',false);
do $$
begin
 if has_function_privilege('authenticated','public.library_create_event(uuid,uuid,text,public.event_type,date,jsonb)','EXECUTE') or
 has_function_privilege('authenticated','public.library_save_round(uuid,uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') or
 has_function_privilege('anon','public.course_library_version(uuid)','EXECUTE') then raise exception 'Unexpected direct RPC grant'; end if;
end $$;
set local role service_role;
do $$
declare
 team_a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 coach_a uuid:='11111111-1111-4111-8111-111111111111';
 actor_a uuid:='22222222-2222-4222-8222-222222222222';
 coach_b uuid:='33333333-3333-4333-8333-333333333333';
 player_a uuid:='44444444-4444-4444-8444-444444444444';
 old_season uuid:='55555555-5555-4555-8555-555555555555';
 new_season uuid:='66666666-6666-4666-8666-666666666666';
 layout jsonb; back_layout jsonb; entries jsonb; payload jsonb; card jsonb; reference jsonb;
 first_version uuid; new_version uuid; saved_event uuid; saved_round uuid; n integer;
begin
 select jsonb_agg(jsonb_build_object('holeNumber',i,'par',4,'yardage',350+i,'handicap',i) order by i) into layout from generate_series(1,18) i;
 select jsonb_agg(value order by ord) into back_layout from jsonb_array_elements(layout) with ordinality h(value,ord) where ord>=10;
 reference:=jsonb_build_object('provider','fixture','providerCourseId','record01','courseName','Fictional Records','clubName','Fictional Club','tees',jsonb_build_array(
   jsonb_build_object('key','female:0','name','White','category','female','issues','[]'::jsonb,'holes',layout)));
 first_version:=public.course_library_save('fixture','record01',repeat('d',64),'fictionalrecords',reference);
 card:=jsonb_build_object('provider','fixture','providerCourseId','record01','courseName','Fictional Records','versionId',first_version,'teeKey','female:0','teeName','White','category','female','selection','back_9','holes',back_layout);
 saved_event:=public.library_create_event(coach_a,team_a,'Fixture event','match','2026-04-15',card);
 new_version:=public.course_library_save('fixture','record01',repeat('e',64),'fictionalrecords',jsonb_set(reference,'{tees,0,name}','"Blue"'));
 if new_version=first_version or public.course_library_version(first_version)->'tees'->0->>'name' is distinct from 'White' then raise exception 'Historical version not retained'; end if;
 update public.seasons set is_active=(id=new_season) where team_id=team_a;
 select jsonb_agg(value||jsonb_build_object('score',4,'putts',2,'fir',false,'gir',false,'penalty',0) order by ord) into entries from jsonb_array_elements(back_layout) with ordinality h(value,ord);
 payload:=jsonb_build_object('classification','in_season','playerId',player_a,'playedOn','2026-04-15','holes',9,'score',36,'par',36,'putts',18,'fairwaysHit',0,'fairwaysPossible',9,'greensInRegulation',0,'girPossible',9,'penalties',0,'threePutts',0,'holeEntries',entries);
 saved_round:=public.library_save_round(actor_a,team_a,player_a,saved_event,card,payload);
 if not exists(select 1 from public.rounds where id=saved_round and season_id=old_season and event_id=saved_event and score=36 and library_version_id=first_version and library_scorecard=card) then raise exception 'Saved round lost event season or version'; end if;
 if (select count(*) from public.round_holes where round_id=saved_round)<>9 or (select min(hole_number) from public.round_holes where round_id=saved_round)<>10 then raise exception 'Wrong round holes'; end if;
 begin
   perform public.library_create_event(actor_a,team_a,'Forbidden','match','2026-04-15',card);
   raise exception 'Player created event';
 exception when insufficient_privilege then null; end;
 begin
   perform public.library_save_round(coach_b,team_a,player_a,saved_event,card,payload);
   raise exception 'Other school submitted round';
 exception when insufficient_privilege then null; end;
 begin
   perform public.library_save_round(actor_a,team_a,player_a,saved_event,card,payload||'{"classification":"off_season"}'::jsonb);
   raise exception 'Off-season score entered official round';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.library_save_round(actor_a,team_a,player_a,saved_event,card||'{"teeName":"Blue"}'::jsonb,payload);
   raise exception 'Tampered tee accepted';
 exception when invalid_parameter_value then null; end;
 select count(*) into n from public.rounds;
 begin
   perform public.library_save_round(actor_a,team_a,player_a,saved_event,card,jsonb_set(payload,'{holeEntries,0,putts}','-1'));
   raise exception 'Invalid hole write accepted';
 exception when check_violation then null; end;
 if (select count(*) from public.rounds)<>n then raise exception 'Partial round saved after hole failure'; end if;
 -- Independent round uses the currently active season, not the historic event.
 perform public.library_save_round(actor_a,team_a,player_a,null,card,payload);
 if not exists(select 1 from public.rounds where season_id=new_season and event_id is null and library_scorecard=card) then raise exception 'Independent round season incorrect'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare event_id_local uuid; round_id_local uuid;
begin
 select id into strict event_id_local from public.events where library_version_id is not null;
 select id into strict round_id_local from public.rounds where event_id=event_id_local;
 begin
   update public.events set course_name='Changed' where id=event_id_local;
   raise exception 'Legacy event update bypassed reference guard';
 exception when insufficient_privilege then null; end;
 begin
   insert into public.rounds(team_id,event_id,player_id,played_on,holes,score) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',event_id_local,'44444444-4444-4444-8444-444444444444','2026-04-15',9,40);
   raise exception 'Legacy round submission bypassed event scorecard';
 exception when insufficient_privilege then null; end;
 begin
   update public.round_holes set par=5 where round_id=round_id_local;
   raise exception 'Legacy hole edit bypassed reference guard';
 exception when insufficient_privilege then null; end;
 update public.rounds set counts_toward_lineup=false where id=round_id_local;
 if not exists(select 1 from public.rounds where id=round_id_local and not counts_toward_lineup) then raise exception 'Lineup toggle blocked'; end if;
end $$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$ begin if exists(select 1 from public.events where library_version_id is not null) or exists(select 1 from public.rounds where library_version_id is not null) then raise exception 'Other school can read records'; end if; end $$;
reset role;
rollback;
\echo PASS: immutable version, original event season, atomic round save, legacy bypass prevention, and cross-school isolation
