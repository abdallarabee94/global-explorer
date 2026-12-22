import type { SectorRow, Checked, City, CompanyFilter, CompanyFull, CompanyInput, CompanyRow, CompanySort, CompanyStats, Family, Country, Db, Industry, Page, Param, Region, Row, Sub } from './types.ts';
import { norm, starts } from './norm.ts';
import { finalId } from './apply.ts';
import { issueSql, qualityApi } from './quality.ts';

const TOP = '\u{10FFFF}', GULF = ['SA', 'AE', 'QA', 'KW', 'BH', 'OM'];
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const marks = (n: number) => Array(n).fill('?').join(',');
/** Long addresses that follow from other columns are left out of the copy on the phone and put back here. */
const WIKI = 'https://www.wikidata.org/wiki/', LOGO = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
export { USER_IDS } from './ids.ts';
const COLS = `k.id, k.name_en, k.name_ar, k.country_id, k.region_id, k.city_id, k.city_text, k.size_class, k.size_band, k.worldwide, k.is_multinational, k.countries_count, k.remote_policy, k.source_id, k.origin, k.completeness, k.logo_url,
 t.name_en AS city_en, t.name_ar AS city_ar, r.name_en AS region_en, r.name_ar AS region_ar,
 (SELECT url FROM company_websites w WHERE w.company_id = k.id AND w.kind = 'official' ORDER BY w.id LIMIT 1) AS website,
 (SELECT sub_industry_id FROM company_industries i WHERE i.company_id = k.id AND i.is_main = 1 LIMIT 1) AS sub_id`;
const FROM = `FROM companies k LEFT JOIN cities t ON t.id = k.city_id LEFT JOIN regions r ON r.id = k.region_id`;

