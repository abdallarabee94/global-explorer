/** The daily run, on GitHub's machines: reads the official public job boards, keeps the jobs that fit, and writes one file for the site and the Android app.
 *  node src/daily/run.ts <out folder> [folder with the last file and state] [minutes]
 *  With 0 minutes nothing is read again: the last file is sorted by today's rules and written anew.
 *  Everything personal stays out: the run knows only the kinds of work and the countries below. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { openDb } from '../server/db.ts';
import { DEFAULTS } from '../core/collect.ts';
import { createJobs, type JobSettings } from '../core/jobsync.ts';
import { applyDaily, countDaily, packDaily, retagDaily, type DailyInfo, type DailyPack, type DailyService } from '../core/daily.ts';
import type { Param, Row } from '../core/types.ts';

const [out = 'dist/daily', last = out, mins = '110'] = process.argv.slice(2), root = new URL('../..', import.meta.url).pathname, begun = Date.now(), stopAt = begun + Number(mins) * 60e3, again = Number(mins) <= 0;
export const WORDS = ['technical support', 'it support', 'help desk', 'system administrator', 'google workspace', 'dns', 'web hosting', 'cloud support', 'customer support', 'customer service', 'customer success', 'support engineer'];
const SETTINGS: JobSettings = { ...DEFAULTS.jobs, countries: [...new Set([...DEFAULTS.jobs.countries, 'JO', 'ZA', 'NG', 'ZM'])], focus: ['EG', 'SA', 'AE', 'QA', 'KW', 'BH', 'OM'], fields: [], watch: [], words: WORDS, remote: true };
/** Milliseconds between two requests to one service, and how many may be open at once. A service that asks for a slower pace gets it for the rest of the run. */
const PACE: Record<string, [gap: number, open: number]> = { greenhouse: [90, 8], smartrecruiters: [130, 6], personio: [120, 6], ashby: [160, 5], lever: [250, 4], workable: [4000, 2], himalayas: [1500, 1] };
const AGENT = 'GlobalExplorer/1.7 (open data reader; personal use)', WEEK = 7 * 864e5, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const tmp = join(process.env.RUNNER_TEMP ?? '/tmp', `daily-${process.pid}.sqlite`); writeFileSync(tmp, gunzipSync(readFileSync(join(root, 'src/web/public/data/geo.bin'))));
const db = await openDb(tmp); if (!(await db.all(`SELECT 1 AS x FROM pragma_table_info('jobs') WHERE name = 'focus'`)).length) await db.exec('ALTER TABLE jobs ADD COLUMN focus TEXT');
await db.exec('PRAGMA synchronous = OFF; PRAGMA foreign_keys = OFF');
const unzip = <T>(f: string): T | null => { try { return existsSync(join(last, f)) ? (JSON.parse(gunzipSync(readFileSync(join(last, f))).toString()) as T) : null; } catch (e) { console.log('could not read', f, String(e)); return null; } };
const prev = unzip<DailyPack>('jobs.bin'), state = unzip<[number, string, number][]>('state.bin') ?? []; if (prev) await applyDaily(db, prev);
for (const [id, at, on] of state) await db.all('UPDATE job_sources SET checked_at = ?, active = ? WHERE id = ? AND (checked_at IS NULL OR checked_at < ?)', [at, on, id, at]);
console.log(`last file: ${prev ? `${prev.at}, ${prev.jobs.length} jobs` : 'none'}; state: ${state.length} boards`);

const start = new Date().toISOString(), services: Record<string, DailyService> = {}, pace = new Map(Object.entries(PACE).map(([k, [gap]]) => [k, { gap, next: 0, hold: 0 }])), svc = (s: string) => (services[s] ??= { boards: 0, read: 0, closed: 0, failed: 0, requests: 0, error: null });
const why = new Set<string>();
async function ask(service: string, url: string, headers: Record<string, string> = {}, max = 12_000_000): Promise<{ status: number; text: string }> {
  const p = pace.get(service)!; for (let t = 0; ; t++) {
    const now = Date.now(), at = Math.max(now, p.next, p.hold); p.next = at + p.gap; if (at > now) await sleep(at - now); svc(service).requests++;
    let r: Response; try { r = await fetch(url, { headers: { 'user-agent': AGENT, ...headers }, signal: AbortSignal.timeout(45000) }); } catch (e: any) { if (t < 2) { await sleep(2000 * (t + 1)); continue; } if (!why.has(service)) { why.add(service); console.log(service, url, String(e), String(e?.cause?.code ?? e?.cause ?? '')); } throw new Error(`${service} ${e?.name === 'TimeoutError' ? 'timeout' : 'network'}`); }
    if ((r.status === 429 || r.status === 503) && t < 4) { const w = Math.min(180, Number(r.headers.get('retry-after')) || 15 * 2 ** t) * 1000; await r.body?.cancel(); if (Date.now() > p.hold) { p.gap = Math.min(p.gap * 1.6, 6000); console.log(`${service}: ${r.status}, waiting ${w / 1000} s, gap now ${Math.round(p.gap)} ms`); } p.hold = Math.max(p.hold, Date.now() + w); continue; }
    const text = await r.text().catch((e) => { console.log(service, 'answer cut', url, String(e?.name ?? e)); throw new Error(`${service} network`); }); if (text.length > max * 2) throw new Error(`${service} size`); return { status: r.status, text };
  }
}
let q: Promise<unknown> = Promise.resolve(); const lock = <T>(f: () => Promise<T>): Promise<T> => { const j = q.then(f); q = j.catch(() => {}); return j; };
const jobs = createJobs({ db, ask, now: () => new Date(), lock, allowed: () => false });

