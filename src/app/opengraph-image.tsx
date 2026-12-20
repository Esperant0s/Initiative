import { ImageResponse } from "next/og";
import { D20 } from "@/components/logo";
import { BRAND } from "@/lib/brand";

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
          background: BRAND.background,
          color: "#fafaf9",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <D20 size={120} />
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
