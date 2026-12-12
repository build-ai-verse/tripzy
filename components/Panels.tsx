"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Aspect, CameraMode, Facing, IntroLook, Leg, MapStyleId, Mode, Stop, Trip, TrainBody } from "@/lib/types";
import { EMOJI_CHOICES, MODE_LABEL, defaultMode, pathKm, uid } from "@/lib/trip";
import { searchPlaces, type PlaceResult } from "@/lib/geo";
import { MAP_STYLES } from "@/lib/mapStyles";
import { auditionTrack } from "@/lib/audio";
import { MUSIC, VIBES, type LibraryTrackId, type Vibe } from "@/lib/music";
import { setCustomAudio, setVehiclePhoto } from "@/lib/store";
import { shrinkImage } from "@/lib/photo";
import { IconCamera, IconClose, IconDown, IconPause, IconPlay, IconRoute, IconSearch, IconTrash, IconUp, IconUpload, ModeIcon } from "./Icons";

const RouteEditor = dynamic(() => import("./RouteEditor"), { ssr: false });

export type Update = (fn: (t: Trip) => Trip) => void;

const H = ({ children, hint }: { children: React.ReactNode; hint?: string }) => (
  <div className="flex items-baseline justify-between gap-3">
    <h3 className="text-lg font-bold tracking-tight">{children}</h3>
    {hint && <span className="text-xs font-medium text-muted">{hint}</span>}
  </div>
);

