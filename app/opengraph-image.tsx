import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Tripzy: turn your trip into an animated 3D globe route video";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/logo.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "radial-gradient(circle at 15% 10%, rgba(61,223,192,0.35), transparent 55%), radial-gradient(circle at 90% 90%, rgba(124,92,255,0.4), transparent 55%), #0A0B0F", color: "#F4F5F7", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} width={88} height={88} style={{ borderRadius: 22 }} alt="" />
          <div style={{ fontSize: 56, fontWeight: 800 }}>Tripzy</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1, letterSpacing: -2 }}>Your trip, but make it a movie.</div>
          <div style={{ fontSize: 34, color: "#A6ABB8" }}>Animated 3D globe route videos with music. Free, no sign-up.</div>
        </div>
        <div style={{ display: "flex", gap: 14, fontSize: 26, color: "#3DDFC0" }}>
          {["Plane", "Train", "Car", "Bike", "Boat", "Walk"].map((m) => (
            <div key={m} style={{ display: "flex", padding: "8px 22px", borderRadius: 999, border: "2px solid rgba(61,223,192,0.5)" }}>{m}</div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
