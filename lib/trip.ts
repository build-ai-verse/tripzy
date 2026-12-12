import type { CameraMode, Leg, Mode, Stop, Trip } from "./types";
import { DEFAULT_TRACK, isLibraryTrack } from "./music";
import { cleanVia } from "./geo";

export const EMOJI_CHOICES = [
  "📍", "🏖️", "🏔️", "🏙️", "🏛️", "🕌", "⛩️", "🗼",
  "🍝", "🍕", "🥘", "🍣", "🍦", "☕", "🍷", "🥐",
  "✈️", "🚂", "⛵", "🚗", "🎒", "📸", "🌅", "🎉",
  "❤️", "⭐", "🌴", "❄️", "🏕️", "🎡", "🎶", "🐘",
];

export const MODE_LABEL: Record<Mode, string> = {
  plane: "Plane",
  car: "Car",
  train: "Train",
  bike: "Bike",
  boat: "Boat",
  walk: "Walk",
};

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID().slice(0, 12);
  return Math.random().toString(36).slice(2, 14);
}

export function newTrip(partial: Partial<Trip> = {}): Trip {
  const now = Date.now();
  return {
    id: uid(),
    title: "My trip",
    subtitle: "",
    stops: [],
    legs: [],
    style: "paper",
    aspect: "9:16",
    duration: 14,
    follow: true,
    chase: false,
    camZoom: 0,
    view3d: true,
    showDistance: true,
    vehicleColor: "#FF5A5F",
    vehicleSize: 1,
    trainBody: "express",
    vehiclePhotos: {},
    music: { track: DEFAULT_TRACK, volume: 75, fade: true, whoosh: true },
    banners: { intro: true, introLook: "postcard", stops: true, outro: true, confetti: false },
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

const STYLES = ["paper", "night", "pastel", "minimal", "classic", "satellite"];
const ASPECTS = ["9:16", "1:1", "16:9"];
const MODES = ["plane", "car", "train", "bike", "boat", "walk"];

/**
 * Bring a stored trip up to the current shape. Trips saved by older versions lack newer fields
 * (vehicleColor, view3d, the song library...), and the UI assumes every field is present.
 */
export function normalizeTrip(raw: Partial<Trip> & { id: string }): Trip {
  const d = newTrip();
  const t = { ...d, ...raw };
  const stops = Array.isArray(raw.stops) ? raw.stops.filter((s) => s && Number.isFinite(s.lng) && Number.isFinite(s.lat)) : [];
  const music = { ...d.music, ...(raw.music ?? {}) };
  if (music.track !== "none" && music.track !== "custom" && !isLibraryTrack(music.track)) music.track = DEFAULT_TRACK;
  return {
    ...t,
    title: typeof t.title === "string" ? t.title : d.title,
    subtitle: typeof t.subtitle === "string" ? t.subtitle : "",
    stops: stops.map((s) => ({ ...s, emoji: s.emoji || "📍" })),
    legs: syncLegs(stops, (Array.isArray(raw.legs) ? raw.legs : []).map((l) => (MODES.includes(l?.mode) ? cleanLeg(l) : { mode: "plane" as const }))),
    style: STYLES.includes(t.style) ? t.style : d.style,
    aspect: ASPECTS.includes(t.aspect) ? t.aspect : d.aspect,
    duration: Math.min(60, Math.max(8, Number(t.duration) || d.duration)),
    follow: t.follow !== false,
    chase: t.chase === true,
    camZoom: Math.min(4, Math.max(-3, Number(t.camZoom) || 0)),
    view3d: t.view3d !== false,
    showDistance: t.showDistance !== false,
    vehicleColor: typeof t.vehicleColor === "string" && /^#[0-9a-f]{6}$/i.test(t.vehicleColor) ? t.vehicleColor : d.vehicleColor,
    vehicleSize: Math.min(2.5, Math.max(0.6, Number(t.vehicleSize) || 1)),
    trainBody: ["express", "bullet", "metro"].includes(t.trainBody) ? t.trainBody : d.trainBody,
    vehiclePhotos: t.vehiclePhotos && typeof t.vehiclePhotos === "object" ? t.vehiclePhotos : {},
    music,
    banners: { ...d.banners, ...(raw.banners ?? {}) },
    createdAt: Number(t.createdAt) || d.createdAt,
    updatedAt: Number(t.updatedAt) || d.updatedAt,
  };
}

const CAMERAS: CameraMode[] = ["wide", "follow", "chase"];

/** A leg's per-leg camera, zoom and waypoints, made safe (stored and shared trips are untrusted). */
export function cleanLeg<L extends Leg>(l: L): L {
  const out = { ...l };
  if (!CAMERAS.includes(out.camera as CameraMode)) delete out.camera;
  if (out.zoom === undefined || out.zoom === null || !Number.isFinite(Number(out.zoom))) delete out.zoom;
  else out.zoom = Math.min(4, Math.max(-3, Number(out.zoom)));
  const via = cleanVia(out.via);
  if (via) out.via = via; else delete out.via;
  return out;
}

/** Pick a sensible default way to travel between two stops based on distance. */
export function defaultMode(a: Stop, b: Stop): Mode {
  const km = haversineKm(a, b);
  return km > 600 ? "plane" : km < 8 ? "walk" : "car";
}

/** Keep legs in sync after stops were added, removed or reordered. */
export function syncLegs(stops: Stop[], legs: Leg[]): Leg[] {
  const out: Leg[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const prev = legs[i];
    out.push(prev ? { ...prev } : { mode: defaultMode(stops[i], stops[i + 1]) });
  }
  return out;
}

export function haversineKm(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function pathKm(coords: [number, number][]): number {
  let km = 0;
  for (let i = 1; i < coords.length; i++) {
    km += haversineKm({ lng: coords[i - 1][0], lat: coords[i - 1][1] }, { lng: coords[i][0], lat: coords[i][1] });
  }
  return km;
}

export function tripDays(trip: Trip): number | null {
  const dates = trip.stops.map((s) => s.date).filter(Boolean) as string[];
  if (dates.length < 2) return null;
  const t = dates.map((d) => new Date(d).getTime()).filter((n) => !Number.isNaN(n));
  if (t.length < 2) return null;
  return Math.round((Math.max(...t) - Math.min(...t)) / 86400000) + 1;
}

export function formatDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function dateRange(trip: Trip): string {
  const dates = trip.stops.map((s) => s.date).filter(Boolean) as string[];
  if (!dates.length) return "";
  const sorted = [...dates].sort();
  const a = formatDate(sorted[0]);
  const b = formatDate(sorted[sorted.length - 1]);
  return a === b ? a : `${a} – ${b}`;
}

export function routeLine(trip: Trip): string {
  if (trip.stops.length < 2) return trip.stops[0]?.name ?? "";
  return `${trip.stops[0].name} → ${trip.stops[trip.stops.length - 1].name}`;
}

export function sampleTrip(): Trip {
  const stops: Stop[] = [
    { id: uid(), name: "Lisbon", lng: -9.1393, lat: 38.7223, date: "2026-06-02", emoji: "🏖️" },
    { id: uid(), name: "Barcelona", lng: 2.1734, lat: 41.3851, date: "2026-06-06", emoji: "🥘" },
    { id: uid(), name: "Rome", lng: 12.4964, lat: 41.9028, date: "2026-06-11", emoji: "🍝" },
    { id: uid(), name: "Istanbul", lng: 28.9784, lat: 41.0082, date: "2026-06-16", emoji: "🕌" },
  ];
  return newTrip({
    title: "Summer '26",
    subtitle: "Med loop",
    stops,
    legs: [{ mode: "plane" }, { mode: "boat" }, { mode: "plane" }],
  });
}
