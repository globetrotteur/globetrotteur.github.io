// Service worker : l'app fonctionne hors-ligne une fois chargée (sauf l'IA).
const CACHE = 'globetrotter-v3';
const ASSETS = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/store.js', 'js/map.js', 'js/trips.js', 'js/ai.js', 'js/ui.js', 'js/planner.js', 'js/places-europe.js', 'js/places-world.js',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/topojson-client.min.js', 'vendor/anthropic.mjs',
  'data/world-50m.json', 'data/continents.json', 'icons/icon.svg', 'icons/favicon.svg', 'icons/logo.svg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Réseau d'abord (pour recevoir les mises à jour), cache en secours hors-ligne.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
