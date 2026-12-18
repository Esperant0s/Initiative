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

/** Formats a UTC instant in the given time zone, e.g. "Fri, 18 Dec, 19:30 GMT". */
export function formatInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

/** "Fri 18 Dec, 19:30–23:30" in the given zone. */
export function formatRangeInZone(start: Date, minutes: number, timeZone: string): string {
  const end = new Date(start.getTime() + minutes * 60000);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(start);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time.format(start)}–${time.format(end)}`;
}
