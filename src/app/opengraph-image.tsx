import { ImageResponse } from "next/og";

// The picture shown when an Initiative link is pasted into Discord, iMessage and so on.
export const alt = "Initiative: find a time that works for the whole group";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 96,
          background: "#1c1917",
          color: "#fafaf9",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <svg width="120" height="120" viewBox="0 0 64 64">
            <g fill="none" stroke="#fbbf24" strokeWidth="3.5" strokeLinejoin="round">
              <path d="M32 8 53 20v24L32 56 11 44V20Z" />
              <path d="M32 18 45 40H19Z" />
              <path d="M32 8v10M53 20l-8 20M11 20l8 20M45 40l8 4M19 40l-8 4M32 56l-13-16M32 56l13-16" />
            </g>
          </svg>
          <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>Initiative</div>
        </div>
        <div style={{ marginTop: 40, fontSize: 48, color: "#d6d3d1", lineHeight: 1.25 }}>
          Find a time that works for the whole group.
        </div>
        <div style={{ marginTop: 24, fontSize: 32, color: "#a8a29e" }}>
          Availability, date polls and reminders for D&amp;D and game nights.
        </div>
      </div>
    ),
    size,
  );
}
