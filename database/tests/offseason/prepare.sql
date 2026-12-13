-- Extends the existing disposable staff-team-access harness only.
alter role service_role bypassrls;
alter table public.players add column profile_id uuid references public.profiles(id),add column status text not null default 'active';
update public.players set profile_id='33333333-3333-4333-8333-333333333333' where id='55555555-5555-4555-8555-555555555555';
grant usage on schema public to service_role;
grant select on public.players,public.profiles,public.rounds to service_role;
