"use client";

import type { Plan } from "./plan";
import { LOGICAL, MapEngine } from "./engine";
import { loadCarSprite } from "./carSprite";
import { drawOverlay, drawSpace, type Fonts, type Photos } from "./overlay";

export interface ExportOptions {
  width: number;
  height: number;
  fps: number;
  audio: AudioBuffer | null;
  fonts: Fonts;
  photos?: Photos;
  onProgress: (fraction: number, frame: number, frames: number) => void;
  signal: AbortSignal;
}

export interface ExportResult {
  blob: Blob;
  extension: "mp4" | "webm";
  mimeType: string;
  hasAudio: boolean;
}

export const canExport = () => typeof window !== "undefined" && typeof VideoEncoder !== "undefined";

/**
 * Encode the video on the user's device with WebCodecs (via Mediabunny). Each frame: move the 3D map's
 * camera, wait until MapLibre has drawn every tile, then composite space + map + overlay into the encoder.
 * Frame-exact, so the result never stutters even on a slow phone; it just takes longer.
 */
export async function exportVideo(plan: Plan, opts: ExportOptions): Promise<ExportResult> {
  if (!canExport()) throw new Error("This browser can't encode video. Try a recent Chrome, Edge or Safari (16.4+).");
  const mb = await import("mediabunny");
  const { width, height, fps } = opts;
  const [lw, lh] = LOGICAL[plan.trip.aspect];
  const scale = width / lw;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const space = document.createElement("canvas");
  space.width = width;
  space.height = height;
  const sctx = space.getContext("2d")!;
  sctx.scale(scale, scale);
  drawSpace(sctx, lw, lh);

  const tryFormat = async (format: InstanceType<typeof mb.Mp4OutputFormat> | InstanceType<typeof mb.WebMOutputFormat>) => {
    const videoCodec = await mb.getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), { width, height, frameRate: fps });
    if (!videoCodec) return null;
    let audioCodec = null;
    if (opts.audio) {
      audioCodec = await mb.getFirstEncodableAudioCodec(format.getSupportedAudioCodecs(), {
        numberOfChannels: opts.audio.numberOfChannels,
        sampleRate: opts.audio.sampleRate,
      });
    }
    return { format, videoCodec, audioCodec };
  };
  // MP4 plays everywhere and saves to the camera roll; WebM only if the browser can't encode MP4 codecs
  let pick = await tryFormat(new mb.Mp4OutputFormat({ fastStart: "in-memory" }));
  if (!pick || (opts.audio && !pick.audioCodec)) {
    const webm = await tryFormat(new mb.WebMOutputFormat());
    if (webm && (!opts.audio || webm.audioCodec)) pick = webm;
  }
  if (!pick) throw new Error("No video encoder available in this browser.");

  const holder = document.createElement("div");
  Object.assign(holder.style, { position: "fixed", left: "-20000px", top: "0", pointerEvents: "none" });
  document.body.appendChild(holder);
  const engine = await MapEngine.create(holder, { aspect: plan.trip.aspect, style: plan.trip.style, view3d: plan.trip.view3d, pixelRatio: scale, preserve: true });
  engine.follow = plan.trip.follow;
  engine.chase = !!plan.trip.chase;
  engine.zoomBoost = plan.trip.camZoom ?? 0;
  engine.setPlan(plan);
  // the car picture must be ready before the first frame, or early frames would show the stand-in drawing
  if (plan.legs.some((l) => l.mode === "car") && !opts.photos?.car) await loadCarSprite(plan.trip.vehicleColor).catch(() => {});

  const output = new mb.Output({ format: pick.format, target: new mb.BufferTarget() });
  const video = new mb.CanvasSource(canvas, { codec: pick.videoCodec, bitrate: mb.QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  let audioSource: InstanceType<typeof mb.AudioBufferSource> | null = null;
  if (opts.audio && pick.audioCodec) {
    audioSource = new mb.AudioBufferSource({ codec: pick.audioCodec, bitrate: mb.QUALITY_HIGH });
    output.addAudioTrack(audioSource);
  }

  const frames = Math.ceil(plan.timeline.total * fps);
  try {
    await output.start();
    if (audioSource && opts.audio) await audioSource.add(opts.audio);
    for (let i = 0; i < frames; i++) {
      if (opts.signal.aborted) throw new DOMException("Aborted", "AbortError");
      const t = i / fps;
      engine.frame(t);
      await engine.settle(i === 0 ? 15000 : 4000);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(space, 0, 0);
      ctx.drawImage(engine.canvas, 0, 0, width, height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawOverlay(ctx, plan, t, engine.project, opts.fonts, lw, lh, opts.photos);
      await video.add(t, 1 / fps);
      if (i % 2 === 0) opts.onProgress(i / frames, i, frames);
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    engine.destroy();
    holder.remove();
  }
  opts.onProgress(1, frames, frames);
  const buffer = (output.target as InstanceType<typeof mb.BufferTarget>).buffer!;
  const mimeType = pick.format.mimeType;
  return {
    blob: new Blob([buffer], { type: mimeType }),
    extension: pick.format instanceof mb.Mp4OutputFormat ? "mp4" : "webm",
    mimeType,
    hasAudio: !!audioSource,
  };
}
