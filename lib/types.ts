export type Mode = "plane" | "car" | "train" | "bike" | "boat" | "walk";
export type MapStyleId = "paper" | "night" | "pastel" | "minimal" | "classic" | "satellite";
export type Aspect = "9:16" | "1:1" | "16:9";
import type { LibraryTrackId } from "./music";

export type TrackId = "none" | LibraryTrackId | "custom";
export type IntroLook = "postcard" | "bold" | "ticket";
export type TrainBody = "express" | "bullet" | "metro";
/** which way the subject of an uploaded vehicle photo faces */
export type Facing = "left" | "right";

export type LngLat = [number, number];

export interface Stop {
  id: string;
  name: string;
  lng: number;
  lat: number;
  /** ISO date (yyyy-mm-dd), optional */
  date?: string;
  emoji: string;
}

/** how the camera films a leg: the whole trip, over the ride, or behind it */
export type CameraMode = "wide" | "follow" | "chase";

export interface Leg {
  mode: Mode;
  /** camera for this leg; unset = the trip's camera */
  camera?: CameraMode;
  /** zoom for this leg in zoom levels (-3 out .. +4 in); unset = the trip's zoom */
  zoom?: number;
  /** hand-placed points the path goes through, in order (between the two stops) */
  via?: LngLat[];
  /** Cached path for this leg; recomputed when `key` no longer matches the endpoints and mode. */
  coords?: LngLat[];
  key?: string;
}

export interface Trip {
  id: string;
  title: string;
  subtitle: string;
  stops: Stop[];
  /** legs[i] connects stops[i] -> stops[i + 1] */
  legs: Leg[];
  style: MapStyleId;
  aspect: Aspect;
  /** seconds */
  duration: number;
  follow: boolean;
  /** third-person camera behind and above the ride, turning with it (with follow on) */
  chase: boolean;
  /** zoom on top of the automatic camera, in zoom levels: 0 = automatic, -3 (out) to +4 (in); applies to every camera mode */
  camZoom: number;
  /** 3D globe, tilted camera and terrain */
  view3d: boolean;
  showDistance: boolean;
  /** body colour of the car / train / boat / bike / plane in the video */
  vehicleColor: string;
  /** vehicle scale on screen, 0.6..2.5 */
  vehicleSize: number;
  trainBody: TrainBody;
  /** modes that use the user's own photo (image kept on the device), and which way it faces */
  vehiclePhotos: Partial<Record<Mode, Facing>>;
  music: {
    track: TrackId;
    volume: number; // 0..100
    fade: boolean;
    whoosh: boolean;
    customName?: string;
  };
  banners: {
    intro: boolean;
    introLook: IntroLook;
    stops: boolean;
    outro: boolean;
    confetti: boolean;
  };
  createdAt: number;
  updatedAt: number;
  exportedAt?: number;
}
