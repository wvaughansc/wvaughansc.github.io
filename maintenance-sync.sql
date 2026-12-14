-- Run this once for the car and house trackers.
-- In Supabase: SQL Editor → New query → paste → Run.

create table if not exists public.tracker_state (
  user_id    uuid   not null references auth.users (id) on delete cascade,
  app        text   not null check (app in ('car', 'house')),
  data       jsonb  not null,
  updated_at bigint not null default 0,
  primary key (user_id, app)
);

alter table public.tracker_state enable row level security;

drop policy if exists "own tracker rows" on public.tracker_state;

create policy "own tracker rows" on public.tracker_state
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
