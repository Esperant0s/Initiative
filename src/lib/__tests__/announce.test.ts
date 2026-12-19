import { describe, expect, it } from "vitest";
import { type ClosedPoll, type PollNudge, closedMessage, newPollMessage, newSessionMessage, nudgeEmail, nudgeMessage } from "../announce";

describe("announcements", () => {
  it("posts a new poll with its deadline", () => {
    const m = newPollMessage({ id: "p1", title: "Session 14", group_id: "g1", options: 3, closes_at: "2026-12-26T18:00:00Z", by: "Majd" }, "https://x.app");
    expect(m.embeds[0].title).toBe("🗳️ New poll: Session 14");
    expect(m.embeds[0].description).toContain("3 times");
    expect(m.embeds[0].description).toContain("<t:1798308000:F>");
    expect(m.embeds[0].url).toBe("https://x.app/groups/g1/polls/p1");
    expect(m.allowed_mentions.parse).toEqual([]);
  });

  it("posts a new repeating session", () => {
    const m = newSessionMessage({ title: "Campaign", group_id: "g1", starts_at: "2026-12-26T18:00:00Z", repeat: "Every 2 weeks", by: "Majd" }, "");
    expect(m.embeds[0].description).toContain("🔁 Every 2 weeks.");
    expect(m.embeds[0].url).toBeUndefined();
  });

  const nudge: PollNudge = {
    poll_id: "p1",
    title: "Session 14",
    closes_at: "2026-12-26T18:00:00Z",
    group_id: "g1",
    group_name: "Tuesday Crew",
    discord_webhook_url: null,
    waiting_on: ["Bo", "Di"],
    recipients: [],
  };

  it("names who hasn't voted", () => {
    expect(nudgeMessage(nudge, "").embeds[0].description).toContain("Still waiting on: Bo, Di.");
  });

  it("emails the deadline in the reader's zone", () => {
    const e = nudgeEmail(nudge, { name: "Bo", email: "b@x.com", timezone: "America/New_York" }, "");
    expect(e.text).toContain("Sat 26 Dec, 13:00");
  });

  it("posts the most popular time when a poll closes", () => {
    const c: ClosedPoll = {
      poll_id: "p1",
      title: "Session 14",
      group_id: "g1",
      group_name: "Tuesday Crew",
      discord_webhook_url: "x",
      options: [{ starts_at: "2026-12-26T18:00:00Z", duration_minutes: 240, yes: 4, maybe: 1 }],
    };
    expect(closedMessage(c, "").embeds[0].description).toContain("4 yes and 1 maybe");
    expect(closedMessage({ ...c, options: [{ ...c.options[0], yes: 0, maybe: 0 }] }, "").embeds[0].description).toContain("Nobody picked");
  });
});
