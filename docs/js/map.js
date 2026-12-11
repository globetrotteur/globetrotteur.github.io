// Carte du monde interactive (Leaflet + frontières Natural Earth, sans fond de carte externe).
import { getState } from './store.js';

export const COLORS = { visited: '#2e9d6a', wish: '#f2a93b', none: '#d5dbe1' };
export let COUNTRIES = [];          // [{ code, name, cont }]
export let CONTINENTS = {};
let FEATURES = null;                 // GeoJSON FeatureCollection

export async function loadWorld() {
  const [topo, conts] = await Promise.all([
    fetch('data/world-50m.json').then((r) => r.json()),
    fetch('data/continents.json').then((r) => r.json()),
  ]);
  CONTINENTS = conts;
  FEATURES = topojson.feature(topo, topo.objects.countries);
  // Anneaux qui traversent l'antiméridien (Russie, Fidji…) : on les "déroule" pour éviter des bandes à l'écran.
  for (const f of FEATURES.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      for (const ring of poly) {
        let crosses = false;
        for (let i = 1; i < ring.length; i++) if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) { crosses = true; break; }
        if (crosses) ring.forEach((pt) => { if (pt[0] < 0) pt[0] += 360; });
      }
    }
  }
  const seen = new Map();
  for (const f of FEATURES.features) {
    if (f.id.startsWith('X_')) continue;
    if (!seen.has(f.id)) seen.set(f.id, { code: f.id, name: f.properties.n, cont: f.properties.c });
  }
  COUNTRIES = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export const countryName = (code) => COUNTRIES.find((c) => c.code === code)?.name || code;
export const countryByCode = (code) => COUNTRIES.find((c) => c.code === code);

/** Emoji drapeau à partir du code ISO alpha-2. */
export const flag = (code) => (/^[A-Z]{2}$/.test(code)
  ? String.fromCodePoint(...[...code].map((ch) => 0x1f1a5 + ch.charCodeAt(0))) : '🏳️');

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function searchCountries(q, limit = 8) {
  const n = norm(q.trim());
  if (!n) return [];
  return COUNTRIES.filter((c) => norm(c.name).includes(n))
    .sort((a, b) => norm(a.name).indexOf(n) - norm(b.name).indexOf(n))
    .slice(0, limit);
}

function styleFor(code, highlight) {
  const status = getState().countries[code] || 'none';
  return {
    fillColor: COLORS[status],
    fillOpacity: status === 'none' ? 0.9 : 0.95,
    color: highlight ? '#0f3d5e' : '#ffffff',
    weight: highlight ? 2.5 : 0.6,
  };
}

/**
 * Crée une carte interactive.
 * @param {HTMLElement} el
 * @param {{onTap?: (code)=>void, interactive?: boolean, only?: string[]}} opts
 */
export function createMap(el, opts = {}) {
  const interactive = opts.interactive !== false;
  const map = L.map(el, {
    preferCanvas: true,
    zoomControl: false,
    attributionControl: interactive,
    minZoom: 0.5, maxZoom: 7, zoomSnap: 0.25,
    worldCopyJump: false,
    maxBounds: [[-75, -220], [88, 220]],
    maxBoundsViscosity: 0.8,
    dragging: interactive, touchZoom: interactive, scrollWheelZoom: interactive,
    doubleClickZoom: interactive, boxZoom: false, keyboard: interactive, tap: false,
  });
  if (interactive) map.attributionControl.setPrefix(false).addAttribution('Frontières © Natural Earth');

  const byCode = new Map();
  const highlight = new Set(opts.only || []);
  const layer = L.geoJSON(FEATURES, {
    style: (f) => (opts.only
      ? { fillColor: highlight.has(f.id) ? COLORS.visited : COLORS.none, fillOpacity: 0.95, color: '#fff', weight: 0.5 }
      : styleFor(f.id)),
    onEachFeature: (f, l) => {
      if (!byCode.has(f.id)) byCode.set(f.id, []);
      byCode.get(f.id).push(l);
      if (interactive && opts.onTap && !f.id.startsWith('X_')) {
        l.on('click', () => opts.onTap(f.id));
      }
    },
  }).addTo(map);

  if (opts.only?.length) {
    const b = L.latLngBounds([]);
    opts.only.forEach((c) => byCode.get(c)?.forEach((l) => b.extend(l.getBounds())));
    if (b.isValid()) map.fitBounds(b, { padding: [10, 10], maxZoom: 5 }); else map.setView([25, 10], 0.5);
  } else {
    map.fitBounds([[-50, -150], [72, 160]]);
  }

  let focused = null;
  return {
    map,
    refresh(code) {
      const codes = code ? [code] : [...byCode.keys()];
      codes.forEach((c) => byCode.get(c)?.forEach((l) => l.setStyle(styleFor(c, c === focused))));
    },
    focus(code, fly = true) {
      const prev = focused; focused = code;
      if (prev) this.refresh(prev);
      if (!code) return;
      this.refresh(code);
      const layers = byCode.get(code);
      if (fly && layers?.length) {
        // On cadre sur la plus grande partie du pays (évite les territoires d'outre-mer).
        let best = layers[0].getBounds();
        layers.forEach((l) => {
          const bb = l.getBounds();
          const area = (bb.getNorth() - bb.getSouth()) * (bb.getEast() - bb.getWest());
          const cur = (best.getNorth() - best.getSouth()) * (best.getEast() - best.getWest());
          if (area > cur) best = bb;
        });
        if (best.getEast() - best.getWest() > 180) best = L.latLngBounds(best.getCenter(), best.getCenter()).pad(20);
        map.flyToBounds(best, { padding: [40, 40], maxZoom: 5, duration: 0.6 });
      }
    },
  };
}
