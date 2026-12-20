import { BRAND, logoUrl } from "./brand";
import { postToDiscord } from "./reminders";
import { createAdminClient } from "./supabase/admin";
import { formatInZone } from "./timezones";

/** Discord renders <t:…> in each reader's own time zone. */
const t = (iso: string, style: "F" | "R" | "f" = "F") => `<t:${Math.floor(Date.parse(iso) / 1000)}:${style}>`;

const link = (siteUrl: string, path: string) => (siteUrl ? `${siteUrl}${path}` : undefined);

function embed(title: string, description: string, url: string | undefined, color: number, siteUrl: string) {
  return {
    username: BRAND.name,
    avatar_url: logoUrl(siteUrl),
    allowed_mentions: { parse: [] as string[] },
    embeds: [{ title: title.slice(0, 256), description: description.slice(0, 4000), url, color }],
  };
}

export function newPollMessage(
  p: { id: string; title: string; group_id: string; options: number; closes_at: string | null; by: string },
  siteUrl: string,
) {
  const closes = p.closes_at ? ` Voting closes ${t(p.closes_at)} (${t(p.closes_at, "R")}).` : "";
  return embed(
    `🗳️ New poll: ${p.title}`,
    `${p.by} suggested ${p.options} ${p.options === 1 ? "time" : "times"}. Say which ones work for you.${closes}`,
    link(siteUrl, `/groups/${p.group_id}/polls/${p.id}`),
    0x2563eb,
    siteUrl,
  );
}

export function newSessionMessage(
  s: { title: string; group_id: string; starts_at: string; notes?: string | null; repeat?: string | null; by: string },
  siteUrl: string,
) {
  const lines = [
    `${s.by} scheduled **${s.title}** for ${t(s.starts_at)} (${t(s.starts_at, "R")}).`,
    s.repeat ? `🔁 ${s.repeat}.` : "",
    s.notes ? `📝 ${s.notes}` : "",
    "Let everyone know if you're coming on the group page.",
  ];
  return embed(`📅 New session: ${s.title}`, lines.filter(Boolean).join("\n"), link(siteUrl, `/groups/${s.group_id}#sessions`), 0x059669, siteUrl);
}

export type PollNudge = {
  poll_id: string;
  title: string;
  closes_at: string;
  group_id: string;
  group_name: string;
  discord_webhook_url: string | null;
  waiting_on: string[];
  recipients: { name: string; email: string; timezone: string }[];
};

export function nudgeMessage(n: PollNudge, siteUrl: string) {
  return embed(
    `⏰ Last call: ${n.title}`,
    `This poll closes ${t(n.closes_at)} (${t(n.closes_at, "R")}).\nStill waiting on: ${n.waiting_on.join(", ")}.`,
    link(siteUrl, `/groups/${n.group_id}/polls/${n.poll_id}`),
    0xd97706,
    siteUrl,
  );
}

export function nudgeEmail(n: PollNudge, to: { name: string; email: string; timezone: string }, siteUrl: string) {
  const when = formatInZone(new Date(n.closes_at), to.timezone);
  const url = link(siteUrl, `/groups/${n.group_id}/polls/${n.poll_id}`);
  const subject = `Vote before ${when}: ${n.title} (${n.group_name})`;
  const text = [
    `Hi ${to.name},`,
    "",
    `${n.group_name} is picking a date for "${n.title}" and hasn't heard from you yet.`,
    `The poll closes ${when} (${to.timezone.replaceAll("_", " ")}).`,
    "",
    ...(url ? [`Vote here: ${url}`, ""] : []),
    "You can turn off these emails on your dashboard.",
  ].join("\n");
  const html = `<p>Hi ${esc(to.name)},</p>
<p><strong>${esc(n.group_name)}</strong> is picking a date for <strong>${esc(n.title)}</strong> and hasn't heard from you yet.</p>
<p>The poll closes <strong>${esc(when)}</strong> <span style="color:#78716c">(${esc(to.timezone.replaceAll("_", " "))})</span>.</p>
${url ? `<p><a href="${esc(url)}">Vote now</a></p>` : ""}
<p style="color:#78716c;font-size:12px">You can turn off these emails on your dashboard.</p>`;
  return { to: to.email, subject, text, html };
}

export type ClosedPoll = {
  poll_id: string;
  title: string;
  group_id: string;
  group_name: string;
  discord_webhook_url: string | null;
  options: { starts_at: string; duration_minutes: number; yes: number; maybe: number }[];
};

export function closedMessage(c: ClosedPoll, siteUrl: string) {
  const best = c.options[0];
  const result =
    best && best.yes + best.maybe > 0
      ? `Most popular: ${t(best.starts_at)} with ${best.yes} yes${best.maybe ? ` and ${best.maybe} maybe` : ""}.\nThe organiser can schedule it from the poll page.`
      : "Nobody picked a time. Try a new poll with other dates.";
  return embed(`✅ Poll closed: ${c.title}`, result, link(siteUrl, `/groups/${c.group_id}/polls/${c.poll_id}`), 0x57534e, siteUrl);
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Posts to the group's Discord channel if it has a webhook and announcements
 * are on. Never throws: a Discord hiccup mustn't stop someone scheduling.
 */
export async function announce(groupId: string, body: unknown): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("group_settings")
      .select("discord_webhook_url, announce")
      .eq("group_id", groupId)
      .maybeSingle();
    if (data?.discord_webhook_url && data.announce) await postToDiscord(data.discord_webhook_url, body);
  } catch (e) {
    console.error("Discord announcement failed:", (e as Error).message);
  }
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
}
