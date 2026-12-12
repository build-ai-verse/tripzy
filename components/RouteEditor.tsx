"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent, MapLayerTouchEvent } from "maplibre-gl";
import type { LngLat, Trip } from "@/lib/types";
import { composeStyle, loadMapLib } from "@/lib/engine";
import { MAX_VIA, previewLegPath } from "@/lib/geo";
import { styleDef } from "@/lib/mapStyles";
import { MODE_LABEL } from "@/lib/trip";
import { IconClose } from "./Icons";

interface Props {
  trip: Trip;
  legIndex: number;
  onSave: (via: LngLat[] | undefined) => void;
  onClose: () => void;
}

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const lineFeature = (coordinates: LngLat[]): GeoJSON.Feature => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } });

/** Where a new waypoint fits best: the gap between two consecutive points it lengthens the least. */
function insertAt(pts: LngLat[], p: LngLat): number {
  const d = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180), a[1] - b[1]);
  let best = 1, cost = Infinity;
  for (let k = 1; k < pts.length; k++) {
    const c = d(pts[k - 1], p) + d(p, pts[k]) - d(pts[k - 1], pts[k]);
    if (c < cost) { cost = c; best = k; }
  }
  return best - 1; // index into the waypoint list (pts includes the start stop)
}

/**
 * Full-screen map to shape one leg: tap the map to add a waypoint, drag one to move it, tap it to remove it.
 * The path is re-routed through the waypoints as they change (roads for car/bike/walk, a drawn line otherwise).
 */
