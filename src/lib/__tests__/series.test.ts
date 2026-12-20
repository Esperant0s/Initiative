import { describe, expect, it } from "vitest";
import { nextOccurrences, planSeriesEdit, repeatLabel } from "../series";
import { zonedToUtc } from "../tz";

describe("nextOccurrences", () => {
  const base = { first_date: "2027-01-02", interval_weeks: 2, until_date: null, generated_until: null };

  it("steps every N weeks from the first date up to the horizon", () => {
    expect(nextOccurrences(base, "2027-02-10")).toEqual(["2027-01-02", "2027-01-16", "2027-01-30"]);
  });

  it("carries on after the last date it made, so skipped weeks stay skipped", () => {
    expect(nextOccurrences({ ...base, generated_until: "2027-01-30" }, "2027-03-01")).toEqual(["2027-02-13", "2027-02-27"]);
    expect(nextOccurrences({ ...base, generated_until: "2027-01-30" }, "2027-02-12")).toEqual([]);
  });

  it("stops at the series' end date", () => {
    expect(nextOccurrences({ ...base, interval_weeks: 1, until_date: "2027-01-16" }, "2027-12-31")).toEqual([
      "2027-01-02",
      "2027-01-09",
      "2027-01-16",
    ]);
  });

  it("keeps the same wall-clock time across a daylight-saving change", () => {
    // Saturdays at 19:00 in New York, either side of the March 2027 change.
    const [before, after] = ["2027-03-13", "2027-03-20"].map((d) => {
      const [year, month, day] = d.split("-").map(Number);
      return zonedToUtc({ year, month, day }, 19 * 60, "America/New_York").toISOString();
    });
    expect(before).toBe("2027-03-14T00:00:00.000Z");
    expect(after).toBe("2027-03-20T23:00:00.000Z");
  });
});

describe("repeatLabel", () => {
  it("reads naturally", () => {
    expect(repeatLabel(1)).toBe("Every week");
    expect(repeatLabel(2)).toBe("Every 2 weeks");
  });
});

describe("planSeriesEdit", () => {
  const series = { first_date: "2027-01-02", until_date: "2027-03-27", generated_until: "2027-02-13", timezone: "America/New_York" };
  const later = [
    { id: "a", series_date: "2027-01-16" },
    { id: "b", series_date: "2027-01-30" },
    { id: "c", series_date: "2027-03-20" }, // after the March clock change
  ];

  it("moves the time of every later session, keeping the local time across DST", () => {
    const plan = planSeriesEdit(series, { series_date: "2027-01-16" }, zonedToUtc({ year: 2027, month: 1, day: 16 }, 20 * 60, "America/New_York"), later);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.shiftDays).toBe(0);
    expect(plan.startMinutes).toBe(20 * 60);
    expect(plan.sessions.map((x) => x.starts_at)).toEqual([
      "2027-01-17T01:00:00.000Z",
      "2027-01-31T01:00:00.000Z",
      "2027-03-21T00:00:00.000Z",
    ]);
    expect(plan.dates).toEqual({ first_date: "2027-01-02", until_date: "2027-03-27", generated_until: "2027-02-13" });
  });

  it("moves the series to another weekday, end date and all", () => {
    // Saturday 2027-01-16 becomes Sunday 2027-01-17, 6pm New York (given from London).
    const plan = planSeriesEdit(series, { series_date: "2027-01-16" }, zonedToUtc({ year: 2027, month: 1, day: 17 }, 23 * 60, "Europe/London"), later);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.shiftDays).toBe(1);
    expect(plan.startMinutes).toBe(18 * 60);
    expect(plan.sessions.map((x) => x.series_date)).toEqual(["2027-01-17", "2027-01-31", "2027-03-21"]);
    expect(plan.dates).toEqual({ first_date: "2027-01-03", until_date: "2027-03-28", generated_until: "2027-02-14" });
  });

  it("refuses to move a series by a week or more", () => {
    const plan = planSeriesEdit(series, { series_date: "2027-01-16" }, zonedToUtc({ year: 2027, month: 1, day: 23 }, 19 * 60, "America/New_York"), later);
    expect("error" in plan).toBe(true);
  });
});
