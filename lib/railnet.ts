import type { LngLat } from "./types";
import { routeOnTracks } from "./rail";

/**
 * Offline rail routing over Natural Earth's world railway network (public domain), shipped as static
 * tiles in /public/rail (see scripts/build-rail-data.mjs). No server involved, so a train leg always
 * gets a real railway path instantly; the more detailed OpenStreetMap route (lib/rail.ts) can then
 * replace it in the background when the public servers answer.
 */

const TILE = 10;
const Q = 1e4;

type Tile = LngLat[][];
const tiles = new Map<string, Promise<Tile>>();

function loadTile(id: string): Promise<Tile> {
  let p = tiles.get(id);
  if (!p) {
    p = fetch(`/rail/${id}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<{ l: number[][] }>) : { l: [] }))
      .then(({ l }) =>
        l.map((enc) => {
          const out: LngLat[] = [];
          let x = 0, y = 0;
          for (let i = 0; i < enc.length; i += 2) {
            x += enc[i];
            y += enc[i + 1];
            out.push([x / Q, y / Q]);
          }
          return out;
        }),
      )
      .catch(() => [] as Tile);
    p.then((t) => { if (!t.length) tiles.delete(id); });
    tiles.set(id, p);
  }
  return p;
}

/** Tiles covering the two stops with room for the line to curve away from the straight path. */
function tilesFor(a: LngLat, b: LngLat): string[] {
  const span = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  const pad = Math.min(8, Math.max(1.5, span * 0.3));
  const x0 = Math.floor((Math.min(a[0], b[0]) - pad) / TILE), x1 = Math.floor((Math.max(a[0], b[0]) + pad) / TILE);
  const y0 = Math.floor(Math.max(-89, Math.min(a[1], b[1]) - pad) / TILE), y1 = Math.floor(Math.min(89, Math.max(a[1], b[1]) + pad) / TILE);
  const out: string[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(`${x}_${y}`);
  return out;
}

/** Railway path from a to b over the bundled network, or null when it has no line between them. */
export async function railRouteOffline(a: LngLat, b: LngLat): Promise<LngLat[] | null> {
  const ids = tilesFor(a, b);
  if (ids.length > 30) return null;
  const lines = (await Promise.all(ids.map(loadTile))).flat();
  if (!lines.length) return null;
  // shape the lines like OSM elements so the same Dijkstra router serves both sources
  const nodeIds = new Map<string, number>();
  const els: { type: "node" | "way"; id: number; lon?: number; lat?: number; nodes?: number[] }[] = [];
  let next = 1;
  for (const line of lines) {
    const nodes: number[] = [];
    for (const [x, y] of line) {
      const k = `${x},${y}`;
      let id = nodeIds.get(k);
      if (!id) { id = next++; nodeIds.set(k, id); els.push({ type: "node", id, lon: x, lat: y }); }
      nodes.push(id);
    }
    els.push({ type: "way", id: next++, nodes });
  }
  return routeOnTracks(els, a, b);
}
