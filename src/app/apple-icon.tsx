import { ImageResponse } from "next/og";

// Home-screen icon for iPhones and iPads (they don't use SVG icons).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#1c1917" }}>
        <svg width="140" height="140" viewBox="0 0 64 64">
          <g fill="none" stroke="#fbbf24" strokeWidth="3.5" strokeLinejoin="round">
            <path d="M32 8 53 20v24L32 56 11 44V20Z" />
            <path d="M32 18 45 40H19Z" />
            <path d="M32 8v10M53 20l-8 20M11 20l8 20M45 40l8 4M19 40l-8 4M32 56l-13-16M32 56l13-16" />
          </g>
        </svg>
      </div>
    ),
    size,
  );
}
