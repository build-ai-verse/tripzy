import greatCircle from "@turf/great-circle";
import { point } from "@turf/helpers";
import type { Leg, LngLat, Stop, Trip } from "./types";

/* ---------- Place search (Photon, OpenStreetMap data, free, no key) ---------- */

export interface PlaceResult {
  name: string;
  detail: string;
  /** country flag emoji, if known */
  flag: string;
  lng: number;
  lat: number;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; city?: string; state?: string; country?: string; countrycode?: string; osm_value?: string };
}

export async function searchPlaces(q: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const data = (await res.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  const out: PlaceResult[] = [];
  for (const f of data.features) {
    const p = f.properties;
    if (!p.name) continue;
    const detail = [p.city !== p.name ? p.city : undefined, p.state !== p.name ? p.state : undefined, p.country]
      .filter(Boolean)
      .join(", ");
    const key = `${p.name}|${detail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: p.name, detail, flag: flagEmoji(p.countrycode), lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] });
  }
  return out;
}

export function flagEmoji(cc?: string): string {
  if (!cc || !/^[a-z]{2}$/i.test(cc)) return "📍";
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/* ---------- Leg paths ---------- */

function legKey(a: Stop, b: Stop, leg: Leg): string {
  // versioned modes make old trips re-route: "train3" (older versions could cache a straight line for a
  // train leg) and "road2" (older versions cached a coarse road outline instead of the real road)
  const tag = leg.mode === "train" ? "train3" : isRoad(leg) ? `${leg.mode}-road2` : leg.mode;
  const base = `${tag}:${a.lng.toFixed(5)},${a.lat.toFixed(5)}>${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;
  return leg.via?.length ? `${base}|via:${leg.via.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).join(";")}` : base;
}

/** Most waypoints a leg keeps (the road router takes up to ~100 points per request). */
export const MAX_VIA = 40;

/** Clean waypoints read from storage or a link: finite numbers, valid latitudes, at most MAX_VIA. */
export function cleanVia(v: unknown): LngLat[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v
    .filter((p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[1]) <= 85)
    .slice(0, MAX_VIA)
    .map(([x, y]) => [+Number(x).toFixed(5), +Number(y).toFixed(5)] as LngLat);
  return out.length ? out : undefined;
}

/**
 * A path through hand-placed waypoints. Road-type rides follow real roads through them (falling back to
 * straight lines if the router can't); planes, boats and trains go exactly along the drawn line.
 */
async function viaPath(a: Stop, b: Stop, leg: Leg, signal?: AbortSignal): Promise<{ coords: LngLat[]; final: boolean }> {
  const pts: LngLat[] = [[a.lng, a.lat], ...(leg.via ?? []), [b.lng, b.lat]];
  if (isRoad(leg)) {
    const road = await roadRoute(pts, profileOf(leg), signal);
    if (road) return { coords: road, final: true };
  }
  const out: LngLat[] = [];
  for (let k = 1; k < pts.length; k++) {
    const seg = geodesic({ lng: pts[k - 1][0], lat: pts[k - 1][1] }, { lng: pts[k][0], lat: pts[k][1] }, 24);
    out.push(...(k === 1 ? seg : seg.slice(1)));
  }
  // a road ride drawn as straight lines only because the router was unreachable: not final, retry later
  return { coords: unwrap(out), final: !isRoad(leg) };
}

const isRoad = (leg: Leg) => leg.mode === "car" || leg.mode === "walk" || leg.mode === "bike";
const profileOf = (leg: Leg) => (leg.mode === "walk" ? "foot" : leg.mode === "bike" ? "bike" : "car");

/**
 * Quick path for the route editor while waypoints are being placed: the path through the waypoints,
 * else the leg's cached path, else a straight line.
 */
export async function previewLegPath(a: Stop, b: Stop, leg: Leg, signal?: AbortSignal): Promise<LngLat[]> {
  if (leg.via?.length) return (await viaPath(a, b, leg, signal)).coords;
  return leg.coords?.length ? leg.coords : geodesic(a, b);
}

/** Make longitudes continuous so a path crossing the antimeridian doesn't jump across the map. */
export function unwrap(coords: LngLat[]): LngLat[] {
  const out: LngLat[] = [];
  let offset = 0;
  for (let i = 0; i < coords.length; i++) {
    const [lng, lat] = coords[i];
    if (i > 0) {
      const prev = coords[i - 1][0];
      const d = lng - prev;
      if (d > 180) offset -= 360;
      else if (d < -180) offset += 360;
    }
    out.push([lng + offset, lat]);
  }
  return out;
}

function geodesic(a: { lng: number; lat: number }, b: { lng: number; lat: number }, n = 64): LngLat[] {
  if (Math.abs(a.lng - b.lng) < 1e-6 && Math.abs(a.lat - b.lat) < 1e-6) return [[a.lng, a.lat], [b.lng, b.lat]];
  const line = greatCircle(point([a.lng, a.lat]), point([b.lng, b.lat]), { npoints: n });
  const g = line.geometry;
  const raw: LngLat[] =
    g.type === "LineString"
      ? (g.coordinates as LngLat[])
      : (g.coordinates as LngLat[][]).flat();
  return unwrap(raw);
}

async function roadRoute(pts: LngLat[], profile: "car" | "bike" | "foot", signal?: AbortSignal): Promise<LngLat[] | null> {
  // FOSSGIS-hosted OSRM. Free for fair use; we cache results on the trip so each leg is fetched once.
  const where = pts.map(([x, y]) => `${x},${y}`).join(";");
  // overview=full: the "simplified" outline is only a few dozen points for hundreds of km, which draws as a
  // nearly straight line. Take every road bend and thin it here instead.
  const url = `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${where}?overview=full&geometries=geojson`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { code: string; routes?: { geometry: { coordinates: LngLat[] } }[] };
    if (data.code !== "Ok" || !data.routes?.length) return null;
    return thin(unwrap(data.routes[0].geometry.coordinates));
  } catch {
    return null;
  }
}

/** Most points a road path keeps: plenty for every visible bend, light enough to store and animate. */
const MAX_ROAD_POINTS = 2500;

/**
 * Drop points that don't change the drawn shape (Douglas-Peucker), starting at ~5 m and loosening only
 * as far as needed to stay under MAX_ROAD_POINTS.
 */
export function thin(coords: LngLat[]): LngLat[] {
  if (coords.length <= 2) return coords;
  let tol = 0.00005; // degrees, ~5 m
  let out = dp(coords, tol);
  while (out.length > MAX_ROAD_POINTS) { tol *= 1.6; out = dp(coords, tol); }
  return out;
}

function dp(pts: LngLat[], tol: number): LngLat[] {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const k = Math.cos((((ay + by) / 2) * Math.PI) / 180); // shrink longitude to ground distance
    const dx = (bx - ax) * k, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let best = -1, far = t2;
    for (let m = i + 1; m < j; m++) {
      const px = (pts[m][0] - ax) * k, py = pts[m][1] - ay;
      const u = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const ex = px - u * dx, ey = py - u * dy;
      const d2 = ex * ex + ey * ey;
      if (d2 > far) { far = d2; best = m; }
    }
    if (best > 0) { keep[best] = 1; stack.push([i, best], [best, j]); }
  }
  return pts.filter((_, m) => keep[m]);
}

/* ---------- Rail routes: slow (Overpass), so they run in the background ---------- */

const railDone = new Map<string, LngLat[] | null>();
const railJobs = new Map<string, Promise<LngLat[] | null>>();
const railFailed = new Set<string>();
const offline = new Map<string, Promise<LngLat[] | null>>();

/** Instant rail path from the bundled Natural Earth network (no server). */
function offlineRail(key: string, a: Stop, b: Stop): Promise<LngLat[] | null> {
  let p = offline.get(key);
  if (!p) {
    p = import("./railnet")
      .then((m) => m.railRouteOffline([a.lng, a.lat], [b.lng, b.lat]))
      .then((r) => (r ? unwrap(r) : null))
      .catch((e) => { console.warn("[tripzy] offline rail network", e); return null; });
    offline.set(key, p);
  }
  return p;
}
const railListeners = new Set<() => void>();

/** Called whenever a background rail route finishes (or fails), so previews can redraw. */
export function onRailRoute(fn: () => void): () => void {
  railListeners.add(fn);
  return () => { railListeners.delete(fn); };
}

function railJob(key: string, a: Stop, b: Stop): Promise<LngLat[] | null> {
  let job = railJobs.get(key);
  if (!job) {
    job = import("./rail")
      .then((m) => m.railRoute([a.lng, a.lat], [b.lng, b.lat]))
      .then(
        (p) => { railDone.set(key, p ? unwrap(p) : null); return p; },
        (e) => { railJobs.delete(key); railFailed.add(key); console.warn("[tripzy] detailed rail route unavailable, keeping the bundled rail network route", e); return null; },
      )
      .finally(() => railListeners.forEach((f) => f()));
    railJobs.set(key, job);
  }
  return job;
}

/** True while some train leg of this trip is still being traced along real tracks. */
export function railPending(trip: Trip): boolean {
  return trip.legs.some((leg, i) => {
    if (leg.mode !== "train" || !trip.stops[i + 1]) return false;
    const key = legKey(trip.stops[i], trip.stops[i + 1], leg);
    return !(leg.coords && leg.key === key) && !railDone.has(key) && !railFailed.has(key) && railJobs.has(key);
  });
}

/**
 * Ensure every leg has a path. Returns new legs (cached coords are reused when nothing changed).
 * Train legs not yet traced on rails come back as a geodesic *without* a cache key and the rail lookup
 * continues in the background (see onRailRoute), unless `waitRail` is set (export).
 */
export async function resolveLegs(trip: Trip, signal?: AbortSignal, opts: { waitRail?: boolean } = {}): Promise<Leg[]> {
  const legs: Leg[] = [];
  for (let i = 0; i < trip.legs.length; i++) {
    const a = trip.stops[i];
    const b = trip.stops[i + 1];
    const leg = trip.legs[i];
    const key = legKey(a, b, leg);
    if (leg.coords && leg.key === key) {
      legs.push(leg);
      continue;
    }
    if (leg.via?.length) {
      const { coords, final } = await viaPath(a, b, leg, signal);
      legs.push({ ...leg, coords, key: final ? key : undefined });
      continue;
    }
    if (leg.mode === "train") {
      // 1. detailed OpenStreetMap route (Overpass, slow, background) when it has arrived
      if (!railDone.has(key) && !railFailed.has(key)) {
        const job = railJob(key, a, b);
        if (opts.waitRail) await Promise.race([job, new Promise((r) => setTimeout(r, 30000))]);
      }
      const osm = railDone.get(key);
      if (osm) {
        legs.push({ ...leg, coords: osm, key });
        continue;
      }
      // 2. otherwise the bundled world rail network: instant, works with every server down
      const net = await offlineRail(key, a, b);
      // final (cacheable) once OSM has answered "no path"; otherwise OSM may still improve it later
      legs.push({ ...leg, coords: net ?? geodesic(a, b), key: railDone.has(key) ? key : undefined });
      continue;
    }
    if (isRoad(leg)) {
      const road = await roadRoute([[a.lng, a.lat], [b.lng, b.lat]], profileOf(leg), signal);
      // router unreachable: show a straight line for now, but don't keep it (no key), so it retries
      legs.push(road ? { ...leg, coords: road, key } : { ...leg, coords: geodesic(a, b), key: undefined });
      continue;
    }
    legs.push({ ...leg, coords: geodesic(a, b), key });
  }
  return legs;
}

/** Bounds over all coordinates (with unwrapped longitudes stitched together across legs). */
export function boundsOf(paths: LngLat[][], stops: Stop[]): [[number, number], [number, number]] {
  const pts: LngLat[] = paths.flat();
  for (const s of stops) pts.push([s.lng, s.lat]);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX)) return [[-30, -20], [60, 60]];
  // A single place or very short trip: give it some surroundings.
  const minSpan = 0.25;
  if (maxX - minX < minSpan) { const c = (minX + maxX) / 2; minX = c - minSpan / 2; maxX = c + minSpan / 2; }
  if (maxY - minY < minSpan) { const c = (minY + maxY) / 2; minY = c - minSpan / 2; maxY = c + minSpan / 2; }
  return [[minX, Math.max(-85, minY)], [maxX, Math.min(85, maxY)]];
}

/**
 * Stitch legs so each leg starts where the previous one ended in longitude space
 * (keeps a round-the-world trip continuous).
 */
export function stitchLegs(paths: LngLat[][]): LngLat[][] {
  const out: LngLat[][] = [];
  let prevEnd: number | null = null;
  for (const p of paths) {
    if (!p.length) { out.push(p); continue; }
    let shift = 0;
    if (prevEnd !== null) {
      while (p[0][0] + shift - prevEnd > 180) shift -= 360;
      while (p[0][0] + shift - prevEnd < -180) shift += 360;
    }
    const q = p.map(([x, y]) => [x + shift, y] as LngLat);
    out.push(q);
    prevEnd = q[q.length - 1][0];
  }
  return out;
}
