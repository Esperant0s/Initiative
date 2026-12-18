import { formatRangeInZone } from "./timezones";

export type Recipient = { name: string; email: string; timezone: string };

export type DueReminder = {
  session_id: string;
  title: string;
  starts_at: string;
  duration_minutes: number;
  group_id: string;
  group_name: string;
  discord_webhook_url: string | null;
  recipients: Recipient[];
};

/** Discord shows <t:…> timestamps in each reader's own time zone. */
export function discordMessage(r: DueReminder, siteUrl: string) {
  const unix = Math.floor(new Date(r.starts_at).getTime() / 1000);
  const hours = r.duration_minutes / 60;
  return {
    username: "Party Scheduler",
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: `⚔️ ${r.title}`,
        description: `**${r.group_name}** meets <t:${unix}:F> (<t:${unix}:R>), for about ${hours % 1 ? hours.toFixed(1) : hours} hours.`,
        url: siteUrl ? `${siteUrl}/groups/${r.group_id}` : undefined,
        color: 0x059669,
      },
    ],
  };
}

export function emailFor(r: DueReminder, to: Recipient, siteUrl: string) {
  const when = formatRangeInZone(new Date(r.starts_at), r.duration_minutes, to.timezone);
  const zone = to.timezone.replaceAll("_", " ");
  const link = siteUrl ? `${siteUrl}/groups/${r.group_id}` : "";
  const subject = `Reminder: ${r.title} (${r.group_name})`;
  const text = [
    `Hi ${to.name},`,
    "",
    `${r.group_name} is meeting soon:`,
    `${r.title}: ${when} (${zone})`,
    "",
    ...(link ? [`Group page: ${link}`, ""] : []),
    "You can turn off email reminders on your dashboard.",
  ].join("\n");
  const html = `<p>Hi ${esc(to.name)},</p>
<p><strong>${esc(r.group_name)}</strong> is meeting soon:</p>
<p style="font-size:18px"><strong>${esc(r.title)}</strong><br>${esc(when)} <span style="color:#78716c">(${esc(zone)})</span></p>
${link ? `<p><a href="${esc(link)}">Open the group</a></p>` : ""}
<p style="color:#78716c;font-size:12px">You can turn off email reminders on your dashboard.</p>`;
  return { to: to.email, subject, text, html };
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const WEBHOOK = /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/;
export function isDiscordWebhook(url: string): boolean {
  return WEBHOOK.test(url);
}

export async function postToDiscord(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Discord answered ${res.status}`);
}
