import { type FeedSession, sessionsToIcs } from "@/lib/ics-export";
import { createAdminClient } from "@/lib/supabase/admin";

/** Calendar feed of your sessions. Calendar apps poll this link. */
export async function GET(_request: Request, ctx: RouteContext<"/api/calendar/[token]">) {
  const { token } = await ctx.params;
  const clean = token.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{64}$/.test(clean)) return new Response("Not found", { status: 404 });

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("sessions_for_calendar_token", { tok: clean });
  if (error) return new Response("Calendar unavailable", { status: 500 });

  // An unknown token and a token with no sessions look the same from outside.
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  return new Response(sessionsToIcs((data ?? []) as FeedSession[], siteUrl), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="sessions.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
}
