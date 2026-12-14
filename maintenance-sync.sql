-- Run this once for the car and house trackers.
-- In Supabase: SQL Editor → New query → paste → Run.
-- Safe to run again: it keeps the table and the rows.

create table if not exists public.tracker_state (
  user_id    uuid   not null references auth.users (id) on delete cascade,
  app        text   not null check (app in ('car', 'house')),
  data       jsonb  not null,
  updated_at bigint not null default 0,
  primary key (user_id, app)
);

-- Signed-in accounts may read and write through the API.
-- No other role gets access; the rule below then keeps each account to its
-- own rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.tracker_state to authenticated;

alter table public.tracker_state enable row level security;

drop policy if exists "own tracker rows" on public.tracker_state;

create policy "own tracker rows" on public.tracker_state
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
