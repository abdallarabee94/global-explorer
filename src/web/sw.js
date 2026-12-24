const SHELL = 'ge-shell-__VERSION__', DATA = 'ge-data', FILES = __FILES__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('ge-shell-') && x !== SHELL).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
// The page gets the answer at once. Saving a copy happens beside it, so a full or closed storage never stops the app from opening.
const save = async (name, req, copy) => { const c = await caches.open(name); await c.put(req, copy); const u = new URL(req.url); if (u.pathname.endsWith('/data/geo.bin')) for (const k of await c.keys()) if (new URL(k.url).pathname === u.pathname && k.url !== req.url) await c.delete(k); };
const keep = (e, name, res) => { if (res.status === 200) e.waitUntil(save(name, e.request, res.clone()).catch(() => {})); return res; };
const had = (req, o) => caches.match(req, o).catch(() => undefined);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  // meta.json says which copy of the places is current, so the network comes first and the saved one is the fallback
  if (u.pathname.endsWith('/data/meta.json')) { e.respondWith(fetch(e.request).then((r) => keep(e, DATA, r)).catch(async (x) => { const h = await had(e.request); if (h) return h; throw x; })); return; }
  // the daily jobs: the network first, the last copy when there is none; only the newest file is kept
  if (u.pathname.includes('/daily/')) { const at = new Request(u.origin + u.pathname); e.respondWith(fetch(e.request).then((r) => { if (r.status === 200) { const c = r.clone(); e.waitUntil(caches.open(DATA).then((x) => x.put(at, c)).catch(() => {})); } return r; }).catch(async (x) => { const h = await had(at); if (h) return h; throw x; })); return; }
  if (u.pathname.includes('/data/') || u.pathname.includes('/flags/')) { e.respondWith(had(e.request).then((h) => h || fetch(e.request).then((r) => keep(e, DATA, r)))); return; }
  e.respondWith(had(e.request, { ignoreSearch: e.request.mode === 'navigate' }).then((h) => h || fetch(e.request)).catch(async (x) => { const h = e.request.mode === 'navigate' && await had('./'); if (h) return h; throw x; }));
});
