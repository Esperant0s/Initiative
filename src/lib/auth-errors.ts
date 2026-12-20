/**
 * Supabase's sign-in errors are written for developers ("email rate limit
 * exceeded"). These say what happened and what to do next. `waitSeconds` is
 * set when Supabase names a wait, so the page can count it down.
 */
export type FriendlyAuthError = { message: string; waitSeconds?: number };

type AuthErrorLike = { message?: string; code?: string; status?: number };

export function friendlyAuthError(error: AuthErrorLike, context: "login" | "signup" | "forgot"): FriendlyAuthError {
  const raw = error.message ?? "";
  const code = error.code ?? "";

  // "For security purposes, you can only request this after 37 seconds."
  const wait = /after (\d+) seconds?/i.exec(raw);
  if (wait) {
    const waitSeconds = Number(wait[1]);
    const message =
      context === "login"
        ? "Too many tries in a row. You can try again in {seconds}."
        : `To stop spam, there's a short wait between emails to the same address. You can ask for another ${context === "forgot" ? "reset" : "confirmation"} email in {seconds}.${context === "signup" ? " The first one may already be in your inbox or spam folder." : ""}`;
    return {
      message,
      waitSeconds,
    };
  }
  if (code === "over_email_send_rate_limit" || /email rate limit/i.test(raw)) {
    return {
      message:
        "The site has sent too many emails in the last hour, so it's pausing for a bit. Please try again in about an hour, or ask your group's organiser.",
    };
  }
  if (code === "over_request_rate_limit" || error.status === 429) {
    return { message: "Too many attempts in a short time. Wait a few minutes, then try again." };
  }
  if (code === "invalid_credentials" || /invalid login credentials/i.test(raw)) {
    return { message: "That email and password don't match an account. Check for typos, or reset your password below." };
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(raw)) {
    return {
      message:
        "You haven't confirmed your email yet. Open the link we emailed you (check spam too). No email? Sign up again with the same address to get a new one.",
    };
  }
  if (code === "user_already_exists" || code === "email_exists" || /already (registered|been registered)/i.test(raw)) {
    return { message: "There's already an account with that email. Log in instead, or reset your password if you've forgotten it." };
  }
  if (code === "weak_password" || (/password/i.test(raw) && /weak|pwned|guess/i.test(raw))) {
    return { message: "That password is too easy to guess. Try a longer one, like a few random words together." };
  }
  if (code === "email_address_invalid" || /invalid format|valid email/i.test(raw)) {
    return { message: "That email address doesn't look right. Check it for typos." };
  }
  if (code === "signup_disabled") {
    return { message: "New sign-ups are turned off right now. Ask your group's organiser." };
  }
  return { message: raw || "Something went wrong. Please try again." };
}

/** Fills the "{seconds}" placeholder: "1 second", "45 seconds". */
export function withSeconds(message: string, seconds: number): string {
  return message.replace("{seconds}", `${seconds} second${seconds === 1 ? "" : "s"}`);
}

/** Cookie that keeps what was typed (never the password) so an error doesn't empty the form. */
export const DRAFT_COOKIE = "login_draft";

export function readDraft(value: string | undefined): { email: string; display_name: string } {
  try {
    const v = JSON.parse(value ?? "{}") as Record<string, unknown>;
    return {
      email: typeof v.email === "string" ? v.email.slice(0, 320) : "",
      display_name: typeof v.display_name === "string" ? v.display_name.slice(0, 50) : "",
    };
  } catch {
    return { email: "", display_name: "" };
  }
}
