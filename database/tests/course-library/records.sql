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
-- Legacy courses and attached historical records, independent of the shared provider.
grant select on public.courses,public.course_holes to service_role;
insert into public.courses(id,team_id,name,location) values
 ('aaaaaaaa-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Fictional Records','Example City'),
 ('bbbbbbbb-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Fictional Records','Other City');
insert into public.course_holes(course_id,hole_number,par,handicap,yardage)
 select 'aaaaaaaa-1111-4111-8111-111111111111'::uuid,i,case when i=1 then 3 else 4 end,i,280+i from generate_series(1,9) i;
insert into public.events(id,team_id,season_id,name,event_type,event_date,course_id,course_name,hole_selection) values
 ('88888888-8888-4888-8888-888888888888','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555','Original Match','match','2026-04-15','aaaaaaaa-1111-4111-8111-111111111111','Fictional Records','front_9');
insert into public.rounds(id,team_id,season_id,event_id,player_id,played_on,holes,score,par) values
 ('99999999-9999-4999-8999-999999999999','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555','88888888-8888-4888-8888-888888888888','44444444-4444-4444-8444-444444444444','2026-04-15',9,36,35);
insert into public.round_holes(team_id,round_id,player_id,event_id,course_id,hole_number,par,handicap,score)
 select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,'99999999-9999-4999-8999-999999999999'::uuid,'44444444-4444-4444-8444-444444444444'::uuid,'88888888-8888-4888-8888-888888888888'::uuid,course_id,hole_number,par,handicap,4
 from public.course_holes where course_id='aaaaaaaa-1111-4111-8111-111111111111';
do $$ begin
 if has_table_privilege('authenticated','public.team_course_library','SELECT,INSERT,UPDATE,DELETE') or
 has_function_privilege('authenticated','public.team_library_change(uuid,uuid,text,text,text,uuid)','EXECUTE') or
 has_function_privilege('anon','public.team_library_list(uuid,uuid,text)','EXECUTE') then raise exception 'Unexpected direct favorite access'; end if;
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
do $$
declare
 team_a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; team_b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 coach_a uuid:='11111111-1111-4111-8111-111111111111'; actor_a uuid:='22222222-2222-4222-8222-222222222222'; coach_b uuid:='33333333-3333-4333-8333-333333333333';
 manual_a uuid:='aaaaaaaa-1111-4111-8111-111111111111'; manual_b uuid:='bbbbbbbb-1111-4111-8111-111111111111';
 snapshot jsonb; final_snapshot jsonb; saved_version uuid; updated_version uuid; ref jsonb;
begin
 select jsonb_build_array((select jsonb_agg(to_jsonb(c) order by id) from public.courses c),
 (select jsonb_agg(to_jsonb(h) order by id) from public.course_holes h),
 (select jsonb_agg(to_jsonb(e) order by id) from public.events e),
 (select jsonb_agg(to_jsonb(r) order by id) from public.rounds r),
 (select jsonb_agg(to_jsonb(h) order by id) from public.round_holes h)) into snapshot;
 perform public.team_library_change(coach_a,team_a,'fixture','record01','save',null);
 perform public.team_library_change(coach_a,team_a,'fixture','record01','save',null);
 if jsonb_array_length(public.team_library_list(coach_a,team_a,'fixture'))<>1 then raise exception 'Duplicate favorites'; end if;
 if public.team_library_list(coach_b,team_b,'fixture')<>'[]'::jsonb then raise exception 'Cross-team favorite leak'; end if;
 perform public.team_library_change(coach_a,team_a,'fixture','record01','link',manual_a);
 perform public.team_library_change(coach_a,team_a,'fixture','record01','save',null);
 if public.team_library_list(actor_a,team_a,'fixture')->0->>'linkedCourseId' is distinct from manual_a::text then raise exception 'Link lost or player view unavailable'; end if;
 begin
   perform public.team_library_change(coach_a,team_a,'fixture','record01','link',manual_b);
   raise exception 'Cross-team manual course link accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform public.team_library_change(actor_a,team_a,'fixture','record01','remove',null);
   raise exception 'Player removed favorite';
 exception when insufficient_privilege then null; end;
 begin
   perform public.team_library_list(coach_b,team_a,'fixture');
   raise exception 'Unassigned staff read favorites';
 exception when insufficient_privilege then null; end;
 perform public.team_library_change(coach_b,team_b,'fixture','record01','save',null);
 perform public.team_library_change(coach_b,team_b,'fixture','record01','link',manual_b);
 if (select count(*) from public.team_course_library where provider_course_id='record01')<>2 then raise exception 'Schools cannot independently save same course'; end if;
 ref:=public.course_library_detail('fixture','record01');
 saved_version:=(ref->>'versionId')::uuid;
 updated_version:=public.course_library_save('fixture','record01',repeat('f',64),'fictionalrecords',jsonb_set(ref-'versionId','{tees,0,name}','"Gold"'));
 if saved_version=updated_version or public.team_library_list(coach_a,team_a,'fixture')->0->'course'->>'versionId' is distinct from updated_version::text then raise exception 'Latest version not available through favorite'; end if;
 if public.course_library_version(saved_version)->'tees'->0->>'name' is distinct from 'Blue' then raise exception 'Reference history changed'; end if;
 perform public.team_library_change(coach_a,team_a,'fixture','record01','link',null);
 if public.team_library_list(coach_a,team_a,'fixture')->0->>'linkedCourseId' is not null then raise exception 'Unlink failed'; end if;
 perform public.team_library_change(coach_a,team_a,'fixture','record01','remove',null);
 if public.team_library_list(coach_a,team_a,'fixture')<>'[]'::jsonb or jsonb_array_length(public.team_library_list(coach_b,team_b,'fixture'))<>1 or public.course_library_detail('fixture','record01') is null then raise exception 'Remove affected another team or shared reference'; end if;
 select jsonb_build_array((select jsonb_agg(to_jsonb(c) order by id) from public.courses c),
 (select jsonb_agg(to_jsonb(h) order by id) from public.course_holes h),
 (select jsonb_agg(to_jsonb(e) order by id) from public.events e),
 (select jsonb_agg(to_jsonb(r) order by id) from public.rounds r),
 (select jsonb_agg(to_jsonb(h) order by id) from public.round_holes h)) into final_snapshot;
 if snapshot is distinct from final_snapshot then raise exception 'Existing course, event or score records changed'; end if;
