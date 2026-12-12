"use client";

import { createStore, del, get, keys, set } from "idb-keyval";
import type { Trip } from "./types";
import { normalizeTrip } from "./trip";

// Everything lives in the browser's IndexedDB: no server, no account.
const tripStore = typeof indexedDB !== "undefined" ? createStore("tripzy", "trips") : undefined;
const photoStore = typeof indexedDB !== "undefined" ? createStore("tripzy-photos", "files") : undefined;
const audioStore = typeof indexedDB !== "undefined" ? createStore("tripzy-audio", "files") : undefined;

export async function listTrips(): Promise<Trip[]> {
  if (!tripStore) return [];
  const ids = await keys(tripStore);
  const trips = await Promise.all(ids.map((id) => get<Trip>(id, tripStore)));
  // older versions saved fewer fields: upgrade on the way out so the UI can rely on every field
  return (trips.filter((t) => t && typeof t === "object" && t.id) as Trip[]).map(normalizeTrip).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getTrip(id: string): Promise<Trip | undefined> {
  if (!tripStore) return undefined;
  const t = await get<Trip>(id, tripStore);
  return t ? normalizeTrip(t) : undefined;
}

export async function saveTrip(trip: Trip): Promise<void> {
  if (!tripStore) return;
  await set(trip.id, trip, tripStore);
}

export async function deleteTrip(id: string): Promise<void> {
  if (!tripStore || !audioStore) return;
  await del(id, tripStore);
  await del(id, audioStore);
  if (photoStore) await Promise.all(["plane", "car", "train", "bike", "boat", "walk"].map((m) => del(`${id}:${m}`, photoStore)));
}

/** The user's own song for a trip. Stored locally only; never part of a share link. */
export async function getCustomAudio(tripId: string): Promise<Blob | undefined> {
  if (!audioStore) return undefined;
  return get<Blob>(tripId, audioStore);
}

export async function setCustomAudio(tripId: string, file: Blob): Promise<void> {
  if (!audioStore) return;
  await set(tripId, file, audioStore);
}

/* ---- the user's own vehicle photos, one per trip and mode (never uploaded) ---- */
export async function getVehiclePhoto(tripId: string, mode: string): Promise<Blob | undefined> {
  if (!photoStore) return undefined;
  return get<Blob>(`${tripId}:${mode}`, photoStore);
}

export async function setVehiclePhoto(tripId: string, mode: string, file: Blob | null): Promise<void> {
  if (!photoStore) return;
  if (file) await set(`${tripId}:${mode}`, file, photoStore);
  else await del(`${tripId}:${mode}`, photoStore);
}
