import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { CLOCK_COOKIE, parseClockChoice, resolveHour12 } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user's id, profile and a Supabase client, or a redirect to
 * the login page (coming back to `next` afterwards).
 */
export async function requireUser(next: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) redirect(`/login?next=${encodeURIComponent(next)}`);

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, timezone, email_reminders")
    .eq("id", userId)
    .single();

  const clockChoice = parseClockChoice((await cookies()).get(CLOCK_COOKIE)?.value);
  const hour12 = resolveHour12(clockChoice, (await headers()).get("accept-language"));

  return {
    supabase,
    userId,
    displayName: profile?.display_name ?? "there",
    timezone: profile?.timezone ?? "UTC",
    emailReminders: profile?.email_reminders ?? true,
    /** "auto", "12" or "24", as picked on the dashboard. */
    clockChoice,
    /** Show times on a 12-hour clock (from clockChoice, or the browser's language when "auto"). */
    hour12,
  };
}

export function str(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" ? v : undefined;
}
