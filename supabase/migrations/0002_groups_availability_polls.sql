-- Step 2: groups, invite links, weekly availability and date polls.
-- Run this after 0001_profiles.sql.
-- Every instant is stored in UTC (timestamptz). Weekly availability is stored
-- in each person's own time zone (from their profile), because "Tuesdays 7pm"
-- means 7pm local time all year, through daylight saving changes.

-- ---------------------------------------------------------------------------
-- Groups and members
-- ---------------------------------------------------------------------------

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  -- The secret part of the shareable link: /join/<invite_code>
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at  timestamptz not null default now()
);

create table public.group_members (
  group_id  uuid not null references public.groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

-- True when the signed-in user belongs to the group. security definer so the
-- policies below can call it without recursing into group_members' own policy.
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = (select auth.uid())
  );
$$;

create or replace function public.is_group_owner(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups
    where id = gid and owner_id = (select auth.uid())
  );
$$;

-- True when the signed-in user shares at least one group with the given user.
create or replace function public.shares_group_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other
  );
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

create policy "Members can see their groups"
  on public.groups for select to authenticated
  using (public.is_group_member(id));

create policy "Owners can rename their groups"
  on public.groups for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners can delete their groups"
  on public.groups for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "Members can see who else is in their groups"
  on public.group_members for select to authenticated
  using (public.is_group_member(group_id));

create policy "Members can leave, owners can remove members"
  on public.group_members for delete to authenticated
  using (
    (user_id = (select auth.uid()) and role <> 'owner')
    or (public.is_group_owner(group_id) and user_id <> (select auth.uid()))
  );

-- Inserts go through create_group() and join_group() below, never directly.

-- Narrow step 1's profile rule: see yourself and people you share a group with.
drop policy "Profiles are readable by signed-in users" on public.profiles;
create policy "Profiles are readable by you and your groupmates"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_group_with(id));

create or replace function public.create_group(group_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  gid uuid;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  insert into public.groups (name, owner_id) values (trim(group_name), uid) returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, uid, 'owner');
  return gid;
end;
$$;

-- What someone holding an invite link may see before joining: just the name.
create or replace function public.group_for_invite(code text)
returns table (id uuid, name text, member_count bigint, already_member boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name,
         (select count(*) from public.group_members m where m.group_id = g.id),
         exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()))
  from public.groups g
  where g.invite_code = code;
$$;

create or replace function public.join_group(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  gid uuid;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select id into gid from public.groups where invite_code = code;
  if gid is null then raise exception 'Invite link not found'; end if;
  insert into public.group_members (group_id, user_id) values (gid, uid)
  on conflict do nothing;
  return gid;
end;
$$;

-- Owner can invalidate the old link and get a new one.
create or replace function public.reset_invite_code(gid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_group_owner(gid) then raise exception 'Only the owner can reset the link'; end if;
  update public.groups set invite_code = new_code where id = gid;
  return new_code;
end;
$$;

revoke execute on function public.create_group(text), public.group_for_invite(text),
  public.join_group(text), public.reset_invite_code(uuid) from public, anon;
grant execute on function public.create_group(text), public.group_for_invite(text),
  public.join_group(text), public.reset_invite_code(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Weekly availability (one row per free 30-minute slot, in the user's zone)
-- ---------------------------------------------------------------------------

create table public.weekly_availability (
  user_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = Monday
  slot    smallint not null check (slot between 0 and 47),    -- 0 = 00:00, 47 = 23:30
  primary key (user_id, weekday, slot)
);

alter table public.weekly_availability enable row level security;

create policy "You and your groupmates can see availability"
  on public.weekly_availability for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_group_with(user_id));

create policy "You manage your own availability"
  on public.weekly_availability for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "You can remove your own availability"
  on public.weekly_availability for delete to authenticated
  using (user_id = (select auth.uid()));

-- Replace all of the caller's slots in one transaction.
create or replace function public.set_weekly_availability(slots jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  delete from public.weekly_availability where user_id = uid;
  insert into public.weekly_availability (user_id, weekday, slot)
  select distinct uid, (s ->> 0)::smallint, (s ->> 1)::smallint
  from jsonb_array_elements(slots) as s;
end;
$$;

revoke execute on function public.set_weekly_availability(jsonb) from public, anon;
grant execute on function public.set_weekly_availability(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Date polls
-- ---------------------------------------------------------------------------

create table public.polls (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  created_by uuid not null references public.profiles (id) on delete cascade,
  closed     boolean not null default false,
  created_at timestamptz not null default now()
);

create index polls_group_idx on public.polls (group_id, created_at desc);

create table public.poll_options (
  id               uuid primary key default gen_random_uuid(),
  poll_id          uuid not null references public.polls (id) on delete cascade,
  starts_at        timestamptz not null,
  duration_minutes integer not null default 240 check (duration_minutes between 15 and 1440)
);

create index poll_options_poll_idx on public.poll_options (poll_id, starts_at);

create table public.poll_votes (
  option_id uuid not null references public.poll_options (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  answer    text not null check (answer in ('yes', 'maybe', 'no')),
  primary key (option_id, user_id)
);

create or replace function public.poll_group(pid uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select group_id from public.polls where id = pid;
$$;

create or replace function public.option_poll_is_open_for_member(oid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.poll_options o
    join public.polls p on p.id = o.poll_id
    where o.id = oid and not p.closed and public.is_group_member(p.group_id)
  );
$$;

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

create policy "Members can see polls"
  on public.polls for select to authenticated
  using (public.is_group_member(group_id));

create policy "Members can create polls"
  on public.polls for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_group_member(group_id));

create policy "Poll creator or group owner can close"
  on public.polls for update to authenticated
  using (created_by = (select auth.uid()) or public.is_group_owner(group_id))
  with check (public.is_group_member(group_id));

create policy "Poll creator or group owner can delete"
  on public.polls for delete to authenticated
  using (created_by = (select auth.uid()) or public.is_group_owner(group_id));

create policy "Members can see poll options"
  on public.poll_options for select to authenticated
  using (public.is_group_member(public.poll_group(poll_id)));

create policy "Poll creator adds options"
  on public.poll_options for insert to authenticated
  with check (exists (
    select 1 from public.polls p where p.id = poll_id and p.created_by = (select auth.uid())
  ));

create policy "Members can see votes"
  on public.poll_votes for select to authenticated
  using (exists (
    select 1 from public.poll_options o
    where o.id = option_id and public.is_group_member(public.poll_group(o.poll_id))
  ));

create policy "Members vote for themselves on open polls"
  on public.poll_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.option_poll_is_open_for_member(option_id));

create policy "Members change their own votes on open polls"
  on public.poll_votes for update to authenticated
  using (user_id = (select auth.uid()) and public.option_poll_is_open_for_member(option_id))
  with check (user_id = (select auth.uid()));

create policy "Members remove their own votes on open polls"
  on public.poll_votes for delete to authenticated
  using (user_id = (select auth.uid()) and public.option_poll_is_open_for_member(option_id));
