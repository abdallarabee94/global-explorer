/** The file of the daily run: what it holds, how the run writes it, and how the app puts it in its database. It carries adverts only, never anything of the person's. */
import type { Param, WritableDb } from './types.ts';
import { JOB_COLS, SOURCE_COLS } from './jobsync.ts';
import { FOCUS_KEYS, focusAgain } from './focus.ts';
import { egyptAgain, levelFor } from './jobtext.ts';

export interface DailyField { jobs: number; egypt: number; fresh: number | null }
export interface DailyService { boards: number; read: number; closed: number; failed: number; requests: number; error: string | null }
/** The small file: it says whether there is a new big one, and how the run went. */
export interface DailyInfo { v: 1; at: string; minutes: number; jobs: number; mine: number; egypt: number; fresh: number | null; fresh_egypt: number | null; boards: number; read: number; fields: Record<string, DailyField>; services: Record<string, DailyService> }
export interface DailyPack { v: 1; at: string; cols: string[]; sources: Param[][]; jobs: Param[][]; places: Param[][] }

const PLACE = ['job_id', 'country_id', 'region_id', 'city_id'], S_ID = 0, S_AT = SOURCE_COLS.indexOf('checked_at'), J_SRC = JOB_COLS.indexOf('job_source_id');
/** The rows of the run. A person named in an advert stays on the employer's page and is not copied here. */
export async function packDaily(db: WritableDb, at: string): Promise<DailyPack> {
  const pick = (c: readonly string[]) => (r: Record<string, any>) => c.map((x) => (r[x] ?? null) as Param), ev = JOB_COLS.indexOf('evidence');
  const jobs = (await db.all(`SELECT * FROM jobs WHERE (expires_on IS NULL OR expires_on >= ?) AND verified_at >= ? ORDER BY job_source_id, id`, [at.slice(0, 10), new Date(Date.parse(at) - 14 * 864e5).toISOString()])).map(pick(JOB_COLS));
  for (const r of jobs) if (r[ev]) { const { contact: _c, ...e } = JSON.parse(String(r[ev])); r[ev] = Object.keys(e).length ? JSON.stringify(e) : null; }
  // an advert that an open feed copied from the employer's own board is listed once, with the board's own link
  const who = JOB_COLS.indexOf('company_name'), ti = JOB_COLS.indexOf('title'), feeds = new Set((await db.all(`SELECT id FROM job_sources WHERE system = 'himalayas'`)).map((r) => Number(r.id))), key = (r: Param[]) => `${r[who]}|${r[ti]}`.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, ' '), own = new Set(jobs.filter((r) => !feeds.has(Number(r[J_SRC]))).map(key));
  const lo = JOB_COLS.indexOf('location_text'), fi = JOB_COLS.indexOf('first_seen_at'), po = JOB_COLS.indexOf('posted_on'), one = new Map<string, Param[]>(), same = (r: Param[]) => key(r) + '|' + String(r[lo] ?? '').toLowerCase();
  // the same title of one employer in one place is listed once, though some put it up many times: the one known longest, so that it doesn't look new again
  for (const r of jobs) { const o = one.get(same(r)), v = (x: Param[]) => `${x[fi]}|${10000000 - Number(String(x[po] ?? '').replace(/-/g, '') || 0)}`; if (!o || v(r) < v(o)) one.set(same(r), r); }
  const keep = jobs.filter((r) => one.get(same(r)) === r && (!feeds.has(Number(r[J_SRC])) || !own.has(key(r)))), ids = new Set(keep.map((r) => Number(r[0]))), src = new Set(keep.map((r) => Number(r[J_SRC])));
  return { v: 1, at, cols: [...JOB_COLS], sources: (await db.all('SELECT * FROM job_sources WHERE kept_jobs > 0 ORDER BY sort, id')).filter((r) => src.has(Number(r.id))).map(pick(SOURCE_COLS)), jobs: keep, places: (await db.all('SELECT * FROM job_places ORDER BY job_id')).filter((r) => ids.has(Number(r.job_id))).map(pick(PLACE)) };
}
/** Sorts the rows again by today's rules, so a corrected rule also reaches adverts that were read before it. Jobs outside the six kinds stay only when they are in one of the near countries or open to Egypt. */
export function retagDaily(p: DailyPack, near: string[]): DailyPack {
  const ti = p.cols.indexOf('title'), ev = p.cols.indexOf('evidence'), fo = p.cols.indexOf('focus'), le = p.cols.indexOf('level'), eg = p.cols.indexOf('egypt_ok'), es = p.cols.indexOf('egypt_evidence'), lo = p.cols.indexOf('location_text'), id = p.cols.indexOf('id'), at = new Map<number, string[]>(); for (const x of p.places) (at.get(Number(x[0])) ?? at.set(Number(x[0]), []).get(Number(x[0]))!).push(String(x[1]));
  const jobs = p.jobs.map((r) => { const e = r[ev] ? JSON.parse(String(r[ev])) : {}, f = focusAgain(String(r[ti] ?? ''), e.focus), n = [...r]; delete e.focus; if (Object.keys(f.said).length) e.focus = f.said; n[ev] = Object.keys(e).length ? JSON.stringify(e) : null; n[le] = levelFor(r[le] as string | null, String(r[ti] ?? '')); n[fo] = f.tags.length ? `,${f.tags.join(',')},` : null; const x = r[eg] === null || (at.get(Number(r[id])) ?? []).includes('EG') ? undefined : egyptAgain(Number(r[eg]), r[es] as string | null, r[lo] as string | null, at.has(Number(r[id]))); if (x !== undefined) { n[eg] = x?.ok ?? null; n[es] = x?.said ?? null; } return n; })
    .filter((r) => r[fo] || Number(r[eg]) === 1 || (at.get(Number(r[id])) ?? []).some((c) => near.includes(c)));
  const ids = new Set(jobs.map((r) => Number(r[id]))); return { ...p, jobs, places: p.places.filter((x) => ids.has(Number(x[0]))) };
}
/** Puts the file in place of what the last one brought. A board this device read later than the run keeps its own rows. */
export async function applyDaily(db: WritableDb, p: DailyPack, before: number[] = []): Promise<number[]> {
  if (p?.v !== 1 || !Array.isArray(p.jobs) || !Array.isArray(p.sources)) throw new Error('daily file');
  const at = JOB_COLS.map((c) => p.cols.indexOf(c)), took: number[] = [], here = new Map((await db.all('SELECT id, checked_at FROM job_sources')).map((r) => [Number(r.id), r.checked_at as string | null])), old = new Set(before), take = new Set<number>();
  await db.tx(async () => {
    const drop = async (id: number) => { await db.all('DELETE FROM job_places WHERE job_id IN (SELECT id FROM jobs WHERE job_source_id = ?)', [id]); await db.all('DELETE FROM jobs WHERE job_source_id = ?', [id]); };
    for (const s of p.sources) { const id = Number(s[S_ID]), mine = here.get(id); if (mine && !old.has(id) && mine > String(s[S_AT] ?? '')) continue; if (mine || old.has(id)) await drop(id); await db.all('DELETE FROM job_sources WHERE id = ?', [id]); take.add(id); took.push(id); }
    for (const id of before) if (!take.has(id)) { await drop(id); await db.all('UPDATE job_sources SET kept_jobs = 0 WHERE id = ?', [id]); }
    if (took.length) await db.insert('job_sources', [...SOURCE_COLS], p.sources.filter((s) => take.has(Number(s[S_ID]))));
    const jobs = p.jobs.map((r) => at.map((i) => (i < 0 ? null : r[i] ?? null))).filter((r) => take.has(Number(r[J_SRC]))), ids = new Set(jobs.map((r) => Number(r[0])));
    if (jobs.length) await db.insert('jobs', [...JOB_COLS], jobs); const places = p.places.filter((r) => ids.has(Number(r[0]))); if (places.length) await db.insert('job_places', PLACE, places);
  });
  return took;
}
export function countDaily(p: DailyPack, since: string | null): Pick<DailyInfo, 'jobs' | 'mine' | 'egypt' | 'fresh' | 'fresh_egypt' | 'fields'> {
  const fo = JOB_COLS.indexOf('focus'), eg = JOB_COLS.indexOf('egypt_ok'), fi = JOB_COLS.indexOf('first_seen_at'), mine = p.jobs.filter((r) => r[fo]), ok = (r: Param[]) => Number(r[eg]) === 1 && r[eg] !== null, neu = (r: Param[]) => since !== null && String(r[fi]) >= since, n = (l: Param[][]) => (since === null ? null : l.filter(neu).length);
  return { jobs: p.jobs.length, mine: mine.length, egypt: mine.filter(ok).length, fresh: n(mine), fresh_egypt: n(mine.filter(ok)), fields: Object.fromEntries(FOCUS_KEYS.map((k) => { const l = mine.filter((r) => String(r[fo]).includes(`,${k},`)); return [k, { jobs: l.length, egypt: l.filter(ok).length, fresh: n(l) }]; })) };
}
