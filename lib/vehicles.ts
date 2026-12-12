import type { Facing, Mode, TrainBody } from "./types";
import { AXLES, SPRITE_H, SPRITE_W, carSprite } from "./carSprite";
import { shade } from "./color";

export { shade };

/**
 * Top-down vehicle illustrations drawn with Canvas 2D (no image assets, so nothing to license and
 * they stay sharp at any export size). Every vehicle faces +x; the caller rotates the context.
 */

type Pt = [number, number];
export interface Along {
  /** position and heading `back` pixels behind the vehicle along the route (screen space) */
  (back: number): { p: Pt; angle: number };
}

export interface VehicleArgs {
  mode: Mode;
  pos: Pt;
  angle: number;
  color: string;
  /** seconds, for small animations (pedalling, bobbing, wake) */
  t: number;
  /** 0..1 progress through the current leg (plane altitude) */
  legFrac: number;
  along: Along;
  /** user scale, 1 = default */
  size?: number;
  trainBody?: TrainBody;
  /** the user's own photo for this mode, drawn upright as a sticker instead of the illustration */
  photo?: Sticker;
  /** heading over a long stretch of the route (which way a photo faces) */
  travelAngle?: number;
}

export interface Sticker {
  canvas: HTMLCanvasElement;
  facing: Facing;
}

const DARK = "#1a1f29";
const GLASS = "#1d2a3a";
const TYRE = "#111317";


function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function withShadow(ctx: CanvasRenderingContext2D, blur: number, ox: number, oy: number, alpha: number, draw: () => void) {
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${alpha})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = ox;
  ctx.shadowOffsetY = oy;
  draw();
  ctx.restore();
}

export function drawVehicle(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  if (a.photo) return sticker(ctx, a, a.photo);
  // trains space their carriages along the route themselves, so they take the size directly
  if (a.mode === "train") return train(ctx, a);
  const k = a.size ?? 1;
  ctx.save();
  ctx.translate(a.pos[0], a.pos[1]);
  ctx.scale(k, k);
  ctx.translate(-a.pos[0], -a.pos[1]);
  switch (a.mode) {
    case "car": car(ctx, a); break;
    case "bike": bike(ctx, a); break;
    case "boat": boat(ctx, a); break;
    case "walk": walker(ctx, a); break;
    default: plane(ctx, a);
  }
  ctx.restore();
}

/* ------------------------------ user photo ------------------------------ */

