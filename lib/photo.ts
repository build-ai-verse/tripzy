"use client";

/**
 * The user's own vehicle photos. Images stay on the device (IndexedDB) and are never uploaded.
 * A cut-out (transparent PNG) becomes a die-cut sticker with a white outline; an ordinary photo
 * becomes a rounded photo card with a white border.
 */

const MAX_STORE = 640;
const MAX_STICKER = 360;

async function bitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new Error("That file doesn't look like an image we can read. Try a PNG or JPG.");
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Downscale an upload before storing it; keeps transparency (PNG). */
export async function shrinkImage(file: Blob): Promise<Blob> {
  const img = await bitmap(file);
  const k = Math.min(1, MAX_STORE / Math.max(img.width, img.height));
  const c = canvas(img.width * k, img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't process the image"))), "image/png"));
}

/** True when a noticeable share of the image is transparent, i.e. it's a cut-out. */
function isCutout(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  let clear = 0, n = 0;
  for (let i = 3; i < data.length; i += 4 * 7) { n++; if (data[i] < 200) clear++; }
  return clear / n > 0.04;
}

export async function makeSticker(blob: Blob): Promise<HTMLCanvasElement> {
  const img = await bitmap(blob);
  const k = Math.min(1, MAX_STICKER / Math.max(img.width, img.height));
  const w = Math.round(img.width * k), h = Math.round(img.height * k);
  const src = canvas(w, h);
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0, w, h);
  img.close();

  if (isCutout(sctx, w, h)) {
    // die-cut sticker: a white silhouette stamped in a ring around the image, then the image on top
    const pad = Math.max(6, Math.round(Math.max(w, h) * 0.035));
    const white = canvas(w, h);
    const wctx = white.getContext("2d")!;
    wctx.drawImage(src, 0, 0);
    wctx.globalCompositeOperation = "source-in";
    wctx.fillStyle = "#FFFFFF";
    wctx.fillRect(0, 0, w, h);
    const out = canvas(w + pad * 2, h + pad * 2);
    const o = out.getContext("2d")!;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      o.drawImage(white, pad + Math.cos(a) * pad, pad + Math.sin(a) * pad);
    }
    o.drawImage(src, pad, pad);
    return out;
  }

  // photo card
  const border = Math.max(6, Math.round(Math.max(w, h) * 0.03));
  const r = Math.round(Math.min(w, h) * 0.12);
  const out = canvas(w + border * 2, h + border * 2);
  const o = out.getContext("2d")!;
  o.fillStyle = "#FFFFFF";
  o.beginPath();
  o.roundRect(0, 0, out.width, out.height, r + border);
  o.fill();
  o.save();
  o.beginPath();
  o.roundRect(border, border, w, h, r);
  o.clip();
  o.drawImage(src, border, border);
  o.restore();
  return out;
}