const Toggle = ({ label, sub, checked, onChange }: { label: string; sub?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-surface-2 px-4 py-3 transition hover:border-line-strong">
    <span className="flex flex-col">
      <span className="text-[15px] font-semibold">{label}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </span>
    <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

export const addPlace = (t: Trip, p: PlaceResult): Trip => {
  const stops = [...t.stops, { id: uid(), name: p.name, lng: p.lng, lat: p.lat, emoji: t.stops.length === 0 ? "🛫" : "📍" }];
  const legs = stops.length > 1 ? [...t.legs, { mode: defaultMode(stops[stops.length - 2], stops[stops.length - 1]) }] : [];
  return { ...t, stops, legs };
};

/* ============================== Stops ============================== */

const MODES: Mode[] = ["plane", "car", "train", "bike", "boat", "walk"];

export function StopsPanel({ trip, update }: { trip: Trip; update: Update }) {
  const [picker, setPicker] = useState<string | null>(null);

  const setStops = (fn: (s: Stop[]) => Stop[]) =>
    update((t) => {
      const stops = fn(t.stops);
      // keep each leg attached to the same pair of stops where possible
      const legs = stops.slice(0, -1).map((a, i) => {
        const b = stops[i + 1];
        const oldIdx = t.stops.findIndex((s) => s.id === a.id);
        if (oldIdx >= 0 && t.stops[oldIdx + 1]?.id === b.id && t.legs[oldIdx]) return t.legs[oldIdx];
        return { mode: defaultMode(a, b) };
      });
      return { ...t, stops, legs };
    });

  const patch = (id: string, v: Partial<Stop>) => setStops((s) => s.map((x) => (x.id === id ? { ...x, ...v } : x)));
  const move = (i: number, d: number) =>
    setStops((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const c = [...s];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  const remove = (id: string) => setStops((s) => s.filter((x) => x.id !== id));
  // keep the leg's camera, zoom and drawn points; the path itself is re-routed for the new mode
  const setMode = (i: number, mode: Mode) => update((t) => ({ ...t, legs: t.legs.map((l, k) => (k === i ? { ...l, mode, coords: undefined, key: undefined } : l)) }));
  const patchLeg = (i: number, v: Partial<Leg>) => update((t) => ({ ...t, legs: t.legs.map((l, k) => (k === i ? { ...l, ...v } : l)) }));
  const [legOpen, setLegOpen] = useState<number | null>(null);
  const [drawing, setDrawing] = useState<number | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <H hint={trip.stops.length ? `${trip.stops.length} stop${trip.stops.length === 1 ? "" : "s"}` : undefined}>Your route</H>
      {trip.stops.length === 0 && <p className="text-sm leading-relaxed text-muted">Search the first place you went. Two stops and you have a video.</p>}
      <ol className="flex flex-col">
        {trip.stops.map((s, i) => {
          const leg = trip.legs[i];
          const km = leg?.coords ? Math.round(pathKm(leg.coords)) : null;
          return (
            <li key={s.id} className="flex flex-col">
              <div className="group flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-2 pr-1.5 transition hover:border-line-strong">
                <button
                  className={`grid size-12 flex-none place-items-center rounded-xl text-2xl transition active:scale-90 ${picker === s.id ? "bg-sun" : "bg-surface-3 hover:bg-white/15"}`}
                  aria-label={`Change emoji for ${s.name}`}
                  aria-expanded={picker === s.id}
                  onClick={() => setPicker(picker === s.id ? null : s.id)}
                >
                  {s.emoji}
                </button>
                <div className="flex min-w-0 flex-1 flex-col">
                  <label className="sr-only" htmlFor={`n-${s.id}`}>Stop name</label>
                  <input id={`n-${s.id}`} value={s.name} onChange={(e) => patch(s.id, { name: e.target.value })} className="w-full truncate bg-transparent text-[15px] font-semibold outline-none" />
                  <label className="sr-only" htmlFor={`d-${s.id}`}>Date</label>
                  <input id={`d-${s.id}`} type="date" value={s.date ?? ""} onChange={(e) => patch(s.id, { date: e.target.value || undefined })} className="bg-transparent text-xs text-muted outline-none [color-scheme:dark]" />
                </div>
                <div className="flex items-center opacity-70 transition group-hover:opacity-100">
                  <button className="grid size-9 place-items-center rounded-full hover:bg-white/10 disabled:opacity-30" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><IconUp size={16} /></button>
                  <button className="grid size-9 place-items-center rounded-full hover:bg-white/10 disabled:opacity-30" aria-label={`Move ${s.name} down`} disabled={i === trip.stops.length - 1} onClick={() => move(i, 1)}><IconDown size={16} /></button>
                  <button className="grid size-9 place-items-center rounded-full hover:bg-danger/20 hover:text-danger" aria-label={`Remove ${s.name}`} onClick={() => remove(s.id)}><IconTrash size={16} /></button>
                </div>
              </div>
              {picker === s.id && (
                <div className="mt-2 flex animate-rise flex-col gap-2 rounded-2xl border border-line-strong bg-surface p-3">
                  <span className="label">Emoji for {s.name}</span>
                  <div className="grid grid-cols-8 gap-1">
                    {EMOJI_CHOICES.map((e) => (
                      <button key={e} aria-pressed={s.emoji === e} aria-label={`Use ${e}`} onClick={() => { patch(s.id, { emoji: e }); setPicker(null); }} className="grid aspect-square place-items-center rounded-lg text-xl transition hover:bg-white/10 active:scale-90 aria-pressed:bg-sun">{e}</button>
                    ))}
                  </div>
                  <input className="input h-10" maxLength={8} placeholder="Or type any emoji, e.g. 🎢" aria-label="Custom emoji" onChange={(e) => { const v = [...e.target.value].slice(-2).join("").trim(); if (v) patch(s.id, { emoji: v }); }} />
                </div>
              )}
              {leg && (
                <div className="ml-6 flex items-center gap-1 border-l-2 border-dashed border-line-strong py-2 pl-4">
                  <div className="no-scrollbar flex gap-1 overflow-x-auto">
                    {MODES.map((m) => (
                      <button
                        key={m}
                        aria-pressed={leg.mode === m}
                        aria-label={`${MODE_LABEL[m]} to ${trip.stops[i + 1]?.name}`}
                        title={MODE_LABEL[m]}
                        onClick={() => setMode(i, m)}
                        className="grid size-9 flex-none place-items-center rounded-full border border-transparent text-muted transition hover:bg-white/10 hover:text-fg active:scale-90 aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-brand-ink"
                      >
                        <ModeIcon mode={m} size={17} />
                      </button>
                    ))}
                  </div>
                  {km !== null && <span className="ml-auto whitespace-nowrap pl-2 text-xs font-medium tabular-nums text-muted">{km.toLocaleString("en-US")} km</span>}
                  <button
                    className={`relative grid size-9 flex-none place-items-center rounded-full transition hover:bg-white/10 hover:text-fg active:scale-90 ${leg.via?.length ? "text-brand" : "text-muted"} ${km === null ? "ml-auto" : ""}`}
                    aria-label={`Change the route to ${trip.stops[i + 1]?.name} on the map`}
                    title={leg.via?.length ? "Edit your route on the map" : "Change route on the map"}
                    onClick={() => setDrawing(i)}
                  >
                    <IconRoute size={17} />
                  </button>
                  <button
                    className={`relative grid size-9 flex-none place-items-center rounded-full transition hover:bg-white/10 active:scale-90 ${legOpen === i ? "bg-white/10 text-fg" : "text-muted"}`}
                    aria-label={`Camera and path to ${trip.stops[i + 1]?.name}`}
                    aria-expanded={legOpen === i}
                    title="Camera and path"
                    onClick={() => setLegOpen(legOpen === i ? null : i)}
                  >
                    <IconCamera size={17} />
                    {(!!leg.camera || leg.zoom !== undefined) && <span aria-hidden className="absolute right-1 top-1 size-2 rounded-full bg-brand" />}
                  </button>
                </div>
              )}
              {leg && legOpen === i && (
                <LegSettings
                  trip={trip}
                  index={i}
                  onPatch={(v) => patchLeg(i, v)}
                  onDraw={() => setDrawing(i)}
                />
              )}
            </li>
          );
        })}
      </ol>
      <PlaceSearch onPick={(p) => update((t) => addPlace(t, p))} label={trip.stops.length ? "Add next stop" : "First stop"} />
      {drawing !== null && trip.legs[drawing] && (
        <RouteEditor trip={trip} legIndex={drawing} onSave={(via) => patchLeg(drawing, { via, coords: undefined, key: undefined })} onClose={() => setDrawing(null)} />
      )}
    </div>
  );
}

const CAMERA_LABEL: Record<CameraMode, string> = { wide: "Wide", follow: "Follow", chase: "Behind" };
const fmtZoom = (z: number) => (z ? `${z > 0 ? "+" : "−"}${Math.abs(z).toFixed(2).replace(/0$/, "")}` : "Auto");

/** One leg's own camera, zoom and drawn path; each falls back to the trip's setting until changed. */
function LegSettings({ trip, index, onPatch, onDraw }: { trip: Trip; index: number; onPatch: (v: Partial<Leg>) => void; onDraw: () => void }) {
  const leg = trip.legs[index];
  const tripCam: CameraMode = trip.follow ? (trip.chase ? "chase" : "follow") : "wide";
  const zoom = leg.zoom ?? trip.camZoom ?? 0;
  const to = trip.stops[index + 1]?.name;
  return (
    <div className="mb-2 ml-6 flex animate-rise flex-col gap-3 rounded-2xl border border-line-strong bg-surface p-3">
      <div className="flex flex-col gap-1.5">
        <span className="label">Camera to {to}</span>
        <div className="seg">
          <button aria-pressed={!leg.camera} onClick={() => onPatch({ camera: undefined })} title={`Use the trip camera (${CAMERA_LABEL[tripCam]})`}>Trip</button>
          {(["wide", "follow", "chase"] as CameraMode[]).map((c) => (
            <button key={c} aria-pressed={leg.camera === c} onClick={() => onPatch({ camera: c })}>{CAMERA_LABEL[c]}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`lz-${index}`} className="flex items-baseline justify-between">
          <span className="label">Zoom</span>
          <span className="flex items-baseline gap-2">
            {leg.zoom !== undefined && <button className="text-xs font-semibold text-muted underline hover:text-fg" onClick={() => onPatch({ zoom: undefined })}>Use trip zoom</button>}
            <span className="text-sm font-semibold tabular-nums text-brand">{leg.zoom === undefined ? `Trip (${fmtZoom(trip.camZoom ?? 0)})` : fmtZoom(zoom)}</span>
          </span>
        </label>
        <input id={`lz-${index}`} type="range" min={-3} max={4} step={0.25} value={zoom} onChange={(e) => onPatch({ zoom: Number(e.target.value) })} />
        <div className="flex justify-between text-xs text-muted"><span>Out</span><span>In</span></div>
      </div>
      <div className="flex items-center gap-2">
        <button className="btn btn-ghost h-10 min-h-10 flex-1 px-3 text-sm" onClick={onDraw}><IconRoute size={16} /> {leg.via?.length ? "Edit path on map" : "Draw path on map"}</button>
        {!!leg.via?.length && (
          <button className="btn btn-ghost h-10 min-h-10 px-3 text-sm" onClick={() => onPatch({ via: undefined, coords: undefined, key: undefined })} title="Go back to the automatic route">Reset path</button>
        )}
      </div>
      {!!leg.via?.length && <p className="text-xs text-muted">Drawn path through {leg.via.length} point{leg.via.length === 1 ? "" : "s"}.</p>}
    </div>
  );
}

export function PlaceSearch({ onPick, label = "Add a stop", big, id = "addstop", placeholder = "Search a city, airport or place" }: { onPick: (p: PlaceResult) => void; label?: string; big?: boolean; id?: string; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const ac = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      setErr(null);
      searchPlaces(q.trim(), ac.signal)
        .then((r) => { setResults(r); setOpen(true); setActive(0); })
        .catch((e) => { if (!ac.signal.aborted) setErr(String(e.message ?? e)); })
        .finally(() => setBusy(false));
    }, 300);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (p: PlaceResult) => { onPick(p); setQ(""); setResults([]); setOpen(false); };

  return (
    <div ref={boxRef} className="relative">
      <label className={big ? "sr-only" : "label mb-1.5 block"} htmlFor={id}>{label}</label>
      <div className={`flex items-center gap-3 rounded-2xl border bg-surface-2 px-4 transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/20 ${big ? "h-16 border-line-strong text-lg shadow-glow" : "h-12 border-line-strong"}`}>
        <IconSearch size={big ? 22 : 18} />
        <input
          id={id}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            if (e.key === "Enter" && results[active]) pick(results[active]);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={`${id}-list`}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#6b7280]"
        />
        {busy && <div className="spinner size-5 border-2" />}
        {q && !busy && <button aria-label="Clear search" className="text-muted hover:text-fg" onClick={() => setQ("")}><IconClose size={16} /></button>}
      </div>
      {err && <p className="mt-1.5 text-sm text-danger">{err}</p>}
      {open && results.length > 0 && (
        <div id={`${id}-list`} role="listbox" className="absolute inset-x-0 top-full z-40 mt-2 animate-rise overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-float">
          {results.map((r, i) => (
            <button
              key={`${r.name}-${r.lng}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(r)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition aria-selected:bg-white/[0.06]"
            >
              <span className="text-2xl">{r.flag}</span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-semibold">{r.name}</span>
                <span className="truncate text-[13px] text-muted">{r.detail}</span>
              </span>
            </button>
          ))}
          <p className="border-t border-line px-4 py-2 text-[11px] text-muted">Search by Photon · © OpenStreetMap contributors</p>
        </div>
      )}
    </div>
  );
}

/* ============================== Style ============================== */

const VEHICLE_COLORS = ["#FF5A5F", "#3DDFC0", "#FFC94A", "#7C5CFF", "#FF3D9A", "#1E90FF", "#FFFFFF", "#16181D"];

interface Preset { id: string; name: string; emoji: string; style: MapStyleId; color: string; look: IntroLook; vibe: Vibe; grad: string }
const PRESETS: Preset[] = [
  { id: "neon", name: "Neon Night", emoji: "🌃", style: "night", color: "#FF3D9A", look: "bold", vibe: "Energetic", grad: "from-[#1b1145] to-[#ff3d9a]" },
  { id: "diary", name: "Paper Diary", emoji: "📔", style: "paper", color: "#FF5A5F", look: "postcard", vibe: "Upbeat", grad: "from-[#f7f5ef] to-[#bfede1]" },
  { id: "sunset", name: "Sunset", emoji: "🌅", style: "pastel", color: "#7C5CFF", look: "ticket", vibe: "Chill", grad: "from-[#ffd29d] to-[#ff7a59]" },
  { id: "atlas", name: "Atlas", emoji: "🧭", style: "classic", color: "#1E90FF", look: "postcard", vibe: "Upbeat", grad: "from-[#a0cfdf] to-[#6b8e23]" },
];

export function StylePanel({ trip, update, onPhotoChange }: { trip: Trip; update: Update; onPhotoChange?: () => void }) {
  const applyPreset = (p: Preset) =>
    update((t) => ({
      ...t,
      style: p.style,
      vehicleColor: p.color,
      banners: { ...t.banners, introLook: p.look, intro: true },
      music: t.music.track === "custom" || t.music.track === "none" ? t.music : { ...t.music, track: MUSIC.find((m) => m.vibe === p.vibe)!.id },
    }));
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <H hint="one tap, whole look">Vibes</H>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button key={p.id} onClick={() => applyPreset(p)} className={`group relative h-20 overflow-hidden rounded-2xl bg-gradient-to-br ${p.grad} p-3 text-left transition active:scale-95`}>
              <span className="absolute -right-2 -top-2 text-4xl transition group-hover:rotate-12 group-hover:scale-110">{p.emoji}</span>
              <span className="absolute bottom-2.5 left-3 rounded-full bg-black/55 px-2.5 py-1 text-[13px] font-bold text-white backdrop-blur">{p.name}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <H>Map</H>
        <div className="grid grid-cols-3 gap-2">
          {MAP_STYLES.map((m) => (
            <button key={m.id} aria-pressed={trip.style === m.id} onClick={() => update((t) => ({ ...t, style: m.id }))} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface-2 p-1.5 text-left transition hover:border-line-strong aria-pressed:border-brand aria-pressed:ring-2 aria-pressed:ring-brand/30">
              <span className="flex h-11 items-end overflow-hidden rounded-xl" style={{ background: m.swatch.water }}>
                <span className="h-3/5 w-3/5 rounded-tr-[20px]" style={{ background: m.swatch.land, borderTop: `1.5px solid ${m.swatch.edge}`, borderRight: `1.5px solid ${m.swatch.edge}` }} />
              </span>
              <span className="px-1 text-xs font-semibold">{m.name}</span>
            </button>
          ))}
        </div>
        <Toggle label="3D globe + terrain" sub="Tilted camera, mountains, sky" checked={trip.view3d} onChange={(v) => update((t) => ({ ...t, view3d: v }))} />
      </section>
      <section className="flex flex-col gap-3">
        <H>Ride colour</H>
        <div className="flex flex-wrap gap-2">
          {VEHICLE_COLORS.map((c) => (
            <button key={c} aria-label={`Vehicle colour ${c}`} aria-pressed={(trip.vehicleColor ?? "").toUpperCase() === c} onClick={() => update((t) => ({ ...t, vehicleColor: c }))} className="size-10 rounded-full border-2 border-white/20 transition hover:scale-110 active:scale-95 aria-pressed:scale-110 aria-pressed:ring-4 aria-pressed:ring-brand/60" style={{ background: c }} />
          ))}
          <label className="relative grid size-10 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-dashed border-white/30 text-lg" title="Custom colour">
            <span aria-hidden>🎨</span>
            <input type="color" value={trip.vehicleColor || "#FF5A5F"} onChange={(e) => update((t) => ({ ...t, vehicleColor: e.target.value }))} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom vehicle colour" />
          </label>
        </div>
      </section>
      <RidePanel trip={trip} update={update} onPhotoChange={onPhotoChange} />
      <section className="flex flex-col gap-3">
        <H>Shape</H>
        <div className="seg">
          {(["9:16", "1:1", "16:9"] as Aspect[]).map((a) => (
            <button key={a} aria-pressed={trip.aspect === a} onClick={() => update((t) => ({ ...t, aspect: a }))}>{a === "9:16" ? "9:16 Reels" : a === "1:1" ? "1:1 Feed" : "16:9 YouTube"}</button>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <label htmlFor="dur" className="flex items-baseline justify-between"><span className="text-lg font-bold">Length</span><span className="text-sm font-semibold tabular-nums text-brand">{trip.duration}s</span></label>
        <input id="dur" type="range" min={8} max={60} value={trip.duration} onChange={(e) => update((t) => ({ ...t, duration: Number(e.target.value) }))} />
      </section>
      <section className="flex flex-col gap-3">
        <H hint={trip.follow && trip.chase ? "Third person, turns with the ride" : "Default for every leg"}>Camera</H>
        <div className="seg">
          {([
            { id: "wide", label: "Wide shot", follow: false, chase: false },
            { id: "follow", label: "Follow", follow: true, chase: false },
            { id: "chase", label: "Behind", follow: true, chase: true },
          ] as const).map((c) => (
            <button
              key={c.id}
              aria-pressed={trip.follow === c.follow && (!c.follow || !!trip.chase === c.chase)}
              onClick={() => update((t) => ({ ...t, follow: c.follow, chase: c.chase }))}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="camzoom" className="flex items-baseline justify-between">
            <span className="text-[15px] font-semibold">Zoom</span>
            <span className="text-sm font-semibold tabular-nums text-brand">
              {trip.camZoom ? `${trip.camZoom > 0 ? "+" : "−"}${Math.abs(trip.camZoom).toFixed(2).replace(/0$/, "")}` : "Auto"}
            </span>
          </label>
          <input id="camzoom" type="range" min={-3} max={4} step={0.25} value={trip.camZoom ?? 0} onChange={(e) => update((t) => ({ ...t, camZoom: Number(e.target.value) }))} />
          <div className="flex justify-between text-xs text-muted"><span>Out</span><span>In</span></div>
        </div>
      </section>
      <div className="flex flex-col gap-2">
        <Toggle label="Distance counter" checked={trip.showDistance} onChange={(v) => update((t) => ({ ...t, showDistance: v }))} />
      </div>
    </div>
  );
}

/* ============================== Your ride ============================== */

const TRAIN_BODIES: { id: TrainBody; label: string }[] = [{ id: "express", label: "Express" }, { id: "bullet", label: "Bullet" }, { id: "metro", label: "Metro" }];

function RidePanel({ trip, update, onPhotoChange }: { trip: Trip; update: Update; onPhotoChange?: () => void }) {
  const used = [...new Set(trip.legs.map((l) => l.mode))];
  const modes: Mode[] = used.length ? used : ["car", "train"];
  const [mode, setMode] = useState<Mode>(modes[0]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = modes.includes(mode) ? mode : modes[0];
  const facing = trip.vehiclePhotos?.[current];
  const size = trip.vehicleSize ?? 1;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    setBusy(true);
    try {
      const blob = await shrinkImage(f);
      await setVehiclePhoto(trip.id, current, blob);
      update((t) => ({ ...t, vehiclePhotos: { ...t.vehiclePhotos, [current]: t.vehiclePhotos?.[current] ?? "right" } }));
      onPhotoChange?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const setFacing = (v: Facing) => update((t) => ({ ...t, vehiclePhotos: { ...t.vehiclePhotos, [current]: v } }));
  const removePhoto = async () => {
    await setVehiclePhoto(trip.id, current, null);
    update((t) => { const p = { ...t.vehiclePhotos }; delete p[current]; return { ...t, vehiclePhotos: p }; });
    onPhotoChange?.();
  };

  return (
    <section className="flex flex-col gap-4">
      <H>Your ride</H>
      <div className="flex flex-col gap-2">
        <label htmlFor="vsize" className="flex items-baseline justify-between"><span className="text-[15px] font-semibold">Size</span><span className="text-sm font-semibold tabular-nums text-brand">{size.toFixed(1)}×</span></label>
        <input id="vsize" type="range" min={0.6} max={2.5} step={0.1} value={size} onChange={(e) => update((t) => ({ ...t, vehicleSize: Number(e.target.value) }))} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="label flex items-center gap-1.5"><ModeIcon mode="train" size={14} /> Train type</span>
        <div className="seg">{TRAIN_BODIES.map((b) => <button key={b.id} aria-pressed={(trip.trainBody ?? "express") === b.id} onClick={() => update((t) => ({ ...t, trainBody: b.id }))}>{b.label}</button>)}</div>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 p-3">
        <div className="flex flex-col">
          <span className="text-[15px] font-semibold">📷 Use a photo of your ride</span>
          <span className="text-xs leading-relaxed text-muted">Your own car, bike or train, shown as a sticker that rides the route. A cut-out PNG (transparent background) looks best. Stays on this device.</span>
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {modes.map((m) => (
            <button key={m} aria-pressed={current === m} onClick={() => setMode(m)} className="chip flex-none aria-pressed:border-brand aria-pressed:bg-brand/15">
              <ModeIcon mode={m} size={14} /> {MODE_LABEL[m]}{trip.vehiclePhotos?.[m] ? " ✓" : ""}
            </button>
          ))}
        </div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        {facing ? (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="label">In your photo, the {MODE_LABEL[current].toLowerCase()} faces</span>
              <div className="seg">
                <button aria-pressed={facing === "left"} onClick={() => setFacing("left")}>← Left</button>
                <button aria-pressed={facing === "right"} onClick={() => setFacing("right")}>Right →</button>
              </div>
            </div>
            <div className="flex gap-2">
              <button className="btn flex-1" disabled={busy} onClick={() => fileRef.current?.click()}><IconUpload size={16} /> Replace</button>
              <button className="btn btn-ghost" onClick={removePhoto}><IconTrash size={16} /> Remove</button>
            </div>
          </>
        ) : (
          <button className="btn border-dashed" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? <span className="spinner size-4 border-2" /> : <IconUpload size={16} />} Upload {MODE_LABEL[current].toLowerCase()} photo</button>
        )}
        {err && <p className="text-sm text-danger">{err}</p>}
        <p className="text-[11px] leading-relaxed text-muted">Use photos you took or have the rights to. Brand logos and press photos are usually copyrighted. Photos aren&apos;t included in share links.</p>
      </div>
    </section>
  );
}

/* ============================== Sound ============================== */

export function SoundPanel({ trip, update, onCustomAudio }: { trip: Trip; update: Update; onCustomAudio: (b: Blob) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [vibe, setVibe] = useState<Vibe | "All">("All");
  const m = trip.music;
  const setMusic = (v: Partial<Trip["music"]>) => update((t) => ({ ...t, music: { ...t.music, ...v } }));

  useEffect(() => () => stopRef.current?.(), []);

  const audition = async (id: LibraryTrackId) => {
    stopRef.current?.();
    stopRef.current = null;
    if (playingId === id) { setPlayingId(null); return; }
    const tr = MUSIC.find((x) => x.id === id)!;
    setPlayingId(id);
    try {
      const stop = await auditionTrack(tr);
      stopRef.current = () => { stop(); setPlayingId((p) => (p === id ? null : p)); };
      setTimeout(() => setPlayingId((p) => (p === id ? null : p)), 12500);
    } catch {
      setPlayingId(null);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 40 * 1024 * 1024) { alert("That file is over 40 MB. Pick a shorter song."); return; }
    await setCustomAudio(trip.id, f);
    onCustomAudio(f);
    setMusic({ track: "custom", customName: f.name.replace(/\.[^.]+$/, "") });
  };

  const list = MUSIC.filter((t) => vibe === "All" || t.vibe === vibe);
  const vibeColor: Record<Vibe, string> = { Energetic: "bg-[#ff3d9a]/20 text-[#ff8cc4]", Upbeat: "bg-sun/15 text-sun", Chill: "bg-brand/15 text-brand" };

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <H hint={`${MUSIC.length} songs`}>Soundtrack</H>
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {(["All", ...VIBES] as const).map((v) => (
            <button key={v} aria-pressed={vibe === v} onClick={() => setVibe(v)} className="chip flex-none transition aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:text-bg">{v === "Energetic" ? "⚡ " : v === "Upbeat" ? "☀️ " : v === "Chill" ? "🌙 " : ""}{v}</button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          {list.map((tr) => {
            const on = m.track === tr.id;
            const live = playingId === tr.id;
            return (
              <div key={tr.id} className="flex items-center gap-2">
                <button aria-pressed={on} onClick={() => setMusic({ track: tr.id })} className="option">
                  <span className={`grid size-10 flex-none place-items-center rounded-xl text-lg ${on ? "bg-brand text-brand-ink" : "bg-surface-3"}`}>{live ? <Bars /> : "♪"}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold">{tr.artist}</span>
                    <span className="truncate text-xs text-muted">“{tr.title}”</span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${vibeColor[tr.vibe]}`}>{tr.vibe}</span>
                </button>
                <button className="btn icon-btn" aria-label={live ? `Stop ${tr.artist}` : `Listen to ${tr.artist}`} onClick={() => audition(tr.id)}>{live ? <IconPause size={16} /> : <IconPlay size={16} />}</button>
              </div>
            );
          })}
          <button aria-pressed={m.track === "none"} onClick={() => setMusic({ track: "none" })} className="option">
            <span className="grid size-10 flex-none place-items-center rounded-xl bg-surface-3 text-lg">🔇</span>
            <span className="text-[15px] font-semibold">No music</span>
          </button>
          {m.track === "custom" && (
            <div className="option" aria-pressed="true">
              <span className="grid size-10 flex-none place-items-center rounded-xl bg-brand text-lg text-brand-ink">🎧</span>
              <span className="flex min-w-0 flex-col"><span className="truncate text-[15px] font-semibold">{m.customName || "Your song"}</span><span className="text-xs text-muted">From your device</span></span>
            </div>
          )}
        </div>
        <input ref={fileRef} type="file" accept="audio/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <button className="btn border-dashed" onClick={() => fileRef.current?.click()}><IconUpload size={16} /> Use my own song</button>
        <p className="text-xs leading-relaxed text-muted">Your own song is mixed on this device and never uploaded. Only use music you have the rights to share.</p>
      </section>
      <section className="flex flex-col gap-2">
        <label htmlFor="vol" className="flex items-baseline justify-between"><span className="text-lg font-bold">Volume</span><span className="text-sm font-semibold tabular-nums text-brand">{m.volume}%</span></label>
        <input id="vol" type="range" min={0} max={100} value={m.volume} onChange={(e) => setMusic({ volume: Number(e.target.value) })} />
      </section>
      <div className="flex flex-col gap-2">
        <Toggle label="Fade in and out" checked={m.fade} onChange={(v) => setMusic({ fade: v })} />
        <Toggle label="Whoosh at each stop" checked={m.whoosh} onChange={(v) => setMusic({ whoosh: v })} />
      </div>
    </div>
  );
}

function Bars() {
  return (
    <span className="flex h-4 items-end gap-[3px]" aria-hidden>
      {[0, 1, 2].map((i) => <span key={i} className="w-[3px] animate-bob rounded-full bg-current" style={{ height: `${50 + i * 20}%`, animationDuration: `${0.5 + i * 0.15}s` }} />)}
    </span>
  );
}

/* ============================== Banners ============================== */

const LOOKS: { id: IntroLook; label: string; cls: string }[] = [
  { id: "postcard", label: "Postcard", cls: "bg-[#0a0b0f] border-2 border-dashed border-brand text-white" },
  { id: "bold", label: "Bold", cls: "bg-brand text-brand-ink" },
  { id: "ticket", label: "Ticket", cls: "bg-sun text-sun-ink rounded-[8px_22px_8px_22px]" },
];

export function BannersPanel({ trip, update }: { trip: Trip; update: Update }) {
  const b = trip.banners;
  const setB = (v: Partial<Trip["banners"]>) => update((t) => ({ ...t, banners: { ...t.banners, ...v } }));
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <H>Intro splash</H>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="title" className="label">Title</label>
          <input id="title" className="input" value={trip.title} maxLength={60} onChange={(e) => update((t) => ({ ...t, title: e.target.value }))} placeholder="Summer '26" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="subtitle" className="label">Subtitle</label>
          <input id="subtitle" className="input" value={trip.subtitle} maxLength={80} placeholder="e.g. Med loop with the besties" onChange={(e) => update((t) => ({ ...t, subtitle: e.target.value }))} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {LOOKS.map((l) => (
            <button key={l.id} aria-pressed={b.intro && b.introLook === l.id} onClick={() => setB({ introLook: l.id, intro: true })} className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface-2 p-2.5 transition hover:border-line-strong aria-pressed:border-brand aria-pressed:ring-2 aria-pressed:ring-brand/30">
              <span className={`grid h-12 w-full place-items-center rounded-xl text-sm font-extrabold ${l.cls}`}>Aa</span>
              <span className="text-xs font-semibold">{l.label}</span>
            </button>
          ))}
        </div>
        <Toggle label="Show intro" checked={b.intro} onChange={(v) => setB({ intro: v })} />
      </section>
      <section className="flex flex-col gap-2">
        <H>Along the way</H>
        <Toggle label="Stop banners" sub="Name, emoji and date pop in at each stop" checked={b.stops} onChange={(v) => setB({ stops: v })} />
        <Toggle label="Emoji confetti" sub="A burst of the stop's emoji on arrival" checked={b.confetti} onChange={(v) => setB({ confetti: v })} />
        <Toggle label="End card" sub="Total km, stops and days" checked={b.outro} onChange={(v) => setB({ outro: v })} />
      </section>
    </div>
  );
}