/** Orders that need a look into another table. Revenue is turned into dollars at the guide rate only to order the list; the row shows the amount as published. */
const REV = `FROM company_financials f WHERE f.company_id = k.id AND f.metric = 'revenue' ORDER BY f.fiscal_year DESC, f.id LIMIT 1`;
/** Looks a figure up only for the few companies that have one, which keeps the order fast over the whole directory. */
const known = (from: string, sql: string) => `CASE WHEN k.id IN (SELECT q.company_id FROM ${from}) THEN (${sql}) END`;
const FIG: Partial<Record<CompanySort, string>> = { revenue: known(`company_financials q WHERE q.metric = 'revenue'`, `SELECT CASE WHEN f.currency = 'USD' THEN f.amount ELSE f.amount / (SELECT x.per_usd FROM exchange_rates x WHERE x.code = f.currency) END ${REV}`), employees: 'k.employees', branches: known('company_branches q', 'SELECT COUNT(*) FROM company_branches b WHERE b.company_id = k.id'), jobs: known('jobs q WHERE q.closed_at IS NULL AND q.company_id IS NOT NULL', 'SELECT COUNT(*) FROM jobs j WHERE j.company_id = k.id AND j.closed_at IS NULL'), founded: 'k.founded_year' };
const extra = (f: CompanyFilter) => (f.sort === 'revenue' ? `, (SELECT f.amount ${REV}) AS fig_v, (SELECT f.fiscal_year ${REV}) AS fig_y, (SELECT f.currency ${REV}) AS fig_c` : f.sort && FIG[f.sort] ? `, (${FIG[f.sort]}) AS fig_v, ${f.sort === 'employees' ? 'k.employees_year' : 'NULL'} AS fig_y, NULL AS fig_c` : '');
const figure = (f: CompanyFilter) => (r: CompanyRow): CompanyRow => { if (!f.sort || !FIG[f.sort]) return r; const { fig_v, fig_y, fig_c, ...x } = r as any; return { ...x, fig: fig_v == null ? null : { v: Number(fig_v), year: num(fig_y), currency: fig_c } }; };
export function companyApi(db: Db) {
  let indP: Promise<Industry[]> | null = null; const refreshSectors = () => { indP = null; };
  const industriesRaw = () => (indP ??= Promise.all([db.all('SELECT * FROM industries WHERE active = 1 ORDER BY sort'), db.all('SELECT * FROM sub_industries WHERE active = 1 ORDER BY sort')]).then(([a, b]) => a.map((i) => ({ id: Number(i.id), slug: i.slug, name_ar: i.name_ar, name_en: i.name_en, subs: b.filter((s) => Number(s.industry_id) === Number(i.id)).map((s) => ({ id: Number(s.id), slug: s.slug, name_ar: s.name_ar, name_en: s.name_en, industry_id: Number(i.id) })) })) as Industry[]).catch((e) => { indP = null; throw e; }));

  async function where(f: CompanyFilter): Promise<{ sql: string; p: Param[] }> {
    const w: string[] = [], p: Param[] = [], add = (s: string, ...v: Param[]) => { w.push(s); p.push(...v); };
    const inCountry = (cc: string, any: boolean) => (any ? add('(k.country_id = ? OR k.id IN (SELECT company_id FROM company_presence WHERE country_id = ?))', cc, cc) : add('k.country_id = ?', cc));
    if (f.country?.includes(',')) { const l = f.country.split(',').filter(Boolean).slice(0, 80); add(f.rel === 'hq' ? `k.country_id IN (${marks(l.length)})` : `(k.country_id IN (${marks(l.length)}) OR k.id IN (SELECT company_id FROM company_presence WHERE country_id IN (${marks(l.length)})))`, ...l, ...(f.rel === 'hq' ? [] : l)); } else if (f.country) inCountry(f.country, f.rel !== 'hq');
    if (f.also) for (const cc of f.also.split(',').filter(Boolean).slice(0, 6)) inCountry(cc, true);
    const scope = (x: string): { sql: string; p: Param[] } => (x === 'gulf' ? { sql: `IN (${marks(GULF.length)})`, p: GULF } : x.startsWith('c-') ? { sql: 'IN (SELECT id FROM countries WHERE continent_id = ?)', p: [x.slice(2)] } : { sql: '= ?', p: [x] });
    if (f.from === 'none') add('k.country_id IS NULL'); else if (f.from) { const s = f.from.split(',').filter(Boolean).slice(0, 8).map(scope); if (s.length) add(`(${s.map((x) => `k.country_id ${x.sql}`).join(' OR ')})`, ...s.flatMap((x) => x.p)); }
    if (f.within) for (const x of f.within.split(',').filter(Boolean).slice(0, 6)) { const s = scope(x); add(`(k.country_id ${s.sql} OR k.id IN (SELECT company_id FROM company_presence WHERE country_id ${s.sql}))`, ...s.p, ...s.p); }
    if (f.conts) add('k.id IN (SELECT q.company_id FROM company_presence q JOIN countries c ON c.id = q.country_id GROUP BY q.company_id HAVING COUNT(DISTINCT c.continent_id) >= ?)', Number(f.conts));
    if (f.hires) { const [a, b] = f.hires.split(':'); add(`k.id IN (SELECT j.company_id FROM jobs j JOIN job_places p ON p.job_id = j.id WHERE j.field = ? AND p.country_id = ?)`, a ?? '', b ?? ''); }
    if (f.region) add('k.region_id = ?', f.region);
    if (f.city) add('k.city_id = ?', Number(f.city));
    if (f.continent) add('k.country_id IN (SELECT id FROM countries WHERE continent_id = ?)', f.continent);
    if (f.group === 'gulf') add(`k.country_id IN (${marks(GULF.length)})`, ...GULF);
    if (f.industry || f.sub) {
      const all = await industriesRaw(); const ids = f.sub ? all.flatMap((i) => i.subs).filter((s) => f.sub!.split(',').includes(s.slug)).map((s) => s.id) : all.filter((i) => i.slug === f.industry).flatMap((i) => i.subs.map((s) => s.id));
      add(ids.length ? `k.id IN (SELECT company_id FROM company_industries WHERE sub_industry_id IN (${marks(ids.length)}))` : '1 = 0', ...ids);
    }
    if (f.size) add('k.size_class = ?', Number(f.size));
    if (f.site) add(`k.id ${f.site === '1' ? '' : 'NOT '}IN (SELECT company_id FROM company_websites WHERE kind = 'official')`);
    if (f.careers) add(`k.id IN (SELECT company_id FROM company_websites WHERE kind = 'careers')`);
    if (f.remote) add('k.remote_policy IS NOT NULL'); if (f.contact) add('k.id IN (SELECT company_id FROM company_contacts WHERE kind = ?)', f.contact);
    if (f.multi === 'world') add('k.worldwide = 1 AND k.id NOT IN (SELECT company_id FROM company_presence)'); else if (f.multi) add('k.is_multinational = 1');
    if (f.since) add('k.created_at > ?', f.since); if (f.changed) add('k.updated_at > ? AND k.created_at < k.updated_at', f.changed);
    if (f.source) add('k.source_id = ?', f.source);
    if (f.status) add('k.status = ?', f.status); if (f.origin) add('k.origin = ?', f.origin);
    if (f.issue) { const i = issueSql(f.issue); add(i ? `(${i.sql})` : '1 = 0', ...(i?.p ?? [])); }
    if (f.ids != null) { const ids = f.ids.split(',').map(Number).filter(Number.isFinite).slice(0, 5000); add(ids.length ? `k.id IN (${ids.join(',')})` : '1 = 0'); }
    if (f.q) { const q = norm(f.q, true); if (q) add(`k.id IN (SELECT CAST(ref AS INTEGER) FROM search_names WHERE norm >= ? AND norm < ? AND kind = 'k')`, q, q + TOP); }
    return { sql: w.length ? 'WHERE ' + w.join(' AND ') : '', p };
  }
  const order = (f: CompanyFilter) => {
    const d = f.dir === 'asc' ? 'ASC' : 'DESC';
    return f.sort === 'name' ? `k.norm ${f.dir === 'desc' ? 'DESC' : 'ASC'}, k.id` : f.sort === 'complete' ? `k.completeness ${d}, k.id` : f.sort === 'presence' ? `COALESCE(k.countries_count, 0) ${d}, k.id` : f.sort && FIG[f.sort] ? `COALESCE((${FIG[f.sort]}), ${f.dir === 'asc' ? 1e18 : -1}) ${d}, COALESCE(k.size_class, 0) DESC, k.id` : f.sort === 'new' ? `k.created_at ${d}, k.id ${d}` : `COALESCE(k.size_class, 0) ${d}, k.completeness DESC, k.id`;
  };
  const row = (r: Row): CompanyRow => { for (const k of ['id', 'city_id', 'sub_id', 'size_class', 'countries_count', 'worldwide', 'is_multinational', 'completeness']) r[k] = num(r[k]); if (r.logo_url && !/^(https?|data):/.test(r.logo_url)) r.logo_url = LOGO + r.logo_url; return r as CompanyRow; };
  const chunk = async (ids: number[], f: (m: string) => string) => { const out: Row[] = []; for (let i = 0; i < ids.length; i += 500) { const part = ids.slice(i, i + 500); out.push(...await db.all(f(marks(part.length)), part)); } return out; };
  async function fill(rows: Row[]): Promise<CompanyFull[]> {
    const ids = rows.map((r) => Number(r.id)); if (!ids.length) return [];
    const [s, w, c, p, fa, fi] = await Promise.all([chunk(ids, (m) => `SELECT * FROM company_industries WHERE company_id IN (${m}) ORDER BY is_main DESC`), chunk(ids, (m) => `SELECT * FROM company_websites WHERE company_id IN (${m}) ORDER BY id`), chunk(ids, (m) => `SELECT * FROM company_contacts WHERE company_id IN (${m}) ORDER BY id`), chunk(ids, (m) => `SELECT * FROM company_presence WHERE company_id IN (${m})`), chunk(ids, (m) => `SELECT * FROM company_facts WHERE field NOT IN ('wikidata_read', 'jobs_read', 'news_read') AND company_id IN (${m})`), chunk(ids, (m) => `SELECT * FROM company_financials WHERE company_id IN (${m}) ORDER BY fiscal_year DESC`)]);
    const by = (a: Row[]) => { const x = new Map<number, Row[]>(); for (const r of a) { const k = Number(r.company_id); x.get(k)?.push(r) ?? x.set(k, [r]); } return x; };
    const S = by(s), W = by(w), C = by(c), P = by(p), A = by(fa), F = by(fi);
    return rows.map((r) => { const k = Number(r.id); return { ...row(r), source_url: r.source_url ?? (r.source_id === 'nsi' && r.wikidata ? WIKI + r.wikidata : null), founded_year: num(r.founded_year), employees: num(r.employees), employees_year: num(r.employees_year), aliases: r.aliases ? JSON.parse(r.aliases) : [], subs: (S.get(k) ?? []).map((x) => ({ id: Number(x.sub_industry_id), method: x.method, is_main: Number(x.is_main) })), websites: (W.get(k) ?? []).map((x) => ({ kind: x.kind, url: x.url, source_id: x.source_id })), contacts: (C.get(k) ?? []).map((x) => ({ kind: x.kind, value: x.value, source_id: x.source_id, source_url: x.source_url || (r.wikidata ? WIKI + r.wikidata : '') })), presence: (P.get(k) ?? []).map((x) => x.country_id), facts: (A.get(k) ?? []).map((x) => ({ field: x.field, value: x.value, year: num(x.year), source_id: x.source_id, source_url: x.source_url, at: x.at })), figures: (F.get(k) ?? []).map((x) => ({ metric: x.metric, year: Number(x.fiscal_year), amount: Number(x.amount), currency: x.currency, source_id: x.source_id, source_url: x.source_url })) } as unknown as CompanyFull; });
  }
  const FULL = 'k.legal_name, k.description_ar, k.description_en, k.description_source, k.founded_year, k.employees, k.employees_year, k.address, k.stock_exchange, k.ticker, k.isin, k.wikidata, k.remote_region, k.source_url, k.source_date, k.created_at, k.updated_at, k.verified_at, k.status, k.place_method, k.aliases, k.lei, k.registry_no';
  const paging = (f: CompanyFilter, max: number) => ({ page: Math.max(1, Math.floor(f.page ?? 1)), size: Math.min(max, Math.max(1, Math.floor(f.limit ?? 40))) });

  const api = {
    /** All sectors, with the number of companies in the given place (or in the whole database). */
    async industries(f: CompanyFilter = {}): Promise<Industry[]> {
      const all = await industriesRaw(), { sql, p } = await where({ ...f, industry: undefined, sub: undefined });
      const from = sql ? `company_industries i JOIN companies k ON k.id = i.company_id ${sql}` : 'company_industries i';
      const [n, m] = await Promise.all([db.all(`SELECT i.sub_industry_id AS id, COUNT(*) AS n FROM ${from} GROUP BY i.sub_industry_id`, p), db.all(`SELECT s.industry_id AS id, COUNT(DISTINCT i.company_id) AS n FROM ${sql ? 'company_industries i JOIN companies k ON k.id = i.company_id JOIN sub_industries s ON s.id = i.sub_industry_id ' + sql : 'company_industries i JOIN sub_industries s ON s.id = i.sub_industry_id'} GROUP BY s.industry_id`, p)]);
      const a = new Map(n.map((x) => [Number(x.id), Number(x.n)])), b = new Map(m.map((x) => [Number(x.id), Number(x.n)]));
      return all.map((i) => ({ ...i, n: b.get(i.id) ?? 0, subs: i.subs.map((s) => ({ ...s, n: a.get(s.id) ?? 0 })) }));
    },
    async companies(f: CompanyFilter = {}): Promise<Page<CompanyRow>> {
      const { sql, p } = await where(f), { page, size } = paging(f, 200);
      const total = Number((await db.all(`SELECT COUNT(*) AS n FROM companies k ${sql}`, p))[0]!.n);
      return { rows: (await db.all(`SELECT ${COLS}${extra(f)} ${FROM} ${sql} ORDER BY ${order(f)} LIMIT ? OFFSET ?`, [...p, size, (page - 1) * size])).map(row).map(figure(f)), total, page, size };
    },
    /** The same list with every known fact, for exports. */
    async companiesFull(f: CompanyFilter = {}): Promise<Page<CompanyFull>> {
      const { sql, p } = await where(f), { page, size } = paging(f, 1000);
      const total = Number((await db.all(`SELECT COUNT(*) AS n FROM companies k ${sql}`, p))[0]!.n);
      return { rows: await fill(await db.all(`SELECT ${COLS}, ${FULL} ${FROM} ${sql} ORDER BY ${order(f)} LIMIT ? OFFSET ?`, [...p, size, (page - 1) * size])), total, page, size };
    },
    /** The mother company and the companies under it, as far as a source or the person says. */
    async family(id: number): Promise<Family> {
      id = await finalId(db, Number(id)); const get = (a: string, b: string) => db.all(`SELECT ${COLS}, v.source_id AS rs, v.source_url AS ru ${FROM} JOIN company_relationships v ON v.${a} = k.id WHERE v.${b} = ? ORDER BY COALESCE(k.size_class, 0) DESC, k.id LIMIT 200`, [id]), [p, c] = await Promise.all([get('parent_id', 'child_id'), get('child_id', 'parent_id')]), one = p[0] ?? c[0], clean = (r: Row) => { const { rs, ru, ...x } = r; void rs; void ru; return row(x); };
      return { sources: one ? { source_id: one.rs, source_url: one.ru } : null, parents: p.map(clean), children: c.map(clean) };
    },
    /** Every activity, the hidden ones too, for the page that edits them. */
    async allSectors(): Promise<SectorRow[]> { const [a, b] = await Promise.all([db.all('SELECT * FROM industries ORDER BY sort'), db.all('SELECT s.*, i.slug AS parent FROM sub_industries s JOIN industries i ON i.id = s.industry_id ORDER BY s.sort')]); return [...a, ...b].map((r) => ({ slug: r.slug, parent: r.parent ?? null, name_ar: r.name_ar, name_en: r.name_en, active: Number(r.active) === 1, own: r.origin === 'user' })); },
    /** What a person changed by hand in a place, or that the whole place is theirs. */
    async placeEdits(kind: string, ref: string): Promise<{ own: boolean; edits: { field: string; at: string }[] }> { const l = await db.all('SELECT field, checked_at FROM data_verification WHERE entity = ? AND ref = ? ORDER BY checked_at DESC', [['country', 'region', 'city'].includes(kind) ? kind : '-', String(ref)]); return { own: l.some((r) => r.field === 'record'), edits: l.filter((r) => r.field !== 'record').map((r) => ({ field: r.field, at: r.checked_at })) }; },
    async company(id: number): Promise<CompanyFull | null> { id = await finalId(db, Number(id)); return (await fill(await db.all(`SELECT ${COLS}, ${FULL} ${FROM} WHERE k.id = ?`, [Number(id)])))[0] ?? null; },
    async companyStats(): Promise<CompanyStats> {
      const n = async (s: string) => Number((await db.all(s))[0]!.n);
      const [companies, with_site, with_careers, with_email, remote, multinational, listed, countries, subs_used, subs, mine] = await Promise.all([n('SELECT COUNT(*) AS n FROM companies'), n(`SELECT COUNT(DISTINCT company_id) AS n FROM company_websites WHERE kind = 'official'`), n(`SELECT COUNT(DISTINCT company_id) AS n FROM company_websites WHERE kind = 'careers'`), n(`SELECT COUNT(DISTINCT company_id) AS n FROM company_contacts WHERE kind IN ('email','hr_email')`), n('SELECT COUNT(*) AS n FROM companies WHERE remote_policy IS NOT NULL'), n('SELECT COUNT(*) AS n FROM companies WHERE is_multinational = 1'), n('SELECT COUNT(*) AS n FROM companies WHERE stock_exchange IS NOT NULL'), n('SELECT COUNT(DISTINCT country_id) AS n FROM companies'), n('SELECT COUNT(DISTINCT sub_industry_id) AS n FROM company_industries'), n('SELECT COUNT(*) AS n FROM sub_industries'), n(`SELECT COUNT(*) AS n FROM companies WHERE origin = 'user'`)]);
      return { companies, with_site, with_careers, with_email, remote, multinational, listed, countries, subs_used, subs, mine };
    },
    /** Companies per country: head office there, and working there. */
    async companyCounts(): Promise<{ country_id: string; hq: number; present: number }[]> {
      const [a, b] = await Promise.all([db.all('SELECT country_id AS c, COUNT(*) AS n FROM companies WHERE country_id IS NOT NULL GROUP BY country_id'), db.all('SELECT country_id AS c, COUNT(*) AS n FROM company_presence GROUP BY country_id')]);
      const m = new Map<string, { country_id: string; hq: number; present: number }>(); const g = (c: string) => m.get(c) ?? m.set(c, { country_id: c, hq: 0, present: 0 }).get(c)!;
      for (const r of a) g(r.c).hq = Number(r.n); for (const r of b) g(r.c).present = Number(r.n); return [...m.values()];
    },
  };
  const rowsOf = async (ids: number[]) => new Map((await chunk(ids, (m) => `SELECT ${COLS} ${FROM} WHERE k.id IN (${m})`)).map((r) => [Number(r.id), row(r)]));
  return Object.assign(api, { industriesRaw, refreshSectors }, qualityApi(db, where, rowsOf));
}

