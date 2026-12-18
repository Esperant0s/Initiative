"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { isValidTimezone } from "@/lib/timezones";

function back(mode: "login" | "signup", params: Record<string, string>): never {
  const qs = new URLSearchParams({ mode, ...params });
  redirect(`/login?${qs}`);
}

export async function logIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back("login", { error: error.message, next });

  redirect(next);
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 50);
  const tzRaw = String(formData.get("timezone") ?? "UTC");
  const timezone = isValidTimezone(tzRaw) ? tzRaw : "UTC";
  const next = safeNext(formData.get("next"));

  if (!displayName) back("signup", { error: "Please enter a display name.", next });
  if (password.length < 8) back("signup", { error: "Use a password of at least 8 characters.", next });

  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName, timezone },
      emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) back("signup", { error: error.message, next });

  // With email confirmation on (Supabase's default) there is no session yet.
  if (!data.session) back("login", { message: "Check your email for a link to confirm your account.", next });

  redirect(next);
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
