-- Candidate only. Apply to disposable CI/local Supabase, never hosted production.
-- Separate storage prevents all existing rounds/round_holes queries (including
-- all-season fallback and lineup rankings) from including development rounds.
begin;
create table public.offseason_rounds (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  submitted_by uuid references public.profiles(id) on delete set null,
  played_on date not null,
  holes integer not null check(holes in (9,18)),
  score integer not null check(score between holes and holes*99),
  par integer check(par between holes*3 and holes*6),
  classification text generated always as ('off_season'::text) stored,
  counts_toward_lineup boolean generated always as (false) stored,
  payload jsonb not null check(jsonb_typeof(payload)='object'),
  created_at timestamptz not null default now(),
  check(payload->>'classification' is not distinct from 'off_season'),
  check(payload->>'playerId' is not distinct from player_id::text),
  check(payload->>'playedOn' is not distinct from played_on::text),
  check(payload->>'holes' is not distinct from holes::text),
  check(payload->>'score' is not distinct from score::text),
  check(payload->>'par' is not distinct from par::text),
  check(not(payload ?| array['eventId','seasonId','countsTowardLineup','teamId']))
);
create index offseason_rounds_team_date_idx on public.offseason_rounds(team_id,played_on desc,id);
create index offseason_rounds_player_date_idx on public.offseason_rounds(player_id,played_on desc,id);
alter table public.offseason_rounds enable row level security;
revoke all on public.offseason_rounds from public,anon,authenticated,service_role;
grant select on public.offseason_rounds to authenticated;
grant select,insert on public.offseason_rounds to service_role;
create policy "Off-season staff and own player reads" on public.offseason_rounds
  for select to authenticated using (
    public.is_team_staff(team_id)
    or (public.is_team_member(team_id) and exists(
      select 1 from public.players p
      where p.id=offseason_rounds.player_id and p.team_id=offseason_rounds.team_id and p.profile_id=(select auth.uid())
    ))
  );

-- Only the authenticated application server may call this. It independently
-- verifies the actor and active target player against current membership.
-- No season, event or official round write occurs.
create function public.offseason_save(p_actor uuid,p_team uuid,p_player uuid,p_payload jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  if not exists(
    select 1 from public.players p join public.profiles actor on actor.id=p_actor
    where p.id=p_player and p.team_id=p_team and p.status='active'
      and ((actor.role='player' and actor.team_id=p_team and p.profile_id=actor.id)
        or (actor.role in ('coach','admin') and exists(
          select 1 from public.staff_team_access sta where sta.user_id=actor.id and sta.team_id=p_team and sta.role in ('coach','admin')
        )))
  ) then raise exception 'Unauthorized off-season player' using errcode='42501'; end if;
  insert into public.offseason_rounds(team_id,player_id,submitted_by,played_on,holes,score,par,payload)
    values(p_team,p_player,p_actor,(p_payload->>'playedOn')::date,(p_payload->>'holes')::integer,
      (p_payload->>'score')::integer,(p_payload->>'par')::integer,p_payload)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.offseason_save(uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.offseason_save(uuid,uuid,uuid,jsonb) to service_role;
commit;
