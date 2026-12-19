import { describe, expect, it } from "vitest";
import { nextOccurrences, repeatLabel } from "../series";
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
