"use client";

import { useEffect, useRef, useState } from "react";
import type { Aspect, Trip } from "@/lib/types";
import { makePlan } from "@/lib/plan";
import { mixAudio } from "@/lib/audio";
import { libraryTrack } from "@/lib/music";
import { cssFonts, type Photos } from "@/lib/overlay";
import { canExport, exportVideo, type ExportResult } from "@/lib/exporter";
import { IconCheck, IconClose, IconDownload, IconShare } from "./Icons";

const SHAPES: { id: Aspect; use: string; w: number; h: number }[] = [
  { id: "9:16", use: "Reels · TikTok", w: 26, h: 46 },
  { id: "1:1", use: "Feed post", w: 38, h: 38 },
  { id: "16:9", use: "YouTube", w: 50, h: 28 },
];

function dims(aspect: Aspect, q: 720 | 1080): [number, number] {
  if (aspect === "9:16") return q === 1080 ? [1080, 1920] : [720, 1280];
  if (aspect === "16:9") return q === 1080 ? [1920, 1080] : [1280, 720];
  return [q, q];
}

type Phase = "idle" | "preparing" | "rendering" | "done" | "error";

export default function ExportDialog({ trip, customAudio, photos, onClose, onExported }: { trip: Trip; customAudio?: Blob; photos?: Photos; onClose: () => void; onExported: () => void }) {
  const [aspect, setAspect] = useState<Aspect>(trip.aspect);
  const [quality, setQuality] = useState<720 | 1080>(1080);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState({ f: 0, frame: 0, frames: 0 });
  const [result, setResult] = useState<(ExportResult & { url: string }) | null>(null);
  const [error, setError] = useState("");
  const [supported, setSupported] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const [w, h] = dims(aspect, quality);
  const canShare = typeof navigator !== "undefined" && "canShare" in navigator;

  useEffect(() => setSupported(canExport()), []);
  useEffect(() => () => { abortRef.current?.abort(); if (result) URL.revokeObjectURL(result.url); }, [result]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && phase !== "preparing" && phase !== "rendering") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, onClose]);

  const fileName = (trip.title || "tripzy").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tripzy";
  const song = trip.music.track === "none" ? null : trip.music.track === "custom" ? trip.music.customName || "Your song" : libraryTrack(trip.music.track)?.artist ?? "Music";

  const start = async () => {
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("preparing");
    setError("");
    setProgress({ f: 0, frame: 0, frames: 0 });
    try {
      const t: Trip = { ...trip, aspect };
      await document.fonts.ready;
      const { plan } = await makePlan(t, ac.signal, { waitRail: true });
      const audio = await mixAudio(t, plan.timeline.total, plan.timeline.arrivals, customAudio);
      setPhase("rendering");
      const res = await exportVideo(plan, { width: w, height: h, fps: 30, audio, fonts: cssFonts(), photos, signal: ac.signal, onProgress: (f, frame, frames) => setProgress({ f, frame, frames }) });
      setResult({ ...res, url: URL.createObjectURL(res.blob) });
      setPhase("done");
      onExported();
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") { setPhase("idle"); return; }
      console.error(e);
      setError((e as Error)?.message || "Something went wrong while making the video.");
      setPhase("error");
    }
  };

  const save = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result.url;
    a.download = `${fileName}.${result.extension}`;
    a.click();
  };
  const share = async () => {
    if (!result) return;
    const file = new File([result.blob], `${fileName}.${result.extension}`, { type: result.mimeType });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: trip.title }).catch(() => {});
    else save();
  };

  const busy = phase === "preparing" || phase === "rendering";

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="export-title" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="flex max-h-[94dvh] w-full max-w-lg animate-rise flex-col gap-5 overflow-y-auto rounded-t-[32px] border border-line-strong bg-surface p-5 shadow-float sm:rounded-[32px] sm:p-7">
        <div className="flex items-center justify-between">
          <h2 id="export-title" className="text-2xl font-extrabold tracking-tight">Make your video <span aria-hidden>🎬</span></h2>
          <button className="btn btn-ghost icon-btn" aria-label="Close" onClick={() => { abortRef.current?.abort(); onClose(); }}><IconClose /></button>
        </div>

        {!supported && (
          <div className="rounded-2xl border border-danger/50 bg-danger/10 p-4 text-sm">
            <strong>This browser can&apos;t encode video.</strong> Open Tripzy in a recent Chrome, Edge or Safari (16.4+) to export. You can still copy a share link.
          </div>
        )}

        {phase !== "done" && (
          <>
            <div className="flex flex-col gap-2">
              <span className="label">Shape</span>
              <div className="grid grid-cols-3 gap-2">
                {SHAPES.map((s) => (
                  <button key={s.id} disabled={busy} aria-pressed={aspect === s.id} onClick={() => setAspect(s.id)} className="flex h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2 transition hover:border-line-strong disabled:opacity-50 aria-pressed:border-brand aria-pressed:bg-brand/10">
                    <span className="rounded-md border-2 border-fg bg-brand/30" style={{ width: s.w, height: s.h }} />
                    <span className="text-sm font-bold">{s.id}</span>
                    <span className="text-[11px] text-muted">{s.use}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <span className="label">Quality</span>
              <div className="seg">
                {([720, 1080] as const).map((q) => <button key={q} disabled={busy} aria-pressed={quality === q} onClick={() => setQuality(q)}>{q}p{q === 1080 ? " HD" : " · faster"}</button>)}
              </div>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl border border-line bg-surface-2 p-4 text-sm">
              <dt className="text-muted">Size</dt><dd className="text-right font-semibold">{w} × {h} · 30 fps</dd>
              <dt className="text-muted">Map</dt><dd className="text-right font-semibold">{trip.view3d ? "3D globe + terrain" : "Flat"}</dd>
              <dt className="text-muted">Sound</dt><dd className="truncate text-right font-semibold">{song ? `${song}${trip.music.fade ? " · fades" : ""}` : trip.music.whoosh ? "Whooshes only" : "Silent"}</dd>
              <dt className="text-muted">Banners</dt><dd className="text-right font-semibold">{[trip.banners.intro && "Intro", trip.banners.stops && "Stops", trip.banners.confetti && "Confetti", trip.banners.outro && "End card"].filter(Boolean).join(" · ") || "None"}</dd>
            </dl>
          </>
        )}

        {phase === "idle" && (
          <>
            <p className="text-[13px] leading-relaxed text-muted">Rendered frame by frame on this device: nothing is uploaded. A 3D video takes a minute or two; keep this tab open.</p>
            <button className="btn btn-primary btn-lg" onClick={start} disabled={trip.stops.length < 2 || !supported}>{trip.stops.length < 2 ? "Add at least 2 stops first" : "Create video"}</button>
          </>
        )}

        {busy && (
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 p-4">
              <div className="flex justify-between font-semibold">
                <span>{phase === "preparing" ? "Tracing routes and mixing the music…" : "Filming your trip…"}</span>
                <span className="tabular-nums text-brand">{Math.round(progress.f * 100)}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-gradient-to-r from-brand to-sun transition-[width] duration-300" style={{ width: `${phase === "preparing" ? 3 : Math.max(3, progress.f * 100)}%` }} />
              </div>
              {phase === "rendering" && progress.frames > 0 && <span className="text-[13px] tabular-nums text-muted">Frame {progress.frame} of {progress.frames}</span>}
            </div>
            <button className="btn btn-lg" onClick={() => abortRef.current?.abort()}>Cancel</button>
          </>
        )}

        {phase === "error" && (
          <>
            <div className="rounded-2xl border border-danger/50 bg-danger/10 p-4">
              <strong>The video couldn&apos;t be made.</strong>
              <p className="mt-1 text-sm text-muted">{error}</p>
            </div>
            <button className="btn btn-primary btn-lg" onClick={start}>Try again</button>
          </>
        )}

        {phase === "done" && result && (
          <>
            <video src={result.url} controls playsInline className="max-h-[50dvh] w-full rounded-2xl border border-line-strong bg-black" />
            <div className="flex items-center gap-3 rounded-2xl bg-brand p-4 text-brand-ink">
              <IconCheck size={26} />
              <div className="flex flex-col">
                <strong>Your video is ready</strong>
                <span className="text-[13px]">{fileName}.{result.extension} · {(result.blob.size / 1024 / 1024).toFixed(1)} MB{result.hasAudio ? "" : " · no sound"}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <button className="btn btn-lg flex-1" onClick={save}><IconDownload /> Save</button>
              {canShare && <button className="btn btn-sun btn-lg flex-1" onClick={share}><IconShare /> Share</button>}
            </div>
            <button className="btn btn-ghost" onClick={() => { setResult(null); setPhase("idle"); }}>Make another version</button>
          </>
        )}
      </div>
    </div>
  );
}
