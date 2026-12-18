"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { syncCalendar } from "@/lib/calendar-sync";
import { normalizeCalendarUrl } from "@/lib/safe-fetch";
import { requireUser } from "@/lib/session";

function back(params: Record<string, string>): never {
  revalidatePath("/dashboard");
  redirect(`/dashboard?${new URLSearchParams(params)}#calendars`);
}

export async function saveCalendarFeed(formData: FormData) {
  const { supabase, userId, timezone } = await requireUser("/dashboard");
  const url = normalizeCalendarUrl(String(formData.get("url") ?? ""));
  if (!url) back({ error: "Paste a calendar link starting with https:// or webcal://." });

  const { error } = await supabase
    .from("calendar_feeds")
    .upsert({ user_id: userId, url: url.toString(), last_error: null, last_synced_at: null });
  if (error) back({ error: error.message });

  const problem = await syncCalendar(supabase, userId, url.toString(), timezone);
  back(problem ? { error: `Saved, but the first sync failed: ${problem}` } : { calendar: "synced" });
}

export async function syncCalendarNow() {
  const { supabase, userId, timezone } = await requireUser("/dashboard");
  const { data } = await supabase.from("calendar_feeds").select("url").eq("user_id", userId).maybeSingle();
  if (!data) back({ error: "Add a calendar link first." });
  const problem = await syncCalendar(supabase, userId, data.url, timezone);
  back(problem ? { error: problem } : { calendar: "synced" });
}

export async function removeCalendarFeed() {
  const { supabase, userId } = await requireUser("/dashboard");
  await supabase.from("calendar_busy").delete().eq("user_id", userId);
  await supabase.from("calendar_feeds").delete().eq("user_id", userId);
  back({ calendar: "removed" });
}

export async function resetFeedLink() {
  const { supabase } = await requireUser("/dashboard");
  const { error } = await supabase.rpc("calendar_token", { reset: true });
  back(error ? { error: error.message } : { calendar: "reset" });
}
