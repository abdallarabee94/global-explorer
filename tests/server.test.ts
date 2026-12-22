import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { openDb, type WritableDb } from '../src/server/db.ts';
import { buildServer } from '../src/server/main.ts';
let db: WritableDb, app: ReturnType<typeof buildServer>;
const dir = mkdtempSync(join(tmpdir(), 'gs-')); // a copy, so the data that ships carries no trace of the tests
before(async () => { if (!process.env.TEST_DB) copyFileSync(new URL('../data/explorer.sqlite', import.meta.url).pathname, join(dir, 'x.sqlite')); db = await openDb(process.env.TEST_DB ?? join(dir, 'x.sqlite')); app = buildServer(db, new URL('../dist/web', import.meta.url).pathname); });
after(async () => { await app.close(); await db.close(); rmSync(dir, { recursive: true, force: true }); });
const get = (m: string, a: unknown = []) => app.inject(`/api/v1/${m}?args=${encodeURIComponent(JSON.stringify(a))}`);
test('health, page and data', async () => {
  assert.equal((await app.inject('/api/v1/health')).json().countries, 250);
  const h = await app.inject('/'); assert.equal(h.statusCode, 200); assert.match(h.body, /id="app"/);
  assert.equal((await app.inject('/flags/eg.svg')).headers['content-type'], 'image/svg+xml');
  assert.equal((await app.inject('/data/regions/EG.json')).json().features.length, 27);
});
test('answers match the core', async () => {
  assert.equal((await get('country', ['EG'])).json().name_ar, 'مصر');
  assert.equal((await get('search', ['بني سويف'])).json().hits[0].id, 'EG.18');
  assert.equal((await get('cities', [{ region: 'EG.18' }])).json().total, 9);
  assert.equal((await get('country', ['ZZ'])).body, 'null');
});
test('bad input is refused', async () => {
  assert.equal((await get('constructor')).statusCode, 404); assert.equal((await get('__proto__')).statusCode, 404);
  assert.equal((await app.inject('/api/v1/country?args=nope')).statusCode, 400);
  assert.equal((await get('cities', [{ country: { a: 1 } }])).statusCode, 400);
  assert.equal((await get('search', ['x'.repeat(300)])).statusCode, 400);
  assert.equal((await get('cities', [{ q: "' OR 1=1 --" }])).json().total, 0);
  assert.notEqual((await app.inject('/../package.json')).statusCode, 200);
  const s = await get('cities', [{ country: 'EG', sort: 'x; DROP TABLE cities', page: -4, size: 1e9 }]); assert.equal(s.statusCode, 200); assert.ok(s.json().rows.length <= 500);
});
