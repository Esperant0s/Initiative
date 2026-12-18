import ICAL from "ical.js";
import { zonedToUtc } from "./tz";

export type Busy = { start: Date; end: Date };

const MAX_OCCURRENCES_PER_EVENT = 2000;

function isIana(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Converts an iCalendar time to a real instant, whatever kind of zone it has. */
function toInstant(t: ICAL.Time, fallbackTz: string): Date {
  const tzid = t.zone?.tzid ?? "floating";
  if (tzid === "UTC" || (tzid !== "floating" && ICAL.TimezoneService.has(tzid))) return t.toJSDate();
  const zone = tzid !== "floating" && isIana(tzid) ? tzid : fallbackTz;
  return zonedToUtc({ year: t.year, month: t.month, day: t.day }, t.hour * 60 + t.minute, zone);
}

/**
 * Reads an .ics file and returns when its owner is busy between `from` and
 * `to`, as merged intervals. Only start and end times are kept, never titles.
 * Skipped: all-day events, cancelled events and events marked "free".
 */
export function busyFromIcs(ics: string, from: Date, to: Date, fallbackTz: string): Busy[] {
  const root = new ICAL.Component(ICAL.parse(ics));

  for (const tz of root.getAllSubcomponents("vtimezone")) {
    const zone = new ICAL.Timezone(tz);
    if (zone.tzid && !ICAL.TimezoneService.has(zone.tzid)) ICAL.TimezoneService.register(zone, zone.tzid);
  }

  const vevents = root.getAllSubcomponents("vevent");
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Component[] = [];
  for (const v of vevents) {
    if (v.hasProperty("recurrence-id")) exceptions.push(v);
    else masters.set(String(v.getFirstPropertyValue("uid") ?? Math.random()), new ICAL.Event(v));
  }
  const orphans: ICAL.Event[] = [];
  for (const ex of exceptions) {
    const master = masters.get(String(ex.getFirstPropertyValue("uid")));
    if (master) master.relateException(ex);
    else orphans.push(new ICAL.Event(ex));
  }

  const out: Busy[] = [];
  const consider = (comp: ICAL.Component, start: ICAL.Time, end: ICAL.Time) => {
    if (start.isDate) return; // all-day
    const status = String(comp.getFirstPropertyValue("status") ?? "").toUpperCase();
    const transp = String(comp.getFirstPropertyValue("transp") ?? "").toUpperCase();
    if (status === "CANCELLED" || transp === "TRANSPARENT") return;
    const s = toInstant(start, fallbackTz);
    const e = toInstant(end, fallbackTz);
    if (e <= from || s >= to || e <= s) return;
    out.push({ start: s < from ? from : s, end: e > to ? to : e });
  };

  for (const event of [...masters.values(), ...orphans]) {
    if (!event.startDate) continue;
    if (!event.isRecurring()) {
      consider(event.component, event.startDate, event.endDate);
      continue;
    }
    const it = event.iterator();
    for (let i = 0, next = it.next(); next && i < MAX_OCCURRENCES_PER_EVENT; i++, next = it.next()) {
      const d = event.getOccurrenceDetails(next);
      if (toInstant(d.startDate, fallbackTz) >= to) break;
      consider(d.item.component, d.startDate, d.endDate);
    }
  }

  return mergeBusy(out);
}

export function mergeBusy(list: Busy[]): Busy[] {
  const sorted = [...list].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: Busy[] = [];
  for (const b of sorted) {
    const last = merged[merged.length - 1];
    if (last && b.start <= last.end) {
      if (b.end > last.end) last.end = b.end;
    } else merged.push({ start: new Date(b.start), end: new Date(b.end) });
  }
  return merged;
}
