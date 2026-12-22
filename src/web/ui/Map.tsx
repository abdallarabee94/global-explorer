import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { getJson } from '../lib/data.ts';
import { useApp } from './ctx.tsx';

export interface Area { id: string; label: string; fill?: string; active?: boolean; onClick?: () => void }
export interface Dot { id: string; lat: number; lon: number; label: string; sub?: string; kind?: 'city' | 'capital' | 'airport' | 'port' | 'me'; onClick?: () => void }
interface Props { world?: Map<string, Area>; regionsOf?: string; areas?: Map<string, Area>; dots?: Dot[]; focus?: [number, number, number, number] | null; center?: [number, number, number] | null; tall?: boolean; label: string; onReady?: () => void }

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function MapView({ world, regionsOf, areas, dots, focus, center, tall, label }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), polys = useRef<L.LayerGroup | null>(null), pts = useRef<L.LayerGroup | null>(null), tiles = useRef<L.TileLayer | null>(null);
  const [street, setStreet] = useState(false), [warn, setWarn] = useState('');
  const { t } = useApp();

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: true, minZoom: 0, maxZoom: 18, worldCopyJump: false, maxBounds: [[-88, -200], [88, 200]], maxBoundsViscosity: 0.8, zoomSnap: 0.25, preferCanvas: false });
    L.control.zoom({ position: 'bottomleft', zoomInTitle: '+', zoomOutTitle: '−' }).addTo(m);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>').addAttribution('Natural Earth');
    m.fitBounds([[-54, -168], [74, 178]], { animate: false }); map.current = m;
    polys.current = L.layerGroup().addTo(m);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => m.invalidateSize()) : null; ro?.observe(box.current!);
    return () => { ro?.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    let on = true; const g = polys.current!;
    const draw = (features: any[], look: (f: any) => Area | undefined) => {
      const line = css('--map-line'), land = css('--map-land'), acc = css('--accent');
      L.geoJSON(features as any, {
        style: (f) => { const a = look(f); return { color: a?.active ? acc : line, weight: a?.active ? 2.2 : 0.8, fillColor: a?.fill ?? (a?.active ? acc : land), fillOpacity: a?.active ? 0.45 : 0.9 }; },
        onEachFeature: (f, layer) => {
          const a = look(f); if (!a) return;
          layer.bindTooltip(esc(a.label), { sticky: true, direction: 'top' });
          if (a.onClick) { layer.on('click', () => a.onClick!()); layer.on('add', () => { const e = (layer as any).getElement?.(); if (e) { e.setAttribute('tabindex', '0'); e.setAttribute('role', 'button'); e.setAttribute('aria-label', a.label); e.addEventListener('keydown', (k: KeyboardEvent) => { if (k.key === 'Enter') a.onClick!(); }); } }); }
        },
      }).addTo(g);
    };
    (async () => {
      try {
        const todo: (() => void)[] = [];
        if (world) { const w = await getJson('world.json'); todo.push(() => draw(w.features, (x) => world.get(x.id))); }
        if (regionsOf && areas) { const r = await getJson(`regions/${regionsOf}.json`); todo.push(() => draw(r.features, (x) => areas.get(x.id))); }
        if (on) { g.clearLayers(); todo.forEach((x) => x()); setWarn(''); }
      } catch (e) { if (on) { console.error(e); setWarn(t('loadFail')); } }
    })();
    return () => { on = false; };
  }, [world, regionsOf, areas]);

  useEffect(() => {
    const m = map.current!; pts.current?.remove(); pts.current = null; if (!dots?.length) return;
    const g: L.LayerGroup = dots.length > 25 ? (L as any).markerClusterGroup({ maxClusterRadius: 44, showCoverageOnHover: false, chunkedLoading: true, iconCreateFunction: (c: any) => L.divIcon({ className: 'cluster', html: `<b>${c.getChildCount()}</b>`, iconSize: [34, 34] }) }) : L.layerGroup();
    for (const d of dots) {
      const k = L.marker([d.lat, d.lon], { title: d.label, icon: L.divIcon({ className: 'dot ' + (d.kind ?? 'city'), iconSize: d.kind === 'city' || !d.kind ? [12, 12] : [18, 18] }) });
      k.bindTooltip(esc(d.label) + (d.sub ? `<br><small>${esc(d.sub)}</small>` : ''), { direction: 'top' });
      if (d.onClick) k.on('click', d.onClick); g.addLayer(k);
    }
    g.addTo(m); pts.current = g;
  }, [dots]);

  useEffect(() => { if (focus) map.current!.fitBounds([[focus[1], focus[0]], [focus[3], focus[2]]], { padding: [14, 14], animate: false }); }, [focus?.join()]);
  useEffect(() => { if (center) map.current!.setView([center[0], center[1]], center[2], { animate: false }); }, [center?.join()]);
  useEffect(() => {
    const m = map.current!; tiles.current?.remove(); tiles.current = null; m.getContainer().classList.toggle('street', street); if (!street) return;
    const l = L.tileLayer(TILES, { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' });
    l.on('tileerror', () => setWarn(t('streetNote'))); l.on('tileload', () => setWarn('')); l.addTo(m); tiles.current = l;
  }, [street]);

  return <div className={'mapbox' + (tall ? ' tall' : '')} role="region" aria-label={label}>
    <div ref={box} className="leaf" dir="ltr" />
    <button type="button" className="chip street-btn" aria-pressed={street} onClick={() => { setWarn(''); setStreet(!street); }}>{t('openStreet')}</button>
    {warn && <p className="mapwarn" role="status">{warn}</p>}
  </div>;
}
