-- Candidate for disposable database verification, after reference and off-season schema.
begin;

-- Management is service-only, with independent membership checks at the
-- database boundary. The original reference versions are never modified.
create function public.library_manage_event(p_actor uuid,p_team uuid,p_id uuid,p_action text,p_patch jsonb,p_card jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; card jsonb; v_version uuid; v_date date; v_type public.event_type; v_name text;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select * into e from public.events where id=p_id and team_id=p_team and library_version_id is not null for update;
 if not found then raise exception 'Library event not found' using errcode='P0002'; end if;
 if p_action='delete' then
   if exists(select 1 from public.rounds where event_id=e.id) then raise exception 'Event has submitted scores' using errcode='23514'; end if;
   delete from public.events where id=e.id;
 elsif p_action='update' then
   v_name:=trim(p_patch->>'name'); v_type:=(p_patch->>'eventType')::public.event_type; v_date:=(p_patch->>'eventDate')::date;
   if v_name is null or length(v_name) not between 1 and 200 or v_type is null or v_date is null then raise exception 'Invalid event metadata' using errcode='22023'; end if;
   card:=coalesce(p_card,e.library_scorecard);
   v_version:=public.library_assert_card(card);
   if (v_date is distinct from e.event_date or card is distinct from e.library_scorecard) and exists(select 1 from public.rounds where event_id=e.id)
   then raise exception 'Scored event date and scorecard are locked' using errcode='23514'; end if;
   update public.events set name=v_name,event_type=v_type,event_date=v_date,
     library_version_id=v_version,library_scorecard=card,hole_selection=card->>'selection',
     course_name=concat(card->>'courseName',' — ',card->>'teeName',' (',card->>'category',')'),
     location=case when card=e.library_scorecard then e.location else nullif(concat_ws(', ',card->'location'->>'city',card->'location'->>'state'),'') end
     where id=e.id;
 else raise exception 'Invalid management action' using errcode='22023'; end if;
 return true;
end $$;

create function public.library_manage_round(p_actor uuid,p_team uuid,p_id uuid,p_action text,p_payload jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.rounds%rowtype; entries jsonb; layout jsonb; n integer; n_updated integer; total integer; par_total integer;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select * into r from public.rounds where id=p_id and team_id=p_team and library_version_id is not null for update;
 if not found then raise exception 'Library round not found' using errcode='P0002'; end if;
 if p_action='delete' then
   delete from public.rounds where id=r.id; -- FK cascades only this round's hole rows.
   return true;
 end if;
 if p_action is distinct from 'update' or p_payload->>'classification' is distinct from 'in_season'
   or p_payload->>'playerId' is distinct from r.player_id::text or p_payload->>'playedOn' is distinct from r.played_on::text
   or p_payload->'course'->'scorecard' is distinct from r.library_scorecard
 then raise exception 'Round identity and scorecard are locked' using errcode='22023'; end if;
 perform public.library_assert_card(r.library_scorecard);
 entries:=p_payload->'holeEntries';
 if jsonb_typeof(entries) is distinct from 'array' then raise exception 'Missing scorecard' using errcode='22023'; end if;
 select count(*),sum((h->>'score')::integer),sum((h->>'par')::integer),
 jsonb_agg(jsonb_build_object('holeNumber',h->'holeNumber','par',h->'par','handicap',h->'handicap','yardage',h->'yardage') order by ord)
 into n,total,par_total,layout from jsonb_array_elements(entries) with ordinality x(h,ord);
 if n is distinct from r.holes or layout is distinct from r.library_scorecard->'holes'
   or total is distinct from (p_payload->>'score')::integer or par_total is distinct from (p_payload->>'par')::integer
   or exists(select 1 from jsonb_array_elements(entries) h where h->>'score' is null or (h->>'score')::integer not between 1 and 99)
 then raise exception 'Invalid hole scores' using errcode='22023'; end if;
 -- Update the original hole rows, preserving their identity and layout.
 update public.round_holes h set score=(v->>'score')::integer,putts=(v->>'putts')::integer,
   fir=(v->>'fir')::boolean,gir=(v->>'gir')::boolean,
   fir_miss_direction=v->>'firMissDirection',gir_miss_direction=v->>'girMissDirection',penalty=(v->>'penalty')::integer
 from jsonb_array_elements(entries) v
 where h.round_id=r.id and h.team_id=p_team and h.player_id=r.player_id
 and h.hole_number=(v->>'holeNumber')::integer and h.par=(v->>'par')::integer
 and h.handicap is not distinct from (v->>'handicap')::integer;
 get diagnostics n_updated=row_count;
 if n_updated<>n or (select count(*) from public.round_holes where round_id=r.id)<>n then raise exception 'Saved hole layout changed' using errcode='23514'; end if;
 -- Derive all summary metrics from the edited rows rather than browser totals.
 update public.rounds set score=total,par=par_total,
 putts=(select case when count(putts)=n then sum(putts)::integer else null end from public.round_holes where round_id=r.id),
 penalties=(select case when count(penalty)=n then sum(penalty)::integer else null end from public.round_holes where round_id=r.id),
 three_putts=(select case when count(putts)=n then count(*) filter(where putts>=3)::integer else null end from public.round_holes where round_id=r.id),
 fairways_hit=(select case when count(fir) filter(where par<>3)>0 then count(*) filter(where par<>3 and fir is true)::integer else null end from public.round_holes where round_id=r.id),
 fairways_possible=(select nullif(count(fir) filter(where par<>3),0)::integer from public.round_holes where round_id=r.id),
 greens_in_regulation=(select case when count(gir)>0 then count(*) filter(where gir is true)::integer else null end from public.round_holes where round_id=r.id),
 gir_possible=(select nullif(count(gir),0)::integer from public.round_holes where round_id=r.id),
 notes=p_payload->>'notes' where id=r.id;
 return true;
end $$;

grant update,delete on public.offseason_rounds to service_role;
create function public.library_manage_offseason(p_actor uuid,p_team uuid,p_id uuid,p_action text,p_payload jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.offseason_rounds%rowtype;
begin
 if not exists(select 1 from public.staff_team_access a join public.profiles p on p.id=a.user_id where a.user_id=p_actor and a.team_id=p_team and a.role in ('coach','admin') and p.role in ('coach','admin'))
 then raise exception 'Unauthorized team' using errcode='42501'; end if;
 select * into r from public.offseason_rounds where id=p_id and team_id=p_team and jsonb_typeof(payload->'course'->'scorecard')='object' for update;
 if not found then raise exception 'Library development round not found' using errcode='P0002'; end if;
 if p_action='delete' then
   delete from public.offseason_rounds where id=r.id;
 elsif p_action='update' then
   if p_payload->>'classification' is distinct from 'off_season' or p_payload->>'playerId' is distinct from r.player_id::text
     or p_payload->>'playedOn' is distinct from r.played_on::text or p_payload->>'holes' is distinct from r.holes::text
     or p_payload->'course' is distinct from r.payload->'course'
     or jsonb_array_length(p_payload->'holeEntries') is distinct from r.holes
   then raise exception 'Development identity and layout are locked' using errcode='22023'; end if;
   perform public.library_assert_card(r.payload->'course'->'scorecard');
   update public.offseason_rounds set payload=p_payload,score=(p_payload->>'score')::integer,par=(p_payload->>'par')::integer where id=r.id;
 else raise exception 'Invalid management action' using errcode='22023'; end if;
 return true;
end $$;

revoke all on function public.library_manage_event(uuid,uuid,uuid,text,jsonb,jsonb),public.library_manage_round(uuid,uuid,uuid,text,jsonb),public.library_manage_offseason(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.library_manage_event(uuid,uuid,uuid,text,jsonb,jsonb),public.library_manage_round(uuid,uuid,uuid,text,jsonb),public.library_manage_offseason(uuid,uuid,uuid,text,jsonb) to service_role;
commit;
