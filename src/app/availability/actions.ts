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

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function back(formData: FormData, params: string): never {
  const to = String(formData.get("back") ?? "");
  const qs = new URLSearchParams(params);
  if (to.startsWith("/groups/")) qs.set("back", to);
  redirect(`/availability?${qs}#away`);
}

/** Adds days you can't make anything, whatever your usual week says. */
export async function addAway(formData: FormData) {
  const { supabase, userId } = await requireUser("/availability");
  const startsOn = String(formData.get("starts_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "") || startsOn;
  const note = String(formData.get("note") ?? "").trim().slice(0, 100) || null;

  if (!DATE.test(startsOn) || !DATE.test(endsOn)) back(formData, "error=" + encodeURIComponent("Pick the day you're away."));
  if (endsOn < startsOn) back(formData, "error=" + encodeURIComponent("The last day is before the first day."));

  const { error } = await supabase.from("away_periods").insert({ user_id: userId, starts_on: startsOn, ends_on: endsOn, note });
  if (error) back(formData, "error=" + encodeURIComponent(error.message));
  revalidatePath("/availability");
  back(formData, "away=added");
}

export async function removeAway(formData: FormData) {
  const { supabase } = await requireUser("/availability");
  const { error } = await supabase.from("away_periods").delete().eq("id", String(formData.get("id") ?? ""));
  if (error) back(formData, "error=" + encodeURIComponent(error.message));
  revalidatePath("/availability");
  back(formData, "");
}
