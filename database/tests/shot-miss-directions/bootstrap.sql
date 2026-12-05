-- Fictional schema matching the pre-migration column types; never use on hosted data.
create table public.round_holes (
  id integer generated always as identity primary key,
  team_id integer not null,
  par integer not null,
  fir boolean,
  gir boolean
);
alter table public.round_holes enable row level security;
create policy fixture_team_only on public.round_holes for all
  using (team_id = 1) with check (team_id = 1);
insert into public.round_holes(team_id, par, fir, gir) values
  (1, 4, false, false), (1, 3, null, false), (1, 4, true, true),
  (2, 5, null, null);
