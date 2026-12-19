-- Recurring sessions ("every other Saturday at 7").
-- Run this after 0006_rsvps_notes.sql. Safe to run more than once.
--
-- A series remembers the wall-clock time in the organiser's time zone, so
-- daylight-saving changes don't shift it. The app creates the actual sessions
-- a few weeks ahead (on creation, then from the reminder job), so each one
-- gets its own RSVPs, reminder and edits. Cancelling one skips that week; it
-- is never recreated because the series only ever adds dates after the last
-- one it made.

create table if not exists public.session_series (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 120),
  notes            text check (char_length(notes) <= 2000),
  timezone         text not null,
  first_date       date not null,
  start_minutes    integer not null check (start_minutes between 0 and 1439),
  duration_minutes integer not null default 240 check (duration_minutes between 15 and 1440),
  interval_weeks   integer not null default 1 check (interval_weeks between 1 and 4),
  until_date       date,
  generated_until  date,
  created_by       uuid not null references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now()
);

create index if not exists session_series_group_idx on public.session_series (group_id);

alter table public.session_series enable row level security;

drop policy if exists "Members can see series" on public.session_series;
create policy "Members can see series"
  on public.session_series for select to authenticated
  using (public.is_group_member(group_id));

drop policy if exists "Members can start a series" on public.session_series;
create policy "Members can start a series"
  on public.session_series for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_group_member(group_id));

drop policy if exists "Creator or owner can change a series" on public.session_series;
create policy "Creator or owner can change a series"
  on public.session_series for update to authenticated
  using (created_by = (select auth.uid()) or public.is_group_owner(group_id))
  with check (public.is_group_member(group_id));

drop policy if exists "Creator or owner can stop a series" on public.session_series;
create policy "Creator or owner can stop a series"
  on public.session_series for delete to authenticated
  using (created_by = (select auth.uid()) or public.is_group_owner(group_id));

-- Which series a session came from, and the date it stands for.
alter table public.sessions add column if not exists series_id uuid references public.session_series (id) on delete set null;
alter table public.sessions add column if not exists series_date date;
create unique index if not exists sessions_series_date_idx on public.sessions (series_id, series_date);
