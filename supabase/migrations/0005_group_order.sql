-- Lets each person put their groups in their own order on the dashboard.
-- Run this after 0004_calendars.sql. Safe to run more than once.

-- Where the group sits in this member's list. Empty until they reorder; new
-- groups (empty) go after the ones they've placed.
alter table public.group_members add column if not exists position integer;

-- Saves the caller's order: group_ids is their full list, top first. Only the
-- caller's own memberships change, so nobody can reorder someone else's list.
create or replace function public.set_group_order(group_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.group_members m
  set position = o.ord
  from unnest(group_ids) with ordinality as o (gid, ord)
  where m.group_id = o.gid and m.user_id = (select auth.uid());
$$;

revoke execute on function public.set_group_order(uuid[]) from public, anon;
grant execute on function public.set_group_order(uuid[]) to authenticated;
