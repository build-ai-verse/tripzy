"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Leg, Trip } from "@/lib/types";
import { newTrip, routeLine } from "@/lib/trip";
import { SAMPLES } from "@/lib/samples";
import { deleteTrip, getCustomAudio, getVehiclePhoto, listTrips, saveTrip } from "@/lib/store";
import { makeSticker } from "@/lib/photo";
import type { Photos } from "@/lib/overlay";
import type { Mode } from "@/lib/types";
import { parseShared, shareUrl } from "@/lib/share";
import Player from "./Player";
import PanelBoundary from "./PanelBoundary";
import { BannersPanel, PlaceSearch, SoundPanel, StopsPanel, StylePanel, addPlace, type Update } from "./Panels";
import { IconClose, IconDownload, IconFolder, IconLink, IconMusic, IconPin, IconPlus, IconSliders, IconSpark, IconTrash, Logo } from "./Icons";

const ExportDialog = dynamic(() => import("./ExportDialog"), { ssr: false });

type Tab = "stops" | "style" | "sound" | "banners";
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "stops", label: "Route", icon: <IconPin size={18} /> },
  { id: "style", label: "Style", icon: <IconSliders size={18} /> },
  { id: "sound", label: "Sound", icon: <IconMusic size={18} /> },
  { id: "banners", label: "Banners", icon: <IconSpark size={18} /> },
];

