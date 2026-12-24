/** The whole database inside the app: read from its file, asked in place, with what the person added or changed put back in. */
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { gunzipSync } from 'fflate';
import { createApi, type Api } from '../../core/api.ts';
import { USER_IDS, userRows, type Saved } from '../../core/companies.ts';
import type { CompanyFilter, Param, Row, WritableDb } from '../../core/types.ts';
import { base, getJson, type Writer } from './data.ts';
import { readKv, writeKv } from './store.ts';
import { setUpdates } from './update.ts';
import { deviceUpdates } from './engine.ts';
import { openDaily } from './daily.ts';

async function gunzip(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') return gunzipSync(b);
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function download(url: string, total: number, onPart: (p: number) => void) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`);
  if (!r.body?.getReader) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onPart(Math.min(0.95, n / total)); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
export async function openDevice(onPart: (p: number) => void, setWriter: (w: Writer) => void): Promise<Api> {
  const meta = await (await fetch(`${base}data/meta.json`)).json();
  const [SQL, gz] = await Promise.all([initSqlJs({ locateFile: () => wasmUrl }), download(`${base}data/geo.bin?v=${meta.version}`, meta.bytes, onPart)]);
  const d = new SQL.Database(await gunzip(gz)); onPart(1);
  let q: Promise<unknown> = Promise.resolve(); const lock = <T>(f: () => Promise<T>): Promise<T> => { const j = q.then(f); q = j.catch(() => {}); return j; };
  const db: WritableDb = {
    engine: 'sqlite',
    async all(sql: string, params: Param[] = []) {
      const s = d.prepare(sql); try { s.bind(params); const out: Row[] = [], n = s.getColumnNames(); while (s.step()) { const v = s.get(), r: Row = {}; for (let i = 0; i < n.length; i++) r[n[i]!] = v[i]; out.push(r); } return out; } finally { s.free(); }
    },
    async exec(sql) { d.run(sql); }, async close() { d.close(); },
    async insert(t, cols, rows) { const s = d.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`); try { for (const r of rows) s.run(r); } finally { s.free(); } },
    async tx(f) { d.run('BEGIN'); try { const r = await f(); d.run('COMMIT'); return r; } catch (e) { d.run('ROLLBACK'); throw e; } },
  };
  if (!(await db.all(`SELECT 1 AS x FROM pragma_table_info('jobs') WHERE name = 'focus'`)).length) await db.exec('ALTER TABLE jobs ADD COLUMN focus TEXT');
  const api = createApi(db);
  const erase = (id: number) => { for (const [t, c] of [['company_industries', 'company_id'], ['company_websites', 'company_id'], ['company_contacts', 'company_id'], ['company_facts', 'company_id'], ['company_financials', 'company_id'], ['company_branches', 'company_id'], ['company_news', 'company_id'], ['company_relationships', 'parent_id'], ['company_relationships', 'child_id'], ['companies', 'id']]) d.run(`DELETE FROM ${t} WHERE ${c} = ?`, [id]); d.run(`DELETE FROM search_names WHERE kind = 'k' AND ref = ?`, [String(id)]); };
  let mine = ((await readKv('companies')) as Saved[] | undefined) ?? [];
  const insert = (list: Saved[]) => { d.run('BEGIN'); try { for (const t of userRows(list)) { const s = d.prepare(`INSERT INTO ${t.table} (${t.cols.join(',')}) VALUES (${t.cols.map(() => '?').join(',')})`); for (const r of t.rows) s.run(r); s.free(); } d.run('COMMIT'); } catch (e) { d.run('ROLLBACK'); throw e; } };
  try { if (mine.length) insert(mine); } catch (e) { console.error('saved companies could not be read', e); }
  const writer: Writer = {
    add: (rows) => lock(async () => { let id = Math.max(USER_IDS, ...mine.map((x) => x.id)); const at = new Date().toISOString(), list = rows.map((r) => ({ id: ++id, at, row: r.row, resolved: r.resolved })); insert(list); mine = [...mine, ...list]; await writeKv('companies', mine); return list.map((x) => x.id); }),
    remove: (id) => lock(async () => { if (id <= USER_IDS) throw new Error('only your own companies'); erase(id); mine = mine.filter((x) => x.id !== id); await writeKv('companies', mine); }),
    update: (id, r) => lock(async () => { const old = mine.find((x) => x.id === id); if (!old) throw new Error('only your own companies'); const now = { ...old, row: r.row, resolved: r.resolved }; erase(id); insert([now]); mine = mine.map((x) => (x.id === id ? now : x)); await writeKv('companies', mine); }),
    load: (list) => lock(async () => { for (const x of mine) erase(x.id); insert(list); mine = list; await writeKv('companies', mine); }),
    mine: async () => mine.length,
  };
  const up = await deviceUpdates(db, lock), fresh = () => { api.refresh(); window.dispatchEvent(new Event('ge-refs')); };
  setUpdates({ ...up, change: async (l) => { await up.change(l); if (l.some((x) => x.t === 'place' || x.t === 'sector')) fresh(); }, load: async (k) => { await up.load(k); fresh(); } });
  setWriter(writer); await openDaily(db, lock);
  // descriptions are kept outside the database file and join when a page or an export asks for them
  const text = async (x: { id: number; description_en: string | null }) => { if (x.id < USER_IDS && !x.description_en) { try { x.description_en = (await getJson(`about/${x.id % 128}.json?v=${meta.version}`))[x.id] ?? null; } catch { /* stays "not available" */ } } };
  const company = api.company, full = api.companiesFull;
  return { ...api, company: async (id: number) => { const c = await company(id); if (c) await text(c); return c; }, companiesFull: async (f?: CompanyFilter) => { const r = await full(f); await Promise.all(r.rows.map(text)); return r; } };
}
