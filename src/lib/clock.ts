/** 12- or 24-hour clock. Saved per browser in a cookie; "auto" follows the browser's language. */
export const CLOCK_COOKIE = "clock";
export type ClockChoice = "auto" | "12" | "24";

export function parseClockChoice(v: string | undefined | null): ClockChoice {
  return v === "12" || v === "24" ? v : "auto";
}

/** Whether people with this Accept-Language header usually read a 12-hour clock (en-US: yes, en-GB: no). */
export function prefers12Hour(acceptLanguage: string | null | undefined): boolean {
  const first = (acceptLanguage ?? "").split(",")[0]?.split(";")[0]?.trim();
  if (!first || first === "*") return false;
  try {
    const cycle = new Intl.DateTimeFormat(first, { hour: "numeric" }).resolvedOptions().hourCycle;
    return cycle === "h12" || cycle === "h11";
  } catch {
    return false;
  }
}

export function resolveHour12(choice: ClockChoice, acceptLanguage: string | null | undefined): boolean {
  return choice === "auto" ? prefers12Hour(acceptLanguage) : choice === "12";
}
