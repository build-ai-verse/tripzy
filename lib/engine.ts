"use client";

import type { Map as MLMap, StyleSpecification, GeoJSONSource } from "maplibre-gl";
import type { Aspect, CameraMode, LngLat, MapStyleId } from "./types";
import { loadStyle, styleDef } from "./mapStyles";
import { clamp, easeInOut, pointAt, smoothPointAt, smoothWindow, stateAt, travelled, type Plan } from "./plan";

/**
 * MapEngine drives a real MapLibre map as a camera rig: 3D globe, terrain, sky and a tilted, sweeping
 * follow-camera. Every video is laid out on a fixed logical size so the preview and the export frame
 * the same shot; only the pixel ratio changes.
 */

export const LOGICAL: Record<Aspect, [number, number]> = {
  "9:16": [540, 960],
  "1:1": [760, 760],
  "16:9": [960, 540],
};

const TERRAIN_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const WORKER = "/maplibre-gl-worker.mjs";

export interface Cam {
  center: LngLat;
  zoom: number;
  bearing: number;
  pitch: number;
  /** push the look-at point down the frame by this share of its height (chase cam: ride in the lower third) */
  offset?: number;
}

type Lib = typeof import("maplibre-gl");
let libPromise: Promise<Lib> | null = null;
function lib(): Promise<Lib> {
  libPromise ??= import("maplibre-gl").then((mod) => {
    // UMD vs ESM builds expose the API differently
    const m = ((mod as unknown as { default?: Lib }).default ?? mod) as Lib;
    if (m.getWorkerUrl() !== WORKER) m.setWorkerUrl(WORKER);
    return m;
  });
  return libPromise;
}

async function composeStyle(id: MapStyleId, view3d: boolean): Promise<StyleSpecification> {
  const def = styleDef(id);
  const style = structuredClone(await loadStyle(id)) as StyleSpecification;
  const dark = def.base === "dark";
  const empty = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;
  style.sources = {
    ...style.sources,
    "tz-all": { type: "geojson", data: empty },
    "tz-done": { type: "geojson", data: empty },
  };
  if (view3d) {
    const dem = { type: "raster-dem" as const, tiles: [TERRAIN_TILES], encoding: "terrarium" as const, tileSize: 256, maxzoom: 13 };
    style.sources["tz-terrain"] = dem;
    style.sources["tz-hills"] = dem;
    style.projection = { type: "globe" };
    style.terrain = { source: "tz-terrain", exaggeration: 1.0 };
    style.sky = {
      "sky-color": dark ? "#0b1530" : "#7cc8ff",
      "horizon-color": dark ? "#2a3d66" : "#e6f6ff",
      "fog-color": dark ? "#101a33" : "#f2f8ff",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.6,
      "fog-ground-blend": 0.75,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 8, 0],
    } as StyleSpecification["sky"];
    const firstLine = style.layers.findIndex((l) => l.type === "line" || l.type === "symbol");
    style.layers.splice(firstLine < 0 ? style.layers.length : firstLine, 0, {
      id: "tz-hillshade",
      type: "hillshade",
      source: "tz-hills",
      paint: {
        "hillshade-exaggeration": dark ? 0.45 : 0.32,
        "hillshade-shadow-color": dark ? "#000000" : "#5a6070",
        "hillshade-highlight-color": dark ? "#3b4a6b" : "#ffffff",
        "hillshade-accent-color": dark ? "#000000" : "#4a5060",
      },
    });
  }
  const line = { "line-cap": "round", "line-join": "round" } as const;
  style.layers.push(
    { id: "tz-all", type: "line", source: "tz-all", layout: line, paint: { "line-color": def.route, "line-width": 4, "line-opacity": 0.75, "line-dasharray": [0.1, 2] } },
    { id: "tz-done-casing", type: "line", source: "tz-done", layout: line, paint: { "line-color": def.routeShadow, "line-width": 10, "line-opacity": 0.9 } },
    { id: "tz-done", type: "line", source: "tz-done", layout: line, paint: { "line-color": def.route, "line-width": 5.5 } },
  );
  return style;
}

