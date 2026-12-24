/** Turns what a job board answers into rows: where the job is, who it accepts, what it asks for. Runs in the server and inside the Android app. */
import type { CollectSettings, Db, Param, Row, WritableDb } from './types.ts';
import { Gone, SYSTEMS, boardOf, pageJobs, readBoard, readHimalayas, type Ask, type Board, type RawJob, type Spot } from './boards.ts';
import { focusOf, focusTitle } from './focus.ts';
import { coreName, norm } from './norm.ts';
import { degreesOf, egyptOf, employmentOf, fieldOf, languagesOf, levelOf, offerOf, payOf, skillsOf, workplaceOf, yearly, yearsOf, growthOf, shiftOf, contactOf, perksOf } from './jobtext.ts';

export const JOB_COLS = ['id', 'job_source_id', 'external_id', 'company_id', 'title', 'country_id', 'region_id', 'city_id', 'location_text', 'workplace', 'employment', 'level', 'years_min', 'language', 'skills', 'qualifications', 'salary_min', 'salary_max', 'salary_currency', 'salary_period', 'egypt_ok', 'egypt_evidence', 'visa', 'relocation', 'apply_url', 'posted_on', 'expires_on', 'first_seen_at', 'verified_at', 'company_name', 'department', 'field', 'norm', 'pay_year', 'evidence', 'has_text', 'focus'] as const;
export const SOURCE_COLS = ['id', 'company_id', 'system', 'board', 'active', 'last_ok_at', 'last_error', 'region', 'name', 'website', 'match_method', 'sort', 'checked_at', 'open_jobs', 'kept_jobs'] as const;
/** What one reading of a board leaves on a phone: the board, its jobs and their places. */
export interface BoardSave { source: Param[]; jobs: Param[][]; places: Param[][]; counts: Param[][] }
const hash = (s: string, seed: number) => { let h = seed; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** The same number on every device for the same board or advert. */
export const jobKey = (s: string) => hash(s, 0x811c9dc5) * 65536 + (hash(s, 0x1000193) & 0xffff) + 1;
export const sourceKey = (b: Pick<Board, 'system' | 'board' | 'region'>) => jobKey(`${b.system}|${b.region ?? ''}|${b.board}`);
/** A board name can exist on a system's two sites, so the site is part of what the table keeps. */
export const boardText = (b: Pick<Board, 'board' | 'region'>) => (b.region ? `${b.board}~${b.region}` : b.board);
export const HIMALAYAS = sourceKey({ system: 'himalayas', board: 'remote', region: null });

const US = new Map('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ').map((s) => [s, 'US'] as const)), OTHER = new Map([...'ON BC QC AB MB SK NS NB NL PE'.split(' ').map((s) => [s, 'CA'] as const), ...'NSW VIC QLD TAS ACT'.split(' ').map((s) => [s, 'AU'] as const)]);
const EXTRA: Record<string, string> = { usa: 'US', us: 'US', 'u s': 'US', 'u s a': 'US', america: 'US', 'united states of america': 'US', uk: 'GB', 'u k': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'great britain': 'GB', uae: 'AE', 'u a e': 'AE', emirates: 'AE', ksa: 'SA', 'kingdom of saudi arabia': 'SA', holland: 'NL', deutschland: 'DE', nyc: 'US', 'bay area': 'US', 'san francisco bay area': 'US', korea: 'KR', 'republic of ireland': 'IE', 'czech republic': 'CZ', turkey: 'TR', 'kuwait city': 'KW', '6th october': 'EG', '6th of october': 'EG', 'new cairo': 'EG', 'smart village': 'EG', heliopolis: 'EG', maadi: 'EG', 'sheikh zayed': 'EG', neom: 'SA', 'king abdullah economic city': 'SA', kaec: 'SA' };
const NOISE = /\b(fully|100%|remote(ly)?|hybrid|on-?site|in-?office|in-?person|work from home|wfh|home ?based|based|only|office|hq|headquarters?|area|metro(politan)?|greater|region|county|governorate|multiple locations|various|location|flexible|any ?where|world ?wide|global(ly)?|within|in|the|or|and)\b|\(\+\d+ more\)|\d+\s*days?.*/gi, AREA = /\b(emea|mena|middle east|africa|europe|eu|latam|apac|americas|north america|asia|anz|dach|nordics|world ?wide|global|anywhere)\b/i;
export interface Where { cc: string; region: string | null; city: number | null }
export function placeReader(db: Db) {
  let namesP: Promise<Map<string, string>> | null = null; const seen = new Map<string, Row[]>(), done = new Map<string, Where | null>();
  const names = () => (namesP ??= db.all(`SELECT norm, ref FROM search_names WHERE kind = 'c' AND whole = 1`).then(async (a) => { const m = new Map(a.map((r) => [r.norm as string, r.ref as string])); for (const [k, v] of Object.entries(EXTRA)) m.set(k, v); for (const r of await db.all('SELECT id, iso3 FROM countries')) m.set(String(r.iso3).toLowerCase(), r.id); return m; }));
  const hits = async (n: string, kind: 'r' | 't') => { const k = kind + n; let r = seen.get(k); if (!r) { r = kind === 'r' ? await db.all(`SELECT r.id, r.country_id FROM search_names s JOIN regions r ON r.id = s.ref WHERE s.norm = ? AND s.kind = 'r' AND s.whole = 1`, [n]) : await db.all(`SELECT t.id, t.country_id, t.region_id, COALESCE(t.population, 0) AS pop FROM search_names s JOIN cities t ON t.id = CAST(s.ref AS INTEGER) WHERE s.norm = ? AND s.kind = 't' AND s.whole = 1 ORDER BY COALESCE(t.population, 0) DESC LIMIT 12`, [n]); if (seen.size > 60000) seen.clear(); seen.set(k, r); } return r; };
  async function one(s: Spot): Promise<Where | null> {
    const key = (s.cc ?? '') + '|' + s.text; if (done.has(key)) return done.get(key)!; const cs = await names(), raw = s.text.replace(/^([A-Z]{2,3})-(?=[A-Z])/, '$1, ').replace(/^([A-Z]{2,3}, [A-Z]{2})-(?=[A-Z])/, '$1, ').replace(/(?<=[a-z] )(A[KLRZ]|C[AOT]|D[CE]|FL|GA|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/, ', $1').replace(/-?\b\d[\d.-]*\b(?!th)/g, ' ').replace(NOISE, ' ').split(/\s*[,()/|–—:>]\s*|\s+-\s+|(?<=\s)-(?=\S)|(?<=\S)-(?=\s)/).map((x) => x.trim().replace(/^[-.\s]+|[-.\s]+$/g, '')).filter(Boolean);
    let cc = s.cc && (await db.all('SELECT 1 AS x FROM countries WHERE id = ?', [s.cc])).length ? s.cc : null; const rest: string[] = []; let state: string | null = null;
    for (const [i, x] of raw.entries()) { const n = norm(x), up = /^[A-Z]{2,3}$/.test(x) ? x : null; const c = cs.get(n);
      if (up && !EXTRA[n]) { const st = US.get(up) ?? OTHER.get(up), iso = up.length === 2 && [...cs.values()].includes(up) ? up : c ?? null; if (st && iso && st !== iso && i > 0 && raw[i - 1]) { const t = await hits(norm(raw[i - 1]!), 't'), a = t.find((y) => y.country_id === st), b = t.find((y) => y.country_id === iso); cc ??= b && (!a || Number(b.pop) > Number(a.pop)) ? iso : st; if (cc === st) state = up; continue; } if (st && iso && st !== iso) continue; if (st) { cc ??= st; state = up; continue; } if (iso) { if (!cc && i > 0 && raw[i - 1]) { const t = await hits(norm(raw[i - 1]!), 't'); if (t.length && !t.some((y) => y.country_id === iso) && Number(t[0]!.pop) >= 100000) { cc = t[0]!.country_id; continue; } } cc ??= iso; continue; } }
      if (c) { if (n === 'georgia' && i > 0 && !(await hits(norm(raw[i - 1]!), 't')).some((y) => y.country_id === 'GE')) { cc ??= 'US'; rest.push(x); continue; } if (raw.length === 1 || i > 0 || c !== 'LU') cc ??= c; if (!/^(luxembourg|singapore|monaco|kuwait|djibouti|panama|mexico|guatemala)$/.test(n) && !(n in EXTRA && ['EG', 'SA'].includes(c))) continue; } rest.push(x); }
    let region: string | null = null, city: number | null = null;
    if (!cc) for (const x of rest.slice(1).concat(rest.length === 1 ? rest : [])) { if (rest.length === 1 && Number((await hits(norm(x), 't'))[0]?.pop ?? 0) >= 100000) continue; const r = (await hits(norm(x), 'r')).filter((y) => y.country_id); if (new Set(r.map((y) => y.country_id)).size === 1) { cc = r[0]!.country_id; break; } }
    if (!cc) for (const x of rest) { const t = await hits(norm(x), 't'); const a = t[0], b = t.find((y) => y.country_id !== a?.country_id); if (a && Number(a.pop) >= 100000 && (!b || Number(a.pop) >= 1.9 * Number(b.pop))) { cc = a.country_id; break; } }
    if (cc) { for (const x of rest) { const h = (await hits(norm(x), 't')).filter((y) => y.country_id === cc), t = (state && h.find((y) => y.region_id === `${cc}.${state}`)) || h[0]; if (t) { city = Number(t.id); region = t.region_id; break; } } if (!region) for (const x of rest) { const r = (await hits(norm(x), 'r')).find((y) => y.country_id === cc); if (r) { region = r.id; break; } } if (!region && state && cc === 'US') { const r = await db.all(`SELECT id FROM regions WHERE country_id = 'US' AND iso = ?`, ['US-' + state]); region = r[0]?.id ?? null; } }
    const w = cc ? { cc, region, city } : null; if (done.size > 60000) done.clear(); done.set(key, w); return w;
  }
  return async (spots: Spot[]): Promise<Where[]> => { const out: Where[] = []; for (const s of spots.slice(0, 40)) { const w = await one(s); if (w && !out.some((o) => o.cc === w.cc && o.city === w.city && o.region === w.region)) out.push(w); } return out; };
}

export interface JobEnv { db: WritableDb; ask: Ask; now: () => Date; lock: <T>(f: () => Promise<T>) => Promise<T>; keep?: (id: number, s: BoardSave) => Promise<void>; allowed: (robots: string, path: string) => boolean }
export type JobSettings = CollectSettings['jobs'];
/** Some employers post one advert for every town; this many of the same title in one country are kept. */
const DAY = 864e5, FEED_DAYS = 10, SAME = 10;
export function createJobs(env: JobEnv) {
  const { db } = env, places = placeReader(db), iso = () => env.now().toISOString();
  const companyByName = async (name: string | null): Promise<number | null> => { const n = coreName(name ?? ''); if (n.length < 4) return null; const r = await db.all(`SELECT DISTINCT ref FROM search_names WHERE norm = ? AND kind = 'k' AND whole = 1 LIMIT 2`, [norm(name!)]); return r.length === 1 && n.split(' ').length > 1 ? Number(r[0]!.ref) : null; };
  const rest = new Map<string, number>(), resting = () => [...rest].filter(([, t]) => t > env.now().getTime()).map(([k]) => k);

  /** One advert as a row, with the words behind each reading. */
  async function rowOf(b: Board & { company_id: number | null }, j: RawJob, w: Where[], first: string, at: string): Promise<Param[]> {
    const text = j.text ?? '', place = j.spots.map((s) => s.text).filter(Boolean).join('؛ ').slice(0, 300), work = j.workplace ?? workplaceOf(null, null, `${place} ${j.title}`), ev: Record<string, unknown> = {}, years = j.years ? { min: j.years, said: null } : yearsOf(text), visa = offerOf(text, 'visa'), move = offerOf(text, 'relocation');
    let ok: number | null = null, said: string | null = null; if (w.some((x) => x.cc === 'EG')) { ok = 1; said = place; } else if (j.accepts || j.worldwide) { const eg = (j.accepts ?? []).some((x) => /^egypt$/i.test(x)); if (eg || j.worldwide) { ok = 1; said = eg ? 'Himalayas: Egypt' : 'Himalayas: Worldwide'; if (b.system !== 'himalayas') said = (j.accepts ?? []).join(', '); } else { ok = 0; said = (j.accepts ?? []).slice(0, 12).join(', '); } } else if (work === 'remote') { const e = egyptOf(place, text, w.length > 0 && !AREA.test(place)); if (e) { ok = e.ok; said = e.said; } }
    if (years?.said) ev.years = years.said; if (visa) ev.visa = visa.said; if (move) ev.relocation = move.said; const cc = w[0]?.cc ?? null, pay = j.pay ?? payOf(text, cc === 'US' || (!cc && b.system !== 'personio') ? 'USD' : cc === 'CA' ? 'CAD' : cc === 'AU' ? 'AUD' : null); if (pay?.said) ev.pay = pay.said; const grow = growthOf(text), shift = shiftOf(text); if (grow) ev.growth = grow; if (shift) ev.shifts = shift; const who = contactOf(text), perks = perksOf(text); if (who) ev.contact = who; if (perks.length) ev.perks = perks;
    const mine = focusOf(j.title, text); if (Object.keys(mine.said).length) ev.focus = mine.said;
    const name = (b.system === 'himalayas' || !b.name ? j.company ?? b.name : b.name) ?? null, langs = j.langs ?? languagesOf(j.title, text), skills = skillsOf(j.title, text), q = degreesOf(text), field = fieldOf(j.title), top = pay ? pay.max ?? pay.min : null;
    return [jobKey(`${b.id}|${j.ext}`), b.id, j.ext.slice(0, 300), b.company_id, j.title.slice(0, 250), cc, w[0]?.region ?? null, w[0]?.city ?? null, place || null, work, j.employment ?? employmentOf(j.title), j.level ?? levelOf(j.title), years?.min ?? null, langs.length ? ',' + langs.join(',') + ',' : null, skills.length ? skills.join('|') : null, q.length ? ',' + q.join(',') + ',' : null, pay?.min ?? null, pay?.max ?? null, pay?.currency ?? null, pay?.period ?? null, ok, said, visa ? Number(visa.yes) : null, move ? Number(move.yes) : null, j.url, j.posted, j.expires, first, at, name, j.department?.slice(0, 120) ?? null, field, norm([j.title, name, j.department].filter(Boolean).join(' ')).slice(0, 400), top && pay ? Math.round(yearly(top, pay.period)) : null, Object.keys(ev).length ? JSON.stringify(ev) : null, text ? 1 : 0, mine.tags.length ? ',' + mine.tags.join(',') + ',' : null];
  }
  const EG = JOB_COLS.indexOf('egypt_ok'), FI = JOB_COLS.indexOf('field'), EX = JOB_COLS.indexOf('expires_on'), WP = JOB_COLS.indexOf('workplace'), VI = JOB_COLS.indexOf('visa'), FO = JOB_COLS.indexOf('focus'), CN = JOB_COLS.indexOf('company_name');
  const board = (r: Row): Board & { company_id: number | null } => ({ id: Number(r.id), system: r.system, board: String(r.board).replace(/~\w+$/, ''), region: r.region ?? null, name: r.name ?? null, company_id: r.company_id == null ? null : Number(r.company_id) });

  async function store(b: ReturnType<typeof board>, rows: Param[][], where: Param[][], total: number, error: string | null, active: boolean, feed = false) {
    const at = iso(), today = at.slice(0, 10); return env.lock(async () => {
      const old = await db.all('SELECT id FROM jobs WHERE job_source_id = ?', [b.id]), had = new Set(old.map((r) => Number(r.id))), now = new Set(rows.map((r) => Number(r[0]))), added = [...now].filter((x) => !had.has(x)).length, gone = feed ? 0 : [...had].filter((x) => !now.has(x)).length;
      await db.tx(async () => {
        if (!error) { const drop = feed ? [...now] : [...had]; for (let i = 0; i < drop.length; i += 400) { const p = drop.slice(i, i + 400), m = p.map(() => '?').join(','); await db.all(`DELETE FROM job_places WHERE job_id IN (${m})`, p); await db.all(`DELETE FROM jobs WHERE id IN (${m})`, p); }
          if (feed) { const stale = [b.id, today, new Date(env.now().getTime() - FEED_DAYS * DAY).toISOString()]; await db.all(`DELETE FROM job_places WHERE job_id IN (SELECT id FROM jobs WHERE job_source_id = ? AND (expires_on < ? OR verified_at < ?))`, stale); await db.all('DELETE FROM jobs WHERE job_source_id = ? AND (expires_on < ? OR verified_at < ?)', stale); }
          if (rows.length) await db.insert('jobs', [...JOB_COLS], rows); if (where.length) await db.insert('job_places', ['job_id', 'country_id', 'region_id', 'city_id'], where);
          if (!feed) { await db.all('DELETE FROM job_counts WHERE job_source_id = ? AND (day = ? OR day < ?)', [b.id, today, new Date(env.now().getTime() - 100 * DAY).toISOString().slice(0, 10)]); await db.insert('job_counts', ['job_source_id', 'day', 'open_jobs', 'added', 'closed'], [[b.id, today, total, added, gone]]); } }
        const kept = Number((await db.all('SELECT COUNT(*) AS n FROM jobs WHERE job_source_id = ?', [b.id]))[0]!.n); await db.all(`UPDATE job_sources SET checked_at = ?, last_error = ?, active = ?, name = COALESCE(name, ?), kept_jobs = ?${error ? '' : ', last_ok_at = ?, open_jobs = ?'} WHERE id = ?`, [at, error, active ? 1 : 0, b.name, kept, ...(error ? [] : [at, total]), b.id]);
      });
      if (env.keep) await env.keep(b.id, await saveOf(b.id)); return { added, closed: gone, kept: now.size };
    });
  }
  async function saveOf(id: number): Promise<BoardSave> { const pick = (r: Row, c: readonly string[]) => c.map((x) => r[x] ?? null) as Param[]; return { source: pick((await db.all('SELECT * FROM job_sources WHERE id = ?', [id]))[0]!, SOURCE_COLS), jobs: (await db.all('SELECT * FROM jobs WHERE job_source_id = ?', [id])).map((r) => pick(r, JOB_COLS)), places: (await db.all('SELECT * FROM job_places WHERE job_id IN (SELECT id FROM jobs WHERE job_source_id = ?)', [id])).map((r) => pick(r, ['job_id', 'country_id', 'region_id', 'city_id'])), counts: (await db.all('SELECT * FROM job_counts WHERE job_source_id = ? ORDER BY day', [id])).map((r) => pick(r, ['job_source_id', 'day', 'open_jobs', 'added', 'closed'])) }; }

  async function convert(b: ReturnType<typeof board>, jobs: RawJob[], s: JobSettings, all: boolean, know?: Map<string, Where[]>) {
    const at = iso(), first = new Map((await db.all('SELECT id, first_seen_at FROM jobs WHERE job_source_id = ?', [b.id])).map((r) => [Number(r.id), r.first_seen_at as string])), rows: Param[][] = [], where: Param[][] = [], seen = new Set<number>(), same = new Map<string, number>();
    for (const j of jobs) { if (!j.title || !/^https?:\/\//.test(j.url)) continue; const w = know?.get(j.ext) ?? (await places(j.spots)), id = jobKey(`${b.id}|${j.ext}`); if (seen.has(id)) continue; const co = b.system === 'himalayas' ? await companyByName(j.company ?? null) : b.company_id, r = await rowOf({ ...b, company_id: co }, j, w, first.get(id) ?? at, at); if ((r[EX] as string | null) && (r[EX] as string) < at.slice(0, 10)) continue;
      if (!all && !fits(s, w, r[EG] as number | null, r[FI] as string, r[WP] === 'remote', r[VI] === 1, r[FO] != null)) continue; if (!all) { const k = `${co ?? r[CN]}|${j.title}|${w[0]?.cc ?? ''}`, c = same.get(k) ?? 0; if (c >= SAME) continue; same.set(k, c + 1); } seen.add(id); rows.push(r); for (const x of w) where.push([id, x.cc, x.region, x.city]); }
    return { rows, where };
  }
  /** Which jobs are worth keeping on this device: those in the chosen countries, remote ones that do not shut Egypt out, and any that say they sponsor a visa. */
  const fits = (s: JobSettings, w: Where[], eg: number | null, field: string, remote: boolean, visa: boolean, mine: boolean) => (s.focus && !mine ? eg === 1 || w.some((x) => s.focus!.includes(x.cc)) : (!s.fields.length || s.fields.includes(field)) && (w.some((x) => s.countries.includes(x.cc)) || (s.remote && remote && eg !== 0) || eg === 1 || visa));

  async function sync(r: Row, s: JobSettings): Promise<{ added: number; closed: number; kept: number; failed: number }> {
    const b = board(r), all = b.company_id != null && s.watch.includes(b.company_id);
    try {
      const know = new Map<string, Where[]>(); let jobs: RawJob[];
      if (b.system === 'site') jobs = await sitePage(r); else {
        // the first answer already tells place and title, so the full text is asked only for jobs that will be kept
        const early = async (j: RawJob) => { const w = await places(j.spots); know.set(j.ext, w); return all || fits(s, w, w.some((x) => x.cc === 'EG') || (s.focus && j.workplace === 'remote' && !w.length) ? 1 : null, fieldOf(j.title), j.workplace === 'remote' && (!w.length || AREA.test(j.spots.map((x) => x.text).join(' '))), false, focusTitle(j.title).length > 0); };
        const wanted = new Set<string>(); jobs = await readTwice(b, early, wanted); }
      const { rows, where } = await convert(b, jobs, s, all, know); return { ...(await store(b, rows, where, jobs.length, null, true)), failed: 0 };
    } catch (e: any) { if (e?.stop) throw e; const msg = String(e?.message ?? e).slice(0, 200); if (e instanceof Gone) await store(b, [], [], 0, null, false); else if (/ (429|503)$/.test(msg)) { rest.set(b.system, env.now().getTime() + 15 * 60e3); throw e; } else if (b.system === 'site' || msg === 'unknown system' || Object.keys(SYSTEMS).some((x) => msg.startsWith(x + ' '))) await store(b, [], [], 0, msg, true); else throw e; return { added: 0, closed: 0, kept: 0, failed: 1 }; }
  }
  /** `need` has to answer at once, while places are looked up in the database, so the list is read first and judged, then read again with the texts from the answer already in hand. */
  async function readTwice(b: Board, early: (j: RawJob) => Promise<boolean>, want: Set<string>): Promise<RawJob[]> {
    const memo = new Map<string, { status: number; text: string }>(), ask: Ask = async (sv, url, h, max) => { const m = memo.get(url); if (m) return m; const r = await env.ask(sv, url, h, max); memo.set(url, r); return r; };
    if (!['greenhouse', 'smartrecruiters'].includes(b.system)) { const jobs = await readBoard(b, ask, () => false); return jobs; }
    const list = await readBoard(b, ask, () => false); for (const j of list) if (await early(j)) want.add(j.ext); return want.size ? readBoard(b, ask, (j) => want.has(j.ext)) : list;
  }
  async function sitePage(r: Row): Promise<RawJob[]> { const url = r.website as string, u = new URL(url), rb = await env.ask('sites', new URL('/robots.txt', u).href, {}, 200_000).catch(() => null); if (rb && rb.status === 200 && !env.allowed(rb.text, u.pathname)) throw new Error('robots'); const p = await env.ask('sites', url, { accept: 'text/html' }, 4_000_000); if (p.status === 404 || p.status === 410) throw new Gone('404'); if (p.status !== 200) throw new Error(`site ${p.status}`); return pageJobs(p.text, url); }

  /** Ties a board to a company when the company's own careers page leads to it. */
  async function addBoard(company: number, url: string): Promise<number | null> { const f = boardOf(url); if (!f) return null; const id = sourceKey(f), old = (await db.all('SELECT * FROM job_sources WHERE id = ?', [id]))[0]; if (old && old.company_id != null) return id; await env.lock(async () => { if (old) await db.all(`UPDATE job_sources SET company_id = ?, match_method = 'page' WHERE id = ?`, [company, id]); else { const n = (await db.all('SELECT name_en, name_ar FROM companies WHERE id = ?', [company]))[0]; await db.insert('job_sources', ['id', 'company_id', 'system', 'board', 'region', 'name', 'match_method', 'active', 'sort'], [[id, company, f.system, boardText(f), f.region, n?.name_en ?? n?.name_ar ?? null, 'page', 1, 50000]]); } }); if (env.keep) await env.keep(id, await saveOf(id)); return id; }
  /** A followed company with no known board: its careers page is read for a link to one, or for adverts on the page itself. */
  async function findBoard(company: number): Promise<number | null> {
    const w = await db.all(`SELECT kind, url FROM company_websites WHERE company_id = ? ORDER BY CASE WHEN kind = 'careers' THEN 0 ELSE 1 END`, [company]), at = w.find((x) => x.kind === 'careers')?.url as string | undefined; if (!at) return null; const direct = await addBoard(company, at); if (direct) return direct;
    const id = sourceKey({ system: 'site', board: String(company), region: null }); let html = ''; try { const u = new URL(at), rb = await env.ask('sites', new URL('/robots.txt', u).href, {}, 200_000).catch(() => null); if (!rb || rb.status !== 200 || env.allowed(rb.text, u.pathname)) { const p = await env.ask('sites', at, { accept: 'text/html' }, 4_000_000); if (p.status === 200) html = p.text; } } catch (e: any) { if (e?.stop) throw e; }
    for (const m of html.matchAll(/(?:href|src)\s*=\s*["']([^"']+)["']/gi)) { let u: string; try { u = new URL(m[1]!.replace(/&amp;/g, '&'), at).href; } catch { continue; } const f = boardOf(u); if (f) return addBoard(company, u); }
    if (!(await db.all('SELECT 1 AS x FROM job_sources WHERE id = ?', [id])).length) { const n = (await db.all('SELECT name_en, name_ar FROM companies WHERE id = ?', [company]))[0]; await env.lock(() => db.insert('job_sources', ['id', 'company_id', 'system', 'board', 'website', 'name', 'match_method', 'active', 'sort'], [[id, company, 'site', String(company), at, n?.name_en ?? n?.name_ar ?? null, 'page', 1, 60000]])); if (env.keep) await env.keep(id, await saveOf(id)); } return id;
  }

  const due = (s: JobSettings) => new Date(env.now().getTime() - s.hours * 3600e3).toISOString();
  type Out = { done: number; added: number; changed: number; failed: number; next: string | null };
  /** Several systems are read side by side, each one at its own calm pace. */
  async function many(rows: Row[], s: JobSettings): Promise<Omit<Out, 'next'>> { const by = new Map<string, Row[]>(); for (const r of rows) (by.get(r.system) ?? by.set(r.system, []).get(r.system)!).push(r); const o = { done: 0, added: 0, changed: 0, failed: 0 }; let err: unknown = null; await Promise.all([...by.values()].map(async (l) => { for (const r of l) { if (err) return; try { const x = await sync(r, s); o.done++; o.added += x.added; o.changed += x.closed; o.failed += x.failed; } catch (e: any) { if (/ (429|503)$/.test(String(e?.message))) { o.failed++; return; } err ??= e; } } })); if (err) throw err; return o; }
  return {
    /** Followed companies first: all their jobs, wherever they are. */
    async watched(s: JobSettings): Promise<Out> {
      if (!s.watch.length) return { done: 0, added: 0, changed: 0, failed: 0, next: null }; const ids = s.watch.slice(0, 2000), m = ids.map(() => '?').join(','), have = new Set((await db.all(`SELECT DISTINCT company_id FROM job_sources WHERE company_id IN (${m}) AND active = 1`, ids)).map((r) => Number(r.company_id)));
      const no = new Set((await db.all(`SELECT company_id FROM company_facts WHERE field = 'jobs_read' AND at > ? AND company_id IN (${m})`, [due(s), ...ids])).map((r) => Number(r.company_id))), look = ids.filter((x) => !have.has(x) && !no.has(x)).slice(0, 6);
      for (const c of look) { await findBoard(c); await env.lock(async () => { await db.all(`DELETE FROM company_facts WHERE company_id = ? AND field = 'jobs_read'`, [c]); if ((await db.all('SELECT 1 AS x FROM companies WHERE id = ?', [c])).length) await db.insert('company_facts', ['company_id', 'field', 'value', 'year', 'source_id', 'source_url', 'at'], [[c, 'jobs_read', '1', null, 'official_site', null, iso()]]); }); }
      const rows = await db.all(`SELECT * FROM job_sources WHERE company_id IN (${m}) AND active = 1 AND system NOT IN ('-'${resting().map((x) => `, '${x}'`).join('')}) AND (checked_at IS NULL OR checked_at < ?) ORDER BY sort LIMIT 20`, [...ids, due(s)]), o = await many(rows, s); return { ...o, done: o.done + look.length, next: rows.length || look.length ? 'more' : null };
    },
    async boards(s: JobSettings): Promise<Out> { const rows = await db.all(`SELECT * FROM job_sources WHERE active = 1 AND sort <= ? AND system NOT IN ('himalayas', 'site'${resting().map((x) => `, '${x}'`).join('')}) AND (checked_at IS NULL OR checked_at < ?) ORDER BY sort LIMIT 25`, [s.boards, due(s)]); return { ...(await many(rows, s)), next: rows.length ? 'more' : null }; },
    /** Remote jobs open to Egypt, then worldwide ones, then the person's own words. */
    async remote(s: JobSettings, at: string | null): Promise<Out> {
      const turns: [string | null, boolean, number][] = [[null, false, 12], [null, true, 12], ...s.words.slice(0, 12).map((w) => [w, false, 3] as [string, boolean, number])]; let [i, page] = (at ?? '0|1').split('|').map(Number) as [number, number]; const t = turns[i]; if (!t) return { done: 0, added: 0, changed: 0, failed: 0, next: null };
      await env.lock(async () => { if (!(await db.all('SELECT 1 AS x FROM job_sources WHERE id = ?', [HIMALAYAS])).length) await db.insert('job_sources', ['id', 'system', 'board', 'name', 'active', 'sort'], [[HIMALAYAS, 'himalayas', 'remote', 'Himalayas', 1, 0]]); });
      const { jobs, more } = await readHimalayas(env.ask, t[0], t[1], page), b = board((await db.all('SELECT * FROM job_sources WHERE id = ?', [HIMALAYAS]))[0]!); for (const j of jobs) if (!t[1] && !j.accepts?.length) j.worldwide = true;   // a search for Egypt also gives jobs with no limit on place
      const { rows, where } = await convert(b, jobs, s, false), o = await store(b, rows, where, 0, null, true, true); if (more && page < t[2]) page++; else { i++; page = 1; } return { done: jobs.length, added: o.added, changed: 0, failed: 0, next: i < turns.length ? `${i}|${page}` : null };
    },
    async one(id: number, s: JobSettings) { const r = (await db.all('SELECT * FROM job_sources WHERE id = ?', [id]))[0]; if (!r || r.system === 'himalayas') throw new Error('unknown board'); return sync(r, { ...s, watch: r.company_id == null ? s.watch : [...s.watch, Number(r.company_id)] }); },
    findBoard, addBoard, saveOf, places, sync,
  };
}
/** A row kept by an older version has no kinds of work yet: they are read from its title. */
const fullRow = (r: Param[]): Param[] => { if (r.length >= JOB_COLS.length) return r; const f = focusTitle(String(r[JOB_COLS.indexOf('title')] ?? '')); return [...r, f.length ? ',' + f.join(',') + ',' : null]; };
/** Puts back what a phone kept, as one step. */
export async function restoreBoards(db: WritableDb, list: BoardSave[]) {
  await db.tx(async () => { for (const s of list) { const id = s.source[0]!; await db.all('DELETE FROM job_sources WHERE id = ?', [id]); await db.insert('job_sources', [...SOURCE_COLS], [s.source]); } const put = async (t: string, c: readonly string[], rows: Param[][]) => { if (rows.length) await db.insert(t, [...c], rows); }; await put('jobs', JOB_COLS, list.flatMap((s) => s.jobs.map(fullRow))); await put('job_places', ['job_id', 'country_id', 'region_id', 'city_id'], list.flatMap((s) => s.places)); await put('job_counts', ['job_source_id', 'day', 'open_jobs', 'added', 'closed'], list.flatMap((s) => s.counts)); });
}
