"use client";

import type { Trip } from "./types";
import { DEFAULT_TRACK, libraryTrack, trackUrl, type LibraryTrack } from "./music";

/**
 * Soundtrack mixing, all in the browser. Songs come from the bundled library (/public/music) or from
 * the user's own file (kept on their device). The mix is rendered with an OfflineAudioContext so the
 * same buffer drives both the preview and the exported video.
 */

export const SAMPLE_RATE = 48000;
/** Longest stretch of a song we keep decoded. Longer videos loop it. */
const MAX_CLIP = 120;

const decoded = new Map<string, Promise<AudioBuffer>>();

async function decode(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return ctx.decodeAudioData(data);
}

/** Cut [start, start+MAX_CLIP) out of a decoded song so a 4-minute track does not sit in memory whole. */
function clip(buf: AudioBuffer, start: number): AudioBuffer {
  const from = Math.min(Math.floor(start * buf.sampleRate), Math.max(0, buf.length - buf.sampleRate * 10));
  const len = Math.min(buf.length - from, MAX_CLIP * buf.sampleRate);
  const out = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length: len, sampleRate: buf.sampleRate });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(from, from + len), c);
  return out;
}

export function loadLibraryTrack(t: LibraryTrack): Promise<AudioBuffer> {
  let p = decoded.get(t.id);
  if (!p) {
    p = fetch(trackUrl(t))
      .then((r) => {
        if (!r.ok) throw new Error(`Could not load the song (${r.status})`);
        return r.arrayBuffer();
      })
      .then(decode)
      .then((b) => clip(b, t.start));
    p.catch(() => decoded.delete(t.id));
    decoded.set(t.id, p);
  }
  return p;
}

const customCache = new WeakMap<Blob, Promise<AudioBuffer>>();
function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  let p = customCache.get(blob);
  if (!p) {
    p = blob.arrayBuffer().then(decode).then((b) => clip(b, 0));
    customCache.set(blob, p);
  }
  return p;
}

function noiseBuffer(ctx: BaseAudioContext, seconds = 1): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 16807) % 2147483647;
    d[i] = (seed / 2147483647) * 2 - 1;
  }
  return buf;
}

function whoosh(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, arrival: number) {
  const t = Math.max(0, arrival - 0.45);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(350, t);
  f.frequency.exponentialRampToValueAtTime(2600, t + 0.45);
  f.frequency.exponentialRampToValueAtTime(900, t + 0.8);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.42);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.9);
}

/**
 * Mix the soundtrack for a trip: music (with volume and fades) plus a whoosh at each arrival.
 * Returns null when the video should be silent.
 */
export async function mixAudio(trip: Trip, total: number, arrivals: number[], customAudio?: Blob): Promise<AudioBuffer | null> {
  const m = trip.music;
  const wantMusic = m.track !== "none" && m.volume > 0 && (m.track !== "custom" || !!customAudio);
  if (!wantMusic && !m.whoosh) return null;
  const length = Math.ceil(total * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);

  if (wantMusic) {
    // trips saved before the song library may still name an old synth track
    const buf = m.track === "custom" ? await decodeBlob(customAudio!) : await loadLibraryTrack(libraryTrack(m.track) ?? libraryTrack(DEFAULT_TRACK)!);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = buf.duration < total;
    const g = ctx.createGain();
    const vol = (m.volume / 100) * 1.1; // songs are at -14 LUFS; whooshes ride on top
    if (m.fade) {
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(vol, Math.min(0.6, total / 4));
      g.gain.setValueAtTime(vol, Math.max(0, total - 1.8));
      g.gain.linearRampToValueAtTime(0, total);
    } else {
      g.gain.value = vol;
    }
    src.connect(g).connect(ctx.destination);
    src.start(0);
  }
  if (m.whoosh) {
    const noise = noiseBuffer(ctx, 1);
    const bus = ctx.createGain();
    bus.gain.value = 0.7;
    bus.connect(ctx.destination);
    arrivals.slice(1).forEach((a) => whoosh(ctx, bus, noise, a));
  }
  return ctx.startRendering();
}

/** Play the first seconds of a library song in the editor. Resolves to a stop function. */
export async function auditionTrack(t: LibraryTrack, seconds = 12): Promise<() => void> {
  // media fragment: seeking before metadata loads is ignored by some browsers
  const el = new Audio(`${trackUrl(t)}#t=${t.start}`);
  el.preload = "auto";
  el.volume = 0.85;
  let timer = 0;
  let fader = 0;
  const stop = () => {
    clearTimeout(timer);
    clearInterval(fader);
    el.pause();
    el.removeAttribute("src");
    el.load();
  };
  await el.play();
  timer = window.setTimeout(() => {
    fader = window.setInterval(() => {
      el.volume = Math.max(0, el.volume - 0.07);
      if (el.volume <= 0) stop();
    }, 80);
  }, (seconds - 1) * 1000);
  return stop;
}
