-- "I'm away" dates: whole days someone can't make anything, on top of their
-- usual week. Run this after 0007_recurring_sessions.sql. Safe to run more
-- than once.

create table if not exists public.away_periods (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references public.profiles (id) on delete cascade,
  starts_on date not null,
  ends_on   date not null,
  note      text check (char_length(note) <= 100),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);

create index if not exists away_periods_user_idx on public.away_periods (user_id, ends_on);

alter table public.away_periods enable row level security;

drop policy if exists "You and your groupmates see away dates" on public.away_periods;
create policy "You and your groupmates see away dates"
  on public.away_periods for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_group_with(user_id));

drop policy if exists "You add your own away dates" on public.away_periods;
create policy "You add your own away dates"
  on public.away_periods for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "You remove your own away dates" on public.away_periods;
create policy "You remove your own away dates"
  on public.away_periods for delete to authenticated
  using (user_id = (select auth.uid()));
