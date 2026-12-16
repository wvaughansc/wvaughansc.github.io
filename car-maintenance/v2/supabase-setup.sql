-- Car tracker v2 setup for Supabase.
-- Run this once in the Supabase project used by maintenance-sync-config.js:
--   Dashboard -> SQL Editor -> New query -> paste -> Run.
--
-- This table is only for the new car tracker. The old car tracker and the house
-- tracker keep using their existing tables, so nothing there changes.
--
-- Before others can use the app:
--   1. Authentication -> Sign In / Providers -> turn OFF public sign-ups
--      ("Allow new users to sign up"). The app has no sign-up form either.
--   2. Authentication -> Users -> add or invite each user yourself.
--   3. For invite and password-reset emails to other people, set up custom SMTP
--      under Authentication -> Emails. Without SMTP, add a user with a password
--      in the dashboard and reset passwords there.
--   4. Authentication -> URL Configuration -> add these redirect URLs:
--      https://wvaughansc.github.io/car-maintenance/v2/
--      https://wvaughansc.github.io/car-maintenance/v2/index.html
--      Also add the new site URL when you are ready for reset links to point
--      straight at this app.

create table if not exists public.car_tracker_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.car_tracker_state enable row level security;

-- No anonymous access. Signed-in users can touch only their own row.
revoke all on table public.car_tracker_state from public;
revoke all on table public.car_tracker_state from anon;
grant select, insert, update, delete on table public.car_tracker_state to authenticated;

drop policy if exists "car_tracker_state_select_own" on public.car_tracker_state;
create policy "car_tracker_state_select_own"
  on public.car_tracker_state for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "car_tracker_state_insert_own" on public.car_tracker_state;
create policy "car_tracker_state_insert_own"
  on public.car_tracker_state for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "car_tracker_state_update_own" on public.car_tracker_state;
create policy "car_tracker_state_update_own"
  on public.car_tracker_state for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "car_tracker_state_delete_own" on public.car_tracker_state;
create policy "car_tracker_state_delete_own"
  on public.car_tracker_state for delete
  to authenticated
  using ((select auth.uid()) = user_id);
