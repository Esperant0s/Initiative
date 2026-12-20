"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CLOCK_COOKIE, parseClockChoice } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import { isValidTimezone } from "@/lib/timezones";

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect("/login");

  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 50);
  const timezone = String(formData.get("timezone") ?? "");
  if (!displayName || !isValidTimezone(timezone)) {
    redirect("/dashboard?error=" + encodeURIComponent("Please enter a name and pick a valid time zone."));
  }

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName, timezone, email_reminders: formData.get("email_reminders") === "on" })
    .eq("id", userId);
  if (error) redirect("/dashboard?error=" + encodeURIComponent(error.message));

  // The clock is a per-browser display choice, so it lives in a cookie rather than the profile.
  const clock = parseClockChoice(String(formData.get("clock") ?? ""));
  const jar = await cookies();
  if (clock === "auto") jar.delete(CLOCK_COOKIE);
  else jar.set(CLOCK_COOKIE, clock, { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" });

  revalidatePath("/dashboard");
  redirect("/dashboard?saved=1");
}
