import { BRAND } from "@/lib/brand";

/** The die on its dark rounded square. Fixed colours, so it looks the same in light and dark mode. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="14" fill={BRAND.background} />
      <g fill="none" stroke={BRAND.amber} strokeWidth={BRAND.strokeWidth} strokeLinejoin="round">
        {BRAND.d20.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}

/** Just the die, for drawing on an existing dark background (link previews, icons). */
export function D20({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <g fill="none" stroke={BRAND.amber} strokeWidth={BRAND.strokeWidth} strokeLinejoin="round">
        {BRAND.d20.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
