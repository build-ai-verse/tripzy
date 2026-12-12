import type { LngLat } from "./types";

/**
 * Railway routing from OpenStreetMap track data, entirely in the browser.
 *
 * There is no free public rail router we can lean on (OSRM's public servers have no rail profile, and
 * the public BRouter server rate-limits apps), so we fetch the actual railway lines in a corridor between
 * the two stops from the Overpass API and run Dijkstra over the track graph here.
 *
 *  1. OSM train-service relations serving both stops (small, follows the real line)
 *  2. main + branch lines in a corridor
 *  3. every non-service track in a corridor (shorter trips only)
 *
 * Results are cached by the caller on the trip, so each leg is fetched once.
 */

const ENDPOINTS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

const RAD = Math.PI / 180;
export function km(a: LngLat, b: LngLat): number {
  const dLa = (b[1] - a[1]) * RAD, dLo = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** A rectangle around the a→b segment, `half` km to each side and past each end, as an Overpass poly. */
function corridor(a: LngLat, b: LngLat, half: number): string {
  const lat0 = (a[1] + b[1]) / 2, kx = 111.32 * Math.cos(lat0 * RAD), ky = 110.57;
  const ax = a[0] * kx, ay = a[1] * ky, bx = b[0] * kx, by = b[1] * ky;
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux, e = half;
  const pts = [
    [ax - ux * e + nx * e, ay - uy * e + ny * e],
    [bx + ux * e + nx * e, by + uy * e + ny * e],
    [bx + ux * e - nx * e, by + uy * e - ny * e],
    [ax - ux * e - nx * e, ay - uy * e - ny * e],
  ];
  return pts.map(([x, y]) => `${(y / ky).toFixed(5)} ${(x / kx).toFixed(5)}`).join(" ");
}

export interface OsmEl { type: "node" | "way"; id: number; lat?: number; lon?: number; nodes?: number[] }

async function overpass(query: string, signal?: AbortSignal): Promise<OsmEl[]> {
  let last: unknown = null;
  for (const url of ENDPOINTS) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 40000);
      signal?.addEventListener("abort", () => ctl.abort());
      const res = await fetch(url, {
        signal: ctl.signal,
        method: "POST",
        body: "data=" + encodeURIComponent(query),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      }).finally(() => clearTimeout(timer));
      const text = await res.text();
      if (!res.ok || text[0] !== "{") throw new Error(`Overpass ${res.status}`);
      const json = JSON.parse(text) as { elements?: OsmEl[]; remark?: string };
      if (!json.elements) throw new Error(json.remark || "Overpass returned no data");
      if (json.remark && /timed out|out of memory/i.test(json.remark)) throw new Error(json.remark);
      return json.elements;
    } catch (e) {
      if (signal?.aborted) throw e;
      last = e; // busy, rate-limited or too slow: try the next public instance
    }
  }
  throw last ?? new Error("No Overpass server answered");
}

