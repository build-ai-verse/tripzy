import type { Mode, Trip } from "./types";
import { newTrip, sampleTrip, uid } from "./trip";

type S = [name: string, lng: number, lat: number, date: string, emoji: string];

function build(title: string, subtitle: string, stops: S[], modes: Mode[], extra: Partial<Trip> = {}): Trip {
  return newTrip({
    title,
    subtitle,
    stops: stops.map(([name, lng, lat, date, emoji]) => ({ id: uid(), name, lng, lat, date, emoji })),
    legs: modes.map((mode) => ({ mode })),
    ...extra,
  });
}

export interface Sample { id: string; label: string; emoji: string; make: () => Trip }

export const SAMPLES: Sample[] = [
  { id: "euro", label: "Euro Summer", emoji: "🏖️", make: sampleTrip },
  {
    id: "japan",
    label: "Japan by Rail",
    emoji: "🚄",
    make: () =>
      build(
        "Japan by Rail",
        "Shinkansen spring",
        [
          ["Tokyo", 139.6917, 35.6895, "2026-04-01", "🗼"],
          ["Kyoto", 135.7681, 35.0116, "2026-04-05", "⛩️"],
          ["Osaka", 135.5023, 34.6937, "2026-04-08", "🍜"],
          ["Hiroshima", 132.4553, 34.3853, "2026-04-10", "🕊️"],
        ],
        ["train", "train", "train"],
        { style: "night", vehicleColor: "#FFFFFF", banners: { intro: true, introLook: "bold", stops: true, outro: true, confetti: false } },
      ),
  },
  {
    id: "pch",
    label: "Pacific Coast Drive",
    emoji: "🚗",
    make: () =>
      build(
        "Pacific Coast",
        "Highway 1 road trip",
        [
          ["San Francisco", -122.4194, 37.7749, "2026-07-10", "🌉"],
          ["Big Sur", -121.8082, 36.2704, "2026-07-11", "🌊"],
          ["Santa Barbara", -119.6982, 34.4208, "2026-07-13", "🌴"],
          ["Los Angeles", -118.2437, 34.0522, "2026-07-15", "🎬"],
        ],
        ["car", "car", "car"],
        { style: "pastel", vehicleColor: "#FF5A5F", banners: { intro: true, introLook: "ticket", stops: true, outro: true, confetti: true } },
      ),
  },
];