export default function RouteEditor({ trip, legIndex, onSave, onClose }: Props) {
  const a = trip.stops[legIndex], b = trip.stops[legIndex + 1];
  const leg = trip.legs[legIndex];
  const holderRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [via, setVia] = useState<LngLat[]>(leg?.via ?? []);
  const [history, setHistory] = useState<LngLat[][]>([]);
  const [routing, setRouting] = useState(false);
  const viaRef = useRef(via);
  viaRef.current = via;

  const change = (next: LngLat[]) => { setHistory((h) => [...h.slice(-30), viaRef.current]); setVia(next); };
  const changeRef = useRef(change);
  changeRef.current = change;

  // ---- map ----
  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || !a || !b) return;
    let cancelled = false;
    let map: MLMap | null = null;
    Promise.all([loadMapLib(), composeStyle(trip.style, false)]).then(([ml, style]) => {
      if (cancelled) return;
      const color = styleDef(trip.style).route;
      map = new ml.Map({ container: holder, style, center: [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2], zoom: 4, attributionControl: false, doubleClickZoom: false, dragRotate: false, pitchWithRotate: false });
      mapRef.current = map;
      map.touchZoomRotate.disableRotation();
      map.on("load", () => {
        const m = map!;
        m.addSource("ed-guide", { type: "geojson", data: fc([]) });
        m.addSource("ed-path", { type: "geojson", data: fc([]) });
        m.addSource("ed-pts", { type: "geojson", data: fc([]) });
        m.addLayer({ id: "ed-guide", type: "line", source: "ed-guide", paint: { "line-color": "#888", "line-width": 1.5, "line-dasharray": [2, 2] } });
        m.addLayer({ id: "ed-path-casing", type: "line", source: "ed-path", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#000", "line-opacity": 0.35, "line-width": 9 } });
        m.addLayer({ id: "ed-path", type: "line", source: "ed-path", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": 5 } });
        m.addLayer({ id: "ed-stops", type: "circle", source: "ed-pts", filter: ["==", ["get", "kind"], "stop"], paint: { "circle-radius": 10, "circle-color": color, "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
        m.addLayer({ id: "ed-via", type: "circle", source: "ed-pts", filter: ["==", ["get", "kind"], "via"], paint: { "circle-radius": 8, "circle-color": "#fff", "circle-stroke-color": color, "circle-stroke-width": 3 } });
        if (!cancelled) setReady(true);
      });

      // drag a waypoint; a press that doesn't move removes it
      let drag: { idx: number; moved: boolean } | null = null;
      const start = (e: MapLayerMouseEvent | MapLayerTouchEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        e.preventDefault();
        drag = { idx: Number(f.properties?.idx), moved: false };
        map!.dragPan.disable();
        holder.style.cursor = "grabbing";
      };
      const move = (e: { lngLat: { lng: number; lat: number } }) => {
        if (!drag) return;
        if (!drag.moved) { setHistory((h) => [...h.slice(-30), viaRef.current]); drag.moved = true; }
        const p: LngLat = [+e.lngLat.lng.toFixed(5), +Math.max(-85, Math.min(85, e.lngLat.lat)).toFixed(5)];
        const i = drag.idx;
        setVia((v) => v.map((q, k) => (k === i ? p : q)));
      };
      const end = () => {
        if (!drag) return;
        const { idx, moved } = drag;
        drag = null;
        map!.dragPan.enable();
        holder.style.cursor = "";
        if (!moved) changeRef.current(viaRef.current.filter((_, k) => k !== idx));
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
      };
      let suppressClick = false;
      map.on("mousedown", "ed-via", start);
      map.on("touchstart", "ed-via", start);
      map.on("mousemove", move);
      map.on("touchmove", move);
      map.on("mouseup", end);
      map.on("touchend", end);
      map.on("mouseenter", "ed-via", () => { if (!drag) holder.style.cursor = "grab"; });
      map.on("mouseleave", "ed-via", () => { if (!drag) holder.style.cursor = ""; });

      // tap the map: add a waypoint where it fits the route best
      map.on("click", (e) => {
        if (suppressClick || drag) return;
        if (map!.queryRenderedFeatures(e.point, { layers: ["ed-via"] }).length) return;
        const v = viaRef.current;
        if (v.length >= MAX_VIA) return;
        const p: LngLat = [+e.lngLat.wrap().lng.toFixed(5), +Math.max(-85, Math.min(85, e.lngLat.lat)).toFixed(5)];
        const k = insertAt([[a.lng, a.lat], ...v, [b.lng, b.lat]], p);
        changeRef.current([...v.slice(0, k), p, ...v.slice(k)]);
      });
    }).catch((e) => console.error("[tripzy] route editor map", e));
    return () => { cancelled = true; map?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- draw: points + guide now, the routed path once it arrives ----
  const fitted = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !a || !b || !leg) return;
    const pts: LngLat[] = [[a.lng, a.lat], ...via, [b.lng, b.lat]];
    (map.getSource("ed-pts") as GeoJSONSource).setData(fc([
      ...[a, b].map((s): GeoJSON.Feature => ({ type: "Feature", properties: { kind: "stop" }, geometry: { type: "Point", coordinates: [s.lng, s.lat] } })),
      ...via.map((p, idx): GeoJSON.Feature => ({ type: "Feature", properties: { kind: "via", idx }, geometry: { type: "Point", coordinates: p } })),
    ]));
    (map.getSource("ed-guide") as GeoJSONSource).setData(fc(via.length ? [lineFeature(pts)] : []));
    const ac = new AbortController();
    setRouting(true);
    const timer = setTimeout(() => {
      previewLegPath(a, b, { ...leg, via: via.length ? via : undefined }, ac.signal)
        .then((path) => {
          if (ac.signal.aborted) return;
          (map.getSource("ed-path") as GeoJSONSource).setData(fc([lineFeature(path)]));
          if (!fitted.current) {
            fitted.current = true;
            let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
            for (const [x, y] of [...path, ...pts]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
            map.fitBounds([[w, s], [e, n]], { padding: 60, duration: 0, maxZoom: 15 });
          }
        })
        .catch((e) => { if (!ac.signal.aborted) console.warn("[tripzy] preview path", e); })
        .finally(() => { if (!ac.signal.aborted) setRouting(false); });
    }, 300);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [ready, via, a, b, leg]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const undo = () => {
    if (!history.length) return;
    setVia(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };

  if (!a || !b || !leg) return null;
  const road = leg.mode === "car" || leg.mode === "bike" || leg.mode === "walk";

  // portal: the studio panel's backdrop blur would otherwise trap this fixed overlay inside the panel
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-labelledby="route-editor-title">
      <div className="flex h-full max-h-[880px] w-full max-w-5xl animate-rise flex-col overflow-hidden rounded-[28px] border border-line-strong bg-surface shadow-float">
        <div className="flex items-start gap-3 border-b border-line p-4">
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 id="route-editor-title" className="truncate text-xl font-extrabold">{a.emoji} {a.name} → {b.emoji} {b.name}</h2>
            <p className="text-sm text-muted">
              Tap the map to add a point the {MODE_LABEL[leg.mode].toLowerCase()} passes through. Drag a point to move it, tap it to remove it.
              {road ? " The route follows roads through your points." : " The route follows your line."}
            </p>
          </div>
          <button className="btn btn-ghost icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button>
        </div>
        <div className="relative min-h-0 flex-1">
          <div ref={holderRef} className="absolute inset-0" />
          {!ready && <div className="absolute inset-0 grid place-items-center text-sm font-semibold text-muted"><div className="spinner" /></div>}
          {ready && routing && <span className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white"><span className="spinner size-3.5 border-2" />Routing…</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
          <span className="px-2 text-sm font-semibold tabular-nums text-muted">{via.length ? `${via.length} point${via.length === 1 ? "" : "s"}` : "Automatic route"}</span>
          <button className="btn btn-ghost h-10 min-h-10 px-3 text-sm" onClick={undo} disabled={!history.length}>Undo</button>
          <button className="btn btn-ghost h-10 min-h-10 px-3 text-sm" onClick={() => change([])} disabled={!via.length}>Clear points</button>
          <div className="ml-auto flex gap-2">
            <button className="btn btn-ghost h-10 min-h-10 px-4 text-sm" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary h-10 min-h-10 px-5 text-sm" onClick={() => { onSave(via.length ? via : undefined); onClose(); }}>Save path</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
