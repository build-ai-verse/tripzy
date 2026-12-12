"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Leg, Trip } from "@/lib/types";
import { LOGICAL, MapEngine } from "@/lib/engine";
import { makePlan, planFrom, type Plan } from "@/lib/plan";
import { onRailRoute, railPending } from "@/lib/geo";
import { onCarSprite } from "@/lib/carSprite";
import { cssFonts, drawOverlay, drawSpace, type Photos } from "@/lib/overlay";
import { mixAudio } from "@/lib/audio";
import { libraryTrack } from "@/lib/music";
import { IconMusic, IconPause, IconPlay } from "./Icons";

interface Props {
  trip: Trip;
  customAudio?: Blob;
  onLegsResolved?: (legs: Leg[]) => void;
  autoPlay?: boolean;
  /** loop forever (hero demo) */
  loop?: boolean;
  /** tilt the card toward the pointer */
  tilt?: boolean;
  badge?: string;
  className?: string;
  photos?: Photos;
}

/** The parts of a trip that need new routes from the network. */
const geoKey = (t: Trip) => JSON.stringify([t.stops.map((s) => [s.lng, s.lat]), t.legs.map((l) => [l.mode, l.via ?? null])]);

export default function Player({ trip, customAudio, onLegsResolved, autoPlay, loop, tilt, badge, className = "", photos }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const spaceRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<MapEngine | null>(null);
  const [engineAspect, setEngineAspect] = useState<Trip["aspect"] | null>(null);
  const [width, setWidth] = useState(0);
  const [resolved, setResolved] = useState<{ key: string; legs: Leg[]; tick?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rot, setRot] = useState({ x: 0, y: 0 });
  const tRef = useRef(0);
  const planRef = useRef<Plan | null>(null);
  const photosRef = useRef<Photos | undefined>(photos);
  photosRef.current = photos;
  const audio = useRef<{ ctx: AudioContext; src?: AudioBufferSourceNode; buf?: AudioBuffer | null; key?: string } | null>(null);
  const legsCb = useRef(onLegsResolved);
  legsCb.current = onLegsResolved;

  const [lw, lh] = LOGICAL[trip.aspect];
  const scale = width ? width / lw : 1;
  const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const key = geoKey(trip);

  // ---- measure ----
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // background rail routes: bump a tick so the plan below is rebuilt with the real tracks
  const [railTick, setRailTick] = useState(0);
  useEffect(() => onRailRoute(() => setRailTick((n) => n + 1)), []);
  const tracing = railPending(trip);

  // ---- routes (debounced, network) ----
  useEffect(() => {
    const ac = new AbortController();
    setError(null);
    const timer = setTimeout(() => {
      makePlan(trip, ac.signal)
        .then(({ resolved: legs }) => {
          if (ac.signal.aborted) return;
          setResolved({ key, legs, tick: railTick });
          legsCb.current?.(legs);
        })
        .catch((e) => {
          if (ac.signal.aborted) return;
          console.error(e);
          setError("Couldn't draw the route. Check your connection and try again.");
        });
    }, 350);
    return () => { clearTimeout(timer); ac.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, railTick]);

  const plan = useMemo(() => (resolved && resolved.key === key ? planFrom(trip, resolved.legs) : null), [trip, resolved, key]);
  planRef.current = plan;
  const total = plan?.timeline.total ?? trip.duration;

  // ---- map engine: one per aspect (the logical size is fixed per aspect) ----
  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || !width) return;
    let cancelled = false;
    let engine: MapEngine | null = null;
    setLoading(true);
    MapEngine.create(holder, { aspect: trip.aspect, style: trip.style, view3d: trip.view3d, pixelRatio: Math.min(2.5, (width / LOGICAL[trip.aspect][0]) * dpr), live: true })
      .then((e) => {
        if (cancelled) { e.destroy(); return; }
        engine = e;
        engineRef.current = e;
        e.map.on("render", () => paintOverlay());
        setEngineAspect(trip.aspect);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setError("Couldn't load the map. Check your connection and try again.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
      engine?.destroy();
      if (engineRef.current === engine) engineRef.current = null;
      setEngineAspect(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.aspect, width > 0]);

  const engine = engineAspect === trip.aspect ? engineRef.current : null;

  useEffect(() => { engine?.setPixelRatio(Math.min(2.5, scale * dpr)); }, [engine, scale, dpr]);
  useEffect(() => {
    if (!engine) return;
    let live = true;
    engine.setStyle(trip.style, trip.view3d).then(() => { if (live) engine.frame(tRef.current); });
    return () => { live = false; };
  }, [engine, trip.style, trip.view3d]);

  // ---- overlay ----
  const paintOverlay = useCallback(() => {
    const c = overlayRef.current, e = engineRef.current, p = planRef.current;
    if (!c || !e) return;
    const ctx = c.getContext("2d")!;
    const k = (c.width / e.lw);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    if (!p) return;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    // the time the map was last moved to, not tRef: the two must describe the same instant
    drawOverlay(ctx, p, e.time, e.project, cssFonts(), e.lw, e.lh, photosRef.current);
  }, []);

  useEffect(() => {
    const c = overlayRef.current, s = spaceRef.current;
    if (!c || !s || !width) return;
    const pw = Math.round(width * dpr), ph = Math.round((width * lh / lw) * dpr);
    c.width = pw; c.height = ph;
    s.width = pw; s.height = ph;
    const sctx = s.getContext("2d")!;
    sctx.setTransform(pw / lw, 0, 0, pw / lw, 0, 0);
    drawSpace(sctx, lw, lh);
    paintOverlay();
  }, [width, dpr, lw, lh, paintOverlay]);

  useEffect(() => {
    if (!engine || !plan) return;
    engine.follow = trip.follow;
    engine.chase = !!trip.chase;
    engine.zoomBoost = trip.camZoom ?? 0;
    engine.setPlan(plan);
    engine.frame(tRef.current);
    paintOverlay();
  }, [engine, plan, trip.follow, trip.chase, trip.camZoom, paintOverlay]);

  // the car picture loads once per colour: redraw a paused preview when it arrives
  useEffect(() => onCarSprite(() => engineRef.current?.map.triggerRepaint()), []);

  // paint the overlay inside MapLibre's own render, so the vehicle and the map always land on the same
  // display frame (painting right after jumpTo would show the vehicle one frame ahead of the map)
  useEffect(() => {
    if (!engine) return;
    engine.map.on("render", paintOverlay);
    return () => { engine.map.off("render", paintOverlay); };
  }, [engine, paintOverlay]);

  useEffect(() => {
    if (!engine || !plan) return;
    engine.frame(t);
    engine.map.triggerRepaint();
  }, [engine, plan, t, photos]);

  // ---- audio ----
  const stopAudio = useCallback(() => {
    try { audio.current?.src?.stop(); } catch { /* already stopped */ }
    if (audio.current) audio.current.src = undefined;
  }, []);
  const audioKey = plan ? JSON.stringify([trip.music, total, plan.timeline.arrivals.map((a) => a.toFixed(2)), !!customAudio]) : "";
  const startAudio = useCallback(async (from: number) => {
    if (!plan) return;
    if (!audio.current) audio.current = { ctx: new AudioContext() };
    const a = audio.current;
    if (a.ctx.state === "suspended") await a.ctx.resume();
    if (a.key !== audioKey) {
      a.buf = await mixAudio(trip, total, plan.timeline.arrivals, customAudio).catch((e) => { console.warn(e); return null; });
      a.key = audioKey;
    }
    stopAudio();
    if (!a.buf) return;
    const src = a.ctx.createBufferSource();
    src.buffer = a.buf;
    src.connect(a.ctx.destination);
    src.start(0, Math.min(tRef.current, a.buf.duration));
    a.src = src;
    void from;
  }, [plan, audioKey, trip, total, customAudio, stopAudio]);
  useEffect(() => () => { stopAudio(); audio.current?.ctx.close(); }, [stopAudio]);

  // ---- playback loop ----
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      let next = tRef.current + Math.min(0.1, (now - last) / 1000);
      last = now;
      if (next >= total) {
        if (!loop) { tRef.current = total; setT(total); setPlaying(false); return; }
        next = 0;
      }
      tRef.current = next;
      setT(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, loop]);

  useEffect(() => { setPlaying(false); stopAudio(); }, [key, stopAudio]);

  // first frame: autoplay, or park on a representative moment mid-trip
  const shown = useRef(false);
  useEffect(() => {
    if (!plan || !engine) return;
    if (!shown.current) {
      shown.current = true;
      if (autoPlay) { tRef.current = 0; setT(0); setPlaying(true); }
      else { const mid = plan.timeline.legs[0]?.end ?? 0; tRef.current = mid; setT(mid); }
    } else if (tRef.current > plan.timeline.total) {
      tRef.current = plan.timeline.total; setT(plan.timeline.total);
    }
  }, [plan, engine, autoPlay]);

  const toggle = async () => {
    if (playing) { setPlaying(false); stopAudio(); return; }
    if (tRef.current >= total - 0.05) { tRef.current = 0; setT(0); }
    setPlaying(true);
    if (!loop) startAudio(tRef.current);
  };
  const seek = (v: number) => {
    tRef.current = v;
    setT(v);
    if (playing && !loop) startAudio(v);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!tilt || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    setRot({ x: ((e.clientY - r.top) / r.height - 0.5) * -10, y: ((e.clientX - r.left) / r.width - 0.5) * 14 });
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const lib = libraryTrack(trip.music.track);
  const trackName = trip.music.track === "none" ? "No music" : trip.music.track === "custom" ? trip.music.customName || "Your song" : lib ? lib.artist : "Music";
  const ratio = trip.aspect.replace(":", " / ");
  const maxW = trip.aspect === "9:16" ? "max-w-[min(100%,calc((100dvh-12rem)*9/16),420px)]" : trip.aspect === "1:1" ? "max-w-[min(100%,calc(100dvh-12rem),560px)]" : "max-w-[min(100%,820px)]";

  return (
    <div className={`flex w-full flex-col items-center gap-4 ${className}`}>
      <div className="w-full [perspective:1400px]" onPointerMove={onMove} onPointerLeave={() => setRot({ x: 0, y: 0 })}>
        <div
          className={`relative mx-auto w-full ${maxW} transition-transform duration-300 ease-out [transform-style:preserve-3d]`}
          style={{ transform: tilt ? `rotateX(${6 + rot.x}deg) rotateY(${-8 + rot.y}deg)` : undefined }}
        >
          {/* layered depth: glow + offset slab behind the card */}
          {tilt && <div aria-hidden className="absolute -inset-6 -z-10 rounded-[48px] bg-[radial-gradient(closest-side,rgb(61_223_192/0.35),transparent)] blur-2xl [transform:translateZ(-80px)]" />}
          {tilt && <div aria-hidden className="absolute inset-0 -z-10 translate-x-4 translate-y-5 rounded-[30px] border border-line bg-surface-2 [transform:translateZ(-40px)]" />}
          <div
            ref={frameRef}
            className="relative w-full overflow-hidden rounded-[30px] border border-line-strong bg-[#05060a] shadow-float"
            style={{ aspectRatio: ratio }}
            onClick={toggle}
            role="button"
            aria-label={playing ? "Pause preview" : "Play preview"}
          >
            <canvas ref={spaceRef} aria-hidden className="absolute inset-0 size-full" />
            <div
              ref={holderRef}
              aria-hidden
              className="absolute left-0 top-0 origin-top-left"
              style={{ width: lw, height: lh, transform: `scale(${scale})` }}
            />
            <canvas ref={overlayRef} role="img" aria-label="Video preview" className="absolute inset-0 size-full" />
            {tracing && <span className="absolute bottom-14 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur"><span className="spinner size-3.5 border-2" />Refining the railway line…</span>}
            {badge && <span className="absolute right-3 top-3 rounded-full bg-sun px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-sun-ink">{badge}</span>}
            {!playing && plan && engine && !loop && (
              <span className="pointer-events-none absolute inset-0 grid place-items-center">
                <span className="grid size-16 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:scale-105"><IconPlay size={28} /></span>
              </span>
            )}
            {(loading || !plan) && !error && (
              <div className="absolute inset-0 grid place-items-center bg-[#05060a]/70 text-sm font-semibold text-muted backdrop-blur-sm">
                <div className="flex flex-col items-center gap-3"><div className="spinner" />Spinning up the globe…</div>
              </div>
            )}
            {error && <div className="absolute inset-0 grid place-items-center bg-[#05060a]/85 p-6 text-center text-sm">{error}</div>}
          </div>
        </div>
      </div>
      {!loop && (
        <div className="glass flex w-full max-w-[560px] items-center gap-3 rounded-full p-1.5 pr-4">
          <button className="btn btn-primary icon-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"} disabled={!plan}>
            {playing ? <IconPause /> : <IconPlay />}
          </button>
          <span className="min-w-[78px] text-sm font-semibold tabular-nums">{fmt(t)} / {fmt(total)}</span>
          <label className="sr-only" htmlFor="scrub">Timeline</label>
          <input id="scrub" type="range" min={0} max={total} step={0.01} value={Math.min(t, total)} onChange={(e) => seek(Number(e.target.value))} className="flex-1" />
          <span className="hidden max-w-[130px] items-center gap-1.5 truncate text-xs font-semibold text-muted sm:flex"><IconMusic size={14} /> {trackName}</span>
        </div>
      )}
    </div>
  );
}
