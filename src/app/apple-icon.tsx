import { ImageResponse } from "next/og";
import { D20 } from "@/components/logo";
import { BRAND } from "@/lib/brand";

// Home-screen icon for iPhones and iPads (they don't use SVG icons).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: BRAND.background }}>
        <D20 size={140} />
      </div>
    ),
    size,
  );
}
