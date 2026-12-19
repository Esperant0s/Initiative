-- Discord posts for new polls and sessions, and poll deadlines that nudge
-- people who haven't voted. Run this after 0008_away_dates.sql. Safe to run
-- more than once.

-- Owners can turn off the "new poll / new session" posts and keep reminders.
alter table public.group_settings add column if not exists announce boolean not null default true;

-- When a poll closes by itself, and whether the "last call" nudge went out.
alter table public.polls add column if not exists closes_at timestamptz;
alter table public.polls add column if not exists nudge_sent_at timestamptz;

-- Reopening a poll clears its deadline, so it doesn't close again straight away.
create or replace function public.clear_deadline_on_reopen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.closed and not new.closed and new.closes_at is not null and new.closes_at <= now() then
    new.closes_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists polls_clear_deadline on public.polls;
create trigger polls_clear_deadline
  before update on public.polls
  for each row execute function public.clear_deadline_on_reopen();

-- ---------------------------------------------------------------------------
-- For the reminder job (service role only)
-- ---------------------------------------------------------------------------

-- Open polls that close within a day: mark the nudge as sent and return who
-- still hasn't voted. Polls younger than an hour are left alone, so a poll
-- created with a short deadline doesn't nudge people straight away.
create or replace function public.claim_poll_nudges()
returns table (
  poll_id     uuid,
  title       text,
  closes_at   timestamptz,
  group_id    uuid,
  group_name  text,
  discord_webhook_url text,
  waiting_on  jsonb,
  recipients  jsonb
)
language sql
volatile
security definer
set search_path = ''
as $$
  with due as (
    update public.polls p
    set nudge_sent_at = now()
    from public.groups g
    where g.id = p.group_id
      and not p.closed
      and p.nudge_sent_at is null
      and p.closes_at is not null
      and p.closes_at > now()
      and p.closes_at <= now() + interval '24 hours'
      and p.created_at < now() - interval '1 hour'
    returning p.id, p.title, p.closes_at, p.group_id, g.name
  ),
  missing as (
    select d.id as poll_id, m.user_id, m.joined_at
    from due d
    join public.group_members m on m.group_id = d.group_id
    where not exists (
      select 1 from public.poll_votes v
      join public.poll_options o on o.id = v.option_id
      where o.poll_id = d.id and v.user_id = m.user_id
    )
  )
  select d.id, d.title, d.closes_at, d.group_id, d.name,
    (select gs.discord_webhook_url from public.group_settings gs where gs.group_id = d.group_id and gs.announce),
    coalesce((
      select jsonb_agg(p.display_name order by x.joined_at)
      from missing x join public.profiles p on p.id = x.user_id
      where x.poll_id = d.id
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('name', p.display_name, 'email', u.email, 'timezone', p.timezone))
      from missing x
      join public.profiles p on p.id = x.user_id
      join auth.users u on u.id = x.user_id
      where x.poll_id = d.id and p.email_reminders and u.email is not null
    ), '[]'::jsonb)
  from due d;
$$;

-- Polls whose deadline has passed: close them and return the results.
create or replace function public.close_due_polls()
returns table (
  poll_id     uuid,
  title       text,
  group_id    uuid,
  group_name  text,
  discord_webhook_url text,
  options     jsonb
)
language sql
volatile
security definer
set search_path = ''
as $$
  with due as (
    update public.polls p
    set closed = true
    from public.groups g
    where g.id = p.group_id
      and not p.closed
      and p.closes_at is not null
      and p.closes_at <= now()
    returning p.id, p.title, p.group_id, g.name
  )
  select d.id, d.title, d.group_id, d.name,
    (select gs.discord_webhook_url from public.group_settings gs where gs.group_id = d.group_id and gs.announce),
    coalesce((
      select jsonb_agg(jsonb_build_object('starts_at', t.starts_at, 'duration_minutes', t.duration_minutes, 'yes', t.yes, 'maybe', t.maybe)
        order by t.yes desc, t.maybe desc, t.starts_at)
      from (
        select o.starts_at, o.duration_minutes,
          count(*) filter (where v.answer = 'yes') as yes,
          count(*) filter (where v.answer = 'maybe') as maybe
        from public.poll_options o
        left join public.poll_votes v on v.option_id = o.id
        where o.poll_id = d.id
        group by o.id, o.starts_at, o.duration_minutes
      ) t
    ), '[]'::jsonb)
  from due d;
$$;

revoke execute on function public.claim_poll_nudges(), public.close_due_polls() from public, anon, authenticated;
grant execute on function public.claim_poll_nudges(), public.close_due_polls() to service_role;