/** For other map views (the route editor): the shared MapLibre loader and the trip's map style. */
export { lib as loadMapLib, composeStyle };

const lines = (paths: LngLat[][]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: paths.filter((p) => p.length > 1).map((coordinates) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } })),
});

export interface EngineOptions {
  aspect: Aspect;
  style: MapStyleId;
  view3d: boolean;
  /** device pixels per logical pixel */
  pixelRatio: number;
  /** keep the frame readable by drawImage (export) */
  preserve?: boolean;
  /** interactive preview: re-fit the camera height when terrain tiles land while paused */
  live?: boolean;
}

/** Ground metres per logical pixel at a zoom and latitude (MapLibre uses 512 px tiles). */
const metresPerPx = (zoom: number, lat: number) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
/** Seconds the camera height takes to settle onto new ground (higher = floatier, steadier). */
const ELEVATION_LAG = 0.8;
/** Behind-cam: how much ground (km across the frame) each kind of ride is filmed with. */
const CHASE_VIEW_KM: Record<string, number> = { walk: 0.45, bike: 0.9, car: 2.5, train: 5, boat: 6 };
const MAX_ZOOM = 18.5;
/** Behind-cam: fastest the ground may move under the camera, in frame-widths per second. */
const CHASE_MAX_SPEED = 0.45;

/** Compass bearing (degrees clockwise from north) from a to b; null if they coincide. */
function azimuth(a: LngLat, b: LngLat): number | null {
  const dx = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  const dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 1e-9) return null;
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}
/** Shortest signed turn from bearing a to bearing b, in (-180, 180]. */
const turn = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180;

export class MapEngine {
  readonly map: MLMap;
  readonly lw: number;
  readonly lh: number;
  private plan: Plan | null = null;
  private overview: Cam | null = null;
  private legZoom: number[] = [];
  private chaseZoom: number[] = [];
  private styleKey: string;
  private doneKey = "";
  /** smoothed camera-center elevation (m) and the time it was computed for */
  private elev = 0;
  private elevT = NaN;
  /** the time of the last frame() call: the overlay must be drawn for this time to line up with the map */
  time = 0;
  view3d: boolean;
  follow = true;
  /** third-person camera: behind and above the ride, turning with it */
  chase = false;
  /** user zoom on top of the automatic camera zoom, in every camera mode (zoom levels, -3..4; negative zooms out) */
  zoomBoost = 0;

  private constructor(map: MLMap, lw: number, lh: number, opts: EngineOptions) {
    this.map = map;
    this.lw = lw;
    this.lh = lh;
    this.view3d = opts.view3d;
    this.styleKey = `${opts.style}/${opts.view3d}`;
  }