const dom = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export function cleanUrl(u: string | undefined): string | null { let s = (u ?? '').trim(); if (!s) return null; if (!/^[a-z]+:/i.test(s)) s = 'https://' + s; try { const x = new URL(s); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') && !x.username ? x.href.replace(/\/$/, '') : null; } catch { return null; } }
const EMAIL = /^[^\s@<>"',;]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
/** Codes the screens translate, so that the same check gives Arabic and English. */
export async function checkImport(db: Db, places: { countries(): Promise<Country[]>; regions(f: { country?: string }): Promise<Region[]>; cities(f: any): Promise<Page<City>> }, sectors: Map<string, string>, subs: Sub[], rows: CompanyInput[]): Promise<Checked[]> {
  const cs = await places.countries(), cid = new Map<string, string>(); for (const c of cs) for (const n of [c.id, c.iso3, c.name_ar, c.name_en, c.official_ar, c.official_en]) if (n) cid.set(norm(n), c.id);
  for (const r of await db.all(`SELECT norm, ref FROM search_names WHERE kind = 'c' AND whole = 1`)) if (!cid.has(r.norm)) cid.set(r.norm, r.ref);
  const bySlug = new Map(subs.map((s) => [s.slug, s])), seen = new Map<string, number>(), regs = new Map<string, Region[]>(), out: Checked[] = [];
  // a long file reads the sites once instead of searching them for every row
  const sites = rows.length > 5 ? new Map((await db.all(`SELECT company_id, url FROM company_websites WHERE kind = 'official'`)).map((r) => [dom(r.url), Number(r.company_id)])) : null; sites?.delete('');
  for (const [i, raw] of rows.entries()) {
    const v = Object.fromEntries(Object.entries(raw).map(([k, x]) => [k, String(x ?? '').trim().slice(0, k === 'description' ? 2000 : 300)]).filter(([, x]) => x)) as CompanyInput;
    const errors: string[] = [], warnings: string[] = []; const res: Checked['resolved'] = { country_id: null, region_id: null, city_id: null, sub_id: null };
    if (!v.name_en && !v.name_ar) errors.push('noName');
    if (v.country) { res.country_id = cid.get(norm(v.country)) ?? null; if (!res.country_id) errors.push('badCountry'); } else warnings.push('noCountry');
    if (res.country_id && v.region) { const cc = res.country_id; const list = regs.get(cc) ?? regs.set(cc, await places.regions({ country: cc })).get(cc)!; const q = norm(v.region), short = (s: string | null) => norm((s ?? '').replace(/^(محافظة|منطقة|إمارة|ولاية) /, '')); res.region_id = list.find((r) => [r.id.toLowerCase(), norm(r.name_en), norm(r.name_ar ?? '-'), short(r.name_ar)].includes(q) || short(v.region!) === short(r.name_ar))?.id ?? null; if (!res.region_id) warnings.push('badRegion'); }
    if (res.country_id && v.city) { const q = norm(v.city); const hit = await db.all(`SELECT t.id, t.region_id FROM search_names s JOIN cities t ON t.id = CAST(s.ref AS INTEGER) WHERE s.norm = ? AND s.kind = 't' AND s.whole = 1 AND t.country_id = ? ORDER BY COALESCE(t.population, 0) DESC`, [q, res.country_id]); const c = hit.find((x) => !res.region_id || x.region_id === res.region_id); if (c) { res.city_id = Number(c.id); res.region_id ??= c.region_id; } else warnings.push('badCity'); }
    if (v.sector) { const s = sectors.get(norm(v.sector)) ?? sectors.get(norm(v.sector.replace(/^(شركات|مصانع) /, ''))) ?? (bySlug.has(v.sector) ? v.sector : undefined); if (s && !s.startsWith('#')) res.sub_id = bySlug.get(s)?.id ?? null; if (!res.sub_id) warnings.push('badSector'); } else warnings.push('noSector');
    for (const k of ['website', 'careers', 'linkedin', 'source_url'] as const) if (v[k]) { const u = cleanUrl(v[k]); if (u) v[k] = u; else { warnings.push('badLink'); delete v[k]; } }
    for (const k of ['email', 'hr_email'] as const) if (v[k] && !EMAIL.test(v[k]!)) { warnings.push('badEmail'); delete v[k]; }
    if (v.phone && !/^\+?[\d\s()./-]{5,25}$/.test(v.phone)) { warnings.push('badPhone'); delete v.phone; }
    if ((v.email || v.hr_email || v.phone) && !v.source_url && !v.website) { warnings.push('contactNoSource'); delete v.email; delete v.hr_email; delete v.phone; }
    if (v.founded_year && !(+v.founded_year > 1000 && +v.founded_year <= new Date().getFullYear())) { warnings.push('badYear'); delete v.founded_year; }
    if (v.employees) { const n = Number(v.employees.replace(/[,\s]/g, '')); if (Number.isInteger(n) && n > 0) v.employees = String(n); else { warnings.push('badEmployees'); delete v.employees; } }
    let duplicate: Checked['duplicate'] = null;
    const names = [v.name_en, v.name_ar].filter(Boolean).map((n) => norm(n!));
    if (v.website && sites) { const id = sites.get(dom(v.website)); if (id) { const x = (await db.all('SELECT id, name_en, name_ar FROM companies WHERE id = ?', [id]))[0]; if (x) duplicate = { id: Number(x.id), name: x.name_ar || x.name_en }; } } else if (v.website) { const d = dom(v.website); const h = await db.all(`SELECT k.id, k.name_en, k.name_ar, w.url FROM company_websites w JOIN companies k ON k.id = w.company_id WHERE w.kind = 'official' AND (w.url LIKE ? OR w.url LIKE ?) LIMIT 20`, [`%//${d}%`, `%.${d}%`]); const x = h.find((r) => dom(r.url) === d); if (x) duplicate = { id: Number(x.id), name: x.name_ar || x.name_en }; }
    if (!duplicate && names.length) { const h = await db.all(`SELECT k.id, k.name_en, k.name_ar, k.country_id FROM search_names s JOIN companies k ON k.id = CAST(s.ref AS INTEGER) WHERE s.kind = 'k' AND s.whole = 1 AND s.norm IN (${marks(names.length)}) LIMIT 20`, names); const x = h.find((r) => !res.country_id || !r.country_id || r.country_id === res.country_id); if (x) duplicate = { id: Number(x.id), name: x.name_ar || x.name_en }; }
    const key = `${names[0]}|${res.country_id}`; if (names.length) { if (seen.has(key)) errors.push('repeatedInFile'); else seen.set(key, i); }
    out.push({ row: v, errors: [...new Set(errors)], warnings: [...new Set(warnings)], duplicate, resolved: res });
  }
  return out;
}

export interface Saved { id: number; at: string; row: CompanyInput; resolved: Checked['resolved'] }
/** Writes companies the person added. The same rows go to the server database, or to the copy on the device. */
export function userRows(list: Saved[]): { table: string; cols: string[]; rows: Param[][] }[] {
  const k: Param[][] = [], s: Param[][] = [], w: Param[][] = [], c: Param[][] = [], n: Param[][] = [];
  for (const x of list) {
    const r = x.row, z = x.resolved, src = r.source_url ?? r.website ?? null;
    const have = [r.name_en, r.name_ar, z.country_id, z.region_id, z.city_id, z.sub_id, r.description, r.website, r.careers, r.email || r.hr_email || r.phone || r.linkedin].filter(Boolean).length * 10;
    const isAr = /[\u0621-\u064a]/.test(r.description ?? '');
    k.push([x.id, r.name_en ?? null, r.name_ar ?? null, norm(r.name_en || r.name_ar || ''), z.country_id, z.region_id, z.city_id, z.city_id ? null : r.city ?? null, r.address ?? null, isAr ? r.description! : null, !isAr && r.description ? r.description : null, r.description ? 'user' : null, r.founded_year ? +r.founded_year : null, r.employees ? +r.employees : null, have, 'user', src, 'user', x.at, x.at]);
    if (z.sub_id) s.push([x.id, z.sub_id, 1, 'user']);
    let j = 0; const wid = () => x.id * 10 + j++;
    if (r.website) w.push([wid(), x.id, 'official', r.website, 'user']); if (r.careers) w.push([wid(), x.id, 'careers', r.careers, 'user']);
    let q = 0; for (const f of ['email', 'hr_email', 'phone', 'linkedin'] as const) if (r[f] && src) c.push([x.id * 10 + q++, x.id, f, r[f]!, 'user', src]);
    const idx = new Map<string, number>(); for (const name of [r.name_en, r.name_ar]) if (name) starts(norm(name)).forEach((v, i) => idx.set(v, Math.max(idx.get(v) ?? 0, i ? 0 : 1))); for (const [v, whole] of idx) n.push([v, 'k', String(x.id), 520, whole]);
  }
  return [{ table: 'companies', cols: ['id', 'name_en', 'name_ar', 'norm', 'country_id', 'region_id', 'city_id', 'city_text', 'address', 'description_ar', 'description_en', 'description_source', 'founded_year', 'employees', 'completeness', 'source_id', 'source_url', 'origin', 'created_at', 'updated_at'], rows: k }, { table: 'company_industries', cols: ['company_id', 'sub_industry_id', 'is_main', 'method'], rows: s }, { table: 'company_websites', cols: ['id', 'company_id', 'kind', 'url', 'source_id'], rows: w }, { table: 'company_contacts', cols: ['id', 'company_id', 'kind', 'value', 'source_id', 'source_url'], rows: c }, { table: 'search_names', cols: ['norm', 'kind', 'ref', 'w', 'whole'], rows: n }];
}
