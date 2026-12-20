/** Every IANA time zone the runtime knows, for the time zone picker. */
export function allTimezones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Hour and minute options for a 24-hour ("19:30") or 12-hour ("7:30 pm") clock. */
function clockOptions(hour12: boolean): Intl.DateTimeFormatOptions {
  return hour12
    ? { hour: "numeric", minute: "2-digit", hourCycle: "h12" }
    : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
}

/** Formats a UTC instant in the given time zone, e.g. "Fri, 18 Dec, 19:30 GMT" (or "7:30 pm GMT"). */
export function formatInZone(date: Date, timeZone: string, hour12 = false): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...clockOptions(hour12),
    timeZoneName: "short",
  }).format(date);
}

/** "Fri 18 Dec, 19:30–23:30" (or "7:30 pm–11:30 pm") in the given zone. */
export function formatRangeInZone(start: Date, minutes: number, timeZone: string, hour12 = false): string {
  const end = new Date(start.getTime() + minutes * 60000);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(start);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, ...clockOptions(hour12) });
  return `${day}, ${time.format(start)}–${time.format(end)}`;
}
