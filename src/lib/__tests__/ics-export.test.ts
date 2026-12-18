import { describe, expect, it } from "vitest";
import { busyFromIcs } from "../ical-busy";
import { sessionsToIcs } from "../ics-export";

describe("sessionsToIcs", () => {
  const ics = sessionsToIcs(
    [{ id: "s1", title: "Session 13; the Underdark, part 2", starts_at: "2026-12-19T00:30:00Z", duration_minutes: 240, group_id: "g1", group_name: "Tuesday Crew" }],
    "https://party.example",
    new Date("2026-12-18T12:00:00Z"),
  );

  it("writes UTC times and escapes text", () => {
    expect(ics).toContain("DTSTART:20261219T003000Z\r\n");
    expect(ics).toContain("DTEND:20261219T043000Z\r\n");
    expect(ics).toContain("SUMMARY:Session 13\\; the Underdark\\, part 2 (Tuesday Crew)");
    expect(ics).toContain("URL:https://party.example/groups/g1");
  });

  it("round-trips through our own calendar reader", () => {
    const busy = busyFromIcs(ics, new Date("2026-12-18T00:00:00Z"), new Date("2026-12-20T00:00:00Z"), "UTC");
    expect(busy.map((b) => [b.start.toISOString(), b.end.toISOString()])).toEqual([
      ["2026-12-19T00:30:00.000Z", "2026-12-19T04:30:00.000Z"],
    ]);
  });

  it("folds long lines", () => {
    const long = sessionsToIcs([{ id: "x", title: "a".repeat(200), starts_at: "2026-12-19T00:30:00Z", duration_minutes: 60, group_id: "g", group_name: "G" }], "");
    for (const line of long.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });
});