const all = await db.all(`SELECT * FROM job_sources WHERE system NOT IN ('himalayas', 'site') ORDER BY SUBSTR(COALESCE(checked_at, ''), 1, 10), sort`), by = new Map<string, Row[]>(); for (const r of all) { if (!Number(r.active) && r.checked_at && Date.parse(r.checked_at) > begun - WEEK) { svc(r.system).closed++; svc(r.system).boards++; continue; } (by.get(r.system) ?? by.set(r.system, []).get(r.system)!).push(r); }
if (again && !prev) { console.error('no last file to sort again'); process.exit(1); }
const only = Number(process.env.DAILY_LIMIT ?? 0), errors = new Map<string, number>();
if (!again) await Promise.all([...by].map(async ([sys, rows]) => {
  const list = only ? rows.slice(0, only) : rows, s = svc(sys); s.boards += rows.length; let i = 0, row = 0;
  await Promise.all(Array.from({ length: PACE[sys]![1] }, async () => { while (i < list.length && Date.now() < stopAt && row < 60) { const r = list[i++]!; try { const x = await jobs.sync({ ...r, active: 1 }, SETTINGS); const on = (await db.all('SELECT active, last_error FROM job_sources WHERE id = ?', [r.id]))[0]!; if (!Number(on.active)) { row = 0; s.closed++; } else if (x.failed) { s.failed++; row++; const k = `${sys}: ${on.last_error}`; errors.set(k, (errors.get(k) ?? 0) + 1); s.error = on.last_error; } else { row = 0; s.read++; } } catch (e: any) { row++; s.failed++; s.error = String(e?.message ?? e).slice(0, 120); const k = `${sys}: ${s.error}`; errors.set(k, (errors.get(k) ?? 0) + 1); } } }));
  console.log(`${sys}: ${JSON.stringify(s)} after ${Math.round((Date.now() - begun) / 60e3)} min`);
}));
if (!again) { const s = svc('himalayas'); s.boards = 1; try { let at: string | null = null, n = 0; do { const x = await jobs.remote(SETTINGS, at); at = x.next; n += x.done; } while (at && Date.now() < stopAt + 10 * 60e3); s.read = 1; console.log(`himalayas: ${n} adverts seen`); } catch (e: any) { s.failed = 1; s.error = String(e?.message ?? e).slice(0, 120); console.log('himalayas', s.error); } }
console.log('errors', JSON.stringify([...errors].sort((a, b) => b[1] - a[1]).slice(0, 25)));

const at = new Date().toISOString(), pack = retagDaily(await packDaily(db, at), SETTINGS.focus!), old = again && existsSync(join(last, 'info.json')) ? (JSON.parse(readFileSync(join(last, 'info.json'), 'utf8')) as DailyInfo) : null, sum = (k: 'boards' | 'read') => Object.values(services).reduce((a, s) => a + s[k], 0);
const info: DailyInfo = { v: 1, at, minutes: Math.round((Date.now() - begun) / 60e3), ...countDaily(pack, prev && !again ? start : null), boards: sum('boards'), read: sum('read'), services, ...(old && { minutes: old.minutes, boards: old.boards, read: old.read, services: old.services }) };
if (!only && prev && pack.jobs.length < prev.jobs.length * 0.4) { console.error(`only ${pack.jobs.length} jobs against ${prev.jobs.length} before: the last file stays`); process.exit(1); }
mkdirSync(out, { recursive: true }); const zip = (f: string, x: unknown) => { const z = gzipSync(JSON.stringify(x), { level: 9 }); writeFileSync(join(out, f), z); console.log(f, (z.length / 1e6).toFixed(2), 'MB'); };
zip('jobs.bin', pack); writeFileSync(join(out, 'info.json'), JSON.stringify(info)); zip('state.bin', (await db.all('SELECT id, checked_at, active FROM job_sources WHERE checked_at IS NOT NULL')).map((r) => [Number(r.id), r.checked_at, Number(r.active)] as Param[]));
console.log(JSON.stringify(info)); await db.close(); process.exit(0);
