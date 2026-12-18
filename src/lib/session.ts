import { redirect } from "next/navigation";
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

  return {
    supabase,
    userId,
    displayName: profile?.display_name ?? "adventurer",
    timezone: profile?.timezone ?? "UTC",
    emailReminders: profile?.email_reminders ?? true,
  };
}

export function str(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" ? v : undefined;
}
