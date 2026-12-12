import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { DEFAULT_TRACK, isLibraryTrack } from "./music";
import type { Trip } from "./types";
import { cleanLeg, newTrip, syncLegs, uid } from "./trip";

/**
 * A shared trip is packed into the URL hash (#t=...). The hash never reaches a server,
 * so sharing needs no backend and no database.
 */
export function shareUrl(trip: Trip): string {
  const slim = {
    v: 1,
    title: trip.title,
    subtitle: trip.subtitle,
    style: trip.style,
    aspect: trip.aspect,
    duration: trip.duration,
    follow: trip.follow,
    chase: trip.chase,
    camZoom: trip.camZoom,
    view3d: trip.view3d,
    showDistance: trip.showDistance,
    vehicleColor: trip.vehicleColor,
    vehicleSize: trip.vehicleSize,
    trainBody: trip.trainBody,
    banners: trip.banners,
    music: { ...trip.music, track: trip.music.track === "custom" ? DEFAULT_TRACK : trip.music.track, customName: undefined },
    stops: trip.stops.map((s) => [s.name, +s.lng.toFixed(5), +s.lat.toFixed(5), s.date ?? "", s.emoji]),
    // a bare mode, or [mode, camera, zoom, waypoints] when the leg has its own camera or drawn path
    legs: trip.legs.map((l) => (l.camera || l.zoom !== undefined || l.via?.length ? [l.mode, l.camera ?? "", l.zoom ?? null, l.via ?? []] : l.mode)),
  };
  const packed = compressToEncodedURIComponent(JSON.stringify(slim));
  return `${window.location.origin}/#t=${packed}`;
}

export function parseShared(hash: string): Trip | null {
  const m = hash.match(/[#&]t=([^&]+)/);
  if (!m) return null;
  try {
    const json = decompressFromEncodedURIComponent(m[1]);
    if (!json) return null;
    const d = JSON.parse(json);
    const stops = (d.stops as [string, number, number, string, string][]).map(([name, lng, lat, date, emoji]) => ({
      id: uid(),
      name: String(name).slice(0, 80),
      lng: Number(lng),
      lat: Number(lat),
      date: date || undefined,
      emoji: String(emoji ?? "📍").slice(0, 8),
    }));
    const MODES = ["plane", "car", "train", "bike", "boat", "walk"];
    const legs = syncLegs(stops, (Array.isArray(d.legs) ? d.legs : []).map((raw: unknown) => {
      const [mode, camera, zoom, via] = Array.isArray(raw) ? raw : [raw];
      return cleanLeg({
        mode: (MODES.includes(mode as string) ? mode : "plane") as Trip["legs"][number]["mode"],
        camera: camera || undefined,
        zoom: zoom === null || zoom === undefined ? undefined : zoom,
        via,
      });
    }));
    return newTrip({
      title: String(d.title ?? "Shared trip").slice(0, 80),
      subtitle: String(d.subtitle ?? "").slice(0, 120),
      style: ["paper", "night", "pastel", "minimal", "classic", "satellite"].includes(d.style) ? d.style : "paper",
      aspect: ["9:16", "1:1", "16:9"].includes(d.aspect) ? d.aspect : "9:16",
      duration: Math.min(60, Math.max(8, Number(d.duration) || 14)),
      follow: !!d.follow,
      chase: d.chase === true,
      camZoom: Math.min(4, Math.max(-3, Number(d.camZoom) || 0)),
      view3d: d.view3d !== false,
      showDistance: !!d.showDistance,
      vehicleSize: Math.min(2.5, Math.max(0.6, Number(d.vehicleSize) || 1)),
      trainBody: ["express", "bullet", "metro"].includes(d.trainBody) ? d.trainBody : "express",
      vehicleColor: typeof d.vehicleColor === "string" && /^#[0-9a-f]{6}$/i.test(d.vehicleColor) ? d.vehicleColor : "#FF5A5F",
      banners: { ...newTrip().banners, ...(typeof d.banners === "object" && d.banners ? d.banners : {}) },
      // links made before the song library pointed at synth tracks that no longer exist
      music: { ...newTrip().music, ...(typeof d.music === "object" && d.music ? d.music : {}), customName: undefined, track: d.music?.track === "none" || isLibraryTrack(d.music?.track) ? d.music.track : DEFAULT_TRACK },
      stops,
      legs,
    });
  } catch {
    return null;
  }
}
