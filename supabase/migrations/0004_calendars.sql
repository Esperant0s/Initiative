-- Step 4: calendar import (busy times) and a calendar feed of sessions.
-- Run this after 0003.

-- ---------------------------------------------------------------------------
-- Imported calendars. The link is private to its owner: anyone holding a
-- Google "secret address" can read that whole calendar.
-- ---------------------------------------------------------------------------

create table public.calendar_feeds (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  url            text not null check (url ~ '^https://' and char_length(url) <= 2000),
  last_synced_at timestamptz,
  last_error     text,
  created_at     timestamptz not null default now()
);

alter table public.calendar_feeds enable row level security;

create policy "You see your own calendar link"
  on public.calendar_feeds for select to authenticated
  using (user_id = (select auth.uid()));
create policy "You add your own calendar link"
  on public.calendar_feeds for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "You change your own calendar link"
  on public.calendar_feeds for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "You remove your own calendar link"
  on public.calendar_feeds for delete to authenticated
  using (user_id = (select auth.uid()));

-- Busy blocks read from that calendar: times only, never titles.
create table public.calendar_busy (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at   timestamptz not null check (ends_at > starts_at),
  primary key (user_id, starts_at)
);

alter table public.calendar_busy enable row level security;

create policy "You and your groupmates see busy times"
  on public.calendar_busy for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_group_with(user_id));
create policy "You add your own busy times"
  on public.calendar_busy for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "You remove your own busy times"
  on public.calendar_busy for delete to authenticated
  using (user_id = (select auth.uid()));

-- Replaces someone's busy blocks and records the sync result in one go.
-- security invoker: a signed-in user can only touch their own rows (the
-- policies above), and the server's service role may sync anyone.
create or replace function public.replace_calendar_busy(uid uuid, blocks jsonb, sync_error text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if sync_error is null then
    delete from public.calendar_busy where user_id = uid;
    insert into public.calendar_busy (user_id, starts_at, ends_at)
    select uid, (b ->> 0)::timestamptz, (b ->> 1)::timestamptz
    from jsonb_array_elements(blocks) as b
    on conflict (user_id, starts_at) do update set ends_at = greatest(public.calendar_busy.ends_at, excluded.ends_at);
  end if;
  update public.calendar_feeds
  set last_synced_at = now(), last_error = sync_error
  where user_id = uid;
end;
$$;

revoke execute on function public.replace_calendar_busy(uuid, jsonb, text) from public, anon;
grant execute on function public.replace_calendar_busy(uuid, jsonb, text) to authenticated, service_role;

-- For the background job: calendars not synced in the last 6 hours.
create or replace function public.calendar_feeds_due(max_feeds integer default 3)
returns table (user_id uuid, url text, timezone text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.user_id, f.url, p.timezone
  from public.calendar_feeds f
  join public.profiles p on p.id = f.user_id
  where f.last_synced_at is null or f.last_synced_at < now() - interval '6 hours'
  order by f.last_synced_at nulls first
  limit max_feeds;
$$;

revoke execute on function public.calendar_feeds_due(integer) from public, anon, authenticated;
grant execute on function public.calendar_feeds_due(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Calendar feed of your sessions (subscribe to it in Google/Apple/Outlook).
-- The token in the link is the only key, so it lives in an owner-only table.
-- ---------------------------------------------------------------------------

create table public.user_secrets (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  calendar_token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);

alter table public.user_secrets enable row level security;

create policy "You see your own secrets"
  on public.user_secrets for select to authenticated
  using (user_id = (select auth.uid()));

-- Returns your feed token, creating it (or a fresh one, if reset) as needed.
create or replace function public.calendar_token(reset boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tok text;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if reset then delete from public.user_secrets where user_id = uid; end if;
  insert into public.user_secrets (user_id) values (uid) on conflict (user_id) do nothing;
  select calendar_token into tok from public.user_secrets where user_id = uid;
  return tok;
end;
$$;

revoke execute on function public.calendar_token(boolean) from public, anon;
grant execute on function public.calendar_token(boolean) to authenticated;

-- What the feed shows: sessions in all of the token owner's groups, from 30
-- days ago onward.
create or replace function public.sessions_for_calendar_token(tok text)
returns table (id uuid, title text, starts_at timestamptz, duration_minutes integer, group_id uuid, group_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.title, s.starts_at, s.duration_minutes, g.id, g.name
  from public.user_secrets u
  join public.group_members m on m.user_id = u.user_id
  join public.groups g on g.id = m.group_id
  join public.sessions s on s.group_id = g.id
  where u.calendar_token = tok
    and s.starts_at > now() - interval '30 days'
  order by s.starts_at;
$$;

revoke execute on function public.sessions_for_calendar_token(text) from public, anon, authenticated;
grant execute on function public.sessions_for_calendar_token(text) to service_role;
