import { describe, expect, it } from "vitest";
import { attendanceLine, discordMessage, emailFor, isDiscordWebhook, type DueReminder } from "../reminders";

const r: DueReminder = {
  session_id: "s1",
  title: "Session 13 <Underdark>",
  starts_at: "2026-12-19T00:30:00Z",
  duration_minutes: 240,
  group_id: "g1",
  group_name: "Tuesday Crew",
  discord_webhook_url: "https://discord.com/api/webhooks/1/abc",
  recipients: [],
};

describe("discordMessage", () => {
  it("uses Discord timestamps so everyone sees their own time", () => {
    const m = discordMessage(r, "https://example.app");
    expect(m.embeds[0].description).toContain("<t:1797640200:F>");
    expect(m.embeds[0].description).toContain("<t:1797640200:R>");
    expect(m.embeds[0].url).toBe("https://example.app/groups/g1");
    expect(m.allowed_mentions.parse).toEqual([]);
  });
});

describe("emailFor", () => {
  it("shows the time in the recipient's zone and escapes HTML", () => {
    const ny = emailFor(r, { name: "Bob", email: "b@x.com", timezone: "America/New_York" }, "");
    expect(ny.text).toContain("Fri 18 Dec, 19:30–23:30 (America/New York)");
    const tokyo = emailFor(r, { name: "Kei", email: "k@x.com", timezone: "Asia/Tokyo" }, "");
    expect(tokyo.text).toContain("Sat 19 Dec, 09:30–13:30");
    expect(tokyo.html).toContain("Session 13 &lt;Underdark&gt;");
    expect(tokyo.html).not.toContain("<Underdark>");
  });
});

describe("isDiscordWebhook", () => {
  it("accepts only Discord webhook URLs", () => {
    expect(isDiscordWebhook("https://discord.com/api/webhooks/123/abc-DEF_9")).toBe(true);
    expect(isDiscordWebhook("https://evil.com/api/webhooks/123/abc")).toBe(false);
    expect(isDiscordWebhook("http://discord.com/api/webhooks/123/abc")).toBe(false);
  });
});

describe("RSVPs and notes in reminders", () => {
  const withRsvps: DueReminder = {
    ...r,
    notes: "Bring your character sheet",
    attendance: [
      { name: "Ana", rsvp: "yes" },
      { name: "Bo", rsvp: null },
      { name: "Cy", rsvp: "maybe" },
      { name: "Di", rsvp: "yes" },
    ],
  };

  it("summarises who's coming", () => {
    expect(attendanceLine(withRsvps.attendance!)).toBe("Going: Ana, Di · Maybe: Cy · No answer yet: Bo");
  });

  it("puts the note and attendance in the Discord message", () => {
    const d = discordMessage(withRsvps, "").embeds[0].description;
    expect(d).toContain("Bring your character sheet");
    expect(d).toContain("Going: Ana, Di");
  });

  it("nudges people who haven't answered", () => {
    const bo = emailFor(withRsvps, { name: "Bo", email: "b@x.com", timezone: "UTC", rsvp: null }, "");
    expect(bo.text).toContain("You haven't said if you're coming yet");
    expect(bo.text).toContain("Note: Bring your character sheet");
    const ana = emailFor(withRsvps, { name: "Ana", email: "a@x.com", timezone: "UTC", rsvp: "yes" }, "");
    expect(ana.text).toContain("You said you're going.");
  });
});
