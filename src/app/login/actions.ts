"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { isValidTimezone } from "@/lib/timezones";

function back(mode: "login" | "signup" | "forgot", params: Record<string, string>): never {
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

/** Emails a password reset link. Says the same thing whether or not the address has an account. */
export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) back("forgot", { error: "Enter the email you signed up with." });

  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/reset-password")}`,
  });
  // Rate limits are worth showing; "no such user" is not reported by Supabase.
  if (error) back("forgot", { error: error.message });

  back("login", {
    message: "If that email has an account, a reset link is on its way. Open it in this same browser.",
  });
}

/** Sets a new password for the signed-in user (after following a reset link). */
export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const fail = (msg: string): never => redirect(`/reset-password?error=${encodeURIComponent(msg)}`);

  if (password.length < 8) fail("Use a password of at least 8 characters.");
  if (password !== confirm) fail("The two passwords don't match.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) back("forgot", { error: "That reset link has expired. Ask for a new one." });

  const { error } = await supabase.auth.updateUser({ password });
  if (error) fail(error.message);

  redirect(`/dashboard?message=${encodeURIComponent("Your password has been changed.")}`);
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
