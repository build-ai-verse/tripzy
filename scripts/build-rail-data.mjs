// Builds public/rail/*.json: the world railway network in 10° tiles, for routing trains in the browser
// with no server. Source: Natural Earth 10m railroads (public domain).
//
//   curl -L -o ne_10m_railroads.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_railroads.geojson
//   node scripts/build-rail-data.mjs ne_10m_railroads.geojson
//
// Tile format: { v: 1, l: [[x0, y0, dx1, dy1, dx2, dy2, ...], ...] } with coordinates in 1e-4 degrees,
// delta-encoded. Lines crossing tiles are stored in every tile they touch. Short "join" segments link line
// ends that almost touch another line (the source data has small gaps at junctions).

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const src = process.argv[2];
if (!src) { console.error("usage: node scripts/build-rail-data.mjs <ne_10m_railroads.geojson>"); process.exit(1); }
const OUT = new URL("../public/rail/", import.meta.url);
const TILE = 10;
const Q = 1e4;
const RAD = Math.PI / 180;
const km = (a, b) => {
  const dLa = (b[1] - a[1]) * RAD, dLo = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

// Douglas-Peucker, tolerance in degrees (~40 m)
function simplify(pts, tol = 0.0004) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s], [bx, by] = pts[e];
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-18;
    let worst = -1, wd = 0;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L2));
      const d = Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
      if (d > wd) { wd = d; worst = i; }
    }
    if (worst > 0 && wd > tol) { keep[worst] = 1; stack.push([s, worst], [worst, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const data = JSON.parse(readFileSync(src, "utf8"));
const q = ([x, y]) => [Math.round(x * Q) / Q, Math.round(y * Q) / Q];
let lines = [];
for (const f of data.features) {
  const g = f.geometry;
  if (!g) continue;
  for (const l of g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []) {
    if (l.length >= 2) lines.push(l.map(q));
  }
}

// join dangling ends to the nearest vertex of another line within 1.5 km (before simplifying, so joins
// land on real vertices; the join target vertex is then forced to survive simplification)
const key = (p) => `${p[0]},${p[1]}`;
const deg = new Map();
for (const l of lines) l.forEach((p, i) => deg.set(key(p), (deg.get(key(p)) ?? 0) + (i === 0 || i === l.length - 1 ? 1 : 2)));
const CELL = 0.05;
const grid = new Map();
lines.forEach((l, li) => l.forEach((p, pi) => {
  const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
  let c = grid.get(k); if (!c) grid.set(k, (c = []));
  c.push([li, pi]);
}));
const pinned = lines.map(() => new Set());
const joins = [];
lines.forEach((l, li) => {
  for (const end of [l[0], l[l.length - 1]]) {
    if ((deg.get(key(end)) ?? 0) > 1) continue;
    const cx = Math.floor(end[0] / CELL), cy = Math.floor(end[1] / CELL);
    let best = null, bd = 1.5;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const [l2, p2] of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
        if (l2 === li) continue;
        const d = km(end, lines[l2][p2]);
        if (d < bd) { bd = d; best = [l2, p2]; }
      }
    }
    if (best) { pinned[best[0]].add(best[1]); joins.push([end, lines[best[0]][best[1]]]); }
  }
});

// simplify each line, keeping endpoints and join targets
lines = lines.map((l, li) => {
  const cuts = [0, ...[...pinned[li]].sort((a, b) => a - b), l.length - 1];
  const out = [];
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] === cuts[i - 1]) continue;
    const part = simplify(l.slice(cuts[i - 1], cuts[i] + 1));
    out.push(...(out.length ? part.slice(1) : part));
  }
  return out;
});
lines.push(...joins);

// tile
const tiles = new Map();
for (const l of lines) {
  const touched = new Set(l.map(([x, y]) => `${Math.floor(x / TILE)}_${Math.floor(y / TILE)}`));
  const enc = [];
  let px = 0, py = 0;
  for (const [x, y] of l) {
    const ix = Math.round(x * Q), iy = Math.round(y * Q);
    enc.push(ix - px, iy - py);
    px = ix; py = iy;
  }
  for (const t of touched) { let a = tiles.get(t); if (!a) tiles.set(t, (a = [])); a.push(enc); }
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [t, ls] of tiles) {
  const json = JSON.stringify({ v: 1, l: ls });
  bytes += json.length;
  writeFileSync(new URL(`${t}.json`, OUT), json);
}
writeFileSync(new URL("index.json", OUT), JSON.stringify({ v: 1, tile: TILE, tiles: [...tiles.keys()].sort() }));
console.log(`${lines.length} lines (${joins.length} joins) → ${tiles.size} tiles, ${(bytes / 1e6).toFixed(1)} MB`);
