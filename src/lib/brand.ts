/**
 * The Initiative logo: an amber twenty-sided die on a dark square. Every place
 * the logo appears (favicon, home-screen icon, link preview, site header,
 * emails, Discord) draws it from these values so they stay identical.
 * public/logo.png is a 512px render of the same thing, for emails and Discord.
 */
export const BRAND = {
  name: "Initiative",
  background: "#1c1917", // stone-900
  amber: "#fbbf24", // amber-400
  strokeWidth: 3.5,
  /** Paths in a 64×64 box. */
  d20: [
    "M32 8 53 20v24L32 56 11 44V20Z",
    "M32 18 45 40H19Z",
    "M32 8v10M53 20l-8 20M11 20l8 20M45 40l8 4M19 40l-8 4M32 56l-13-16M32 56l13-16",
  ],
} as const;

/** Absolute URL of the PNG logo, for Discord avatars; undefined without a site URL. */
export function logoUrl(siteUrl: string): string | undefined {
  return siteUrl ? `${siteUrl.replace(/\/$/, "")}/logo.png` : undefined;
}