class Heap {
  private a: [number, number][] = [];
  get size() { return this.a.length; }
  push(n: number, d: number) {
    const a = this.a;
    a.push([d, n]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop(): [number, number] {
    const a = this.a, top = a[0], last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Shortest path over the track graph, starting from any track within reach of a and ending near b. */
export function routeOnTracks(els: OsmEl[], a: LngLat, b: LngLat): LngLat[] | null {
  // (also used by railnet.ts with the bundled Natural Earth network shaped as OSM elements)
  const pos = new Map<number, LngLat>();
  for (const e of els) if (e.type === "node" && e.lon !== undefined && e.lat !== undefined) pos.set(e.id, [e.lon, e.lat]);
  const adj = new Map<number, [number, number][]>();
  const link = (u: number, v: number) => {
    const w = km(pos.get(u)!, pos.get(v)!);
    let lu = adj.get(u); if (!lu) adj.set(u, (lu = []));
    let lv = adj.get(v); if (!lv) adj.set(v, (lv = []));
    lu.push([v, w]);
    lv.push([u, w]);
  };
  for (const e of els) {
    if (e.type !== "way" || !e.nodes) continue;
    for (let i = 1; i < e.nodes.length; i++) if (pos.has(e.nodes[i - 1]) && pos.has(e.nodes[i])) link(e.nodes[i - 1], e.nodes[i]);
  }
  if (!adj.size) return null;

  // Snap: every track node within `reach` km is a candidate start/end (a lone nearest node can sit on a
  // disconnected stub). Getting on/off the tracks costs double, so the nearest sensible station wins.
  const near = (p: LngLat) => {
    let best = Infinity;
    const dist = new Map<number, number>();
    for (const id of adj.keys()) { const d = km(p, pos.get(id)!); dist.set(id, d); if (d < best) best = d; }
    const reach = Math.max(6, best + 3);
    if (best > 30) return new Map<number, number>();
    return new Map([...dist].filter(([, d]) => d <= reach));
  };
  const starts = near(a), ends = near(b);
  if (!starts.size || !ends.size) return null;

  const dist = new Map<number, number>(), prev = new Map<number, number>(), heap = new Heap();
  for (const [id, d] of starts) { dist.set(id, d * 2); heap.push(id, d * 2); }
  let bestEnd = -1, bestCost = Infinity;
  while (heap.size) {
    const [d, u] = heap.pop();
    if (d >= bestCost) break;
    if (d > (dist.get(u) ?? Infinity)) continue;
    const off = ends.get(u);
    if (off !== undefined && d + off * 2 < bestCost) { bestCost = d + off * 2; bestEnd = u; }
    for (const [v, w] of adj.get(u)!) {
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); heap.push(v, nd); }
    }
  }
  if (bestEnd < 0) return null;
  const path: LngLat[] = [];
  for (let n: number | undefined = bestEnd; n !== undefined; n = prev.get(n)) path.push(pos.get(n)!);
  path.reverse();
  // A route that wanders hugely is a sign we followed a detour through a gap in the data
  const trackKm = path.reduce((s, p, i) => (i ? s + km(path[i - 1], p) : 0), 0);
  if (trackKm > km(a, b) * 2.6 + 20) return null;
  return [a, ...simplify(path, 0.03), b];
}

/** Douglas-Peucker in km space: drops points that move the line less than `tolKm`. */
function simplify(pts: LngLat[], tolKm: number): LngLat[] {
  if (pts.length < 3) return pts;
  const lat0 = pts[0][1] * RAD, kx = 111.32 * Math.cos(lat0), ky = 110.57;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const ax = pts[s][0] * kx, ay = pts[s][1] * ky, bx = pts[e][0] * kx, by = pts[e][1] * ky;
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-12;
    let worst = -1, wd = 0;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i][0] * kx, py = pts[i][1] * ky;
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L2));
      const d = Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
      if (d > wd) { wd = d; worst = i; }
    }
    if (worst > 0 && wd > tolKm) { keep[worst] = 1; stack.push([s, worst], [worst, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Railway path from a to b, or null when the data doesn't connect them (caller falls back to a geodesic). */
export async function railRoute(a: LngLat, b: LngLat, signal?: AbortSignal): Promise<LngLat[] | null> {
  const d = km(a, b);
  if (d < 1 || d > 3000) return null;
  const ll = (p: LngLat) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`;
  const queries: string[] = [
    // 1. train services mapped in OSM that serve both ends: tiny download, follows the true line however far it curves
    `[out:json][timeout:60];rel["route"="train"](around:9000,${ll(a)})->.ra;rel["route"="train"](around:9000,${ll(b)})->.rb;rel.ra.rb;way(r)["railway"];(._;>;);out skel qt;`,
    // 2. main + branch lines in a corridor
    `[out:json][timeout:60];way["railway"="rail"]["usage"~"^(main|branch)$"][!"service"](poly:"${corridor(a, b, Math.min(90, Math.max(40, d * 0.15)))}");(._;>;);out skel qt;`,
  ];
  // 3. every non-service track: the heavy one, only where the download stays reasonable
  if (d <= 600) queries.push(`[out:json][timeout:60];way["railway"~"^(rail|light_rail)$"][!"service"](poly:"${corridor(a, b, Math.min(50, Math.max(35, d * 0.1)))}");(._;>;);out skel qt;`);
  let lastError: unknown = null;
  let answered = false;
  for (const q of queries) {
    try {
      const els = await overpass(q, signal);
      answered = true;
      const path = routeOnTracks(els, a, b);
      if (path) return path;
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") throw e;
      lastError = e;
    }
  }
  // the data answered but doesn't connect the stops: a final "no", the caller draws a geodesic
  if (answered) return null;
  throw lastError ?? new Error("Rail routing unavailable");
}
