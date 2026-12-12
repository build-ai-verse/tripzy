/**
 * Bundled soundtrack library. Files live in /public/music, loudness-normalised to -14 LUFS so the
 * mix level is the same whichever song is picked. All songs come from Pixabay and are used under the
 * Pixabay Content License (free to use in videos, credit appreciated, not to be redistributed on their
 * own). See docs/music-credits.md.
 *
 * `start` skips a quiet intro so the video opens on the energetic part of the song.
 */

export type Vibe = "Energetic" | "Upbeat" | "Chill";

export interface LibraryTrack {
  id: string;
  artist: string;
  title: string;
  vibe: Vibe;
  start: number;
  pixabayId: number;
}

export const MUSIC = [
  { id: "nastelbom-463381", artist: "Nastelbom", title: "Travel", vibe: "Energetic", start: 0, pixabayId: 463381 },
  { id: "the-mountain-487023", artist: "The Mountain", title: "Travel", vibe: "Energetic", start: 15, pixabayId: 487023 },
  { id: "kiravale-593663", artist: "Kiravale", title: "Travel Songs", vibe: "Energetic", start: 13, pixabayId: 593663 },
  { id: "gr0za-557576", artist: "Gr0za", title: "Travel Music", vibe: "Upbeat", start: 0, pixabayId: 557576 },
  { id: "atlasaudio-640708", artist: "AtlasAudio", title: "Travel", vibe: "Upbeat", start: 1, pixabayId: 640708 },
  { id: "sigmamusicart-619318", artist: "SigmaMusicArt", title: "Travel Music", vibe: "Upbeat", start: 15, pixabayId: 619318 },
  { id: "sub-clair-614575", artist: "Sub Clair", title: "Travel", vibe: "Upbeat", start: 11, pixabayId: 614575 },
  { id: "blesksound-634953", artist: "BleskSound", title: "Travel Music", vibe: "Chill", start: 2, pixabayId: 634953 },
  { id: "atlasaudio-576658", artist: "AtlasAudio", title: "Travel Music", vibe: "Chill", start: 9, pixabayId: 576658 },
  { id: "studiokolomna-632677", artist: "StudioKolomna", title: "Travel Blog", vibe: "Chill", start: 2, pixabayId: 632677 },
] as const satisfies readonly LibraryTrack[];

export type LibraryTrackId = (typeof MUSIC)[number]["id"];

export const DEFAULT_TRACK: LibraryTrackId = "nastelbom-463381";

export const VIBES: Vibe[] = ["Energetic", "Upbeat", "Chill"];

export function libraryTrack(id: string): LibraryTrack | undefined {
  return (MUSIC as readonly LibraryTrack[]).find((t) => t.id === id);
}

export function isLibraryTrack(id: unknown): id is LibraryTrackId {
  return typeof id === "string" && !!libraryTrack(id);
}

export const trackUrl = (t: LibraryTrack) => `/music/${t.id}.mp3`;
