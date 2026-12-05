-- Add optional direction fields without rewriting historical scorecards.
-- Existing RLS and team access policies are unchanged.
begin;
alter table public.round_holes
  add column fir_miss_direction text,
  add column gir_miss_direction text,
  add constraint round_holes_fir_miss_direction_check
    check (fir_miss_direction is null or (fir is false and par <> 3 and fir_miss_direction in ('left', 'right'))),
  add constraint round_holes_gir_miss_direction_check
    check (gir_miss_direction is null or (gir is false and gir_miss_direction in ('left', 'right', 'short', 'long')));
commit;