end $$;
\echo PASS: saved references and links preserve all original course, hole, event, round and round-hole records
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
-- Management regression reuses the saved and legacy records from above.
do $$ begin
 if has_function_privilege('authenticated','public.library_manage_event(uuid,uuid,uuid,text,jsonb,jsonb)','EXECUTE') or
 has_function_privilege('authenticated','public.library_manage_round(uuid,uuid,uuid,text,jsonb)','EXECUTE') or
 has_function_privilege('anon','public.library_manage_offseason(uuid,uuid,uuid,text,jsonb)','EXECUTE')
 then raise exception 'Unexpected public management access'; end if;
end $$;
set local role service_role;
do $$
declare
 team_a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; coach_a uuid:='11111111-1111-4111-8111-111111111111';
 player_actor uuid:='22222222-2222-4222-8222-222222222222'; coach_b uuid:='33333333-3333-4333-8333-333333333333';
 player_a uuid:='44444444-4444-4444-8444-444444444444';
 ev public.events%rowtype; r public.rounds%rowtype; new_event uuid; dev_round uuid;
 card jsonb; new_card jsonb; latest jsonb; patch jsonb; entries jsonb; dev_payload jsonb;
 ids uuid[]; original_holes jsonb; legacy_snapshot jsonb; legacy_after jsonb; n_official integer;
