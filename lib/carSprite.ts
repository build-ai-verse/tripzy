import { shade } from "./color";

/**
 * The car on the map: a detailed top-down picture of a premium hatchback in the style of the Tata Altroz
 * (original artwork, no badges or logos). It is built as an SVG in the trip's ride colour, rasterised once
 * per colour, and drawn rotated to the road by vehicles.ts. The wheels are not in the picture: they are
 * drawn separately so the front pair can steer into bends.
 *
 * Picture space: viewBox 0 -12 400 200, nose toward +x, centre line at y = 88.
 */

export const SPRITE_W = 400;
export const SPRITE_H = 200;
/** where the wheels sit, in picture units (axle x, half track) */
export const AXLES = { rear: 80, front: 302, track: 70 };

function svg(color: string): string {
  const L = shade(color, 0.42), M = shade(color, 0.16), D = shade(color, -0.28), DD = shade(color, -0.55);
  const black = "#0e1116";
  // one side (y < 88); the other side is the same, mirrored about the centre line
  const side = `
    <path d="M232 10 L244 -6 Q254 -10 260 -3 L258 12 Z" fill="${black}"/>
    <path d="M246 -4 L256 -7" stroke="#ffb347" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M338 13 C360 17 377 29 384 44 L373 51 C363 41 352 33 334 27 Z" fill="#1a1e26"/>
    <path d="M341 17 C359 21 372 31 378 42 L371 46 C362 37 352 31 339 25 Z" fill="#eaf3ff"/>
    <path d="M343 19 C358 23 369 31 374 39" stroke="#ffffff" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    <path d="M21 32 Q22 16 42 13 L60 14 L51 27 Q33 31 29 47 Z" fill="#a40f24"/>
    <path d="M25 33 Q27 21 42 17 L54 18 L48 25 Q34 29 30 40 Z" fill="#ff4458"/>
    <path d="M62 22 L330 22" stroke="${L}" stroke-opacity="0.55" stroke-width="2.4" fill="none"/>
    <path d="M158 13 L160 31 M228 13 L229 33" stroke="${DD}" stroke-opacity="0.55" stroke-width="1.4"/>
    <path d="M66 31 L76 31" stroke="${black}" stroke-width="3" stroke-linecap="round"/>
    <path d="M262 50 L372 63" stroke="${D}" stroke-opacity="0.7" stroke-width="2"/>
    <path d="M262 46 L372 59" stroke="${L}" stroke-opacity="0.5" stroke-width="1.4"/>
  `;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SPRITE_W}" height="${SPRITE_H}" viewBox="0 -12 400 200">
  <defs>
    <linearGradient id="paint" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${L}"/>
      <stop offset="0.22" stop-color="${M}"/>
      <stop offset="0.55" stop-color="${color}"/>
      <stop offset="0.85" stop-color="${D}"/>
      <stop offset="1" stop-color="${DD}"/>
    </linearGradient>
    <radialGradient id="sheen" cx="0.78" cy="0.32" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3b5068"/>
      <stop offset="0.45" stop-color="#16202c"/>
      <stop offset="1" stop-color="#0b1118"/>
    </linearGradient>
    <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#323946"/>
      <stop offset="0.4" stop-color="#151920"/>
      <stop offset="1" stop-color="#07090c"/>
    </linearGradient>
  </defs>
  <path d="M22 30 Q18 14 40 11 C60 8 100 7 120 9 L250 12 C280 9 320 8 340 11 C368 15 386 30 389 60 Q395 88 389 116 C386 146 368 161 340 165 C320 168 280 167 250 164 L120 167 C100 169 60 168 40 165 Q18 162 22 146 Q15 88 22 30 Z"
        fill="url(#paint)" stroke="${DD}" stroke-width="2.2"/>
  <path d="M260 20 C320 18 370 28 386 60 Q392 88 386 116 C370 148 320 158 260 156 Z" fill="url(#sheen)"/>
  ${side}
  <g transform="translate(0 176) scale(1 -1)">${side}</g>
  <path d="M384 52 Q391 88 384 124 L375 120 Q380 88 375 56 Z" fill="${black}"/>
  <path d="M383 60 Q387 88 383 116" stroke="#3a414d" stroke-width="1.4" fill="none"/>
  <rect x="15" y="54" width="11" height="68" rx="4" fill="${black}"/>
  <path d="M18 60 L18 116" stroke="#3a414d" stroke-width="1.2"/>
  <path d="M54 38 C64 30 200 28 266 44 L268 132 C200 148 64 146 54 138 Q47 88 54 38 Z" fill="${black}"/>
  <path d="M200 34 C232 36 254 41 265 48 L267 128 C254 135 232 140 200 142 Q205 88 200 34 Z" fill="url(#glass)"/>
  <path d="M214 40 L246 46 M210 52 L232 56" stroke="#ffffff" stroke-opacity="0.28" stroke-width="3" stroke-linecap="round"/>
  <path d="M57 43 Q52 88 57 133 L80 137 Q76 88 80 39 Z" fill="url(#glass)"/>
  <rect x="47" y="42" width="9" height="92" rx="3.5" fill="${black}"/>
  <rect x="82" y="38" width="118" height="100" rx="20" fill="url(#roof)"/>
  <rect x="140" y="56" width="50" height="64" rx="8" fill="#0a1019" stroke="#2c333e" stroke-width="1.6"/>
  <path d="M146 62 L166 62" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M92 44 L196 44" stroke="#ffffff" stroke-opacity="0.2" stroke-width="2"/>
  <ellipse cx="96" cy="88" rx="13" ry="5" fill="#05070a"/>
  <path d="M86 86 L104 86" stroke="#ffffff" stroke-opacity="0.25" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;
}

/** Pixels per picture unit in the raster: sharp up to the largest export size and vehicle scale. */
const RES = 2.5;
const MAX_CACHED = 8;
const cache = new Map<string, HTMLCanvasElement | Promise<HTMLCanvasElement>>();
const listeners = new Set<() => void>();

/** Called when a newly loaded car picture is ready, so a paused preview can redraw. */
export function onCarSprite(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Load (once per colour) the car picture as a canvas. Await this before rendering frames that must be exact. */
export function loadCarSprite(color: string): Promise<HTMLCanvasElement> {
  const hit = cache.get(color);
  if (hit) return Promise.resolve(hit);
  const job = (async () => {
    const url = URL.createObjectURL(new Blob([svg(color)], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = SPRITE_W * RES;
      c.height = SPRITE_H * RES;
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  })();
  cache.set(color, job);
  job.then(
    (c) => {
      cache.set(color, c);
      // the colour picker can produce many colours in a row: keep only the most recent few
      while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
      listeners.forEach((f) => f());
    },
    (e) => { cache.delete(color); console.warn("[tripzy] car picture", e); },
  );
  return job;
}

/** The car picture if it is ready; otherwise starts loading it and returns null (draw a fallback). */
export function carSprite(color: string): HTMLCanvasElement | null {
  const hit = cache.get(color);
  if (hit instanceof HTMLCanvasElement) return hit;
  if (!hit && typeof document !== "undefined") void loadCarSprite(color);
  return null;
}