function sticker(ctx: CanvasRenderingContext2D, a: VehicleArgs, st: Sticker) {
  const k = a.size ?? 1;
  const c = st.canvas;
  let h = 64 * k;
  let w = (h * c.width) / c.height;
  if (w > 130 * k) { w = 130 * k; h = (w * c.height) / c.width; }
  const heading = a.travelAngle ?? a.angle;
  const movingLeft = Math.cos(heading) < 0;
  const flip = (st.facing === "right") === movingLeft;
  const air = a.mode === "plane" ? Math.sin(Math.PI * a.legFrac) * 26 * k : 0;
  const bob = a.mode === "plane" ? 0 : a.mode === "boat" ? Math.sin(a.t * 3) * 2 : Math.abs(Math.sin(a.t * 9)) * -1.6 * k;
  const [x, y] = a.pos;
  // ground shadow + a dot on the route so it's clear where the ride is
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${0.32 - air / (26 * k) * 0.15})`;
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.42 * (1 - air / (80 * k)), 5 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(x, y - h / 2 + 4 * k - air + bob);
  ctx.rotate(Math.max(-0.12, Math.min(0.12, Math.sin(heading) * (movingLeft ? -0.12 : 0.12))));
  if (flip) ctx.scale(-1, 1);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.drawImage(c, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/* ------------------------------ car ------------------------------ */

/**
 * Simple drawn stand-in for the car picture (carSprite.ts), used only for the first frames while the
 * picture is still loading.
 */
function carFallback(ctx: CanvasRenderingContext2D, color: string) {
  // tyres, set wide at the corners for the planted stance
  ctx.fillStyle = TYRE;
  for (const [x, y] of [[9, -9.5], [9, 6.5], [-13, -9.5], [-13, 6.5]] as Pt[]) { rr(ctx, x, y, 7, 3, 1.2); ctx.fill(); }
  // body: long bonnet, rounded nose, squarer hatch tail
  const g = ctx.createLinearGradient(0, -8, 0, 8);
  g.addColorStop(0, shade(color, 0.28));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -0.32));
  rr(ctx, -17, -8, 34, 16, [3.5, 4.5, 4.5, 3.5]);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = shade(color, -0.5);
  ctx.stroke();
  // bonnet creases running from the windscreen to the headlamps
  ctx.strokeStyle = shade(color, -0.28);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(7.5, -4); ctx.lineTo(15, -3);
  ctx.moveTo(7.5, 4); ctx.lineTo(15, 3);
  ctx.stroke();
  // raked windscreen and short rear glass
  ctx.fillStyle = GLASS;
  ctx.beginPath(); ctx.moveTo(1.5, -5.8); ctx.lineTo(7.5, -4.8); ctx.lineTo(7.5, 4.8); ctx.lineTo(1.5, 5.8); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-14, -5.2); ctx.lineTo(-10.5, -5.5); ctx.lineTo(-10.5, 5.5); ctx.lineTo(-14, 5.2); ctx.closePath(); ctx.fill();
  // gloss-black floating roof, narrower than the body so the shoulders keep the paint colour
  const roof = ctx.createLinearGradient(0, -5.6, 0, 5.6);
  roof.addColorStop(0, "#2b313b");
  roof.addColorStop(0.45, "#14171d");
  roof.addColorStop(1, "#0b0d11");
  rr(ctx, -10.5, -5.6, 12.4, 11.2, 2.4);
  ctx.fillStyle = roof;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.moveTo(-9, -4); ctx.lineTo(0.5, -4); ctx.stroke();
  // shark-fin antenna
  ctx.fillStyle = "#05070a";
  ctx.beginPath(); ctx.ellipse(-9.3, 0, 1.6, 0.75, 0, 0, Math.PI * 2); ctx.fill();
  // windscreen glint
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(3.5, -3.9); ctx.lineTo(6.2, -3.4); ctx.stroke();
  // black mirrors (match the roof)
  ctx.fillStyle = "#14171d";
  rr(ctx, 2, -9.8, 2.6, 2, 1); ctx.fill();
  rr(ctx, 2, 7.8, 2.6, 2, 1); ctx.fill();
  // front: swept-back headlamps joined by a gloss-black band across the nose
  ctx.fillStyle = DARK;
  rr(ctx, 15.4, -4.2, 1.4, 8.4, 0.7); ctx.fill();
  ctx.fillStyle = "#EAF4FF";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(12.6, 7.5 * s); ctx.lineTo(15.6, 6.6 * s); ctx.lineTo(16.6, 4.4 * s); ctx.lineTo(13.8, 5.2 * s);
    ctx.closePath(); ctx.fill();
  }
  // rear: black tailgate strip between wrap-around tail lamps
  ctx.fillStyle = DARK;
  rr(ctx, -17.1, -4.4, 1.3, 8.8, 0.5); ctx.fill();
  ctx.fillStyle = "#FF3B3B";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-16.9, 4.6 * s); ctx.lineTo(-15.9, 7 * s); ctx.lineTo(-13.8, 7.6 * s); ctx.lineTo(-14.4, 5.6 * s);
    ctx.closePath(); ctx.fill();
  }
}

/** Car length on screen in drawing units (before the vehicle size), and the picture's scale to it. */
const CAR_LEN = 38;
const CAR_K = CAR_LEN / SPRITE_W;

/** Shortest signed angle from b to a, in (-pi, pi]. */
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Most the front wheels turn, as on a real car (about 35 degrees). */
const MAX_STEER = 0.6;

/**
 * The car turns like a real one (bicycle model): the front axle rides on the road at the car's position and
 * the rear axle follows on the road one wheelbase behind, so the body points from rear axle to front axle
 * and cuts slightly inside each bend. The front wheels point along the road under them, which gives the
 * true steering angle for the curve. Everything comes from the road geometry at this instant, so a frame
 * is the same in the preview and the export.
 */
function car(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  const k = a.size ?? 1;
  const px = (x: number) => (x - SPRITE_W / 2) * CAR_K;
  const py = (y: number) => (y - 88) * CAR_K;
  const wheelbase = (AXLES.front - AXLES.rear) * CAR_K * 1.15 * k; // screen pixels
  const [fx, fy] = a.pos;
  // body heading: from the rear axle (on the road, behind) to the front axle. Right at the start of a leg
  // there is less than a wheelbase of road behind; blend from the road's heading until there is.
  const rear = a.along(wheelbase).p;
  const chord = Math.hypot(fx - rear[0], fy - rear[1]);
  const settled = Math.max(0, Math.min(1, (chord - wheelbase * 0.3) / (wheelbase * 0.5)));
  const bodyAngle = a.angle + angleDiff(Math.atan2(fy - rear[1], fx - rear[0]), a.angle) * settled;
  // front wheels: the road's direction at the front axle, over a short stretch so a polyline vertex
  // doesn't flick the wheels
  const near = a.along(wheelbase * 0.35).p;
  const roadAngle = Math.hypot(fx - near[0], fy - near[1]) > wheelbase * 0.1 ? Math.atan2(fy - near[1], fx - near[0]) : bodyAngle;
  const steer = Math.max(-MAX_STEER, Math.min(MAX_STEER, angleDiff(roadAngle, bodyAngle) * settled));
  // brake lights while the car slows into a stop (the ride eases out over the end of each leg)
  const braking = a.legFrac > 0.8 && a.legFrac < 1;

  ctx.save();
  // pivot on the front axle, which is the point on the road
  ctx.translate(fx, fy);
  ctx.rotate(bodyAngle);
  ctx.scale(1.15, 1.15);
  ctx.translate(-px(AXLES.front), 0);
  // headlight beams, fixed to the body like real headlamps
  const beam = ctx.createLinearGradient(19, 0, 48, 0);
  beam.addColorStop(0, "rgba(255,246,200,0.35)");
  beam.addColorStop(1, "rgba(255,246,200,0)");
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(19, -6); ctx.lineTo(48, -13); ctx.lineTo(48, 13); ctx.lineTo(19, 6); ctx.closePath(); ctx.fill();

  const sprite = carSprite(a.color);
  if (!sprite) {
    withShadow(ctx, 6, 2, 3, 0.45, () => carFallback(ctx, a.color));
    ctx.restore();
    return;
  }
  // wheels under the body: rear fixed, front turned by the steering
  ctx.fillStyle = TYRE;
  const wheel = (x: number, y: number, rot: number) => {
    ctx.save();
    ctx.translate(px(x), py(y));
    ctx.rotate(rot);
    rr(ctx, -3.4, -1.5, 6.8, 3, 1.2);
    ctx.fill();
    ctx.restore();
  };
  for (const s of [-1, 1]) {
    wheel(AXLES.rear, 88 + s * AXLES.track, 0);
    wheel(AXLES.front, 88 + s * AXLES.track, steer);
  }
  withShadow(ctx, 6, 2, 3, 0.45, () => ctx.drawImage(sprite, -CAR_LEN / 2, py(-12), CAR_LEN, SPRITE_H * CAR_K));
  if (braking) {
    const x = px(20);
    const glow = ctx.createRadialGradient(x, 0, 0, x, 0, 9);
    glow.addColorStop(0, "rgba(255,40,60,0.55)");
    glow.addColorStop(1, "rgba(255,40,60,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 9, -9, 9, 18);
  }
  ctx.restore();
}

/* ------------------------------ train ------------------------------ */

function train(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  const k = 1.15 * (a.size ?? 1);
  const body = a.trainBody ?? "express";
  const spec = body === "bullet" ? { len: 32, gap: 1.2, n: 5 } : body === "metro" ? { len: 26, gap: 1.5, n: 4 } : { len: 30, gap: 3, n: 4 };
  // draw from the back so the lead car is on top
  for (let i = spec.n - 1; i >= 0; i--) {
    const { p, angle } = i === 0 ? { p: a.pos, angle: a.angle } : a.along(i * (spec.len + spec.gap) * k);
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(angle);
    ctx.scale(k, k);
    withShadow(ctx, 5, 2, 3, 0.4, () => {
      if (body === "bullet") i === 0 ? bulletNose(ctx, a.color) : bulletCar(ctx, a.color, i === spec.n - 1);
      else if (body === "metro") metroCar(ctx, a.color, i === 0, i === spec.n - 1);
      else i === 0 ? loco(ctx, a.color) : carriage(ctx, a.color);
    });
    ctx.restore();
  }
}

/** Long tapered high-speed nose, white with the ride colour as the livery stripe. */
function bulletNose(ctx: CanvasRenderingContext2D, color: string) {
  const g = ctx.createLinearGradient(0, -6, 0, 6);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(1, "#C9CFD8");
  ctx.beginPath();
  ctx.moveTo(-16, -6);
  ctx.lineTo(2, -6);
  ctx.bezierCurveTo(13, -6, 21, -3, 24, 0);
  ctx.bezierCurveTo(21, 3, 13, 6, 2, 6);
  ctx.lineTo(-16, 6);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#8a93a0";
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // livery stripe sweeping into the nose
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-16, -6); ctx.lineTo(2, -6); ctx.bezierCurveTo(10, -6, 16, -4.4, 19, -2.6); ctx.lineTo(17, -2.4); ctx.bezierCurveTo(12, -4.2, 8, -4.4, 2, -4.4); ctx.lineTo(-16, -4.4); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-16, 6); ctx.lineTo(2, 6); ctx.bezierCurveTo(10, 6, 16, 4.4, 19, 2.6); ctx.lineTo(17, 2.4); ctx.bezierCurveTo(12, 4.2, 8, 4.4, 2, 4.4); ctx.lineTo(-16, 4.4); ctx.closePath(); ctx.fill();
  // cockpit glass
  ctx.fillStyle = GLASS;
  ctx.beginPath(); ctx.ellipse(12.5, 0, 4.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.moveTo(10.5, -1.4); ctx.lineTo(13.5, -1.6); ctx.stroke();
  ctx.fillStyle = "#FFF6D5";
  rr(ctx, 22, -0.8, 1.4, 1.6, 0.6); ctx.fill();
}

function bulletCar(ctx: CanvasRenderingContext2D, color: string, tail: boolean) {
  rr(ctx, -16, -6, 32, 12, tail ? [6, 3, 3, 6] : 3);
  const g = ctx.createLinearGradient(0, -6, 0, 6);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(1, "#C9CFD8");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#8a93a0"; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(-16, -6, 32, 1.6);
  ctx.fillRect(-16, 4.4, 32, 1.6);
  ctx.fillStyle = "rgba(0,0,0,0.1)";
  ctx.fillRect(-14, -0.5, 28, 1);
}

/** Boxy suburban/metro car: brushed metal with a colour band; the lead car gets a glass cab. */
function metroCar(ctx: CanvasRenderingContext2D, color: string, front: boolean, back: boolean) {
  rr(ctx, -13, -6.5, 26, 13, [back ? 3 : 1.5, front ? 3 : 1.5, front ? 3 : 1.5, back ? 3 : 1.5]);
  const g = ctx.createLinearGradient(0, -6.5, 0, 6.5);
  g.addColorStop(0, "#EEF1F4");
  g.addColorStop(0.5, "#C3C9D1");
  g.addColorStop(1, "#9AA2AD");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#6f7885"; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(-13, -6.5, 26, 2.2);
  ctx.fillRect(-13, 4.3, 26, 2.2);
  // roof AC units
  ctx.fillStyle = "#8b939e";
  rr(ctx, -9, -2.5, 6, 5, 1); ctx.fill();
  rr(ctx, 3, -2.5, 6, 5, 1); ctx.fill();
  if (front) {
    ctx.fillStyle = GLASS;
    rr(ctx, 10.5, -4.5, 2.5, 9, 1); ctx.fill();
    ctx.fillStyle = "#FFF6D5";
    rr(ctx, 12.6, -5, 0.9, 2, 0.4); ctx.fill();
    rr(ctx, 12.6, 3, 0.9, 2, 0.4); ctx.fill();
  }
}

function loco(ctx: CanvasRenderingContext2D, color: string) {
  const g = ctx.createLinearGradient(0, -6, 0, 6);
  g.addColorStop(0, shade(color, 0.2));
  g.addColorStop(1, shade(color, -0.3));
  ctx.beginPath();
  ctx.moveTo(-15, -6);
  ctx.lineTo(8, -6);
  ctx.quadraticCurveTo(17, -5, 17, 0);
  ctx.quadraticCurveTo(17, 5, 8, 6);
  ctx.lineTo(-15, 6);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.5);
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // cab glass
  ctx.fillStyle = GLASS;
  ctx.beginPath(); ctx.moveTo(9, -4.5); ctx.quadraticCurveTo(14.5, -3.5, 14.5, 0); ctx.quadraticCurveTo(14.5, 3.5, 9, 4.5); ctx.closePath(); ctx.fill();
  // roof equipment
  ctx.fillStyle = "#C9CED6";
  rr(ctx, -11, -3, 14, 6, 2); ctx.fill();
  ctx.strokeStyle = DARK; ctx.lineWidth = 0.6;
  for (let x = -9; x < 3; x += 3) { ctx.beginPath(); ctx.moveTo(x, -3); ctx.lineTo(x, 3); ctx.stroke(); }
  ctx.fillStyle = "#FFF6D5";
  rr(ctx, 16, -1.2, 1.5, 2.4, 0.6); ctx.fill();
}

function carriage(ctx: CanvasRenderingContext2D, color: string) {
  rr(ctx, -15, -6, 30, 12, 3);
  const g = ctx.createLinearGradient(0, -6, 0, 6);
  g.addColorStop(0, "#F7F8FA");
  g.addColorStop(1, "#BFC5CE");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#7d8693";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // coloured stripes along the sides and a roof line
  ctx.fillStyle = color;
  ctx.fillRect(-15, -6, 30, 1.6);
  ctx.fillRect(-15, 4.4, 30, 1.6);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(-13, -0.6, 26, 1.2);
  // couplers
  ctx.fillStyle = DARK;
  ctx.fillRect(15, -1, 2, 2);
}

/* ------------------------------ bike ------------------------------ */

function bike(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  const pedal = Math.sin(a.t * 12);
  ctx.save();
  ctx.translate(a.pos[0], a.pos[1]);
  ctx.rotate(a.angle);
  ctx.scale(1.25, 1.25);
  withShadow(ctx, 4, 2, 3, 0.45, () => {
    // wheels (seen from above: thin dark bars)
    ctx.strokeStyle = TYRE;
    ctx.lineCap = "round";
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(16, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-6, 0); ctx.stroke();
    // frame
    ctx.strokeStyle = "#C9CED6";
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.stroke();
    // handlebar
    ctx.strokeStyle = DARK;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(9, -5.5); ctx.lineTo(9, 5.5); ctx.stroke();
    // legs (pedalling)
    ctx.strokeStyle = "#2b3340";
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-3, -2.5); ctx.lineTo(1 + 3 * pedal, -3.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3, 2.5); ctx.lineTo(1 - 3 * pedal, 3.2); ctx.stroke();
    // arms
    ctx.strokeStyle = "#E8B894";
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(1, -4.5); ctx.lineTo(9, -5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1, 4.5); ctx.lineTo(9, 5); ctx.stroke();
    // torso (jersey)
    const g = ctx.createLinearGradient(0, -5, 0, 5);
    g.addColorStop(0, shade(a.color, 0.25));
    g.addColorStop(1, shade(a.color, -0.25));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(-1, 0, 6, 5, 0, 0, Math.PI * 2); ctx.fill();
    // helmet
    ctx.fillStyle = "#F4F5F7";
    ctx.beginPath(); ctx.ellipse(3.5, 0, 3.4, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = a.color;
    ctx.fillRect(1.5, -0.6, 4.5, 1.2);
  });
  ctx.restore();
}

/* ------------------------------ boat ------------------------------ */

function boat(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  ctx.save();
  ctx.translate(a.pos[0], a.pos[1]);
  ctx.rotate(a.angle + Math.sin(a.t * 2.2) * 0.04);
  ctx.scale(1.2, 1.2);
  // wake: two foamy trails spreading behind
  for (let k = 0; k < 7; k++) {
    const x = -18 - k * 7;
    const spread = 6 + k * 3.2;
    const alpha = 0.55 * (1 - k / 7);
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 2.2 - k * 0.2;
    ctx.lineCap = "round";
    const wob = Math.sin(a.t * 6 + k) * 1.2;
    ctx.beginPath(); ctx.moveTo(x + 4, -spread + 2 + wob); ctx.lineTo(x, -spread - 1 + wob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 4, spread - 2 - wob); ctx.lineTo(x, spread + 1 - wob); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath(); ctx.ellipse(-24, 0, 10, 3, 0, 0, Math.PI * 2); ctx.fill();
  withShadow(ctx, 5, 2, 3, 0.4, () => {
    // hull
    ctx.beginPath();
    ctx.moveTo(-18, -8);
    ctx.lineTo(6, -8);
    ctx.quadraticCurveTo(18, -7, 23, 0);
    ctx.quadraticCurveTo(18, 7, 6, 8);
    ctx.lineTo(-18, 8);
    ctx.quadraticCurveTo(-20, 0, -18, -8);
    ctx.closePath();
    ctx.fillStyle = "#F7F8FA";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = a.color;
    ctx.stroke();
  });
  // deck
  ctx.fillStyle = "#D9B98A";
  ctx.beginPath();
  ctx.moveTo(-16, -6); ctx.lineTo(6, -6); ctx.quadraticCurveTo(15, -5, 19, 0); ctx.quadraticCurveTo(15, 5, 6, 6); ctx.lineTo(-16, 6); ctx.closePath();
  ctx.fill();
  // cabin
  const g = ctx.createLinearGradient(0, -5, 0, 5);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(1, "#CDD3DB");
  rr(ctx, -10, -5, 14, 10, 3);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = GLASS;
  rr(ctx, 1, -4, 2.5, 8, 1); ctx.fill();
  ctx.fillStyle = a.color;
  rr(ctx, -8, -3, 6, 6, 1.5); ctx.fill();
  ctx.restore();
}

/* ------------------------------ plane ------------------------------ */

function plane(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  const alt = Math.sin(Math.PI * Math.max(0, Math.min(1, a.legFrac)));
  const s = 1.15 + 0.35 * alt;
  // ground shadow drifts away as the plane climbs
  ctx.save();
  ctx.translate(a.pos[0] + 5 + 16 * alt, a.pos[1] + 7 + 22 * alt);
  ctx.rotate(a.angle);
  ctx.scale(s * 0.9, s * 0.9);
  ctx.globalAlpha = 0.28 - 0.1 * alt;
  ctx.filter = `blur(${1 + 2 * alt}px)`;
  planeShape(ctx, "#000", "#000", true);
  ctx.restore();

  ctx.save();
  ctx.translate(a.pos[0], a.pos[1]);
  ctx.rotate(a.angle);
  ctx.scale(s, s);
  planeShape(ctx, "#F7F8FA", a.color, false);
  ctx.restore();
}

function planeShape(ctx: CanvasRenderingContext2D, body: string, accent: string, flat: boolean) {
  const fill = (c: string) => { ctx.fillStyle = c; ctx.fill(); };
  // wings (swept)
  ctx.beginPath();
  ctx.moveTo(4, -2.5); ctx.lineTo(-6, -21); ctx.lineTo(-10, -21); ctx.lineTo(-5, -2.5);
  ctx.lineTo(-5, 2.5); ctx.lineTo(-10, 21); ctx.lineTo(-6, 21); ctx.lineTo(4, 2.5); ctx.closePath();
  fill(flat ? body : "#DDE2E8");
  // tailplane
  ctx.beginPath();
  ctx.moveTo(-15, -1.5); ctx.lineTo(-21, -8); ctx.lineTo(-23, -8); ctx.lineTo(-20, -1.5);
  ctx.lineTo(-20, 1.5); ctx.lineTo(-23, 8); ctx.lineTo(-21, 8); ctx.lineTo(-15, 1.5); ctx.closePath();
  fill(flat ? body : "#DDE2E8");
  if (!flat) {
    // engines
    ctx.fillStyle = "#9AA3AF";
    rr(ctx, -3, -12, 7, 3, 1.5); ctx.fill();
    rr(ctx, -3, 9, 7, 3, 1.5); ctx.fill();
    // wingtips in the accent colour
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.moveTo(-6, -21); ctx.lineTo(-10, -21); ctx.lineTo(-9.2, -19); ctx.lineTo(-5.4, -19.5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-6, 21); ctx.lineTo(-10, 21); ctx.lineTo(-9.2, 19); ctx.lineTo(-5.4, 19.5); ctx.closePath(); ctx.fill();
  }
  // fuselage
  ctx.beginPath();
  ctx.moveTo(-24, -1.6);
  ctx.lineTo(14, -3.2);
  ctx.quadraticCurveTo(22, -2.6, 22, 0);
  ctx.quadraticCurveTo(22, 2.6, 14, 3.2);
  ctx.lineTo(-24, 1.6);
  ctx.closePath();
  if (flat) { fill(body); return; }
  const g = ctx.createLinearGradient(0, -3.2, 0, 3.2);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(1, "#C3CAD3");
  fill(g as unknown as string);
  // tail fin (seen from above as a stripe) and cheatline
  ctx.fillStyle = accent;
  rr(ctx, -25, -1, 9, 2, 1); ctx.fill();
  ctx.fillRect(-14, -0.5, 28, 1);
  // cockpit
  ctx.fillStyle = GLASS;
  ctx.beginPath(); ctx.moveTo(17, -1.8); ctx.quadraticCurveTo(20.5, -1.2, 20.5, 0); ctx.quadraticCurveTo(20.5, 1.2, 17, 1.8); ctx.closePath(); ctx.fill();
}

/* ------------------------------ walker ------------------------------ */

function walker(ctx: CanvasRenderingContext2D, a: VehicleArgs) {
  // a hiker seen from above and a little behind (faces +x): legs and arms swing in opposition,
  // shoulders sway with each step, backpack on top so the behind-camera reads it as "walking away"
  const ph = a.t * 9;
  const step = Math.sin(ph);
  const sway = Math.sin(ph) * 0.06;
  ctx.save();
  ctx.translate(a.pos[0], a.pos[1]);
  ctx.rotate(a.angle);
  ctx.scale(1.9, 1.9);
  // soft ground shadow, stretched a little behind
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath(); ctx.ellipse(-1.5, 1.2, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
  withShadow(ctx, 3, 1.5, 2, 0.4, () => {
    ctx.lineCap = "round";
    // legs (hips at x=-1): the front foot swings ahead of the body, the back one trails
    ctx.strokeStyle = "#2b3340";
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-1, -2); ctx.lineTo(-1 + 6 * step, -2.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-1, 2); ctx.lineTo(-1 - 6 * step, 2.4); ctx.stroke();
    // shoes
    ctx.fillStyle = "#f4f4f4";
    ctx.beginPath(); ctx.arc(-1 + 6 * step, -2.4, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-1 - 6 * step, 2.4, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(sway);
    // arms swing opposite the legs
    ctx.strokeStyle = shade(a.color, -0.15);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -5.2); ctx.lineTo(-4.5 * step, -6.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 5.2); ctx.lineTo(4.5 * step, 6.4); ctx.stroke();
    ctx.fillStyle = "#e0b48f";
    ctx.beginPath(); ctx.arc(-4.5 * step, -6.4, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.5 * step, 6.4, 1.2, 0, Math.PI * 2); ctx.fill();
    // shoulders / jacket
    ctx.fillStyle = a.color;
    ctx.beginPath(); ctx.ellipse(0, 0, 3.8, 6, 0, 0, Math.PI * 2); ctx.fill();
    // backpack with a strap and a lid
    ctx.fillStyle = shade(a.color, -0.4);
    rr(ctx, -6.2, -3.6, 5, 7.2, 1.8); ctx.fill();
    ctx.fillStyle = shade(a.color, -0.25);
    rr(ctx, -6.2, -3.6, 2, 7.2, [1.8, 0, 0, 1.8]); ctx.fill();
    // head and hair (more hair than face: we see it from behind)
    ctx.fillStyle = "#e0b48f";
    ctx.beginPath(); ctx.arc(1.4, 0, 2.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3a2a20";
    ctx.beginPath(); ctx.arc(0.9, 0, 2.9, Math.PI * 0.5, Math.PI * 1.5); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0.9, 0, 1.3, 2.9, 0, -Math.PI * 0.5, Math.PI * 0.5); ctx.fill();
  });
  ctx.restore();
}
