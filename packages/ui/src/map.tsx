'use client';
/**
 * Shop locations on OpenStreetMap (DECISIONS 2026-12-10): the owner's pin picker and the customers'
 * map of Join Debo shops. Not exported from the package index: apps load it with next/dynamic
 * ('@temelash/ui/dist/map', no SSR), so Leaflet stays out of every other page. Each app imports
 * 'leaflet/dist/leaflet.css' where it shows a map. Helpers without Leaflet are in ./geo.
 */
import { useEffect, useRef } from 'react';
import type * as Leaflet from 'leaflet';

import { ADDIS, OSM_ATTRIBUTION, OSM_TILES, type LatLng } from './geo';

let lib: Promise<typeof Leaflet> | null = null;
function leaflet(): Promise<typeof Leaflet> {
  lib ??= import('leaflet').then((m) => ((m as unknown as { default?: typeof Leaflet }).default ?? m) as typeof Leaflet);
  return lib;
}

const PIN_SVG = (fill: string) =>
  `<svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 1C8.2 1 1 8 1 16.6 1 28.4 17 43 17 43s16-14.6 16-26.4C33 8 25.8 1 17 1z" fill="${fill}" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16.5" r="6" fill="#fff"/></svg>`;

function baseMap(L: typeof Leaflet, el: HTMLElement, center: LatLng, zoom: number): Leaflet.Map {
  const map = L.map(el, { center: [center.lat, center.lng], zoom, zoomControl: true, attributionControl: true });
  L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map);
  map.attributionControl.setPrefix(false);
  return map;
}

/**
 * Owner "Where is your shop?": a draggable pin. Tapping the map moves it there too. When `pin`
 * changes from outside (Use my location), the map moves to it.
 */
export function PinMap({ pin, onPin, label, height = 260 }: { pin: LatLng | null; onPin: (p: LatLng) => void; label: string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const cb = useRef(onPin);
  cb.current = onPin;
  const first = useRef(pin);

  useEffect(() => {
    let gone = false;
    void leaflet().then((L) => {
      if (gone || !box.current) return;
      const start = first.current;
      const m = baseMap(L, box.current, start ?? ADDIS, start ? 17 : 12);
      const icon = L.divIcon({ html: PIN_SVG('#0F3D3A'), className: '', iconSize: [34, 44], iconAnchor: [17, 43] });
      const mk = L.marker([(start ?? ADDIS).lat, (start ?? ADDIS).lng], { draggable: true, icon, keyboard: true, title: label, opacity: start ? 1 : 0 }).addTo(m);
      const put = (ll: Leaflet.LatLng) => { mk.setLatLng(ll).setOpacity(1); cb.current({ lat: ll.lat, lng: ll.lng }); };
      mk.on('dragend', () => put(mk.getLatLng()));
      m.on('click', (e: Leaflet.LeafletMouseEvent) => put(e.latlng));
      map.current = m;
      marker.current = mk;
    });
    return () => { gone = true; map.current?.remove(); map.current = null; marker.current = null; };
  }, [label]);

  useEffect(() => {
    const m = map.current, mk = marker.current;
    if (!m || !mk || !pin) return;
    const now = mk.getLatLng();
    if (Math.abs(now.lat - pin.lat) < 1e-7 && Math.abs(now.lng - pin.lng) < 1e-7 && mk.options.opacity === 1) return;
    mk.setLatLng([pin.lat, pin.lng]).setOpacity(1);
    m.setView([pin.lat, pin.lng], Math.max(m.getZoom(), 17));
  }, [pin]);

  return <div ref={box} role="application" aria-label={label} style={{ height, width: '100%', borderRadius: 14, overflow: 'hidden', background: '#ecdfcf' }} />;
}

export interface MapShop extends LatLng { key: string; color: string; letter: string; title: string }

/**
 * Customers' map: only Join Debo shops, each as a pin in its brand colour with its first letter.
 * `me` is the customer's own place (never sent anywhere). Tapping a pin calls onPick.
 */
export function ShopsMap({ shops, me, selected, onPick, label, height = 320 }: { shops: MapShop[]; me: LatLng | null; selected: string | null; onPick: (key: string) => void; label: string; height?: number | string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const meDot = useRef<Leaflet.CircleMarker | null>(null);
  const lref = useRef<typeof Leaflet | null>(null);
  const cb = useRef(onPick);
  cb.current = onPick;
  // The latest shops and place, for the first drawing once Leaflet has loaded.
  const now = useRef({ shops, me, selected });
  now.current = { shops, me, selected };
  const fitted = useRef(false);

  useEffect(() => {
    let gone = false;
    void leaflet().then((L) => {
      if (gone || !box.current) return;
      lref.current = L;
      map.current = baseMap(L, box.current, ADDIS, 12);
      layer.current = L.layerGroup().addTo(map.current);
      draw();
    });
    return () => { gone = true; map.current?.remove(); map.current = null; layer.current = null; meDot.current = null; };
  }, []);

  function draw() {
    const L = lref.current, m = map.current, g = layer.current;
    if (!L || !m || !g) return;
    const { shops, me, selected } = now.current;
    g.clearLayers();
    for (const s of shops) {
      const big = s.key === selected;
      const size = big ? 46 : 36;
      const html = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${/^#[0-9a-f]{3,8}$/i.test(s.color) ? s.color : '#0F3D3A'};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font:700 ${big ? 18 : 15}px/1 system-ui,sans-serif">${s.letter.replace(/[<>&"]/g, '')}</div>`;
      const icon = L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
      L.marker([s.lat, s.lng], { icon, title: s.title, keyboard: true, zIndexOffset: big ? 1000 : 0 }).on('click', () => cb.current(s.key)).addTo(g);
    }
    if (me) {
      meDot.current = L.circleMarker([me.lat, me.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(g);
    }
    if (!fitted.current && (me || shops.length)) {
      fitted.current = true;
      if (me) m.setView([me.lat, me.lng], 14);
      else m.fitBounds(L.latLngBounds(shops.map((s) => [s.lat, s.lng] as [number, number])).pad(0.2), { maxZoom: 15 });
    }
  }

  useEffect(draw);

  // Move to the picked shop.
  useEffect(() => {
    const s = shops.find((x) => x.key === selected);
    if (s && map.current) map.current.panTo([s.lat, s.lng]);
  }, [selected]);

  // When the customer's place arrives later, centre on it once.
  useEffect(() => {
    if (me && map.current) map.current.setView([me.lat, me.lng], Math.max(map.current.getZoom(), 14));
  }, [me?.lat, me?.lng]);

  return <div ref={box} role="application" aria-label={label} style={{ height, width: '100%', background: '#ecdfcf' }} />;
}
