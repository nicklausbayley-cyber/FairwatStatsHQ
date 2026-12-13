-- Candidate for disposable local verification only. Apply after course library storage and staff membership.
begin;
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
commit;