export default function Studio() {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tab, setTab] = useState<Tab>("stops");
  const [drawer, setDrawer] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [customAudio, setCustomAudio] = useState<Blob | undefined>();
  const [toast, setToast] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const [photos, setPhotos] = useState<Photos>({});
  const [photoRev, setPhotoRev] = useState(0);
  const dirty = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const demo = useMemo(() => SAMPLES[0].make(), []);

  const refresh = useCallback(() => listTrips().then(setTrips), []);

  // ---- boot: shared link, else the last trip, else a blank one ----
  useEffect(() => {
    const load = async () => {
      const fromLink = parseShared(window.location.hash);
      let all: Trip[] = [];
      try { all = await listTrips(); } catch (e) { console.warn("[tripzy] saved trips unavailable", e); }
      setTrips(all);
      if (fromLink) { setTrip(fromLink); setShared(true); return; }
      // keep a trip the user already started while storage was loading
      setTrip((t) => t ?? all[0] ?? newTrip());
    };
    load();
    const onHash = () => { const t = parseShared(window.location.hash); if (t) { setTrip(t); setShared(true); dirty.current = false; } };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    setCustomAudio(undefined);
    if (trip?.music.track === "custom") getCustomAudio(trip.id).then(setCustomAudio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.id]);

  // ---- the user's own vehicle photos → stickers ----
  const photoKey = trip ? `${trip.id}|${JSON.stringify(trip.vehiclePhotos ?? {})}|${photoRev}` : "";
  useEffect(() => {
    if (!trip) return;
    let live = true;
    const entries = Object.entries(trip.vehiclePhotos ?? {}) as [Mode, "left" | "right"][];
    Promise.all(entries.map(async ([mode, facing]) => {
      const blob = await getVehiclePhoto(trip.id, mode);
      return blob ? ([mode, { canvas: await makeSticker(blob), facing }] as const) : null;
    }))
      .then((list) => { if (live) setPhotos(Object.fromEntries(list.filter(Boolean) as [Mode, NonNullable<Photos[Mode]>][])); })
      .catch((e) => console.warn("[tripzy] vehicle photo", e));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoKey]);

  // ---- autosave (debounced) once the user has changed something ----
  useEffect(() => {
    if (!trip || !dirty.current || trip.stops.length === 0) return;
    const timer = setTimeout(() => saveTrip(trip).then(refresh), 500);
    return () => clearTimeout(timer);
  }, [trip, refresh]);

  const update: Update = useCallback((fn) => {
    if (!dirty.current && window.location.hash) history.replaceState(null, "", window.location.pathname);
    dirty.current = true;
    setShared(false);
    // no trip yet (storage still loading or unavailable): start a blank one so the edit isn't lost
    setTrip((t) => ({ ...fn(t ?? newTrip()), updatedAt: Date.now() }));
  }, []);

  const onLegsResolved = useCallback((legs: Leg[]) => {
    setTrip((t) => (t && legs.length === t.legs.length && legs.every((l, i) => l.mode === t.legs[i].mode) ? { ...t, legs: t.legs.map((l, i) => ({ ...l, coords: legs[i].coords, key: legs[i].key })) } : t));
  }, []);

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2200); };

  const open = (t: Trip) => { dirty.current = false; setShared(false); setTrip(t); setDrawer(false); setTab("stops"); };
  const startNew = () => { open(newTrip()); setTimeout(() => document.getElementById("hero-search")?.focus(), 50); };
  const loadSample = (make: () => Trip) => { const t = make(); dirty.current = true; setShared(false); setTrip(t); setTab("stops"); setDrawer(false); };
  const remove = async (id: string) => {
    await deleteTrip(id);
    await refresh();
    if (trip?.id === id) open(newTrip());
  };
  const share = async () => {
    if (!trip || trip.stops.length < 2) { flash("Add two stops to share"); return; }
    const url = shareUrl(trip);
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: trip.title, url });
      else { await navigator.clipboard.writeText(url); flash("Link copied ✨"); }
    } catch { /* user closed the share sheet */ }
  };
  const goTab = (t: Tab) => {
    setTab(t);
    if (matchMedia("(max-width: 1023px)").matches) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const exportNow = () => {
    if (!trip || trip.stops.length < 2) { flash("Add at least two stops first"); goTab("stops"); return; }
    setExporting(true);
  };

  const empty = !trip || trip.stops.length === 0;
  const ready = !!trip && trip.stops.length >= 2;

  return (
    <>
      {/* ---------------- nav ---------------- */}
      <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
        <nav className="glass mx-auto flex h-14 max-w-7xl items-center gap-2 rounded-full pl-2 pr-2 sm:pl-3">
          <a href="#studio" className="flex items-center gap-2 pr-2 font-display text-xl font-extrabold tracking-tight">
            <Logo size={34} /> Tripzy
          </a>
          <div className="ml-4 hidden items-center gap-1 text-sm font-semibold text-muted md:flex">
            <a href="#features" className="rounded-full px-3 py-2 hover:bg-white/5 hover:text-fg">Features</a>
            <a href="#how" className="rounded-full px-3 py-2 hover:bg-white/5 hover:text-fg">How it works</a>
            <a href="#faq" className="rounded-full px-3 py-2 hover:bg-white/5 hover:text-fg">FAQ</a>
            <a href="#start" className="rounded-full px-3 py-2 hover:bg-white/5 hover:text-fg">Get started</a>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <button className="btn btn-ghost h-11 px-3 sm:px-4" onClick={() => { refresh(); setDrawer(true); }} aria-label="My trips">
              <IconFolder size={18} /> <span className="hidden sm:inline">My trips</span>
              {trips.length > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-surface-3 px-1.5 text-[11px] font-bold">{trips.length}</span>}
            </button>
            <button className="btn btn-primary h-11" onClick={exportNow}><IconDownload size={18} /> <span className="hidden sm:inline">Export</span></button>
          </div>
        </nav>
      </header>

      {/* ---------------- hero = studio ---------------- */}
      <section id="studio" className="relative overflow-x-clip pt-24 pb-28 lg:pb-16">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -left-40 -top-40 size-[520px] rounded-full bg-brand/20 blur-[120px]" />
          <div className="absolute -right-40 top-40 size-[480px] rounded-full bg-[#7c5cff]/25 blur-[120px]" />
          <div className="absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.035)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.035)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
        </div>

        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(380px,460px)_minmax(0,1fr)] lg:gap-12">
          {/* left: headline + controls */}
          <div className="flex min-w-0 flex-col gap-6 max-lg:contents">
            {empty ? (
              <div className="flex flex-col gap-5 pt-4 max-lg:order-1 lg:pt-10">
                <span className="chip w-fit border-brand/40 bg-brand/10 text-brand">🌍 3D globe · free · no sign-up</span>
                <h1 className="text-[44px] font-extrabold leading-[0.95] tracking-tight sm:text-6xl">
                  Your trip,{" "}
                  <span className="bg-gradient-to-r from-brand via-[#8be9ff] to-sun bg-clip-text text-transparent">but make it a movie.</span>
                </h1>
                <p className="max-w-md text-lg leading-relaxed text-muted">Drop your stops, pick plane, train, car, bike or boat, and get a 3D globe video with music, emojis and splash banners. Rendered right here in your browser.</p>
                <PlaceSearch big id="hero-search" label="First stop" placeholder="Where did it start? Try “Lisbon”" onPick={(p) => update((t) => addPlace(t, p))} />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted">or remix</span>
                  {SAMPLES.map((s) => (
                    <button key={s.id} className="chip transition hover:-translate-y-0.5 hover:border-brand/60" onClick={() => loadSample(s.make)}>{s.emoji} {s.label}</button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2 pt-2 max-lg:order-1">
                <h1 className="sr-only">Tripzy travel route video maker</h1>
                <div className="flex items-center gap-2">
                  <span className="chip border-brand/40 bg-brand/10 text-brand">{shared ? "🔗 Shared trip" : "✏️ Studio"}</span>
                  <button className="btn btn-ghost ml-auto h-9 min-h-9 px-3 text-sm" onClick={share}><IconLink size={16} /> Share</button>
                  <button className="btn btn-ghost h-9 min-h-9 px-3 text-sm" onClick={startNew}><IconPlus size={16} /> New</button>
                </div>
                <label className="sr-only" htmlFor="trip-title">Trip title</label>
                <input id="trip-title" value={trip!.title} onChange={(e) => update((t) => ({ ...t, title: e.target.value }))} placeholder="Name your trip" className="w-full bg-transparent font-display text-4xl font-extrabold tracking-tight outline-none placeholder:text-surface-3 sm:text-5xl" />
                <p className="truncate text-sm text-muted">{routeLine(trip!) || "Add a second stop to draw the route"}</p>
              </div>
            )}

            {!empty && trip && (
              <div ref={panelRef} className="glass scroll-mt-24 rounded-[28px] p-2 max-lg:order-3">
                <div role="tablist" aria-label="Studio" className="seg mb-2 hidden sm:flex">
                  {TABS.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
                  ))}
                </div>
                <div className="p-3 sm:p-4" role="tabpanel">
                  <PanelBoundary resetKey={`${trip.id}/${tab}`}>
                  {tab === "stops" && <StopsPanel trip={trip} update={update} />}
                  {tab === "style" && <StylePanel trip={trip} update={update} onPhotoChange={() => setPhotoRev((n) => n + 1)} />}
                  {tab === "sound" && <SoundPanel trip={trip} update={update} onCustomAudio={setCustomAudio} />}
                  {tab === "banners" && <BannersPanel trip={trip} update={update} />}
                  </PanelBoundary>
                </div>
              </div>
            )}
          </div>

          {/* right: 3D preview */}
          <div className="min-w-0 max-lg:order-2 lg:sticky lg:top-24 lg:self-start">
            {trip && (
              <Player
                key={ready ? `t-${trip.id}` : "demo"}
                trip={ready ? trip : demo}
                customAudio={ready ? customAudio : undefined}
                photos={ready ? photos : undefined}
                onLegsResolved={ready ? onLegsResolved : undefined}
                autoPlay={!ready}
                loop={!ready}
                badge={ready ? undefined : trip.stops.length === 1 ? "Add one more stop" : "Demo"}
                tilt
              />
            )}
            {!trip && <div className="mx-auto aspect-[9/16] w-full max-w-[380px] animate-pulse rounded-[30px] bg-surface-2" />}
          </div>
        </div>
      </section>

      {/* ---------------- mobile bottom nav ---------------- */}
      {!empty && (
        <nav aria-label="Studio sections" className="glass fixed inset-x-3 bottom-3 z-50 flex items-center gap-1 rounded-full p-1.5 lg:hidden">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => goTab(t.id)} aria-pressed={tab === t.id} className="flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold text-muted transition aria-pressed:bg-white/10 aria-pressed:text-fg">
              {t.icon}{t.label}
            </button>
          ))}
          <button onClick={exportNow} className="btn btn-primary h-12 min-h-12 px-4"><IconDownload size={18} /></button>
        </nav>
      )}

      {/* ---------------- my trips drawer ---------------- */}
      {drawer && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-black/60 backdrop-blur-sm" onClick={(e) => e.target === e.currentTarget && setDrawer(false)} role="dialog" aria-modal="true" aria-labelledby="trips-title">
          <aside className="flex h-full w-full max-w-md animate-rise flex-col gap-4 overflow-y-auto border-l border-line-strong bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 id="trips-title" className="text-2xl font-extrabold">My trips</h2>
              <button className="btn btn-ghost icon-btn" aria-label="Close" onClick={() => setDrawer(false)}><IconClose /></button>
            </div>
            <button className="btn btn-primary" onClick={startNew}><IconPlus size={18} /> New trip</button>
            <p className="text-xs text-muted">Saved in this browser only. No account, nothing on a server.</p>
            {trips.length === 0 && <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">No trips yet. Add a stop and it saves itself.</p>}
            <ul className="flex flex-col gap-2">
              {trips.map((t) => (
                <li key={t.id} className={`group flex items-center gap-3 rounded-2xl border p-3 transition ${trip?.id === t.id ? "border-brand bg-brand/10" : "border-line bg-surface-2 hover:border-line-strong"}`}>
                  <button className="flex min-w-0 flex-1 flex-col text-left" onClick={() => open(t)}>
                    <span className="text-lg leading-none">{t.stops.map((s) => s.emoji).slice(0, 5).join(" ")}</span>
                    <span className="mt-1.5 truncate font-bold">{t.title || "Untitled trip"}</span>
                    <span className="truncate text-xs text-muted">{routeLine(t)} · {t.stops.length} stops</span>
                  </button>
                  <button className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger/20 hover:text-danger" aria-label={`Delete ${t.title || "trip"}`} onClick={() => { if (confirm(`Delete “${t.title || "this trip"}”?`)) remove(t.id); }}><IconTrash size={16} /></button>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-col gap-2 pt-4">
              <span className="label">Start from a sample</span>
              <div className="flex flex-wrap gap-2">{SAMPLES.map((s) => <button key={s.id} className="chip" onClick={() => loadSample(s.make)}>{s.emoji} {s.label}</button>)}</div>
            </div>
          </aside>
        </div>
      )}

      {exporting && trip && <ExportDialog trip={trip} customAudio={customAudio} photos={photos} onClose={() => setExporting(false)} onExported={() => update((t) => ({ ...t, exportedAt: Date.now() }))} />}

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 animate-rise rounded-full bg-fg px-5 py-2.5 text-sm font-bold text-bg shadow-float lg:bottom-8">{toast}</div>
      )}
    </>
  );
}
