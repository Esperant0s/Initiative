-- Step 3: scheduled sessions and reminders.
-- Run this after 0002. Then follow "Turn on reminders" in the README to
-- schedule the reminder job (that part needs your site's URL and secret).

-- ---------------------------------------------------------------------------
-- Scheduled sessions (the game nights themselves)
-- ---------------------------------------------------------------------------

create table public.sessions (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 120),
  starts_at        timestamptz not null,
  duration_minutes integer not null default 240 check (duration_minutes between 15 and 1440),
  poll_id          uuid references public.polls (id) on delete set null,
  created_by       uuid not null references public.profiles (id) on delete cascade,
  reminder_sent_at timestamptz,
  created_at       timestamptz not null default now()
);

create index sessions_group_idx on public.sessions (group_id, starts_at);
create index sessions_due_idx on public.sessions (starts_at) where reminder_sent_at is null;

alter table public.sessions enable row level security;

create policy "Members can see sessions"
  on public.sessions for select to authenticated
  using (public.is_group_member(group_id));

create policy "Members can schedule sessions"
  on public.sessions for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_group_member(group_id) and reminder_sent_at is null);

create policy "Creator or owner can change sessions"
  on public.sessions for update to authenticated
  using (created_by = (select auth.uid()) or public.is_group_owner(group_id))
  with check (public.is_group_member(group_id));

create policy "Creator or owner can cancel sessions"
  on public.sessions for delete to authenticated
  using (created_by = (select auth.uid()) or public.is_group_owner(group_id));

-- Moving a session to a new time means it needs a new reminder.
create or replace function public.reset_reminder_on_reschedule()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.starts_at is distinct from old.starts_at then
    new.reminder_sent_at := null;
  end if;
  return new;
end;
$$;

create trigger sessions_reset_reminder
  before update on public.sessions
  for each row execute function public.reset_reminder_on_reschedule();

-- ---------------------------------------------------------------------------
-- Group reminder settings (owner only: a Discord webhook URL is a secret,
-- anyone holding it can post to that channel)
-- ---------------------------------------------------------------------------

create table public.group_settings (
  group_id            uuid primary key references public.groups (id) on delete cascade,
  discord_webhook_url text check (
    discord_webhook_url is null
    or discord_webhook_url ~ '^https://(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)/api/webhooks/[0-9]+/[A-Za-z0-9_-]+$'
  ),
  remind_hours_before integer not null default 24 check (remind_hours_before between 1 and 168)
);

alter table public.group_settings enable row level security;

create policy "Owners can see their group settings"
  on public.group_settings for select to authenticated
  using (public.is_group_owner(group_id));

create policy "Owners can create their group settings"
  on public.group_settings for insert to authenticated
  with check (public.is_group_owner(group_id));

create policy "Owners can change their group settings"
  on public.group_settings for update to authenticated
  using (public.is_group_owner(group_id))
  with check (public.is_group_owner(group_id));

-- Members can see whether Discord reminders are on and how early, not the URL.
create or replace function public.group_reminder_info(gid uuid)
returns table (discord_enabled boolean, remind_hours_before integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.discord_webhook_url is not null, coalesce(s.remind_hours_before, 24)
  from (select gid as group_id) g
  left join public.group_settings s on s.group_id = g.group_id
  where public.is_group_member(gid);
$$;

revoke execute on function public.group_reminder_info(uuid) from public, anon;
grant execute on function public.group_reminder_info(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Per-person email preference
-- ---------------------------------------------------------------------------

alter table public.profiles add column email_reminders boolean not null default true;

-- ---------------------------------------------------------------------------
-- The reminder job. Only the server (service role) may call these.
-- ---------------------------------------------------------------------------

-- Marks every session whose reminder is due as sent, and returns what the
-- sender needs. Marking first means two overlapping runs never double-send.
create or replace function public.claim_due_reminders()
returns table (
  session_id       uuid,
  title            text,
  starts_at        timestamptz,
  duration_minutes integer,
  group_id         uuid,
  group_name       text,
  discord_webhook_url text,
  recipients       jsonb
)
language sql
volatile
security definer
set search_path = ''
as $$
  with due as (
    update public.sessions s
    set reminder_sent_at = now()
    from public.groups g
    left join public.group_settings gs on gs.group_id = g.id
    where g.id = s.group_id
      and s.reminder_sent_at is null
      and s.starts_at > now()
      and s.starts_at <= now() + make_interval(hours => coalesce(gs.remind_hours_before, 24))
    returning s.id, s.title, s.starts_at, s.duration_minutes, s.group_id, g.name, gs.discord_webhook_url
  )
  select d.id, d.title, d.starts_at, d.duration_minutes, d.group_id, d.name, d.discord_webhook_url,
    coalesce((
      select jsonb_agg(jsonb_build_object('name', p.display_name, 'email', u.email, 'timezone', p.timezone))
      from public.group_members m
      join public.profiles p on p.id = m.user_id
      join auth.users u on u.id = m.user_id
      where m.group_id = d.group_id and p.email_reminders and u.email is not null
    ), '[]'::jsonb)
  from due d;
$$;

-- If sending fails completely, let the next run try again.
create or replace function public.unclaim_reminder(sid uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.sessions set reminder_sent_at = null where id = sid;
$$;

revoke execute on function public.claim_due_reminders(), public.unclaim_reminder(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(), public.unclaim_reminder(uuid) to service_role;
