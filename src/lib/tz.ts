/**
 * Time zone math without extra libraries. Everything here works on real
 * instants (JS Dates, which are UTC) plus IANA zone names like "Europe/Paris".
 *
 * Weekly availability uses a grid of 30-minute slots:
 *   weekday 0 = Monday ... 6 = Sunday, slot 0 = 00:00 ... 47 = 23:30
 * interpreted in the owner's own time zone.
 */

export const SLOTS_PER_DAY = 48;
export const SLOT_MINUTES = 30;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export type LocalParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Monday
};

export type CivilDate = { year: number; month: number; day: number };

const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

/** The wall-clock date and time of an instant in a time zone. */
export function localParts(date: Date, timeZone: string): LocalParts {
  const out: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(date)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    weekday: WEEKDAY_INDEX[out.weekday],
  };
}

/** Minutes the zone is ahead of UTC at that instant (e.g. +60 for Paris in winter). */
export function offsetMinutes(date: Date, timeZone: string): number {
  const p = localParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const truncated = Math.floor(date.getTime() / 60000) * 60000;
  return Math.round((asUtc - truncated) / 60000);
}

/**
 * The instant when the wall clock in `timeZone` shows the given date and time.
 * Times skipped by a daylight-saving jump move forward by the gap; times that
 * happen twice resolve to the first one.
 */
export function zonedToUtc(d: CivilDate, minutesOfDay: number, timeZone: string): Date {
  const wall = Date.UTC(d.year, d.month - 1, d.day, 0, minutesOfDay);
  // Two candidates: one using the offset before and one after any transition.
  const o1 = offsetMinutes(new Date(wall - 36 * 3600_000), timeZone);
  const o2 = offsetMinutes(new Date(wall + 36 * 3600_000), timeZone);
  const candidates = [wall - o1 * 60000, wall - o2 * 60000].sort((a, b) => a - b);
  for (const c of candidates) {
    if (wall - offsetMinutes(new Date(c), timeZone) * 60000 === c) return new Date(c);
  }
  // Wall time doesn't exist (spring-forward gap): use the offset from before it.
  return new Date(wall - o1 * 60000);
}

/** Adds whole days to a calendar date. */
export function addDays(d: CivilDate, days: number): CivilDate {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/** Monday of the week containing `now` in the zone, shifted by `weekOffset` weeks. */
export function mondayOf(now: Date, timeZone: string, weekOffset = 0): CivilDate {
  const p = localParts(now, timeZone);
  return addDays({ year: p.year, month: p.month, day: p.day }, -p.weekday + weekOffset * 7);
}

export function slotKey(weekday: number, slot: number): string {
  return `${weekday}:${slot}`;
}

/** Which weekly slot an instant falls in, on the wall clock of a zone. */
export function slotAt(date: Date, timeZone: string): { weekday: number; slot: number } {
  const p = localParts(date, timeZone);
  return { weekday: p.weekday, slot: p.hour * 2 + (p.minute >= 30 ? 1 : 0) };
}

/** "19:00" / "19:30", or with hour12 "7 pm" / "7:30 pm". */
export function slotLabel(slot: number, hour12 = false): string {
  const h = Math.floor(slot / 2);
  const half = slot % 2 === 1;
  if (!hour12) return `${String(h).padStart(2, "0")}:${half ? "30" : "00"}`;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${half ? ":30" : ""} ${h < 12 ? "am" : "pm"}`;
}

export type MemberAvailability = {
  id: string;
  timezone: string;
  /** Keys from slotKey(weekday, slot), in the member's own zone. */
  slots: Set<string>;
  /** Busy times from their imported calendar, as [startMs, endMs]. */
  busy?: [number, number][];
};

function overlapsBusy(busy: [number, number][] | undefined, start: number, end: number): boolean {
  return !!busy?.some(([s, e]) => s < end && e > start);
}

export type HeatCell = { start: Date; available: string[] };

/**
 * For each day and half hour of the viewer's week, who is free.
 * Result is [weekday][slot] in the viewer's zone.
 */
export function buildHeatmap(
  weekMonday: CivilDate,
  viewerTimezone: string,
  members: MemberAvailability[],
): HeatCell[][] {
  const grid: HeatCell[][] = [];
  for (let day = 0; day < 7; day++) {
    const date = addDays(weekMonday, day);
    const row: HeatCell[] = [];
    for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
      const start = zonedToUtc(date, slot * SLOT_MINUTES, viewerTimezone);
      const available = members
        .filter((m) => {
          const s = slotAt(start, m.timezone);
          if (!m.slots.has(slotKey(s.weekday, s.slot))) return false;
          const t = start.getTime();
          return !overlapsBusy(m.busy, t, t + SLOT_MINUTES * 60000);
        })
        .map((m) => m.id);
      row.push({ start, available });
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Whole days away ("2026-12-28" to "2027-01-02", in the person's own zone) as
 * a busy block [startMs, endMs] running from midnight to midnight there.
 */
export function awayToBusy(startsOn: string, endsOn: string, timeZone: string): [number, number] {
  const parse = (s: string): CivilDate => {
    const [year, month, day] = s.split("-").map(Number);
    return { year, month, day };
  };
  return [zonedToUtc(parse(startsOn), 0, timeZone).getTime(), zonedToUtc(addDays(parse(endsOn), 1), 0, timeZone).getTime()];
}

/** Parses an <input type="datetime-local"> value ("2026-12-18T19:30"). */
export function parseLocalDateTime(value: string): { date: CivilDate; minutes: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  return { date: { year, month, day }, minutes: hour * 60 + minute };
}

/** An instant as a datetime-local input value ("2026-12-19T19:30") in a time zone. */
export function toLocalInputValue(date: Date, timeZone: string): string {
  const p = localParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export type Window = { day: number; startSlot: number; endSlot: number; start: Date; available: string[] };

/**
 * Runs of back-to-back half hours where the same people are free, best first
 * (most people, then longest). Only runs of at least `minSlots` slots and
 * `minPeople` people are kept.
 */
export function bestWindows(grid: HeatCell[][], minPeople: number, minSlots = 2, limit = 5): Window[] {
  const out: Window[] = [];
  grid.forEach((row, day) => {
    let i = 0;
    while (i < row.length) {
      const who = row[i].available;
      if (who.length < minPeople) {
        i++;
        continue;
      }
      const sig = [...who].sort().join(",");
      let j = i + 1;
      while (j < row.length && [...row[j].available].sort().join(",") === sig) j++;
      if (j - i >= minSlots) out.push({ day, startSlot: i, endSlot: j, start: row[i].start, available: who });
      i = j;
    }
  });
  return out
    .sort((a, b) => b.available.length - a.available.length || (b.endSlot - b.startSlot) - (a.endSlot - a.startSlot) || a.start.getTime() - b.start.getTime())
    .slice(0, limit);
}

/** ISO timestamp for `hours` ago (kept out of components so renders stay pure). */
export function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}
