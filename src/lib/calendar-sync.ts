import type { SupabaseClient } from "@supabase/supabase-js";
import { busyFromIcs } from "./ical-busy";
import { fetchPublicText, normalizeCalendarUrl } from "./safe-fetch";

/** How far ahead we read calendars: matches how far the heatmap lets you look. */
const DAYS_AHEAD = 13 * 7;

/**
 * Downloads someone's calendar, stores their busy blocks and records the
 * result. Returns an error message, or null when it worked.
 */
export async function syncCalendar(
  supabase: SupabaseClient,
  userId: string,
  rawUrl: string,
  timezone: string,
): Promise<string | null> {
  let blocks: [string, string][] = [];
  let problem: string | null = null;
  try {
    const url = normalizeCalendarUrl(rawUrl);
    if (!url) throw new Error("Calendar links must start with https:// or webcal://.");
    const ics = await fetchPublicText(url);
    if (!ics.includes("BEGIN:VCALENDAR")) throw new Error("That link didn't return a calendar file.");
    const from = new Date(Date.now() - 24 * 3600_000);
    const to = new Date(Date.now() + DAYS_AHEAD * 24 * 3600_000);
    blocks = busyFromIcs(ics, from, to, timezone).map((b) => [b.start.toISOString(), b.end.toISOString()]);
  } catch (e) {
    problem = (e as Error).message.slice(0, 300) || "Couldn't read that calendar.";
  }
  const { error } = await supabase.rpc("replace_calendar_busy", { uid: userId, blocks, sync_error: problem });
  return problem ?? error?.message ?? null;
}
