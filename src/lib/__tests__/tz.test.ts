import { describe, expect, it } from "vitest";
import {
  awayToBusy,
  bestWindows,
  buildHeatmap,
  mondayOf,
  offsetMinutes,
  parseLocalDateTime,
  slotAt,
  slotKey,
  toLocalInputValue,
  zonedToUtc,
} from "../tz";

describe("offsetMinutes", () => {
  it("knows winter and summer offsets", () => {
    expect(offsetMinutes(new Date("2026-01-15T12:00:00Z"), "Europe/London")).toBe(0);
    expect(offsetMinutes(new Date("2026-07-15T12:00:00Z"), "Europe/London")).toBe(60);
    expect(offsetMinutes(new Date("2026-01-15T12:00:00Z"), "America/New_York")).toBe(-300);
    expect(offsetMinutes(new Date("2026-01-15T12:00:00Z"), "Asia/Kolkata")).toBe(330);
  });
});

describe("zonedToUtc", () => {
  it("converts a wall-clock time to the right instant", () => {
    const d = zonedToUtc({ year: 2026, month: 12, day: 18 }, 19 * 60 + 30, "America/New_York");
    expect(d.toISOString()).toBe("2026-12-19T00:30:00.000Z");
  });

  it("handles a time skipped by spring-forward by moving it later", () => {
    // 2026-03-08 02:30 does not exist in New York.
    const d = zonedToUtc({ year: 2026, month: 3, day: 8 }, 2 * 60 + 30, "America/New_York");
    expect(d.toISOString()).toBe("2026-03-08T07:30:00.000Z"); // 03:30 EDT
  });

  it("picks the first of a repeated fall-back time", () => {
    // 2026-11-01 01:30 happens twice in New York; first is EDT (UTC-4).
    const d = zonedToUtc({ year: 2026, month: 11, day: 1 }, 90, "America/New_York");
    expect(d.toISOString()).toBe("2026-11-01T05:30:00.000Z");
  });
});

describe("mondayOf", () => {
  it("finds Monday in the viewer's zone, not UTC", () => {
    // Monday 00:30 in Tokyo is still Sunday in UTC.
    const now = new Date("2026-12-13T15:30:00Z");
    expect(mondayOf(now, "Asia/Tokyo")).toEqual({ year: 2026, month: 12, day: 14 });
    expect(mondayOf(now, "UTC")).toEqual({ year: 2026, month: 12, day: 7 });
    expect(mondayOf(now, "UTC", 1)).toEqual({ year: 2026, month: 12, day: 14 });
  });
});

describe("slotAt", () => {
  it("maps an instant to a weekly slot in the zone", () => {
    // Fri 18 Dec 2026 20:00 UTC = Fri 15:00 New York, Sat 05:00 Tokyo.
    const t = new Date("2026-12-18T20:00:00Z");
    expect(slotAt(t, "America/New_York")).toEqual({ weekday: 4, slot: 30 });
    expect(slotAt(t, "Asia/Tokyo")).toEqual({ weekday: 5, slot: 10 });
  });
});

describe("buildHeatmap", () => {
  it("lines up people in different zones", () => {
    const week = { year: 2026, month: 12, day: 14 };
    const members = [
      // Free Friday 19:00-19:59 London time.
      { id: "london", timezone: "Europe/London", slots: new Set([slotKey(4, 38), slotKey(4, 39)]) },
      // Free Friday 14:00-14:59 New York time = 19:00-19:59 London.
      { id: "nyc", timezone: "America/New_York", slots: new Set([slotKey(4, 28), slotKey(4, 29)]) },
    ];
    const grid = buildHeatmap(week, "Europe/London", members);
    expect(grid[4][38].available.sort()).toEqual(["london", "nyc"]);
    expect(grid[4][39].available.sort()).toEqual(["london", "nyc"]);
    expect(grid[4][40].available).toEqual([]);
    expect(grid[4][38].start.toISOString()).toBe("2026-12-18T19:00:00.000Z");
  });
});

describe("parseLocalDateTime", () => {
  it("parses datetime-local values and rejects junk", () => {
    expect(parseLocalDateTime("2026-12-18T19:30")).toEqual({
      date: { year: 2026, month: 12, day: 18 },
      minutes: 1170,
    });
    expect(parseLocalDateTime("2026-13-01T10:00")).toBeNull();
    expect(parseLocalDateTime("nope")).toBeNull();
  });
});

describe("bestWindows", () => {
  it("finds the longest run where the most people are free", () => {
    const week = { year: 2026, month: 12, day: 14 };
    const members = [
      { id: "a", timezone: "UTC", slots: new Set([36, 37, 38, 39, 40, 41].map((s) => slotKey(2, s))) },
      { id: "b", timezone: "UTC", slots: new Set([38, 39, 40, 41, 42].map((s) => slotKey(2, s))) },
      { id: "c", timezone: "UTC", slots: new Set([slotKey(5, 20)]) },
    ];
    const grid = buildHeatmap(week, "UTC", members);
    const best = bestWindows(grid, 2);
    expect(best).toHaveLength(1);
    expect(best[0]).toMatchObject({ day: 2, startSlot: 38, endSlot: 42 });
    expect(best[0].available.sort()).toEqual(["a", "b"]);
    // A single free half hour is too short to count.
    expect(bestWindows(grid, 1).some((w) => w.day === 5)).toBe(false);
  });
});

describe("buildHeatmap with calendar busy times", () => {
  it("a calendar event blocks otherwise free slots", () => {
    const week = { year: 2026, month: 12, day: 14 };
    const busyStart = Date.parse("2026-12-16T19:00:00Z");
    const members = [
      {
        id: "a",
        timezone: "UTC",
        slots: new Set([38, 39, 40].map((s) => slotKey(2, s))),
        busy: [[busyStart, busyStart + 30 * 60000]] as [number, number][],
      },
    ];
    const grid = buildHeatmap(week, "UTC", members);
    expect(grid[2][38].available).toEqual([]);
    expect(grid[2][39].available).toEqual(["a"]);
    expect(grid[2][40].available).toEqual(["a"]);
  });
});

describe("toLocalInputValue", () => {
  it("round-trips with parseLocalDateTime and zonedToUtc", () => {
    const instant = new Date("2026-07-04T23:30:00Z");
    const value = toLocalInputValue(instant, "America/New_York");
    expect(value).toBe("2026-07-04T19:30");
    const parsed = parseLocalDateTime(value)!;
    expect(zonedToUtc(parsed.date, parsed.minutes, "America/New_York").toISOString()).toBe(instant.toISOString());
  });
});

describe("awayToBusy", () => {
  it("covers whole days in the person's own zone", () => {
    const [start, end] = awayToBusy("2026-12-28", "2026-12-29", "Asia/Tokyo");
    expect(new Date(start).toISOString()).toBe("2026-12-27T15:00:00.000Z");
    expect(new Date(end).toISOString()).toBe("2026-12-29T15:00:00.000Z");
  });

  it("blanks those days out of the heatmap", () => {
    const week = { year: 2026, month: 12, day: 28 };
    const slots = new Set(Array.from({ length: 7 }, (_, d) => slotKey(d, 38)));
    const grid = buildHeatmap(week, "UTC", [{ id: "a", timezone: "UTC", slots, busy: [awayToBusy("2026-12-29", "2026-12-29", "UTC")] }]);
    expect(grid.map((row) => row[38].available.length)).toEqual([1, 0, 1, 1, 1, 1, 1]);
  });
});
