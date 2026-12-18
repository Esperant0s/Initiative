"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

export async function saveAvailability(formData: FormData) {
  const { supabase } = await requireUser("/availability");

  let slots: [number, number][] = [];
  try {
    const raw: unknown = JSON.parse(String(formData.get("slots") ?? "[]"));
    if (Array.isArray(raw)) {
      slots = raw.filter(
        (s): s is [number, number] =>
          Array.isArray(s) &&
          Number.isInteger(s[0]) && s[0] >= 0 && s[0] <= 6 &&
          Number.isInteger(s[1]) && s[1] >= 0 && s[1] <= 47,
      );
    }
  } catch {
    redirect("/availability?error=" + encodeURIComponent("Couldn't read that grid. Please try again."));
  }

  const { error } = await supabase.rpc("set_weekly_availability", { slots });
  if (error) redirect("/availability?error=" + encodeURIComponent(error.message));

  revalidatePath("/availability");
  revalidatePath("/dashboard");
  const back = String(formData.get("back") ?? "");
  if (back.startsWith("/groups/")) redirect(back);
  redirect("/availability?saved=1");
}
