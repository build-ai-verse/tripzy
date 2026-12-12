import type { Leg, LngLat, Mode, Trip } from "./types";
import { haversineKm } from "./trip";
import { boundsOf, resolveLegs, stitchLegs } from "./geo";

/** A trip turned into geometry + a timeline. Pure data: no map, no DOM. */

export interface GeoLeg {
  mode: Mode;
  coords: LngLat[];
  /** cumulative km at each vertex */
  cum: number[];
  km: number;
}

export interface Timeline {
  total: number;
  introEnd: number;
  outroStart: number;
  legs: { start: number; end: number }[];
  /** time each stop is reached (stop 0 = start of travel) */
  arrivals: number[];
}

export interface Plan {
  trip: Trip;
  legs: GeoLeg[];
  stops: LngLat[];
  bounds: [[number, number], [number, number]];
  timeline: Timeline;
  kmTotal: number;
}

export interface PlanResult {
  plan: Plan;
  /** legs with cached paths, to save back on the trip */
  resolved: Leg[];
}

export async function makePlan(trip: Trip, signal?: AbortSignal, opts: { waitRail?: boolean } = {}): Promise<PlanResult> {
  const resolved = await resolveLegs(trip, signal, opts);
  return { plan: planFrom(trip, resolved), resolved };
}

export function planFrom(trip: Trip, resolved: Leg[]): Plan {
  const paths = stitchLegs(resolved.map((l) => (l.coords ?? []) as LngLat[]));
  const legs: GeoLeg[] = paths.map((coords, i) => {
    const cum = [0];
    for (let k = 1; k < coords.length; k++) {
      cum.push(cum[k - 1] + haversineKm({ lng: coords[k - 1][0], lat: coords[k - 1][1] }, { lng: coords[k][0], lat: coords[k][1] }));
    }
    return { mode: trip.legs[i]?.mode ?? resolved[i]?.mode ?? "plane", coords, cum, km: cum[cum.length - 1] ?? 0 };
  });
  const stops: LngLat[] = trip.stops.map((s, i) => {
    const ref = i === 0 ? paths[0]?.[0] : paths[i - 1]?.[paths[i - 1].length - 1];
    let lng = s.lng;
    if (ref) {
      while (lng - ref[0] > 180) lng -= 360;
      while (lng - ref[0] < -180) lng += 360;
    }
    return [lng, s.lat];
  });
  const bounds = boundsOf(paths, stops.map(([lng, lat], i) => ({ ...trip.stops[i], lng, lat })));
  return { trip, legs, stops, bounds, timeline: buildTimeline(trip, legs), kmTotal: legs.reduce((a, l) => a + l.km, 0) };
}

function buildTimeline(trip: Trip, legs: GeoLeg[]): Timeline {
  const intro = trip.banners.intro ? 2.4 : 1.2;
  const outro = trip.banners.outro ? 2.8 : 1.4;
  const pause = trip.banners.stops ? 0.9 : 0.4;
  const n = legs.length;
  const total = Math.max(trip.duration, intro + outro + pause * n + n * 1.4);
  const travel = total - intro - outro - pause * n;
  const weights = legs.map((l) => Math.sqrt(Math.max(1, l.km)) + 4);
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  let t = intro;
  const out: { start: number; end: number }[] = [];
  const arrivals = [intro];
  for (let i = 0; i < n; i++) {
    const d = (travel * weights[i]) / wsum;
    out.push({ start: t, end: t + d });
    t += d;
    arrivals.push(t);
    t += pause;
  }
  return { total, introEnd: intro, outroStart: t, legs: out, arrivals };
}

/* ---------------- motion ---------------- */

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOutBack = (x: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

export interface MoveState {
  legIndex: number;
  /** eased 0..1 along the current leg */
  legFrac: number;
  pos: LngLat;
  /** vertex index just before pos */
  vertex: number;
  km: number;
  reached: number;
}

export function pointAt(leg: GeoLeg, f: number): { pos: LngLat; vertex: number } {
  const { coords, cum } = leg;
  if (coords.length < 2) return { pos: coords[0] ?? [0, 0], vertex: 0 };
  const target = clamp(f) * leg.km;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= target) lo = mid; else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const u = (target - cum[lo]) / seg;
  const a = coords[lo], b = coords[hi];
  return { pos: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], vertex: lo };
}

/**
 * Position averaged over a window of the leg around f. Road and footpath routes zig-zag through
 * streets; following the exact point makes the camera jerk at every corner. The window shrinks to
 * zero at both ends, so the result still lands exactly on each stop (no jump between legs).
 */
export function smoothPointAt(leg: GeoLeg, f: number, window = 0.07): LngLat {
  const w = Math.min(window, f, 1 - f);
  if (w <= 1e-4 || leg.coords.length < 3) return pointAt(leg, f).pos;
  const N = 20;
  let x = 0, y = 0;
  for (let i = 0; i <= N; i++) {
    const [px, py] = pointAt(leg, f - w + (2 * w * i) / N).pos;
    x += px;
    y += py;
  }
  return [x / (N + 1), y / (N + 1)];
}

/** Window to smooth over: wiggly road-type legs need more than great-circle legs. */
export const smoothWindow = (mode: Mode) => (mode === "walk" || mode === "bike" ? 0.09 : mode === "car" ? 0.06 : 0.03);

export function stateAt(plan: Plan, t: number): MoveState {
  const { legs, timeline } = plan;
  if (!legs.length) {
    return { legIndex: 0, legFrac: 0, pos: plan.stops[0] ?? [10, 30], vertex: 0, km: 0, reached: plan.stops.length ? 1 : 0 };
  }
  let i = 0;
  while (i < legs.length - 1 && t >= timeline.legs[i + 1].start) i++;
  const w = timeline.legs[i];
  const f = easeInOut(clamp((t - w.start) / (w.end - w.start)));
  const { pos, vertex } = pointAt(legs[i], f);
  let km = 0;
  for (let k = 0; k < i; k++) km += legs[k].km;
  km += legs[i].km * f;
  let reached = 0;
  for (const a of timeline.arrivals) if (t >= a - 1e-6) reached++;
  return { legIndex: i, legFrac: f, pos, vertex, km, reached };
}

/** The travelled part of every leg at time t (for the map's "done" line). */
export function travelled(plan: Plan, t: number): LngLat[][] {
  if (t < plan.timeline.introEnd || !plan.legs.length) return [];
  const st = stateAt(plan, t);
  const out: LngLat[][] = [];
  plan.legs.forEach((leg, i) => {
    if (i < st.legIndex) out.push(leg.coords);
    else if (i === st.legIndex) out.push([...leg.coords.slice(0, st.vertex + 1), st.pos]);
  });
  return out;
}
