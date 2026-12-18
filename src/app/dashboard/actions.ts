"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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

  revalidatePath("/dashboard");
  redirect("/dashboard?saved=1");
}
