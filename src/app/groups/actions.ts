"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BRAND, logoUrl } from "@/lib/brand";
import { requireUser } from "@/lib/session";
import { announce, newPollMessage, newSessionMessage, siteUrl } from "@/lib/announce";
import { isDiscordWebhook, postToDiscord } from "@/lib/reminders";
import { type Series, extendSeries, formatDate, planSeriesEdit, repeatLabel } from "@/lib/series";
import { parseLocalDateTime, zonedToUtc } from "@/lib/tz";

const enc = encodeURIComponent;

export async function createGroup(formData: FormData) {
  const { supabase } = await requireUser("/dashboard");
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!name) redirect("/dashboard?error=" + enc("Give the group a name."));

  const { data, error } = await supabase.rpc("create_group", { group_name: name });
  if (error) redirect("/dashboard?error=" + enc(error.message));
  redirect(`/groups/${data}`);
}

export async function joinGroup(formData: FormData) {
  const code = String(formData.get("code") ?? "");
  const { supabase } = await requireUser(`/join/${code}`);
  const { data, error } = await supabase.rpc("join_group", { code });
  if (error) redirect(`/join/${enc(code)}?error=${enc(error.message)}`);
  redirect(`/groups/${data}`);
}

export async function resetInvite(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const { supabase } = await requireUser(`/groups/${groupId}`);
  const { error } = await supabase.rpc("reset_invite_code", { gid: groupId });
  if (error) redirect(`/groups/${groupId}?error=${enc(error.message)}`);
  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}?message=${enc("New invite link made. The old one no longer works.")}`);
}

export async function leaveGroup(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = backTo(formData, groupId);
  const { supabase, userId } = await requireUser(back);
  const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId);
  if (error) redirect(withParam(back, "error", error.message));
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function removeMember(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const memberId = String(formData.get("user_id") ?? "");
  const { supabase } = await requireUser(`/groups/${groupId}`);
  const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", memberId);
  if (error) redirect(`/groups/${groupId}?error=${enc(error.message)}`);
  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

/** Where a manage action came from: the dashboard list or the group page. */
function backTo(formData: FormData, groupId: string) {
  return formData.get("from") === "dashboard" ? "/dashboard" : `/groups/${groupId}`;
}

function withParam(path: string, key: string, value: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${enc(value)}`;
}

export async function deleteGroup(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = backTo(formData, groupId);
  const { supabase } = await requireUser(back);
  // RLS silently skips rows you can't delete, so ask for the row back to tell.
  const { data, error } = await supabase.from("groups").delete().eq("id", groupId).select("name");
  if (error) redirect(withParam(back, "error", error.message));
  if (!data?.length) redirect(withParam(back, "error", "Only the group's owner can delete it."));
  revalidatePath("/dashboard");
  redirect(withParam("/dashboard", "message", `Deleted "${data[0].name}".`));
}

export async function renameGroup(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = backTo(formData, groupId);
  const { supabase } = await requireUser(back);
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!name) redirect(withParam(back, "error", "Give the group a name."));
  const { data, error } = await supabase.from("groups").update({ name }).eq("id", groupId).select("id");
  if (error) redirect(withParam(back, "error", error.message));
  if (!data?.length) redirect(withParam(back, "error", "Only the group's owner can rename it."));
  revalidatePath("/dashboard");
  revalidatePath(`/groups/${groupId}`);
  redirect(withParam(back, "message", "Group renamed."));
}

/**
 * Saves the signed-in person's own order of their groups (top first). Called
 * from the dashboard's list, so it returns an error instead of redirecting.
 */
export async function setGroupOrder(groupIds: string[]): Promise<{ error?: string }> {
  const { supabase } = await requireUser("/dashboard");
  const ids = groupIds.filter((id) => typeof id === "string").slice(0, 500);
  const { error } = await supabase.rpc("set_group_order", { group_ids: ids });
  if (error) {
    // PGRST202: the function doesn't exist yet, so migration 0005 hasn't been run.
    return {
      error: error.code === "PGRST202"
        ? "Couldn't save the new order: the database needs update 0005_group_order.sql."
        : `Couldn't save the new order: ${error.message}`,
    };
  }
  revalidatePath("/dashboard");
  return {};
}

