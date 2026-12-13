-- Disposable PostgreSQL only. Seed before applying release SQL.
insert into auth.users(id) values('aaaaaaaa-0000-4000-8000-000000000001'),('aaaaaaaa-0000-4000-8000-000000000002');
insert into public.teams(id,name) values('aaaaaaaa-0000-4000-8000-000000000003','Rehearsal school');
insert into public.profiles(id,team_id,role,full_name,email) values
 ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000003','coach','Rehearsal Coach','rehearsal-coach@example.invalid'),
 ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000003','player','Rehearsal Player','rehearsal-player@example.invalid');
insert into public.staff_team_access(user_id,team_id,role) values ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000003','coach');
insert into public.players(id,team_id,profile_id,first_name,last_name) values ('aaaaaaaa-0000-4000-8000-000000000004','aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000002','Rehearsal','Player');
insert into public.seasons(id,team_id,name,is_active) values ('aaaaaaaa-0000-4000-8000-000000000005','aaaaaaaa-0000-4000-8000-000000000003','Historical season',true);
insert into public.courses(id,team_id,name,location) values ('aaaaaaaa-0000-4000-8000-000000000006','aaaaaaaa-0000-4000-8000-000000000003','Existing 18-hole course','Rehearsal City');
insert into public.course_holes(course_id,hole_number,par,handicap,yardage)
 select 'aaaaaaaa-0000-4000-8000-000000000006'::uuid,n,case when n in (3,8,12,17) then 3 when n in (5,9,14,18) then 5 else 4 end,n,300+n*7 from generate_series(1,18) n;
insert into public.events(id,team_id,season_id,name,event_type,event_date,course_id,course_name,hole_selection) values
 ('aaaaaaaa-0000-4000-8000-000000000007','aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000005','Original back nine','match','2026-04-20','aaaaaaaa-0000-4000-8000-000000000006','Existing 18-hole course','back_9');
insert into public.rounds(id,team_id,season_id,event_id,player_id,played_on,holes,score,par,putts,counts_toward_lineup) values
 ('aaaaaaaa-0000-4000-8000-000000000008','aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000005','aaaaaaaa-0000-4000-8000-000000000007','aaaaaaaa-0000-4000-8000-000000000004','2026-04-20',9,38,36,18,true);
insert into public.round_holes(team_id,round_id,player_id,event_id,course_id,hole_number,par,handicap,score,putts)
 select 'aaaaaaaa-0000-4000-8000-000000000003'::uuid,'aaaaaaaa-0000-4000-8000-000000000008'::uuid,'aaaaaaaa-0000-4000-8000-000000000004'::uuid,'aaaaaaaa-0000-4000-8000-000000000007'::uuid,course_id,hole_number,par,handicap,par+case when hole_number in(10,11) then 1 else 0 end,2
 from public.course_holes where course_id='aaaaaaaa-0000-4000-8000-000000000006' and hole_number>=10;
