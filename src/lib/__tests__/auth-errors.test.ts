import { describe, expect, it } from "vitest";
import { friendlyAuthError, withSeconds } from "../auth-errors";

describe("friendlyAuthError", () => {
  it("turns the per-address wait into a countdown", () => {
    const e = friendlyAuthError(
      { message: "For security purposes, you can only request this after 37 seconds.", code: "over_email_send_rate_limit", status: 429 },
      "signup",
    );
    expect(e.waitSeconds).toBe(37);
    expect(withSeconds(e.message, 37)).toContain("confirmation email in 37 seconds");
    expect(withSeconds(e.message, 1)).toContain("in 1 second.");
  });

  it("explains the hourly email limit without a countdown", () => {
    const e = friendlyAuthError({ message: "email rate limit exceeded", code: "over_email_send_rate_limit", status: 429 }, "signup");
    expect(e.waitSeconds).toBeUndefined();
    expect(e.message).toMatch(/about an hour/);
  });

  it("rewrites common sign-in mistakes", () => {
    expect(friendlyAuthError({ message: "Invalid login credentials", code: "invalid_credentials" }, "login").message).toMatch(/don't match/);
    expect(friendlyAuthError({ message: "Email not confirmed" }, "login").message).toMatch(/confirmed your email/);
    expect(friendlyAuthError({ message: "User already registered", code: "user_already_exists" }, "signup").message).toMatch(/already an account/);
  });

  it("falls back to Supabase's own words", () => {
    expect(friendlyAuthError({ message: "Something odd" }, "login").message).toBe("Something odd");
  });
});