  /** `container` must be in the DOM; it is sized to the logical size here. */
  static async create(container: HTMLElement, opts: EngineOptions): Promise<MapEngine> {
    const [ml, style] = await Promise.all([lib(), composeStyle(opts.style, opts.view3d)]);
    const [lw, lh] = LOGICAL[opts.aspect];
    container.style.width = `${lw}px`;
    container.style.height = `${lh}px`;
    const map = new ml.Map({
      container,
      style,
      center: [10, 30],
      zoom: 1.2,
      interactive: false,
      attributionControl: false,
      pixelRatio: opts.pixelRatio,
      fadeDuration: 0,
      maxPitch: 75,
      // we set the center elevation ourselves (smoothed): clamping it to the raw ground under the center
      // makes the camera bob over every ridge and jump whenever a sharper terrain tile loads
      centerClampedToGround: false,
      canvasContextAttributes: { antialias: true, preserveDrawingBuffer: !!opts.preserve },
    });
    const engine = new MapEngine(map, lw, lh, opts);
    // the style is inline, so errors before "load" are tiles/glyphs: never fatal. Only a stalled load is.
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The map took too long to load")), 30000);
      map.once("load", () => { clearTimeout(timer); resolve(); });
    });
    // tile errors (a missing terrain tile, a flaky request) must never kill the render
    map.on("error", (e) => console.warn("[tripzy] map", e.error?.message ?? e));
    if (opts.live) map.on("idle", () => engine.refitElevation());
    return engine;
  }

  async setStyle(id: MapStyleId, view3d: boolean): Promise<void> {
    const key = `${id}/${view3d}`;
    if (key === this.styleKey) return;
    this.styleKey = key;
    this.view3d = view3d;
    const style = await composeStyle(id, view3d);
    await new Promise<void>((resolve) => {
      this.map.once("style.load", () => resolve());
      this.map.setStyle(style, { diff: false });
    });
    this.doneKey = "";
    this.elevT = NaN;
    if (this.plan) this.setPlan(this.plan);
  }

  setPixelRatio(pr: number) {
    if (Math.abs(this.map.getPixelRatio() - pr) > 0.01) this.map.setPixelRatio(pr);
  }

  setPlan(plan: Plan) {
    this.plan = plan;
    this.doneKey = "";
    (this.map.getSource("tz-all") as GeoJSONSource | undefined)?.setData(lines(plan.legs.map((l) => l.coords)));
    // cameraForBounds adds the map's current padding: fit with none (the next frame sets it again)
    this.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    const pad = Math.round(Math.min(this.lw, this.lh) * 0.16);
    const fit = (coords: LngLat[]): { center: LngLat; zoom: number } => {
      let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
      for (const [x, y] of coords) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      if (!isFinite(w)) return { center: [10, 30], zoom: 1.2 };
      if (e - w < 0.02 && n - s < 0.02) return { center: [(w + e) / 2, (s + n) / 2], zoom: 11 };
      const c = this.map.cameraForBounds([[w, s], [e, n]], { padding: { top: pad * 1.4, bottom: pad * 1.2, left: pad, right: pad }, bearing: 0, pitch: 0 });
      const ctr = c?.center as { lng: number; lat: number } | [number, number] | undefined;
      const center: LngLat = Array.isArray(ctr) ? ctr : ctr ? [ctr.lng, ctr.lat] : [(w + e) / 2, (s + n) / 2];
      return { center, zoom: clamp(c?.zoom ?? 2, 0.8, 12) };
    };
    const all = [...plan.legs.flatMap((l) => l.coords), ...plan.stops];
    const o = fit(all);
    this.overview = { center: o.center, zoom: o.zoom, bearing: 0, pitch: 0 };
    // follow zoom per leg: about twice the leg's extent around the vehicle, never wider than the overview
    this.legZoom = plan.legs.map((l) => clamp(fit(l.coords).zoom - 0.9, o.zoom, 11.5));
    // behind-cam: close enough to read the streets around the ride; planes just come in a little closer.
    // But a long leg played in a few seconds would make the ground rush past a close camera, so pull back
    // until the ride's top speed crosses at most CHASE_MAX_SPEED frame-widths per second.
    this.chaseZoom = plan.legs.map((l, i) => {
      const lat = l.coords[Math.floor(l.coords.length / 2)]?.[1] ?? 0;
      const zoomFor = (viewKm: number) => Math.log2((this.lw * metresPerPx(0, lat)) / (Math.max(viewKm, 0.05) * 1000));
      const w = plan.timeline.legs[i];
      const meanKmPerSec = l.km / Math.max(0.5, w ? w.end - w.start : 1);
      // the ride eases in and out of each stop: its top speed is 3x the average
      const calm = zoomFor((meanKmPerSec * 3) / CHASE_MAX_SPEED);
      const close = l.mode === "plane" ? Math.min(this.legZoom[i] + 1.5, 13) : zoomFor(CHASE_VIEW_KM[l.mode] ?? 2.5);
      return clamp(Math.min(close, calm), this.legZoom[i], 17.5);
    });
  }

  /** Where the camera is at time t. Pure: same t, same shot. */
  cameraAt(t: number): Cam {
    const plan = this.plan, ov = this.overview;
    if (!plan || !ov) return { center: [10, 30], zoom: 1.2, bearing: 0, pitch: 0 };
    const { timeline } = plan;
    const d3 = this.view3d;
    const travelPitch = d3 ? 35 : 0;
    const ovPitch = d3 ? 18 : 0;
    const span = Math.max(0.01, timeline.outroStart - timeline.introEnd);
    const sweep = (tt: number) => (d3 ? -15 + 30 * clamp((tt - timeline.introEnd) / span) : 0);
    const globe: Cam = { center: ov.center, zoom: Math.max(0.6, ov.zoom - (d3 ? 1.6 : 0.8)), bearing: d3 ? -25 : 0, pitch: 0 };

    const chasePitch = d3 ? 45 : 0;
    // each leg can set its own camera and zoom; unset falls back to the trip's
    const legCam = (i: number): CameraMode => plan.trip.legs[i]?.camera ?? (this.follow ? (this.chase ? "chase" : "follow") : "wide");
    const legBoost = (i: number) => plan.trip.legs[i]?.zoom ?? this.zoomBoost;
    const wide = (tt: number, boost: number): Cam => ({ ...ov, zoom: clamp(ov.zoom + boost, 0.6, MAX_ZOOM), pitch: ovPitch, bearing: sweep(tt) });

    /** Direction of travel around f, looking a little ahead so the camera turns into corners smoothly. */
    const headingAt = (i: number, f: number, viewKm: number): number => {
      const leg = plan.legs[i];
      const d = clamp((viewKm * 0.35) / Math.max(leg.km, 1e-6), 0.001, 0.2);
      const win = Math.min(smoothWindow(leg.mode), (viewKm * 0.12) / Math.max(leg.km, 1e-6));
      return azimuth(smoothPointAt(leg, clamp(f - d * 0.5), win), smoothPointAt(leg, clamp(f + d), win))
        ?? azimuth(leg.coords[0], leg.coords[leg.coords.length - 1]) ?? 0;
    };

    /** The shot for leg i with the ride at eased fraction f, using that leg's camera and zoom. */
    const legShot = (i: number, f: number, tt: number): Cam => {
      const mode = legCam(i);
      const boost = legBoost(i);
      if (mode === "wide") return wide(tt, boost);
      const chase = mode === "chase";
      const leg = plan.legs[i];
      let zoom = (chase ? this.chaseZoom : this.legZoom)[i];
      if (leg.mode === "plane") zoom -= Math.sin(Math.PI * f) * 0.7; // climb out, then descend
      zoom = clamp(zoom + boost, 0.6, MAX_ZOOM);
      // follow a smoothed path, not the exact point: street-level routes would jerk the camera at every corner.
      // The window is sized on screen (about an eighth of the view either side), not as a share of the leg,
      // so on a long leg the vehicle never drifts far from the middle of the frame.
      const viewKm = (this.lw * metresPerPx(zoom, pointAt(leg, f).pos[1])) / 1000;
      const win = Math.min(smoothWindow(leg.mode), (viewKm * 0.12) / Math.max(leg.km, 1e-6));
      const center = smoothPointAt(leg, f, win);
      if (!chase) return { center, zoom, bearing: sweep(tt), pitch: travelPitch };
      return { center, zoom, bearing: headingAt(i, f, viewKm), pitch: chasePitch, offset: d3 ? 0.2 : 0.15 };
    };

    const travelCam = (tt: number): Cam => {
      if (!plan.legs.length) return wide(tt, this.zoomBoost);
      const st = stateAt(plan, tt);
      const i = st.legIndex;
      const w = timeline.legs[i];
      const shot = legShot(i, st.legFrac, tt);
      // pause at a stop: blend into the next leg's opening shot (its camera, zoom and heading)
      if (tt > w.end && i + 1 < plan.legs.length) {
        const next = timeline.legs[i + 1];
        const pause = easeInOut(clamp((tt - w.end) / Math.max(0.01, next.start - w.end)));
        return mix(shot, legShot(i + 1, 0, tt), pause);
      }
      return shot;
    };

    if (t < timeline.introEnd) {
      const end = travelCam(timeline.introEnd);
      const k = easeInOut(clamp(t / timeline.introEnd));
      return mix(globe, end, k);
    }
    if (t > timeline.outroStart) {
      const from = travelCam(timeline.outroStart);
      const k = easeInOut(clamp((t - timeline.outroStart) / 1.6));
      return mix(from, { ...ov, pitch: ovPitch, bearing: d3 ? 12 : 0 }, k);
    }
    return travelCam(t);
  }

  /** Move to time t: camera plus the travelled route. Rendering happens on MapLibre's next frame. */
  frame(t: number) {
    if (!this.plan) return;
    this.time = t;
    const c = this.cameraAt(t);
    const ground = this.groundUnder(c);
    const dt = Math.abs(t - this.elevT);
    // first frame, a seek, a loop or a pause: snap. Playing: ease toward the ground, so hills read as a glide.
    if (!(dt > 0 && dt < 0.5)) this.elev = ground;
    else this.elev += (ground - this.elev) * (1 - Math.exp(-dt / ELEVATION_LAG));
    this.elevT = t;
    const top = Math.round((c.offset ?? 0) * this.lh);
    this.map.jumpTo({ center: c.center, zoom: c.zoom, bearing: c.bearing, pitch: c.pitch, elevation: this.elev, padding: { top, bottom: 0, left: 0, right: 0 } });
    const done = travelled(this.plan, t);
    const key = done.map((p) => `${p.length}:${p[p.length - 1]?.join(",")}`).join("|");
    if (key !== this.doneKey) {
      this.doneKey = key;
      (this.map.getSource("tz-done") as GeoJSONSource | undefined)?.setData(lines(done));
    }
  }

  /**
   * Ground height for the camera to look at: the mean over the middle of the view rather than the single
   * point under the center, so a lone peak or gorge doesn't yank the camera. 0 without terrain.
   */
  private groundUnder(c: Cam): number {
    if (!this.view3d || !this.map.getTerrain()) return 0;
    const [lng, lat] = c.center;
    const r = this.lw * 0.1 * metresPerPx(c.zoom, lat); // metres
    const dLat = r / 111320, dLng = dLat / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    let sum = 0, n = 0;
    const add = (x: number, y: number, w: number) => {
      const h = this.map.queryTerrainElevation([x, clamp(y, -85, 85)]);
      if (h !== null && Number.isFinite(h)) { sum += h * w; n += w; }
    };
    add(lng, lat, 2);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      add(lng + Math.cos(a) * dLng, lat + Math.sin(a) * dLat, 1);
    }
    return n ? Math.max(0, sum / n) : 0;
  }

  /** Paused preview: terrain tiles that landed after the last frame may change the ground; re-fit quietly. */
  private refitElevation() {
    if (!this.plan || !Number.isFinite(this.elevT)) return;
    const ground = this.groundUnder(this.cameraAt(this.elevT));
    if (Math.abs(ground - this.elev) < 2) return;
    this.elevT = NaN; // snap
    this.frame(this.time);
  }

  project = (ll: LngLat): [number, number] => {
    const p = this.map.project(ll);
    return [p.x, p.y];
  };

  /** Resolve once the current frame is fully drawn (tiles and terrain loaded), or after `timeout` ms. */
  settle(timeout = 6000): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.map.off("idle", finish);
        resolve();
      };
      const timer = setTimeout(finish, timeout);
      this.map.once("idle", finish);
      this.map.triggerRepaint();
    });
  }

  get canvas(): HTMLCanvasElement {
    return this.map.getCanvas();
  }

  destroy() {
    this.map.remove();
  }
}

function mix(a: Cam, b: Cam, k: number): Cam {
  return {
    center: [a.center[0] + (b.center[0] - a.center[0]) * k, a.center[1] + (b.center[1] - a.center[1]) * k],
    // zoom moves in log space already; a straight blend reads as a smooth dolly
    zoom: a.zoom + (b.zoom - a.zoom) * k,
    // the short way round: a chase heading of 170 and an overview of -25 must not spin the globe
    bearing: a.bearing + turn(a.bearing, b.bearing) * k,
    pitch: a.pitch + (b.pitch - a.pitch) * k,
    offset: (a.offset ?? 0) + ((b.offset ?? 0) - (a.offset ?? 0)) * k,
  };
}
