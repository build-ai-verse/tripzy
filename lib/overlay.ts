import type { LngLat } from "./types";
import { clamp, easeOutBack, pointAt, smoothPointAt, smoothWindow, stateAt, type Plan } from "./plan";
import { drawVehicle, type Along, type Sticker } from "./vehicles";
import type { Mode } from "./types";
import { attributionFor } from "./mapStyles";
import { dateRange, formatDate, routeLine, tripDays } from "./trip";

/** Everything drawn on top of the 3D map, in logical (CSS) pixels of the map container. */

export interface Fonts { display: string; body: string }
type Pt = [number, number];
export type Project = (p: LngLat) => Pt;

const INK = "#0A0B0F";
const BRAND = "#3DDFC0";
const SUN = "#FFC94A";
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

/** Deep-space backdrop shown around the globe. */
export function drawSpace(ctx: CanvasRenderingContext2D, lw: number, lh: number) {
  const g = ctx.createRadialGradient(lw / 2, lh * 0.45, 0, lw / 2, lh * 0.45, Math.max(lw, lh) * 0.8);
  g.addColorStop(0, "#14233a");
  g.addColorStop(0.55, "#0b1020");
  g.addColorStop(1, "#05060a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, lw, lh);
  for (let i = 0; i < 140; i++) {
    const x = rand(i * 3.1) * lw, y = rand(i * 7.7 + 1) * lh, r = rand(i * 1.3 + 2) * 1.1 + 0.2;
    ctx.globalAlpha = 0.25 + rand(i * 5.9) * 0.6;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** The user's own vehicle photos, ready to draw, by mode. */
export type Photos = Partial<Record<Mode, Sticker>>;

export function drawOverlay(ctx: CanvasRenderingContext2D, plan: Plan, t: number, project: Project, fonts: Fonts, lw: number, lh: number, photos: Photos = {}) {
  const { trip, timeline } = plan;
  const st = stateAt(plan, t);
  const D = fonts.display, B = fonts.body;
  const color = trip.vehicleColor || "#FF5A5F";

  // ---- stops ----
  plan.stops.forEach((ll, i) => {
    const [x, y] = project(ll);
    if (x < -60 || y < -60 || x > lw + 60 || y > lh + 60) return;
    const stop = trip.stops[i];
    const reached = i < st.reached;
    const age = reached ? t - timeline.arrivals[i] : -1;
    const pop = reached ? easeOutBack(clamp(age / 0.35)) : 0;
    // pulse ring on arrival
    if (reached && age < 1) {
      ctx.beginPath();
      ctx.arc(x, y, 8 + age * 26, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(61,223,192,${0.7 * (1 - age)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, 6.5 + 2 * pop * (1 - clamp(age - 0.35)), 0, Math.PI * 2);
    ctx.fillStyle = reached ? BRAND : "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    if (stop?.emoji) {
      const s = reached ? 0.85 + 0.25 * pop : 0.75;
      ctx.font = `${Math.round(24 * s)}px ${EMOJI}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.globalAlpha = reached ? 1 : 0.6;
      ctx.fillText(stop.emoji, x, y - 12);
      ctx.globalAlpha = 1;
    }
    if (reached && stop) {
      ctx.font = `700 13px ${D}`;
      const w = ctx.measureText(stop.name).width + 20, h = 24;
      ctx.globalAlpha = clamp(age / 0.3);
      rr(ctx, x - w / 2, y + 12, w, h, h / 2, "rgba(10,11,15,0.82)");
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(stop.name, x, y + 12 + h / 2 + 1);
      ctx.globalAlpha = 1;
    }
  });

  // ---- confetti ----
  if (trip.banners.confetti) {
    timeline.arrivals.forEach((a, i) => {
      const age = t - a;
      if (age < 0 || age > 1.4 || !plan.stops[i]) return;
      const [x, y] = project(plan.stops[i]);
      const e = trip.stops[i]?.emoji || "🎉";
      ctx.font = `18px ${EMOJI}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let k = 0; k < 12; k++) {
        const ang = -Math.PI / 2 + (rand(i * 97 + k * 13) - 0.5) * 2.4;
        const sp = 140 + rand(i * 31 + k * 7 + 5) * 160;
        ctx.globalAlpha = 1 - clamp((age - 0.9) / 0.5);
        ctx.fillText(k % 3 === 0 ? "🎉" : e, x + Math.cos(ang) * sp * age, y + Math.sin(ang) * sp * age + 260 * age * age);
      }
      ctx.globalAlpha = 1;
    });
  }

  // ---- vehicle ----
  if (plan.legs.length && t >= timeline.introEnd - 0.5) {
    const leg = plan.legs[st.legIndex];
    const here = project(st.pos);
    // heading from a chord across a stretch of the (smoothed) path, so the sprite turns smoothly
    // through street corners instead of snapping at each vertex
    const span = leg.mode === "walk" || leg.mode === "bike" ? 0.035 : leg.mode === "car" ? 0.02 : 0.006;
    const win = smoothWindow(leg.mode) / 2;
    const f0 = Math.max(0, st.legFrac - span), f1 = Math.min(1, st.legFrac + span);
    const a = project(smoothPointAt(leg, f0, win)), b = project(smoothPointAt(leg, f1, win));
    const dir: Pt = [b[0] - a[0], b[1] - a[1]];
    const angle = Math.hypot(dir[0], dir[1]) > 0.01 ? Math.atan2(dir[1], dir[0]) : 0;
    // coarse heading over a long stretch: decides which way a photo sticker faces, so it doesn't flip on
    // short connectors (station approach, a street corner)
    const c0 = project(pointAt(leg, Math.max(0, st.legFrac - 0.12)).pos), c1 = project(pointAt(leg, Math.min(1, st.legFrac + 0.12)).pos);
    const travelAngle = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 0.5 ? Math.atan2(c1[1] - c0[1], c1[0] - c0[0]) : angle;
    const along: Along = (back) => {
      // walk back along the projected leg until `back` screen pixels are covered
      let prev = here, left = back;
      for (let v = st.vertex; v >= 0; v--) {
        const p = project(leg.coords[v]);
        const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        if (d >= left && d > 0) {
          const u = left / d;
          const q: Pt = [prev[0] + (p[0] - prev[0]) * u, prev[1] + (p[1] - prev[1]) * u];
          return { p: q, angle: Math.atan2(prev[1] - p[1], prev[0] - p[0]) };
        }
        left -= d;
        prev = p;
      }
      return { p: prev, angle };
    };
    drawVehicle(ctx, { mode: leg.mode, pos: here, angle, color, t, legFrac: st.legFrac, along, size: (trip.vehicleSize ?? 1) * (trip.follow && trip.chase ? 1.5 : 1), trainBody: trip.trainBody, photo: photos[leg.mode], travelAngle });
  }

  // ---- chrome ----
  if (t >= timeline.introEnd && t < timeline.outroStart + 0.4 && trip.title) {
    ctx.font = `700 17px ${D}`;
    const w = Math.min(ctx.measureText(trip.title).width + 26, lw - 32);
    rr(ctx, 16, 16, w, 34, 17, "rgba(10,11,15,0.78)");
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(trip.title, 29, 34, w - 26);
  }
  if (trip.showDistance && plan.legs.length && t >= timeline.introEnd) {
    const txt = `${Math.round(st.km).toLocaleString("en-US")} km`;
    ctx.font = `800 17px ${D}`;
    const w = ctx.measureText(txt).width + 26;
    rr(ctx, lw - 16 - w, lh - 54, w, 34, 17, BRAND);
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, lw - 16 - w / 2, lh - 36);
  }
  ctx.font = `500 8.5px ${B}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  const attr = trip.view3d ? `${attributionFor(trip.style)} · Terrain: Mapzen` : attributionFor(trip.style);
  ctx.fillStyle = "rgba(10,11,15,0.6)";
  rr(ctx, 6, lh - 19, ctx.measureText(attr).width + 10, 14, 4, "rgba(10,11,15,0.55)");
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText(attr, 11, lh - 7.5);

  // ---- banners ----
  if (trip.banners.stops && t < timeline.outroStart + 0.3) {
    timeline.arrivals.forEach((a, i) => {
      const age = t - a;
      const dur = i === 0 ? 1.4 : 1.7;
      if (age >= 0 && age <= dur && trip.stops[i]) stopBanner(ctx, plan, i, age, dur, fonts, lw);
    });
  }
  if (trip.banners.intro && t < timeline.introEnd) intro(ctx, plan, t, fonts, lw, lh);
  if (trip.banners.outro && t > timeline.outroStart) outro(ctx, plan, t - timeline.outroStart, fonts, lw, lh);
}

function stopBanner(ctx: CanvasRenderingContext2D, plan: Plan, i: number, age: number, dur: number, fonts: Fonts, lw: number) {
  const stop = plan.trip.stops[i];
  const inS = easeOutBack(clamp(age / 0.4));
  const out = clamp((dur - age) / 0.25);
  const date = formatDate(stop.date);
  ctx.save();
  ctx.font = `800 24px ${fonts.display}`;
  const nameW = ctx.measureText(stop.name).width;
  ctx.font = `600 13px ${fonts.body}`;
  const sub = [date, i === 0 ? "Departure" : i === plan.trip.stops.length - 1 ? "Final stop" : `Stop ${i + 1}`].filter(Boolean).join(" · ");
  const subW = ctx.measureText(sub).width;
  const w = Math.min(lw - 40, 84 + Math.max(nameW, subW) + 22);
  const h = 68;
  ctx.globalAlpha = out;
  ctx.translate(lw / 2, 70 + h / 2);
  ctx.rotate((-2.5 * Math.PI) / 180);
  ctx.scale(inS, inS);
  rr(ctx, -w / 2, -h / 2, w, h, 22, "rgba(10,11,15,0.86)");
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.stroke();
  // emoji bubble
  rr(ctx, -w / 2 + 10, -h / 2 + 10, 48, 48, 16, SUN);
  ctx.font = `28px ${EMOJI}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(stop.emoji || "📍", -w / 2 + 34, 2);
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 24px ${fonts.display}`;
  ctx.fillText(stop.name, -w / 2 + 70, -9, w - 80);
  ctx.fillStyle = BRAND;
  ctx.font = `600 13px ${fonts.body}`;
  ctx.fillText(sub, -w / 2 + 70, 16, w - 80);
  ctx.restore();
}

function intro(ctx: CanvasRenderingContext2D, plan: Plan, t: number, fonts: Fonts, lw: number, lh: number) {
  const { trip } = plan;
  const end = plan.timeline.introEnd;
  const fade = clamp((end - t) / 0.45);
  const pop = 0.6 + 0.4 * easeOutBack(clamp(t / 0.45));
  const look = trip.banners.introLook;
  ctx.save();
  ctx.globalAlpha = fade;
  if (look === "bold") {
    ctx.fillStyle = "rgba(61,223,192,0.92)";
    ctx.fillRect(0, 0, lw, lh);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, lh);
    g.addColorStop(0, "rgba(5,6,10,0.15)");
    g.addColorStop(1, "rgba(5,6,10,0.65)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, lw, lh);
  }
  const title = trip.title || "My trip";
  const sub = [trip.subtitle || routeLine(trip), dateRange(trip)].filter(Boolean).join(" · ");
  const emojis = trip.stops.map((s) => s.emoji).filter(Boolean).slice(0, 6).join(" ");
  const maxW = lw - (look === "bold" ? 56 : 110);
  let size = look === "bold" ? 72 : 48;
  ctx.font = `800 ${size}px ${fonts.display}`;
  while (ctx.measureText(title).width > maxW && size > 22) { size -= 2; ctx.font = `800 ${size}px ${fonts.display}`; }
  const titleW = ctx.measureText(title).width;
  ctx.font = `600 15px ${fonts.body}`;
  const subW = Math.min(maxW, ctx.measureText(sub).width);
  const cw = Math.max(titleW, subW, 170) + 60;
  const ch = size * 1.05 + (emojis ? 46 : 0) + (sub ? 30 : 0) + 48;
  ctx.translate(lw / 2, lh / 2);
  ctx.scale(pop, pop);
  let fg = "#FFFFFF";
  if (look === "postcard") {
    rr(ctx, -cw / 2, -ch / 2, cw, ch, 26, "rgba(10,11,15,0.82)");
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(61,223,192,0.8)";
    ctx.beginPath(); ctx.roundRect(-cw / 2 + 9, -ch / 2 + 9, cw - 18, ch - 18, 18); ctx.stroke();
    ctx.setLineDash([]);
  } else if (look === "ticket") {
    ctx.beginPath(); ctx.roundRect(-cw / 2, -ch / 2, cw, ch, [8, 30, 8, 30]); ctx.fillStyle = SUN; ctx.fill();
    fg = INK;
  } else {
    fg = INK;
  }
  let y = -ch / 2 + 24;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  if (emojis) { ctx.font = `30px ${EMOJI}`; ctx.fillText(emojis, 0, y); y += 46; }
  ctx.fillStyle = fg;
  ctx.font = `800 ${size}px ${fonts.display}`;
  ctx.fillText(title, 0, y);
  y += size * 1.05 + 6;
  if (sub) {
    ctx.font = `600 15px ${fonts.body}`;
    ctx.fillStyle = look === "postcard" ? BRAND : fg;
    ctx.fillText(sub, 0, y, maxW);
  }
  ctx.restore();
}

function outro(ctx: CanvasRenderingContext2D, plan: Plan, age: number, fonts: Fonts, lw: number, lh: number) {
  const { trip } = plan;
  const a = clamp(age / 0.6);
  ctx.save();
  ctx.fillStyle = `rgba(5,6,10,${0.6 * a})`;
  ctx.fillRect(0, 0, lw, lh);
  const pop = easeOutBack(clamp((age - 0.25) / 0.5));
  if (pop <= 0) { ctx.restore(); return; }
  const last = trip.stops[trip.stops.length - 1]?.emoji ?? "✨";
  const stats: [string, string][] = [];
  if (plan.kmTotal > 0) stats.push([Math.round(plan.kmTotal).toLocaleString("en-US"), "km"]);
  stats.push([String(trip.stops.length), trip.stops.length === 1 ? "stop" : "stops"]);
  const days = tripDays(trip);
  if (days) stats.push([String(days), days === 1 ? "day" : "days"]);
  const cw = Math.min(lw - 48, 330), ch = 200;
  ctx.translate(lw / 2, lh / 2);
  ctx.scale(pop, pop);
  rr(ctx, -cw / 2, -ch / 2, cw, ch, 28, "rgba(10,11,15,0.9)");
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(61,223,192,0.6)";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 26px ${fonts.display}`;
  const head = "That's a wrap";
  const hw = ctx.measureText(head).width;
  ctx.fillText(head, -16, -ch / 2 + 24);
  ctx.font = `26px ${EMOJI}`;
  ctx.fillText(last, hw / 2 + 4, -ch / 2 + 22);
  const colW = (cw - 30) / stats.length;
  stats.forEach(([v, l], i) => {
    const x = -cw / 2 + 15 + colW * (i + 0.5);
    ctx.fillStyle = BRAND;
    ctx.font = `800 32px ${fonts.display}`;
    ctx.fillText(v, x, -14, colW - 6);
    ctx.fillStyle = "#9AA1AD";
    ctx.font = `600 13px ${fonts.body}`;
    ctx.fillText(l, x, 24);
  });
  ctx.fillStyle = "#9AA1AD";
  ctx.font = `500 12px ${fonts.body}`;
  ctx.fillText("Made with Tripzy", 0, ch / 2 - 30);
  ctx.restore();
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Font stacks from next/font's CSS variables, so the canvas uses the same faces as the page. */
export function cssFonts(): Fonts {
  const cs = getComputedStyle(document.documentElement);
  const display = cs.getPropertyValue("--font-bricolage").trim() || "system-ui, sans-serif";
  const body = cs.getPropertyValue("--font-geist").trim() || "system-ui, sans-serif";
  return { display, body };
}
