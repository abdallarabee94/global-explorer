import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync('src/web/sw.js', 'utf8').replace('__VERSION__', 't').replace('__FILES__', '[]');
type Store = { put?: () => Promise<void>; saved?: Map<string, Response>; online?: boolean };
/** Runs the service worker with a made-up browser and gives back a way to ask it for an address. */
function worker(o: Store) {
  const on: Record<string, (e: any) => void> = {}, saved = o.saved ?? new Map<string, Response>();
  const c = { put: async (r: Request, x: Response) => { if (o.put) return o.put(); await x.clone().arrayBuffer(); saved.set(r.url, x); }, keys: async () => [...saved.keys()].map((u) => new Request(u)), delete: async (r: Request) => saved.delete(r.url) };
  vm.runInNewContext(code, { self: { addEventListener: (n: string, f: any) => { on[n] = f; } }, location: { origin: 'https://x.test' }, URL, caches: { open: async () => c, match: async (r: any) => saved.get(typeof r === 'string' ? r : r.url)?.clone(), keys: async () => [] }, fetch: async (r: Request) => { if (o.online === false) throw new TypeError('Failed to fetch'); return new Response('live ' + new URL(r.url).pathname); } });
  return async (path: string) => { let out: any; const later: Promise<unknown>[] = []; on.fetch!({ request: new Request('https://x.test' + path), respondWith: (p: any) => { out = p; }, waitUntil: (p: any) => later.push(p) }); const text = await (await out).text(); await Promise.all(later); return text; };
}
test('the app still opens when the browser cannot save a copy', async () => {
  const ask = worker({ put: async () => { throw new Error('QuotaExceededError'); } });
  assert.equal(await ask('/app/data/meta.json'), 'live /app/data/meta.json');
  assert.equal(await ask('/app/data/geo.bin?v=1'), 'live /app/data/geo.bin');
});
test('what was opened once opens without internet, and only one copy of the places is kept', async () => {
  const saved = new Map<string, Response>(), ask = worker({ saved });
  await ask('/app/data/meta.json'); await ask('/app/data/geo.bin?v=1'); await ask('/app/data/geo.bin?v=2');
  assert.deepEqual([...saved.keys()], ['https://x.test/app/data/meta.json', 'https://x.test/app/data/geo.bin?v=2']);
  const off = worker({ saved, online: false });
  assert.equal(await off('/app/data/meta.json'), 'live /app/data/meta.json'); assert.equal(await off('/app/data/geo.bin?v=2'), 'live /app/data/geo.bin');
  await assert.rejects(off('/app/data/world.json'));
});
