-- RSVPs (going / maybe / can't make it) and a short note on each session.
-- Run this after 0005_group_order.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Session notes ("bring your character sheet", a recap, ...)
-- ---------------------------------------------------------------------------

alter table public.sessions add column if not exists notes text;
alter table public.sessions drop constraint if exists sessions_notes_length;
alter table public.sessions add constraint sessions_notes_length check (char_length(notes) <= 2000);

-- ---------------------------------------------------------------------------
-- RSVPs: one answer per person per session
-- ---------------------------------------------------------------------------

create table if not exists public.session_rsvps (
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  answer     text not null check (answer in ('yes', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

create index if not exists session_rsvps_user_idx on public.session_rsvps (user_id);

alter table public.session_rsvps enable row level security;

-- True when the caller belongs to the group the session is in.
create or replace function public.is_session_member(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s
    join public.group_members m on m.group_id = s.group_id
    where s.id = sid and m.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.is_session_member(uuid) from public, anon;
grant execute on function public.is_session_member(uuid) to authenticated;

drop policy if exists "Members can see RSVPs" on public.session_rsvps;
create policy "Members can see RSVPs"
  on public.session_rsvps for select to authenticated
  using (public.is_session_member(session_id));

drop policy if exists "Members can answer for themselves" on public.session_rsvps;
create policy "Members can answer for themselves"
  on public.session_rsvps for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_session_member(session_id));

drop policy if exists "Members can change their answer" on public.session_rsvps;
create policy "Members can change their answer"
  on public.session_rsvps for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_session_member(session_id));

drop policy if exists "Members can take back their answer" on public.session_rsvps;
create policy "Members can take back their answer"
  on public.session_rsvps for delete to authenticated
  using (user_id = (select auth.uid()));

-- Someone who leaves a group no longer has a say in its sessions.
create or replace function public.clear_rsvps_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.session_rsvps r
  using public.sessions s
  where r.session_id = s.id and s.group_id = old.group_id and r.user_id = old.user_id;
  return old;
end;
$$;

drop trigger if exists group_members_clear_rsvps on public.group_members;
create trigger group_members_clear_rsvps
  after delete on public.group_members
  for each row execute function public.clear_rsvps_on_leave();

-- A session moved to a new time needs fresh answers.
create or replace function public.clear_rsvps_on_reschedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.starts_at is distinct from old.starts_at then
    delete from public.session_rsvps where session_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists sessions_clear_rsvps on public.sessions;
create trigger sessions_clear_rsvps
  after update on public.sessions
  for each row execute function public.clear_rsvps_on_reschedule();

-- ---------------------------------------------------------------------------
-- The reminder job now also sends notes and who's coming. People who said
-- they can't make it get no reminder email; everyone else's says what they
-- answered, so anyone who hasn't answered gets a nudge.
-- ---------------------------------------------------------------------------

drop function if exists public.claim_due_reminders();
create function public.claim_due_reminders()
returns table (
  session_id          uuid,
  title               text,
  notes               text,
  starts_at           timestamptz,
  duration_minutes    integer,
  group_id            uuid,
  group_name          text,
  discord_webhook_url text,
  recipients          jsonb,
  attendance          jsonb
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
    returning s.id, s.title, s.notes, s.starts_at, s.duration_minutes, s.group_id, g.name, gs.discord_webhook_url
  )
  select d.id, d.title, d.notes, d.starts_at, d.duration_minutes, d.group_id, d.name, d.discord_webhook_url,
    coalesce((
      select jsonb_agg(jsonb_build_object('name', p.display_name, 'email', u.email, 'timezone', p.timezone, 'rsvp', r.answer))
      from public.group_members m
      join public.profiles p on p.id = m.user_id
      join auth.users u on u.id = m.user_id
      left join public.session_rsvps r on r.session_id = d.id and r.user_id = m.user_id
      where m.group_id = d.group_id and p.email_reminders and u.email is not null
        and r.answer is distinct from 'no'
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('name', p.display_name, 'rsvp', r.answer) order by m.joined_at)
      from public.group_members m
      join public.profiles p on p.id = m.user_id
      left join public.session_rsvps r on r.session_id = d.id and r.user_id = m.user_id
      where m.group_id = d.group_id
    ), '[]'::jsonb)
  from due d;
$$;

revoke execute on function public.claim_due_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_reminders() to service_role;

-- The calendar feed now carries the session's note too.
drop function if exists public.sessions_for_calendar_token(text);
create function public.sessions_for_calendar_token(tok text)
returns table (id uuid, title text, notes text, starts_at timestamptz, duration_minutes integer, group_id uuid, group_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.title, s.notes, s.starts_at, s.duration_minutes, g.id, g.name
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
