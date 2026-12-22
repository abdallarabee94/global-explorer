const SHELL = 'ge-shell-__VERSION__', DATA = 'ge-data', FILES = __FILES__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('ge-shell-') && x !== SHELL).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
const keep = async (name, req, res) => { if (res.ok && res.status === 200) { const c = await caches.open(name); await c.put(req, res.clone()); if (new URL(req.url).pathname.endsWith('/data/geo.bin')) for (const k of await c.keys()) if (new URL(k.url).pathname === new URL(req.url).pathname && k.url !== req.url) await c.delete(k); } return res; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  // meta.json says which copy of the places is current, so the network comes first and the saved one is the fallback
  if (u.pathname.endsWith('/data/meta.json')) { e.respondWith(fetch(e.request).then((r) => keep(DATA, e.request, r)).catch(() => caches.match(e.request))); return; }
  if (u.pathname.includes('/data/') || u.pathname.includes('/flags/')) { e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then((r) => keep(DATA, e.request, r)))); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' }).then((h) => h || fetch(e.request)).catch(() => caches.match('./')));
});
