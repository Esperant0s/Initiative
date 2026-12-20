import { describe, expect, it } from "vitest";
import { parseClockChoice, prefers12Hour, resolveHour12 } from "../clock";
import { formatInZone, formatRangeInZone } from "../timezones";
import { slotLabel } from "../tz";

describe("clock", () => {
  it("guesses from the browser language", () => {
    expect(prefers12Hour("en-US,en;q=0.9")).toBe(true);
    expect(prefers12Hour("en-GB,en;q=0.9")).toBe(false);
    expect(prefers12Hour("de-DE")).toBe(false);
    expect(prefers12Hour("")).toBe(false);
    expect(prefers12Hour("not a locale!!")).toBe(false);
  });

  it("lets an explicit choice win", () => {
    expect(resolveHour12("24", "en-US")).toBe(false);
    expect(resolveHour12("12", "en-GB")).toBe(true);
    expect(resolveHour12(parseClockChoice("nonsense"), "en-US")).toBe(true);
  });

  it("labels slots both ways", () => {
    expect(slotLabel(39)).toBe("19:30");
    expect(slotLabel(39, true)).toBe("7:30 pm");
    expect(slotLabel(0, true)).toBe("12 am");
    expect(slotLabel(24, true)).toBe("12 pm");
    expect(slotLabel(2, true)).toBe("1 am");
  });

  it("formats times both ways", () => {
    const d = new Date("2026-12-26T00:30:00Z");
    expect(formatRangeInZone(d, 210, "UTC")).toBe("Sat 26 Dec, 00:30–04:00");
    expect(formatRangeInZone(d, 210, "UTC", true)).toBe("Sat 26 Dec, 12:30 am–4:00 am");
    expect(formatInZone(new Date("2026-12-25T19:30:00Z"), "UTC", true)).toContain("7:30 pm");
    expect(formatInZone(new Date("2026-12-25T19:30:00Z"), "UTC")).toContain("19:30");
  });
});