/**
 * Creates a poll. The proposed times are typed in the creator's own time zone
 * and stored as UTC instants.
 */
export async function createPoll(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase, userId, timezone, displayName } = await requireUser(back);

  const title = String(formData.get("title") ?? "").trim().slice(0, 120);
  const hours = Number(formData.get("duration_hours") ?? 4);
  const duration = Math.round(Math.min(Math.max(hours, 0.25), 24) * 60);
  const starts = formData
    .getAll("starts_at")
    .map((v) => parseLocalDateTime(String(v)))
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .map((v) => zonedToUtc(v.date, v.minutes, timezone).toISOString());
  const unique = [...new Set(starts)].sort();

  if (!title) redirect(`${back}?error=${enc("Give the poll a title.")}#polls`);
  if (unique.length === 0) redirect(`${back}?error=${enc("Add at least one date and time.")}#polls`);

  const closesParsed = parseLocalDateTime(String(formData.get("closes_at") ?? ""));
  const closesAt = closesParsed ? zonedToUtc(closesParsed.date, closesParsed.minutes, timezone).toISOString() : null;
  if (closesAt && Date.parse(closesAt) <= Date.now()) redirect(`${back}?error=${enc("The voting deadline has already passed.")}#polls`);

  const { data: poll, error } = await supabase
    .from("polls")
    .insert({ group_id: groupId, title, created_by: userId, closes_at: closesAt })
    .select("id")
    .single();
  if (error || !poll) redirect(`${back}?error=${enc(error?.message ?? "Could not create the poll.")}`);

  const { error: optError } = await supabase
    .from("poll_options")
    .insert(unique.map((s) => ({ poll_id: poll.id, starts_at: s, duration_minutes: duration })));
  if (optError) {
    await supabase.from("polls").delete().eq("id", poll.id);
    redirect(`${back}?error=${enc(optError.message)}`);
  }

  await announce(
    groupId,
    newPollMessage({ id: poll.id, title, group_id: groupId, options: unique.length, closes_at: closesAt, by: displayName }, siteUrl()),
  );
  redirect(`${back}/polls/${poll.id}`);
}

const ANSWERS = new Set(["yes", "maybe", "no"]);

export async function saveVotes(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const pollId = String(formData.get("poll_id") ?? "");
  const back = `/groups/${groupId}/polls/${pollId}`;
  const { supabase, userId } = await requireUser(back);

  const votes: { option_id: string; user_id: string; answer: string }[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("vote:")) continue;
    const answer = String(value);
    if (ANSWERS.has(answer)) votes.push({ option_id: key.slice(5), user_id: userId, answer });
  }

  if (votes.length) {
    const { error } = await supabase.from("poll_votes").upsert(votes, { onConflict: "option_id,user_id" });
    if (error) redirect(`${back}?error=${enc(error.message)}`);
  }
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

export async function setPollClosed(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const pollId = String(formData.get("poll_id") ?? "");
  const closed = formData.get("closed") === "true";
  const back = `/groups/${groupId}/polls/${pollId}`;
  const { supabase } = await requireUser(back);
  const { error } = await supabase.from("polls").update({ closed }).eq("id", pollId);
  if (error) redirect(`${back}?error=${enc(error.message)}`);
  revalidatePath(back);
  redirect(back);
}

export async function deletePoll(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const pollId = String(formData.get("poll_id") ?? "");
  const { supabase } = await requireUser(`/groups/${groupId}`);
  const { error } = await supabase.from("polls").delete().eq("id", pollId);
  if (error) redirect(`/groups/${groupId}/polls/${pollId}?error=${enc(error.message)}`);
  redirect(`/groups/${groupId}#polls`);
}

// ---------------------------------------------------------------------------
// Sessions and reminders (step 3)
// ---------------------------------------------------------------------------

