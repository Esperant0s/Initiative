export type FeedSession = {
  id: string;
  title: string;
  notes?: string | null;
  starts_at: string;
  duration_minutes: number;
  group_id: string;
  group_name: string;
};

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escapes text per RFC 5545 (backslash, semicolon, comma, newline). */
function text(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets must be folded. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 74) {
      out.push(cur);
      cur = " " + ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
}

/** A calendar feed of sessions, with times in UTC so every app converts them. */
export function sessionsToIcs(sessions: FeedSession[], siteUrl: string, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Initiative//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Initiative sessions",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const s of sessions) {
    const start = new Date(s.starts_at);
    const end = new Date(start.getTime() + s.duration_minutes * 60000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${s.id}@party-scheduler`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${text(`${s.title} (${s.group_name})`)}`,
      ...(s.notes ? [`DESCRIPTION:${text(s.notes)}`] : []),
      ...(siteUrl ? [`URL:${siteUrl}/groups/${s.group_id}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
