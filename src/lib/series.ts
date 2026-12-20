import type { SupabaseClient } from "@supabase/supabase-js";
import { type CivilDate, addDays, localParts, zonedToUtc } from "./tz";

/** How far ahead a series has real sessions (so people can RSVP to them). */
export const SERIES_DAYS_AHEAD = 8 * 7;

export type Series = {
  id: string;
  group_id: string;
  title: string;
  notes: string | null;
  timezone: string;
  first_date: string; // YYYY-MM-DD
  start_minutes: number;
  duration_minutes: number;
  interval_weeks: number;
  until_date: string | null;
  generated_until: string | null;
  created_by: string;
};

export function parseDate(s: string): CivilDate {
  const [year, month, day] = s.split("-").map(Number);
  return { year, month, day };
}

export function formatDate(d: CivilDate): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/**
 * The dates a series still needs sessions for: every `interval_weeks` from its
 * first date, after the last one already made, up to `horizon` (and its end
 * date, if any).
 */
export function nextOccurrences(s: Pick<Series, "first_date" | "interval_weeks" | "until_date" | "generated_until">, horizon: string): string[] {
  const step = s.interval_weeks * 7;
  let d = s.generated_until ? addDays(parseDate(s.generated_until), step) : parseDate(s.first_date);
  const last = s.until_date && s.until_date < horizon ? s.until_date : horizon;
  const out: string[] = [];
  // Never more than a year of sessions in one go, whatever the input.
  while (formatDate(d) <= last && out.length < 53) {
    out.push(formatDate(d));
    d = addDays(d, step);
  }
  return out;
}

/** "Every week", "Every 2 weeks", ... */
export function repeatLabel(intervalWeeks: number): string {
  return intervalWeeks === 1 ? "Every week" : `Every ${intervalWeeks} weeks`;
}

/**
 * Creates the sessions a series needs up to `SERIES_DAYS_AHEAD` days from now
 * and remembers how far it got. Safe to call repeatedly: a date that already
 * has a session (or had one that was cancelled) is never made again.
 */
export async function extendSeries(supabase: SupabaseClient, s: Series, now = new Date()): Promise<string | null> {
  const horizon = formatDate(addDays(parseDate(now.toISOString().slice(0, 10)), SERIES_DAYS_AHEAD));
  const dates = nextOccurrences(s, horizon);
  if (dates.length === 0) return null;

  const rows = dates
    .map((date) => ({
      group_id: s.group_id,
      title: s.title,
      notes: s.notes,
      starts_at: zonedToUtc(parseDate(date), s.start_minutes, s.timezone).toISOString(),
      duration_minutes: s.duration_minutes,
      created_by: s.created_by,
      series_id: s.id,
      series_date: date,
    }))
    // Don't make sessions that are already over (a series started in the past).
    .filter((r) => Date.parse(r.starts_at) > now.getTime());

  if (rows.length > 0) {
    const { error } = await supabase
      .from("sessions")
      .upsert(rows, { onConflict: "series_id,series_date", ignoreDuplicates: true });
    if (error) return error.message;
  }
  const { error } = await supabase
    .from("session_series")
    .update({ generated_until: dates[dates.length - 1] })
    .eq("id", s.id);
  return error?.message ?? null;
}

/** Whole days from one YYYY-MM-DD date to another. */
export function daysBetween(from: string, to: string): number {
  const a = parseDate(from);
  const b = parseDate(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400_000);
}

export function shiftDate(date: string, days: number): string {
  return formatDate(addDays(parseDate(date), days));
}

export type SeriesEdit =
  | { error: string }
  | {
      startMinutes: number;
      shiftDays: number;
      /** New dates for the series itself. */
      dates: Pick<Series, "first_date" | "until_date" | "generated_until">;
      /** New date and start for each session being changed. */
      sessions: { id: string; series_date: string; starts_at: string }[];
    };

/**
 * Works out a "this and every later session" edit. `newStart` is the new start
 * of the session being edited; every later one moves the same way, keeping the
 * series' wall-clock time in its own zone. Moving it to another weekday is fine
 * (up to 6 days either way), which keeps the dates clear of the old ones.
 */
export function planSeriesEdit(
  s: Pick<Series, "first_date" | "until_date" | "generated_until" | "timezone">,
  edited: { series_date: string },
  newStart: Date,
  sessions: { id: string; series_date: string }[],
): SeriesEdit {
  const p = localParts(newStart, s.timezone);
  const newDate = formatDate({ year: p.year, month: p.month, day: p.day });
  const shiftDays = daysBetween(edited.series_date, newDate);
  if (Math.abs(shiftDays) > 6) {
    return { error: "A whole series can move by up to 6 days at a time. To move it further, stop it and start a new one." };
  }
  const startMinutes = p.hour * 60 + p.minute;
  return {
    startMinutes,
    shiftDays,
    dates: {
      first_date: shiftDate(s.first_date, shiftDays),
      until_date: s.until_date ? shiftDate(s.until_date, shiftDays) : null,
      generated_until: s.generated_until ? shiftDate(s.generated_until, shiftDays) : null,
    },
    sessions: sessions.map((x) => {
      const date = shiftDate(x.series_date, shiftDays);
      return { id: x.id, series_date: date, starts_at: zonedToUtc(parseDate(date), startMinutes, s.timezone).toISOString() };
    }),
  };
}