export async function scheduleSession(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase, userId, timezone, displayName } = await requireUser(back);

  const title = String(formData.get("title") ?? "").trim().slice(0, 120);
  const parsed = parseLocalDateTime(String(formData.get("starts_at") ?? ""));
  const hours = Number(formData.get("duration_hours") ?? 4);
  const duration = Math.round(Math.min(Math.max(hours, 0.25), 24) * 60);
  if (!title || !parsed) redirect(`${back}?error=${enc("Give the session a title and a start time.")}#sessions`);

  const repeatWeeks = Math.trunc(Number(formData.get("repeat_weeks") ?? 0));
  if (repeatWeeks >= 1 && repeatWeeks <= 4) {
    const untilRaw = String(formData.get("until_date") ?? "");
    const until = /^\d{4}-\d{2}-\d{2}$/.test(untilRaw) ? untilRaw : null;
    if (until && until < formatDate(parsed.date)) redirect(`${back}?error=${enc("The repeat-until date is before the first session.")}#sessions`);
    const { data: series, error } = await supabase
      .from("session_series")
      .insert({
        group_id: groupId,
        title,
        notes: notesFrom(formData),
        timezone,
        first_date: formatDate(parsed.date),
        start_minutes: parsed.minutes,
        duration_minutes: duration,
        interval_weeks: repeatWeeks,
        until_date: until,
        created_by: userId,
      })
      .select()
      .single();
    if (error) redirect(`${back}?error=${enc(error.message)}#sessions`);
    const problem = await extendSeries(supabase, series as Series);
    if (problem) redirect(`${back}?error=${enc(problem)}#sessions`);
    const { data: first } = await supabase
      .from("sessions")
      .select("starts_at")
      .eq("series_id", series.id)
      .order("starts_at")
      .limit(1)
      .maybeSingle();
    if (first) {
      await announce(
        groupId,
        newSessionMessage(
          { title, group_id: groupId, starts_at: first.starts_at, notes: notesFrom(formData), repeat: `${repeatLabel(repeatWeeks)}${until ? ` until ${until}` : ""}`, by: displayName },
          siteUrl(),
        ),
      );
    }
    revalidatePath(back);
    redirect(`${back}?message=${enc(`${repeatLabel(repeatWeeks)}: the next few sessions are on the list. More get added as time goes on.`)}#sessions`);
  }

  const startsAt = zonedToUtc(parsed.date, parsed.minutes, timezone).toISOString();
  const { error } = await supabase
    .from("sessions")
    .insert({ group_id: groupId, title, notes: notesFrom(formData), starts_at: startsAt, duration_minutes: duration, created_by: userId });
  if (error) redirect(`${back}?error=${enc(error.message)}#sessions`);
  await announce(groupId, newSessionMessage({ title, group_id: groupId, starts_at: startsAt, notes: notesFrom(formData), by: displayName }, siteUrl()));
  revalidatePath(back);
  redirect(`${back}?message=${enc("Session scheduled.")}#sessions`);
}

/** Turns a poll option into a scheduled session and closes the poll. */
export async function scheduleFromPoll(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const pollId = String(formData.get("poll_id") ?? "");
  const optionId = String(formData.get("option_id") ?? "");
  const back = `/groups/${groupId}/polls/${pollId}`;
  const { supabase, userId, displayName } = await requireUser(back);

  const { data: option } = await supabase
    .from("poll_options")
    .select("starts_at, duration_minutes, polls (title)")
    .eq("id", optionId)
    .eq("poll_id", pollId)
    .maybeSingle();
  if (!option) redirect(`${back}?error=${enc("That option no longer exists.")}`);
  const title = (option.polls as unknown as { title: string } | null)?.title ?? "Session";

  const { error } = await supabase.from("sessions").insert({
    group_id: groupId,
    title,
    starts_at: option.starts_at,
    duration_minutes: option.duration_minutes,
    poll_id: pollId,
    created_by: userId,
  });
  if (error) redirect(`${back}?error=${enc(error.message)}`);
  await supabase.from("polls").update({ closed: true }).eq("id", pollId);
  await announce(groupId, newSessionMessage({ title, group_id: groupId, starts_at: option.starts_at, by: displayName }, siteUrl()));
  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}?message=${enc(`"${title}" is scheduled. The poll is now closed.`)}#sessions`);
}

