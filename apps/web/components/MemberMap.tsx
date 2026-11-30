"use client";
import { useEffect, useRef } from "react";
import type { Map as MlMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export interface MapPin { id: string; label: string; lat: number; lng: number; accuracyM: number; stale: boolean }

/**
 * MapLibre map. NEXT_PUBLIC_MAP_STYLE_URL should point at a style you are
 * licensed to use (self-hosted Protomaps/OpenMapTiles or a provider's free
 * tier). We never default to tile.openstreetmap.org (usage policy).
 */
export function MemberMap({ pins }: { pins: MapPin[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const style = process.env.NEXT_PUBLIC_MAP_STYLE_URL || "https://demotiles.maplibre.org/style.json";

  useEffect(() => {
    let cancelled = false;
    import("maplibre-gl").then(({ default: ml }) => {
      if (cancelled || !el.current || map.current) return;
      map.current = new ml.Map({ container: el.current, style, center: [-96.8, 33.0], zoom: 3, attributionControl: { compact: true } });
      map.current.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, [style]);

  useEffect(() => {
    import("maplibre-gl").then(({ default: ml }) => {
      if (!map.current) return;
      markers.current.forEach((m) => m.remove());
      markers.current = pins.map((p) => {
        const dot = document.createElement("div");
        dot.setAttribute("role", "img");
        dot.setAttribute("aria-label", `${p.label}${p.stale ? " (not live)" : ""}`);
        dot.style.cssText = `width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:14px;background:#101820;color:#D8F46A;border:3px solid ${p.stale ? "#87939F" : "#D8F46A"};`;
        dot.textContent = p.label.slice(0, 1).toUpperCase();
        return new ml.Marker({ element: dot }).setLngLat([p.lng, p.lat]).setPopup(new ml.Popup().setText(`${p.label} · ±${Math.round(p.accuracyM)} m`)).addTo(map.current!);
      });
      if (pins.length) {
        const b = new ml.LngLatBounds();
        pins.forEach((p) => b.extend([p.lng, p.lat]));
        map.current.fitBounds(b, { padding: 60, maxZoom: 15, duration: 0 });
      }
    });
  }, [pins]);

  return <div ref={el} className="map" role="region" aria-label="Map of circle members" />;
}
