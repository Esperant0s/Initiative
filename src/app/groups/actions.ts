"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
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
  const { supabase, userId } = await requireUser(`/groups/${groupId}`);
  const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId);
  if (error) redirect(`/groups/${groupId}?error=${enc(error.message)}`);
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

export async function deleteGroup(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const { supabase } = await requireUser(`/groups/${groupId}`);
  const { error } = await supabase.from("groups").delete().eq("id", groupId);
  if (error) redirect(`/groups/${groupId}?error=${enc(error.message)}`);
  redirect("/dashboard");
}

/**
 * Creates a poll. The proposed times are typed in the creator's own time zone
 * and stored as UTC instants.
 */
export async function createPoll(formData: FormData) {
  const groupId = String(formData.get("group_id") ?? "");
  const back = `/groups/${groupId}`;
  const { supabase, userId, timezone } = await requireUser(back);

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

  const { data: poll, error } = await supabase
    .from("polls")
    .insert({ group_id: groupId, title, created_by: userId })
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