/** Changes a session's title, time or length. A new time gets a fresh reminder (database trigger). */
export async function updateSession(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const sessionId = String(formData.get("session_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase, timezone } = await requireUser(back);

  const title = String(formData.get("title") ?? "").trim().slice(0, 120);
  const parsed = parseLocalDateTime(String(formData.get("starts_at") ?? ""));
  const hours = Number(formData.get("duration_hours") ?? 4);
  const duration = Math.round(Math.min(Math.max(Number.isFinite(hours) ? hours : 4, 0.25), 24) * 60);
  if (!title || !parsed) redirect(`${back}?error=${enc("Give the session a title and a start time.")}#sessions`);

  const startsAt = zonedToUtc(parsed.date, parsed.minutes, timezone).toISOString();
  if (formData.get("scope") === "series") {
    await updateSeriesFrom(supabase, { groupId, sessionId, title, notes: notesFrom(formData), duration, newStart: new Date(startsAt) });
  }
  const { data, error } = await supabase
    .from("sessions")
    .update({ title, notes: notesFrom(formData), starts_at: startsAt, duration_minutes: duration })
    .eq("id", sessionId)
    .eq("group_id", groupId)
    .select("id");
  if (error) redirect(`${back}?error=${enc(error.message)}#sessions`);
  if (!data?.length) redirect(`${back}?error=${enc("Only the person who scheduled it or the group owner can edit it.")}#sessions`);
  revalidatePath(back);
  redirect(`${back}?message=${enc("Session updated.")}#sessions`);
}

/**
 * "This and every later one": changes the series itself (so sessions it makes
 * later match) and each of its sessions from this one on. Always redirects.
 */
async function updateSeriesFrom(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  edit: { groupId: string; sessionId: string; title: string; notes: string | null; duration: number; newStart: Date },
): Promise<never> {
  const back = `/groups/${edit.groupId}`;
  const fail = (msg: string): never => redirect(`${back}?error=${enc(msg)}#sessions`);

  const { data: current } = await supabase
    .from("sessions")
    .select("series_id, series_date, starts_at")
    .eq("id", edit.sessionId)
    .eq("group_id", edit.groupId)
    .maybeSingle();
  if (!current?.series_id || !current.series_date) return fail("That session isn't part of a repeating series any more.");
  const { data: series } = await supabase.from("session_series").select("*").eq("id", current.series_id).maybeSingle();
  if (!series) return fail("That repeating series no longer exists.");
  if (edit.newStart.getTime() <= Date.now()) return fail("Pick a start time that's still to come.");

  const { data: later, error: listError } = await supabase
    .from("sessions")
    .select("id, series_date")
    .eq("series_id", series.id)
    .gte("starts_at", current.starts_at)
    .order("starts_at");
  if (listError) return fail(listError.message);

  const plan = planSeriesEdit(series as Series, { series_date: current.series_date }, edit.newStart, (later ?? []).filter((x) => x.series_date));
  if ("error" in plan) return fail(plan.error);

  // The series first: the database only lets its creator or the group owner change it.
  const { data: changed, error: seriesError } = await supabase
    .from("session_series")
    .update({ title: edit.title, notes: edit.notes, duration_minutes: edit.duration, start_minutes: plan.startMinutes, ...plan.dates })
    .eq("id", series.id)
    .select("id");
  if (seriesError) return fail(seriesError.message);
  if (!changed?.length) return fail("Only the person who set up the series or the group owner can change all of it.");

  // Moving later sessions first (or earliest first when moving back) keeps dates from overlapping mid-way.
  const ordered = plan.shiftDays > 0 ? [...plan.sessions].reverse() : plan.sessions;
  for (const x of ordered) {
    const { error } = await supabase
      .from("sessions")
      .update({ title: edit.title, notes: edit.notes, duration_minutes: edit.duration, starts_at: x.starts_at, series_date: x.series_date })
      .eq("id", x.id);
    if (error) return fail(error.message);
  }
  revalidatePath(back);
  const n = plan.sessions.length;
  redirect(`${back}?message=${enc(`Series updated: ${n} upcoming session${n === 1 ? "" : "s"} changed, and new ones will match.`)}#session-${edit.sessionId}`);
}

function notesFrom(formData: FormData): string | null {
  return String(formData.get("notes") ?? "").trim().slice(0, 2000) || null;
}

/** Going / maybe / can't make it. Sending the answer you already gave takes it back. */
export async function setRsvp(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const sessionId = String(formData.get("session_id") ?? "");
  const answer = String(formData.get("answer") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase, userId } = await requireUser(back);
  if (!["yes", "maybe", "no"].includes(answer)) redirect(`${back}#sessions`);

  const { data: current } = await supabase
    .from("session_rsvps")
    .select("answer")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  const { error } =
    current?.answer === answer
      ? await supabase.from("session_rsvps").delete().eq("session_id", sessionId).eq("user_id", userId)
      : await supabase
          .from("session_rsvps")
          .upsert({ session_id: sessionId, user_id: userId, answer, updated_at: new Date().toISOString() });
  if (error) redirect(`${back}?error=${enc(error.message)}#sessions`);
  revalidatePath(back);
  redirect(`${back}#session-${sessionId}`);
}

/** Ends a repeating schedule: its sessions from now on are removed, past ones stay. */
export async function stopSeries(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const seriesId = String(formData.get("series_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase } = await requireUser(back);

  // Remove what's still to come, then the series itself (past sessions keep their history).
  // Both are limited to its creator or the group owner by the database.
  const { error: sessionsError } = await supabase
    .from("sessions")
    .delete()
    .eq("series_id", seriesId)
    .gt("starts_at", new Date().toISOString());
  if (sessionsError) redirect(`${back}?error=${enc(sessionsError.message)}#sessions`);
  const { data: gone, error } = await supabase.from("session_series").delete().eq("id", seriesId).eq("group_id", groupId).select("id");
  if (error) redirect(`${back}?error=${enc(error.message)}#sessions`);
  if (!gone?.length) redirect(`${back}?error=${enc("Only the person who set it up or the group owner can stop it.")}#sessions`);
  revalidatePath(back);
  redirect(`${back}?message=${enc("It no longer repeats. Upcoming sessions from it were removed.")}#sessions`);
}

export async function cancelSession(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const sessionId = String(formData.get("session_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase } = await requireUser(back);
  const { error } = await supabase.from("sessions").delete().eq("id", sessionId);
  if (error) redirect(`${back}?error=${enc(error.message)}#sessions`);
  revalidatePath(back);
  redirect(`${back}#sessions`);
}

export async function saveReminderSettings(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase } = await requireUser(back);

  const webhook = String(formData.get("discord_webhook_url") ?? "").trim();
  const hours = Math.round(Number(formData.get("remind_hours_before") ?? 24));
  if (webhook && !isDiscordWebhook(webhook)) {
    redirect(`${back}?error=${enc("That doesn't look like a Discord webhook URL. It should start with https://discord.com/api/webhooks/")}#reminders`);
  }
  if (!(hours >= 1 && hours <= 168)) redirect(`${back}?error=${enc("Pick between 1 and 168 hours.")}#reminders`);

  const { error } = await supabase
    .from("group_settings")
    .upsert({ group_id: groupId, discord_webhook_url: webhook || null, remind_hours_before: hours, announce: formData.get("announce") === "on" });
  if (error) redirect(`${back}?error=${enc(error.message)}#reminders`);
  revalidatePath(back);
  redirect(`${back}?message=${enc("Reminder settings saved.")}#reminders`);
}

export async function testDiscord(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase } = await requireUser(back);
  const { data } = await supabase.from("group_settings").select("discord_webhook_url").eq("group_id", groupId).maybeSingle();
  const url = data?.discord_webhook_url;
  if (!url) redirect(`${back}?error=${enc("Save a Discord webhook first.")}#reminders`);
  try {
    await postToDiscord(url, {
      username: BRAND.name,
      avatar_url: logoUrl(siteUrl()),
      content: "👋 Test message: reminders and news for this group will be posted here.",
      allowed_mentions: { parse: [] },
    });
  } catch (e) {
    redirect(`${back}?error=${enc(`Discord didn't accept the message (${(e as Error).message}). Check the webhook URL.`)}#reminders`);
  }
  redirect(`${back}?message=${enc("Test message sent. Check your Discord channel.")}#reminders`);
}
