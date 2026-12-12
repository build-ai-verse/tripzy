import type { MapStyleId } from "./types";

/**
 * Map styles are OpenFreeMap styles (free, no API key, OpenStreetMap data)
 * with a few colours swapped to match Tripzy's look.
 */
export interface MapStyleDef {
  id: MapStyleId;
  name: string;
  base: "positron" | "dark" | "liberty";
  /** satellite imagery under the labels instead of drawn land and water */
  satellite?: boolean;
  background?: string;
  water?: string;
  /** colours used by the swatch and the route overlay */
  swatch: { water: string; land: string; edge: string };
  route: string;
  routeShadow: string;
}

export const MAP_STYLES: MapStyleDef[] = [
  { id: "paper", name: "Paper", base: "positron", background: "#F7F5EF", water: "#BFEDE1", swatch: { water: "#CFF3EA", land: "#F7F5EF", edge: "#111111" }, route: "#111111", routeShadow: "#FFFFFF" },
  { id: "night", name: "Night", base: "dark", swatch: { water: "#0F1B2D", land: "#24344D", edge: "#3DDFC0" }, route: "#FFC94A", routeShadow: "#111111" },
  { id: "pastel", name: "Pastel", base: "positron", background: "#FFF1E0", water: "#CFDCFF", swatch: { water: "#DCE6FF", land: "#FFF1E0", edge: "#111111" }, route: "#E4572E", routeShadow: "#FFFFFF" },
  { id: "minimal", name: "Minimal", base: "positron", swatch: { water: "#FFFFFF", land: "#EDEDED", edge: "#B5B5B5" }, route: "#111111", routeShadow: "#FFFFFF" },
  { id: "satellite", name: "Satellite", base: "liberty", satellite: true, swatch: { water: "#1d3b53", land: "#5b6e3f", edge: "#FFFFFF" }, route: "#FFC94A", routeShadow: "#111111" },
  { id: "classic", name: "Classic", base: "liberty", swatch: { water: "#A0CFDF", land: "#F2EFE9", edge: "#6B8E23" }, route: "#D7263D", routeShadow: "#FFFFFF" },
];

export function styleDef(id: MapStyleId): MapStyleDef {
  return MAP_STYLES.find((s) => s.id === id) ?? MAP_STYLES[0];
}

const cache = new Map<string, Promise<unknown>>();

type StyleLayer = { id: string; type: string; paint?: Record<string, unknown> };
type StyleJson = { layers: StyleLayer[] } & Record<string, unknown>;

export function loadStyle(id: MapStyleId): Promise<unknown> {
  const def = styleDef(id);
  const hit = cache.get(id);
  if (hit) return hit;
  const p = fetch(`https://tiles.openfreemap.org/styles/${def.base}`)
    .then((r) => {
      if (!r.ok) throw new Error("Could not load the map style");
      return r.json() as Promise<StyleJson>;
    })
    .then((style) => {
      if (def.satellite) return toSatellite(style);
      for (const layer of style.layers) {
        if (def.background && layer.type === "background") {
          layer.paint = { ...layer.paint, "background-color": def.background };
        }
        if (def.water && layer.type === "fill" && /^water/.test(layer.id)) {
          layer.paint = { ...layer.paint, "fill-color": def.water };
        }
      }
      return style;
    });
  p.catch(() => cache.delete(id));
  cache.set(id, p);
  return p;
}

export const MAP_ATTRIBUTION = "© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles";
export const SATELLITE_ATTRIBUTION = "Imagery: Sentinel-2 cloudless 2016 by EOX, CC BY 4.0 · © OpenStreetMap";

export const attributionFor = (id: MapStyleId) => (styleDef(id).satellite ? SATELLITE_ATTRIBUTION : MAP_ATTRIBUTION);

/**
 * Satellite look: cloud-free Sentinel-2 imagery (EOX "s2cloudless" 2016, CC BY 4.0, free, no key) with
 * the vector style's labels, roads and borders on top, restyled to read on photos.
 * The 2016 layer is used on purpose: later years are non-commercial only (CC BY-NC-SA).
 */
function toSatellite(style: StyleJson): StyleJson {
  const keep = style.layers.filter((l) => {
    const id = l.id;
    if (l.type === "symbol") return !/poi|housenumber|aerodrome_label|highway-shield|road_shield/.test(id);
    if (l.type === "line") return /boundary|admin|highway-motorway|highway-trunk|road_motorway|road_trunk/.test(id) && !/casing|tunnel/.test(id);
    return false;
  });
  for (const l of keep as (StyleLayer & { layout?: Record<string, unknown> })[]) {
    if (l.type === "symbol") {
      l.paint = { ...l.paint, "text-color": "#FFFFFF", "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.6, "text-halo-blur": 0.4 };
    } else {
      l.paint = { ...l.paint, "line-color": /boundary|admin/.test(l.id) ? "rgba(255,255,255,0.55)" : "rgba(255,214,120,0.55)" };
    }
  }
  return {
    ...style,
    sources: {
      ...(style.sources as Record<string, unknown>),
      "tz-satellite": {
        type: "raster",
        tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg"],
        tileSize: 256,
        maxzoom: 14,
        attribution: "Sentinel-2 cloudless 2016 by EOX",
      },
    },
    layers: [
      { id: "tz-sat-bg", type: "background", paint: { "background-color": "#0b1a2a" } },
      { id: "tz-satellite", type: "raster", source: "tz-satellite", paint: { "raster-saturation": -0.12, "raster-contrast": 0.05 } } as StyleLayer,
      ...keep,
    ],
  };
}
