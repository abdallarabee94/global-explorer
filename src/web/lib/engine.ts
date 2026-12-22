/** The automatic update on the device itself, with the phone fetching the pages. */
import { applyChanges, userChanges } from '../../core/apply.ts';
import { createCollector, type Http, type Reply } from '../../core/collect.ts';
import type { Change, RunWhat, WritableDb } from '../../core/types.ts';
import { restoreBoards, type BoardSave } from '../../core/jobsync.ts';
import { squeeze, type Kept } from '../../core/squeeze.ts';
import { dropKv, kvKeys, readAll, readKv, writeKv } from './store.ts';
import type { Updates } from './update.ts';

const waiting = new Map<number, { ok: (r: Reply) => void; no: (e: Error) => void }>(); let seq = 0;
const native: Http = ({ url, headers, max }) => new Promise<Reply>((ok, no) => {
  const w = window as any; w.__geHttp ??= (id: number, r: any) => { const p = waiting.get(id); waiting.delete(id); if (!p) return; if (r.error !== undefined) p.no(new Error(r.error || 'network')); else p.ok(r); };
  const id = ++seq; waiting.set(id, { ok, no }); setTimeout(() => { if (waiting.delete(id)) no(new Error('timeout')); }, 60000); w.GEAndroid.http(id, url, JSON.stringify(headers), max);
});

export async function deviceUpdates(db: WritableDb, lock: <T>(f: () => Promise<T>) => Promise<T>): Promise<Updates> {
  const bridge = (window as any).GEAndroid, can = typeof bridge?.http === 'function'; let n = 0, kept: Kept[] = [];
  const parts = (await kvKeys('changes:')).sort(); kept = ((await readKv('changes')) as Kept[] | undefined) ?? []; for (const k of parts) kept.push((await readKv(k)) as Kept);
  if (parts.length) { kept = squeeze(kept); await writeKv('changes', kept); await dropKv(parts); }
  for (const k of kept) try { await applyChanges(db, k.c, k.at); } catch (e) { console.error('a saved change could not be read', e); }
  const saved = async (c: Change[], at: string) => { kept.push({ at, c }); await writeKv(`changes:${String(Date.now()).padStart(15, '0')}-${String(n++).padStart(6, '0')}`, { at, c }); };
  try { const b = (await readAll('jobs:')) as BoardSave[]; if (b.length) await restoreBoards(db, b); } catch (e) { console.error('saved jobs could not be read', e); await dropKv(await kvKeys('jobs:')); }
  const state = (await readKv('updates')) as { tasks: any[]; settings: any[]; usage: any[] } | undefined;
  if (state) await db.tx(async () => { for (const [t, rows] of [['collect_tasks', state.tasks], ['collect_settings', state.settings], ['collect_usage', state.usage]] as const) if (rows?.length) await db.insert(t, Object.keys(rows[0]), rows.map((r: any) => Object.keys(rows[0]).map((k) => r[k]))); });
  const step = async () => { await writeKv('updates', { tasks: await db.all('SELECT * FROM collect_tasks'), settings: await db.all('SELECT * FROM collect_settings'), usage: await db.all(`SELECT * FROM collect_usage ORDER BY day DESC LIMIT 60`) }); };
  const c = createCollector({ db, http: native, saved, lock, step, keepBoard: (id, s) => writeKv(`jobs:${id}`, s) }), light = async () => { bridge?.keepOn?.(true); void c.finished().then(() => bridge?.keepOn?.(false)); };
  const act = async (a: 'start' | 'pause' | 'stop' | 'retry', what?: RunWhat) => { if (!can && a !== 'stop') throw new Error('web'); if (a === 'pause') { c.pause(); bridge?.keepOn?.(false); } else if (a === 'stop') await c.stop(); else { await (a === 'start' ? c.start(what) : c.retry()); await light(); } await step(); };
  if (can) setTimeout(() => { c.tick().then((on) => { if (on) void light(); }, (e) => console.error(e)); }, 15000);
  return { can, status: () => c.status(), act, jobsNow: async (p) => { if (!can) throw new Error('web'); return c.jobsNow(p); }, settings: async (p) => { await c.settings(p); await step(); }, change: async (l) => { const ok = userChanges(l); if (!ok) throw new Error('not allowed'); await c.write(ok); }, saved: async () => squeeze(kept),
    load: async (k) => { const ok = k.filter((x) => x && typeof x.at === 'string' && Array.isArray(x.c)).map((x) => ({ at: x.at, c: x.c.filter((y) => y && Number.isSafeInteger(y.id) && typeof y.t === 'string') })); await dropKv(await kvKeys('changes:')); kept = ok; await writeKv('changes', kept); for (const x of ok) await lock(() => applyChanges(db, x.c, x.at)); } };
}