begin
 select * into strict ev from public.events where library_version_id is not null;
 select * into strict r from public.rounds where event_id=ev.id;
 card:=r.library_scorecard;
 latest:=public.course_library_detail('fixture','record01');
 new_card:=card||jsonb_build_object('versionId',latest->'versionId','teeName',latest->'tees'->0->'name');
 select jsonb_build_array((select jsonb_agg(to_jsonb(c) order by id) from public.courses c),
 (select jsonb_agg(to_jsonb(h) order by id) from public.course_holes h),
 (select jsonb_agg(to_jsonb(e) order by id) from public.events e where library_version_id is null),
 (select jsonb_agg(to_jsonb(t) order by id) from public.rounds t where library_version_id is null),
 (select jsonb_agg(to_jsonb(h) order by h.id) from public.round_holes h join public.rounds t on t.id=h.round_id where t.library_version_id is null)) into legacy_snapshot;
 begin
   perform public.library_manage_event(coach_a,team_a,ev.id,'delete',null,null);
   raise exception 'Scored event deletion allowed';
 exception when check_violation then null; end;
 begin
   perform public.library_manage_event(coach_a,team_a,ev.id,'update',jsonb_build_object('name','Forbidden date','eventType','match','eventDate','2026-04-16'),null);
   raise exception 'Scored event date changed';
 exception when check_violation then null; end;
 begin
   perform public.library_manage_event(coach_a,team_a,ev.id,'update',jsonb_build_object('name','Forbidden tee','eventType','match','eventDate',ev.event_date),new_card);
   raise exception 'Scored event scorecard changed';
 exception when check_violation then null; end;
 perform public.library_manage_event(coach_a,team_a,ev.id,'update',jsonb_build_object('name','Corrected event','eventType','qualifier','eventDate',ev.event_date),null);
 if not exists(select 1 from public.events where id=ev.id and name='Corrected event' and library_scorecard=card and season_id=ev.season_id) then raise exception 'Metadata edit changed scorecard or season'; end if;
 new_event:=public.library_create_event(coach_a,team_a,'Unscored event','practice','2026-05-01',card);
 perform public.library_manage_event(coach_a,team_a,new_event,'update',jsonb_build_object('name','Unscored corrected','eventType','match','eventDate','2026-05-02'),new_card);
 if not exists(select 1 from public.events where id=new_event and event_date='2026-05-02' and library_scorecard=new_card) then raise exception 'Unscored event not updated'; end if;
 perform public.library_manage_event(coach_a,team_a,new_event,'delete',null,null);

 select array_agg(id order by hole_number) into ids from public.round_holes where round_id=r.id;
 select jsonb_agg(h||jsonb_build_object('score',case when ord=1 then 5 else 4 end,'putts',2,'fir',case when ord=1 then null else false end,'gir',case when ord=1 then null else false end,'penalty',0,'firMissDirection',null,'girMissDirection',null) order by ord)
 into entries from jsonb_array_elements(card->'holes') with ordinality x(h,ord);
 patch:=jsonb_build_object('classification','in_season','playerId',player_a,'playedOn',r.played_on,'holes',9,'score',37,'par',36,
 'notes','Corrected first hole','course',jsonb_build_object('name',card->>'courseName','teamCourseId',null,'scorecard',card,'holes',card->'holes'),'holeEntries',entries);
 begin
   perform public.library_manage_round(player_actor,team_a,r.id,'update',patch);
   raise exception 'Player edited official round';
 exception when insufficient_privilege then null; end;
 begin
   perform public.library_manage_round(coach_b,team_a,r.id,'delete',null);
   raise exception 'Other school deleted round';
 exception when insufficient_privilege then null; end;
 perform public.library_manage_round(coach_a,team_a,r.id,'update',patch);
 if not exists(select 1 from public.rounds where id=r.id and score=37 and putts=18 and fairways_possible=8 and gir_possible=8 and notes='Corrected first hole' and library_scorecard=card and season_id=r.season_id and event_id=r.event_id and counts_toward_lineup=r.counts_toward_lineup)
 then raise exception 'Round corrections or recorded-opportunity totals incorrect'; end if;
 if (select array_agg(id order by hole_number) from public.round_holes where round_id=r.id) is distinct from ids then raise exception 'Correction replaced original hole IDs'; end if;
 select jsonb_agg(to_jsonb(h) order by id) into original_holes from public.round_holes h where round_id=r.id;
 begin
   perform public.library_manage_round(coach_a,team_a,r.id,'update',jsonb_set(patch,'{holeEntries,8,putts}','-1'));
   raise exception 'Invalid hole edit accepted';
 exception when check_violation then null; end;
 if (select jsonb_agg(to_jsonb(h) order by id) from public.round_holes h where round_id=r.id) is distinct from original_holes then raise exception 'Partial hole correction persisted'; end if;
 begin
   perform public.library_manage_round(coach_a,team_a,r.id,'update',jsonb_set(patch,'{holeEntries,0,par}','5'));
   raise exception 'Historical layout changed';
 exception when invalid_parameter_value then null; end;

 select count(*) into n_official from public.rounds;
 dev_payload:=patch||jsonb_build_object('classification','off_season','putts',18,'fairwaysHit',0,'fairwaysPossible',8,'greensInRegulation',0,'girPossible',8,'penalties',0,'threePutts',0);
 dev_round:=public.offseason_save(player_actor,team_a,player_a,dev_payload);
 perform public.library_manage_offseason(coach_a,team_a,dev_round,'update',dev_payload||jsonb_build_object('notes','Development correction'));
 if not exists(select 1 from public.offseason_rounds where id=dev_round and not counts_toward_lineup and payload->>'notes'='Development correction') then raise exception 'Off-season correction failed'; end if;
 begin
   perform public.library_manage_offseason(coach_b,team_a,dev_round,'delete',null);
   raise exception 'Other school deleted development round';
 exception when insufficient_privilege then null; end;
 perform public.library_manage_offseason(coach_a,team_a,dev_round,'delete',null);
 if exists(select 1 from public.offseason_rounds where id=dev_round) or (select count(*) from public.rounds)<>n_official then raise exception 'Development management affected official records'; end if;

 perform public.library_manage_round(coach_a,team_a,r.id,'delete',null);
 if exists(select 1 from public.round_holes where round_id=r.id) or (select count(*) from public.rounds)<>n_official-1 then raise exception 'Wrong round deletion'; end if;
 perform public.library_manage_event(coach_a,team_a,ev.id,'delete',null,null);
 if exists(select 1 from public.events where id=ev.id) or public.course_library_version(r.library_version_id) is null then raise exception 'Event delete affected immutable reference'; end if;
 select jsonb_build_array((select jsonb_agg(to_jsonb(c) order by id) from public.courses c),
 (select jsonb_agg(to_jsonb(h) order by id) from public.course_holes h),
 (select jsonb_agg(to_jsonb(e) order by id) from public.events e where library_version_id is null),
 (select jsonb_agg(to_jsonb(t) order by id) from public.rounds t where library_version_id is null),
 (select jsonb_agg(to_jsonb(h) order by h.id) from public.round_holes h join public.rounds t on t.id=h.round_id where t.library_version_id is null)) into legacy_after;
 if legacy_snapshot is distinct from legacy_after then raise exception 'Management changed legacy records'; end if;
end $$;
reset role;
\echo PASS: event locks, score corrections, atomic rollback, separate development management, precise deletion and legacy preservation
rollback;
\echo PASS: immutable version, original event season, atomic round save, legacy bypass prevention, and cross-school isolation
