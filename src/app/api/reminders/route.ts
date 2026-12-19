import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { syncCalendar } from "@/lib/calendar-sync";
import { type ClosedPoll, type PollNudge, closedMessage, nudgeEmail, nudgeMessage } from "@/lib/announce";
import { mailer } from "@/lib/email";
import { type DueReminder, discordMessage, emailFor, postToDiscord } from "@/lib/reminders";
import { SERIES_DAYS_AHEAD, type Series, extendSeries } from "@/lib/series";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Called every few minutes by the database's scheduler (see README).
 * Sends a Discord message and emails for every session whose reminder is due,
 * handles poll deadlines, adds upcoming sessions for repeating schedules,
 * then refreshes a few imported calendars that are more than 6 hours old.
 */
export async function POST(request: NextRequest) {
  if (!authorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("claim_due_reminders");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const send = mailer();
  const results = [];

  for (const r of (data ?? []) as DueReminder[]) {
    let delivered = 0;
    const problems: string[] = [];

    if (r.discord_webhook_url) {
      try {
        await postToDiscord(r.discord_webhook_url, discordMessage(r, siteUrl));
        delivered++;
      } catch (e) {
        problems.push(`discord: ${(e as Error).message}`);
      }
    }

    if (send) {
      for (const to of r.recipients) {
        try {
          await send(emailFor(r, to, siteUrl));
          delivered++;
        } catch (e) {
          problems.push(`email: ${(e as Error).message}`);
        }
      }
    }

    // Nothing got through: release it so the next run tries again.
    if (delivered === 0 && problems.length > 0) {
      await supabase.rpc("unclaim_reminder", { sid: r.session_id });
    }
    results.push({ session: r.session_id, delivered, problems });
  }

  // Poll deadlines: a last-call nudge a day before, then close and post the result.
  const polls = [];
  const { data: nudges } = await supabase.rpc("claim_poll_nudges");
  for (const n of (nudges ?? []) as PollNudge[]) {
    let sent = 0;
    if (n.discord_webhook_url && n.waiting_on.length > 0) {
      try {
        await postToDiscord(n.discord_webhook_url, nudgeMessage(n, siteUrl));
        sent++;
      } catch {}
    }
    if (send) {
      for (const to of n.recipients) {
        try {
          await send(nudgeEmail(n, to, siteUrl));
          sent++;
        } catch {}
      }
    }
    polls.push({ poll: n.poll_id, nudged: sent });
  }
  const { data: closed } = await supabase.rpc("close_due_polls");
  for (const c of (closed ?? []) as ClosedPoll[]) {
    if (c.discord_webhook_url) {
      try {
        await postToDiscord(c.discord_webhook_url, closedMessage(c, siteUrl));
      } catch {}
    }
    polls.push({ poll: c.poll_id, closed: true });
  }

  // Keep repeating sessions filled in a few weeks ahead.
  const extended = [];
  const horizon = new Date(Date.now() + SERIES_DAYS_AHEAD * 24 * 3600_000).toISOString().slice(0, 10);
  const { data: series } = await supabase
    .from("session_series")
    .select("*")
    .or(`generated_until.is.null,generated_until.lt.${horizon}`)
    .or(`until_date.is.null,until_date.gte.${new Date().toISOString().slice(0, 10)}`)
    .limit(50);
  for (const s of (series ?? []) as Series[]) {
    if (s.until_date && s.generated_until && s.generated_until >= s.until_date) continue;
    const problem = await extendSeries(supabase, s);
    extended.push({ series: s.id, ok: problem === null });
  }

  const synced = [];
  const { data: feeds } = await supabase.rpc("calendar_feeds_due", { max_feeds: 3 });
  for (const f of (feeds ?? []) as { user_id: string; url: string; timezone: string }[]) {
    const problem = await syncCalendar(supabase, f.user_id, f.url, f.timezone);
    synced.push({ user: f.user_id, ok: problem === null });
  }

  return NextResponse.json({ checked: new Date().toISOString(), sent: results, polls, seriesExtended: extended, calendarsSynced: synced });
}

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
