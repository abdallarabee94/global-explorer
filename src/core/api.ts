import type { City, CityFilter, CompanyFilter, CompanyInput, Continent, Country, CountryFilter, Coverage, Db, Hit, Hub, Kind, ListHint, Named, Page, Param, Region, Row, SearchFilter, SearchResult, Source, Stats } from './types.ts';
import { askApi, type Ask } from './ask.ts';
import { distance, haversineKm, coreName, norm, sounds, soundsFull } from './norm.ts';
import { checkImport, companyApi } from './companies.ts';
import { jobApi } from './jobs.ts';
import { newsApi } from './news.ts';
import { JOB_FIELDS, sayField } from './jobtext.ts';
import { sectorWords } from './words.ts';

const TOP = '\u{10FFFF}';
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const marks = (n: number) => Array(n).fill('?').join(',');
const WORDS: Record<string, [Kind, boolean]> = {};
const word = (kind: Kind, list: boolean, words: string) => words.split('|').forEach((w) => { WORDS[norm(w)] = [kind, list]; });
word('country', true, 'دول|بلاد|بلدان|countries');
word('country', false, 'دولة|بلد|country');
word('region', true, 'محافظات|ولايات|أقاليم|مناطق|إمارات|مقاطعات|regions|states|provinces|governorates');
word('region', false, 'محافظة|ولاية|إقليم|منطقة|إمارة|مقاطعة|region|state|province|governorate');
word('city', true, 'مدن|قرى|مراكز|بلدات|cities|towns|villages');
word('company', true, 'شركات|الشركات|companies');
word('company', false, 'شركة|مؤسسة|company');
word('city', false, 'مدينة|قرية|مركز|city|town|village');
const JOIN = new Set(['في', 'ف', 'من', 'بتاعه', 'in', 'of', 'the'].map((w) => norm(w)));

const JOB_WORD = /^(وظايف|وظيفه|شغل|jobs?|vacanc(y|ies)|careers?)$/;
/** All reads of the app. The same code runs in the browser and on the server. */
export function createApi(db: Db) {
  let countriesP: Promise<Country[]> | null = null;
  let fuzzyP: Promise<Row[]> | null = null;

  async function loadCountries(): Promise<Country[]> {
    const [rows, cur, lang, tz, bord] = await Promise.all([
      db.all(`SELECT c.*, t.name_ar AS capital_ar FROM countries c LEFT JOIN cities t ON t.id = c.capital_city_id`),
      db.all(`SELECT x.country_id, c.* FROM country_currencies x JOIN currencies c ON c.code = x.currency_code`),
      db.all(`SELECT x.country_id, l.* FROM country_languages x JOIN languages l ON l.code = x.language_code`),
      db.all(`SELECT * FROM country_timezones ORDER BY is_capital DESC, tz`),
      db.all(`SELECT * FROM country_borders`),
    ]);
    const by = new Map<string, Country>();
    for (const r of rows) {
      for (const k of ['population', 'gdp_usd', 'area_km2', 'capital_city_id', 'lat', 'lon', 'region_count', 'city_count']) r[k] = num(r[k]);
      by.set(r.id, { ...r, currencies: [], languages: [], timezones: [], borders: [], capital_tz: null } as unknown as Country);
    }
    for (const r of cur) by.get(r.country_id)?.currencies.push({ code: r.code, name_en: r.name_en, name_ar: r.name_ar, symbol: r.symbol });
    for (const r of lang) by.get(r.country_id)?.languages.push({ code: r.code, name_en: r.name_en, name_ar: r.name_ar });
    for (const r of tz) { const c = by.get(r.country_id); if (c) { c.timezones.push(r.tz); if (Number(r.is_capital)) c.capital_tz = r.tz; } }
    for (const r of bord) by.get(r.country_id)?.borders.push(r.neighbour_id);
    return [...by.values()].sort((a, b) => a.name_ar.localeCompare(b.name_ar, 'ar'));
  }
  const all = () => (countriesP ??= loadCountries().catch((e) => { countriesP = null; throw e; }));

  const co = companyApi(db);
  let wordsP: Promise<Map<string, string>> | null = null;
  const sectors = () => (wordsP ??= co.industriesRaw().then((i) => sectorWords(i.flatMap((x) => x.subs), i)).catch((e) => { wordsP = null; throw e; }));
  const { industriesRaw, refreshSectors, ...companyReads } = co; void industriesRaw;

  const api = {
    ...companyReads,
    ...jobApi(db, co.industriesRaw, co.companiesFull), ...newsApi(db),
    /** Checks rows from a file or a form before anything is saved. */
    async checkCompanies(rows: CompanyInput[]) { const i = await co.industriesRaw(); return checkImport(db, api, await sectors(), i.flatMap((x) => x.subs), rows.slice(0, 5000)); },
    async stats(): Promise<Stats> {
      const one = async (s: string) => Number((await db.all(s))[0]!.n);
      const n = (t: string, w = '') => one(`SELECT COUNT(*) AS n FROM ${t} ${w}`);
      const [continents, countries, un_members, regions, cities, airports, ports, languages, currencies, sources] = await Promise.all([
        n('continents'), n('countries'), n('countries', 'WHERE un_member = 1'), n('regions'), n('cities'),
        n('transport_hubs', `WHERE kind = 'airport'`), n('transport_hubs', `WHERE kind = 'port'`), n('languages'), n('currencies'), n('data_sources')]);
      return { continents, countries, un_members, regions, cities, airports, ports, languages, currencies, sources };
    },

    async continents(): Promise<Continent[]> {
      const cs = await all();
      const rows = await db.all('SELECT * FROM continents ORDER BY sort');
      return rows.map((r) => {
        const m = cs.filter((c) => c.continent_id === r.id);
        const sum = (f: (c: Country) => number) => m.reduce((a, c) => a + f(c), 0);
        return { id: r.id, name_en: r.name_en, name_ar: r.name_ar, countries: m.length, un_members: sum((c) => c.un_member), regions: sum((c) => c.region_count), cities: sum((c) => c.city_count), population: sum((c) => c.population ?? 0) };
      });
    },

    async countries(f: CountryFilter = {}): Promise<Country[]> {
      let r = await all();
      if (f.continent) r = r.filter((c) => c.continent_id === f.continent);
      if (f.subregion) r = r.filter((c) => c.subregion_en === f.subregion);
      if (f.language) r = r.filter((c) => c.languages.some((l) => l.code === f.language));
      if (f.currency) r = r.filter((c) => c.currencies.some((l) => l.code === f.currency));
      if (f.un) r = r.filter((c) => (f.un === 'member') === !!c.un_member);
      if (f.landlocked) r = r.filter((c) => String(c.landlocked) === f.landlocked);
      if (f.popMin != null) r = r.filter((c) => c.population != null && c.population >= f.popMin!);
      if (f.popMax != null) r = r.filter((c) => c.population != null && c.population <= f.popMax!);
      if (f.q) {
        const q = norm(f.q, true);
        const ids = new Set((await db.all(`SELECT DISTINCT ref FROM search_names WHERE norm >= ? AND norm < ? AND kind = 'c'`, [q, q + TOP])).map((x) => x.ref));
        r = r.filter((c) => ids.has(c.id));
      }
      const val: Record<string, (c: Country) => number | null> = { population: (c) => c.population, area: (c) => c.area_km2, gdp: (c) => c.gdp_usd, density: (c) => (c.population != null && c.area_km2 ? c.population / c.area_km2 : null), cities: (c) => c.city_count, regions: (c) => c.region_count };
      const get = f.sort && val[f.sort];
      const out = [...r];
      if (get) out.sort((a, b) => { const x = get(a), y = get(b); if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; return f.dir === 'asc' ? x - y : y - x; });
      else if (f.dir === 'desc') out.reverse();
      return out;
    },

    async country(id: string): Promise<Country | null> { return (await all()).find((c) => c.id === id) ?? null; },

    async regions(f: { country?: string; q?: string; sort?: 'name' | 'cities' } = {}): Promise<Region[]> {
      const w: string[] = [], p: Param[] = [];
      if (f.country) { w.push('r.country_id = ?'); p.push(f.country); }
      if (f.q) { const q = norm(f.q, true); w.push(`r.id IN (SELECT ref FROM search_names WHERE norm >= ? AND norm < ? AND kind = 'r')`); p.push(q, q + TOP); }
      const rows = await db.all(`SELECT r.* FROM regions r ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY ${f.sort === 'cities' ? 'r.city_count DESC, r.name_en' : 'r.name_en'} LIMIT 5000`, p);
      return rows.map(toRegion);
    },

    async region(id: string): Promise<Region | null> {
      const r = await db.all('SELECT * FROM regions WHERE id = ?', [id]);
      return r[0] ? toRegion(r[0]) : null;
    },

    async cities(f: CityFilter = {}): Promise<Page<City>> {
      const w: string[] = [], p: Param[] = [];
      const page = Math.max(1, Math.floor(f.page ?? 1)), size = Math.min(500, Math.max(1, Math.floor(f.size ?? 40)));
      if (f.region) { w.push('t.region_id = ?'); p.push(f.region); } else if (f.country) { w.push('t.country_id = ?'); p.push(f.country); }
      if (f.popMin != null) { w.push('t.population >= ?'); p.push(f.popMin); }
      if (f.popMax != null) { w.push('t.population <= ?'); p.push(f.popMax); }
      if (f.q) {
        const q = norm(f.q, true);
        w.push(`CAST(t.id AS TEXT) IN (SELECT ref FROM search_names WHERE norm >= ? AND norm < ? AND kind = 't')`); p.push(q, q + TOP);
      }
      const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
      const total = Number((await db.all(`SELECT COUNT(*) AS n FROM cities t ${where}`, p))[0]!.n);
      const d = f.dir === 'asc' ? 'ASC' : 'DESC';
      const order = f.sort === 'name' ? `t.name_en ${f.dir === 'desc' ? 'DESC' : 'ASC'}, t.id` : `COALESCE(t.population, 0) ${d}, t.id`;
      const rows = await db.all(`SELECT t.*, r.name_en AS region_en, r.name_ar AS region_ar FROM cities t LEFT JOIN regions r ON r.id = t.region_id ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...p, size, (page - 1) * size]);
      return { rows: rows.map(toCity), total, page, size };
    },

    async city(id: number): Promise<City | null> {
      const r = await db.all('SELECT t.*, r.name_en AS region_en, r.name_ar AS region_ar FROM cities t LEFT JOIN regions r ON r.id = t.region_id WHERE t.id = ?', [Number(id)]);
      return r[0] ? toCity(r[0]) : null;
    },

    async nearby(lat: number, lon: number, limit = 12, except = 0): Promise<City[]> {
      for (const deg of [0.4, 1.5, 6, 25]) {
        const dl = Math.min(180, deg / Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
        const rows = await db.all('SELECT t.*, r.name_en AS region_en, r.name_ar AS region_ar FROM cities t LEFT JOIN regions r ON r.id = t.region_id WHERE t.lat BETWEEN ? AND ? AND t.lon BETWEEN ? AND ? AND t.id <> ?', [lat - deg, lat + deg, lon - dl, lon + dl, except]);
        const near = rows.map((r) => ({ ...toCity(r), distance: haversineKm(lat, lon, Number(r.lat), Number(r.lon)) })).filter((c) => c.distance <= deg * 111).sort((a, b) => a.distance - b.distance);
        if (near.length >= limit || deg === 25) return near.slice(0, limit);
      }
      return [];
    },

    async hubs(country: string): Promise<Hub[]> {
      return (await db.all('SELECT * FROM transport_hubs WHERE country_id = ? ORDER BY kind, rank, name_en', [country])).map((r) => ({ ...r, id: Number(r.id), lat: Number(r.lat), lon: Number(r.lon) }) as Hub);
    },

    async sources(): Promise<Source[]> { return (await db.all('SELECT * FROM data_sources ORDER BY name')) as Source[]; },
    async fieldSources(entity: string): Promise<{ field: string; source_id: string }[]> { return (await db.all('SELECT field, source_id FROM field_sources WHERE entity = ?', [entity])) as any; },

    async coverage(): Promise<Coverage[]> {
      const [r, t] = await Promise.all([
        db.all('SELECT country_id, COUNT(*) AS n, COUNT(name_ar) AS ar, SUM(has_shape) AS s FROM regions GROUP BY country_id'),
        db.all('SELECT country_id, COUNT(*) AS n, COUNT(name_ar) AS ar, COUNT(population) AS p FROM cities GROUP BY country_id')]);
      const rm = new Map(r.map((x) => [x.country_id, x])), tm = new Map(t.map((x) => [x.country_id, x]));
      return (await all()).map((c) => {
        const a = rm.get(c.id), b = tm.get(c.id);
        return { continent_id: c.continent_id, country_id: c.id, regions: Number(a?.n ?? 0), regions_ar: Number(a?.ar ?? 0), regions_shape: Number(a?.s ?? 0), cities: Number(b?.n ?? 0), cities_ar: Number(b?.ar ?? 0), cities_pop: Number(b?.p ?? 0) };
      });
    },

    async search(text: string, f: SearchFilter = {}): Promise<SearchResult> {
      const limit = Math.min(200, f.limit ?? 40);
      let words = norm(text, true).split(' ').filter(Boolean);
      const empty: SearchResult = { hits: [], lists: [], corrected: false };
      if (!words.length) return empty;
      if (!f.kind) { const work = await jobHint(words); if (work) { const co = await companyHint(words.filter((x) => !JOB_WORD.test(x))); return { hits: [], lists: [work, ...(co ? [co] : [])], corrected: false }; } }
      const hint = (!f.kind || f.kind === 'company') ? await companyHint(words) : null;
      let kind = f.kind, listOf: Kind | null = null;
      const lead = WORDS[words[0]!];
      if (lead && words.length > 1) {
        const rest = words.slice(1); while (rest.length > 1 && JOIN.has(rest[0]!)) rest.shift();
        // "New York state" style names keep their own words; the type word only narrows when something is left
        words = rest; if (lead[1]) listOf = lead[0]; else kind ??= lead[0];
      }
      const lists: ListHint[] = [];
      if (listOf && listOf !== 'company') {
        for (const h of await exact(words.join(' '))) {
          if (h.kind === 'c') { const c = (await all()).find((x) => x.id === h.ref); if (c && listOf !== 'country') lists.push({ type: listOf === 'region' ? 'regions' : 'cities', id: c.id, scope: 'country', count: listOf === 'region' ? c.region_count : c.city_count, name_en: c.name_en, name_ar: c.name_ar }); }
          if (h.kind === 'r' && listOf === 'city') { const r = await api.region(h.ref); if (r) lists.push({ type: 'cities', id: r.id, scope: 'region', count: r.city_count, name_en: r.name_en, name_ar: r.name_ar }); }
        }
        if (listOf === 'country') {
          const q = words.join(' ');
          for (const c of await api.continents()) if ([norm(c.name_ar), norm(c.name_en)].includes(q) || norm(c.name_ar).replace('قاره ', '') === q) lists.push({ type: 'countries', id: c.id, scope: 'continent', count: c.countries, name_en: c.name_en, name_ar: c.name_ar });
        }
        lists.sort((a, b) => b.count - a.count); lists.splice(4);
      }
      if (hint) lists.unshift(hint);
      if (listOf === 'company') kind ??= 'company';
      const q = words.join(' ');
      let refs = await prefix(q, kind, limit * 6);
      let hits = await hydrate(refs, f);
      // "بني سويف مصر" / "springfield in illinois": the end of the text names the place to look inside
      if (!hits.length && !hint && words.length > 1) {
        for (let k = words.length - 1; k >= 1 && !hits.length; k--) {
          const scope = await exact(words.slice(k).join(' ')); if (!scope.length) continue;
          const head = words.slice(0, k).filter((w, i, a) => !(i === a.length - 1 && a.length > 1 && JOIN.has(w)));
          const inC = new Set(scope.filter((s) => s.kind === 'c').map((s) => s.ref)), inR = new Set(scope.filter((s) => s.kind === 'r').map((s) => s.ref));
          const got = await hydrate(await prefix(head.join(' '), kind, 3000), f);
          hits = got.filter((h) => (h.country_id && inC.has(h.country_id)) || (h as any).region_id && inR.has((h as any).region_id));
        }
      }
      let corrected = false;
      const exactHit = refs.some((r) => r.norm === q && Number(r.whole));
      const weak = hits.length > 0 && !exactHit && q.length >= 4 && Math.max(...refs.map((r) => Number(r.w))) < 600;
      const none = !hits.length, heard = (none || weak) && !hint && (!kind || kind === 'company') ? await sound(q) : null;
      if ((!hits.length && !hint && q.length >= 3) || (weak && !hint)) {
        const max = q.length <= 4 ? 1 : q.length <= 8 ? 2 : 3;
        const pool = await (fuzzyP ??= db.all(`SELECT norm, kind, ref, w FROM search_names WHERE whole = 1 AND w >= 450`));
        const near: (Row & { d: number })[] = [];
        for (const r of pool) {
          const n = r.norm as string;
          if (Math.abs(n.length - q.length) > max || (kind && KIND[r.kind] !== kind)) continue;
          const d = distance(q, n, max);
          if (d <= max) near.push({ ...r, d });
        }
        near.sort((a, b) => a.d - b.d || Number(b.w) - Number(a.w));
        const close = weak ? near.filter((r) => r.d === 1 && Number(r.w) >= 600) : near;
        const guess = (await hydrate(close.slice(0, 60) as any, f)).map((h) => ({ ...h, fuzzy: true }));
        corrected = guess.length > 0;
        const had = new Set(guess.map((h) => h.kind + h.id));
        hits = [...guess, ...hits.filter((h) => !had.has(h.kind + h.id))];
      }
      if (heard) { const h = await hydrate([{ kind: 'k', ref: String(heard), w: 1, norm: q, whole: 1 }], f); if (h.length) { const rest = hits.filter((x) => !(x.kind === 'company' && x.id === String(heard))); hits = none ? [...h, ...rest] : [...rest.slice(0, 1), ...h, ...rest.slice(1)]; corrected ||= none; } }
      return { hits: hits.slice(0, limit).map(({ region_id, ...h }: any) => h), lists, corrected };
    },
  };

  Object.assign(api, askApi({ api: api as unknown as Api, countries: all, industries: co.industriesRaw, sectors, exact: (q) => exact(q), sound, one: async (s, p) => (await db.all(s, p))[0] }));
  const KIND: Record<string, Kind> = { c: 'country', r: 'region', t: 'city', k: 'company' };
  const CODE: Record<Kind, string> = { country: 'c', region: 'r', city: 't', company: 'k' };
  type Ref = { kind: string; ref: string; w: number; norm: string; whole: number };
  const exact = async (q: string) => (await db.all(`SELECT * FROM search_names WHERE norm = ? AND whole = 1 AND kind IN ('c','r') ORDER BY w DESC LIMIT 8`, [q])) as Ref[];
  async function prefix(q: string, kind: Kind | undefined, limit: number): Promise<Ref[]> {
    const p: Param[] = [q, q + TOP]; if (kind) p.push(CODE[kind]);
    const rows = (await db.all(`SELECT * FROM search_names WHERE norm >= ? AND norm < ? ${kind ? 'AND kind = ?' : ''} ORDER BY CASE WHEN norm = ? THEN 0 ELSE 1 END, w DESC LIMIT ?`, [...p, q, limit * 2])) as Ref[];
    const score = (r: Ref) => Number(r.w) + (r.norm === q ? (Number(r.whole) ? 400 : 150) : Number(r.whole) ? 60 : 0);
    const best = new Map<string, Ref & { s: number }>();
    for (const r of rows) { const k = r.kind + r.ref, s = score(r), o = best.get(k); if (!o || s > o.s) best.set(k, { ...r, s }); }
    return [...best.values()].sort((a, b) => b.s - a.s).slice(0, limit);
  }
  /** "شركات الأدوية في مصر", "أكبر البنوك في ألمانيا", "software companies in Dubai": a sector and places, if every word is understood. */
  async function companyHint(input: string[]): Promise<ListHint | null> {
    let w = [...input]; const p: Record<string, string> = {}; let said = false;
    const take = (re: RegExp) => { const n = w.length; w = w.filter((x) => !re.test(x)); return w.length < n; };
    if (take(/^(اكبر|اهم|افضل|biggest|largest|top)$/)) p.sort = 'size';
    if (take(/^(شركات|شركه|companies|company)$/)) said = true;
    if (/(^| )(عن بعد|ريموت|remote|remotely)( |$)/.test(w.join(' '))) { p.remote = '1'; said = true; w = w.join(' ').replace(/(^| )((بتوظف|توظف|hiring|hire|that hire) )?(عن بعد|ريموت|remote|remotely)(?= |$)/, ' ').trim().split(' ').filter(Boolean); }
    const words = await sectors(); let name: { ar: string[]; en: string[] } = { ar: [], en: [] };
    const trim = () => { while (w.length && JOIN.has(w[0]!)) w.shift(); };
    trim();
    for (let k = Math.min(5, w.length); k >= 1; k--) { const v = words.get(w.slice(0, k).join(' ')); if (v) { if (v.startsWith('#')) p.industry = v.slice(1); else p.sub = v; w = w.slice(k); break; } }
    if (!p.industry && !p.sub && !said) return null;
    if (w[0] === 'companies') w.shift();
    trim();
    if (w.length) {
      const place = async (x: string): Promise<boolean> => {
        if (/^(خليج|gulf)$/.test(x)) { p.group = 'gulf'; name.ar.push('الخليج'); name.en.push('Gulf'); return true; }
        for (const c of await api.continents()) if ([norm(c.name_ar), norm(c.name_en)].includes(x)) { p.continent = c.id; name.ar.push(c.name_ar); name.en.push(c.name_en); return true; }
        const hit = (await exact(x)); const c = hit.find((h) => h.kind === 'c'), r = hit.find((h) => h.kind === 'r');
        if (c) { if (p.country) p.also = p.also ? p.also + ',' + c.ref : c.ref; else p.country = c.ref; const y = (await all2()).get(c.ref)!; name.ar.push(y.name_ar); name.en.push(y.name_en); return true; }
        if (r) { const y = (await api.region(r.ref))!; p.region = r.ref; p.country = y.country_id; name.ar.push(y.name_ar ?? y.name_en); name.en.push(y.name_en); return true; }
        const t = (await db.all(`SELECT t.id, t.country_id, t.name_en, t.name_ar FROM search_names s JOIN cities t ON t.id = CAST(s.ref AS INTEGER) WHERE s.norm = ? AND s.whole = 1 AND s.kind = 't' ORDER BY s.w DESC LIMIT 1`, [x]))[0];
        if (t) { p.city = String(t.id); p.country = t.country_id; name.ar.push(t.name_ar ?? t.name_en); name.en.push(t.name_en); return true; }
        return false;
      };
      const joined = w.join(' ');
      if (!(await place(joined))) {
        name = { ar: [], en: [] };
        const parts = joined.replace(/ and /g, ' و').split(/ و(?=\S)/).map((x) => x.replace(/^ال(?=.{3})/, '').trim());
        if (parts.length < 2 || parts.length > 5) return null;
        for (const x of parts) if (!(await place(x))) return null;
      }
    } else if (!p.industry && !p.sub && !p.remote) return null;
    const ind = await co.industriesRaw(), s = p.sub ? ind.flatMap((i) => i.subs).find((x) => x.slug === p.sub) : p.industry ? ind.find((x) => x.slug === p.industry) : null;
    if (p.city) delete p.country; if (p.region) delete p.country;
    const { total } = await co.companies({ ...(p as any), limit: 1 });
    return { type: 'companies', scope: 'filter', id: Object.values(p).join('-'), count: total, params: p, name_ar: [s?.name_ar ?? 'شركات', p.remote && 'بتوظّف عن بعد', name.ar.join(' و')].filter(Boolean).join('، '), name_en: [s?.name_en ?? 'Companies', p.remote && 'hiring remotely', name.en.join(' & ')].filter(Boolean).join(', ') };
  }
  /** "وظائف خدمة عملاء في مصر", "remote accountant jobs": a kind of work and a place, for the jobs page. */
  async function jobHint(input: string[]): Promise<ListHint | null> {
    const p: Record<string, string> = {}; let w = input.filter((x) => !JOB_WORD.test(x)); if (w.length === input.length) return null; const s0 = w.join(' '); if (/(^| )(عن بعد|ريموت|remote)( |$)/.test(s0)) { p.work = 'remote'; w = s0.replace(/(^| )(عن بعد|ريموت|remote)(?= |$)/, ' ').trim().split(' ').filter(Boolean); }
    w = w.filter((x, i) => !(JOIN.has(x) && (i === 0 || i === w.length - 1))); let ar = '', en = '';
    const clean = (x: string[]) => x.filter((y) => !JOIN.has(y)).join(' '), place = async (b: string): Promise<boolean> => { if (/^(خليج|gulf)$/.test(b)) { p.group = 'gulf'; ar = 'الخليج'; en = 'Gulf'; return true; } const h = await exact(b), c = h.find((x) => x.kind === 'c'), r = h.find((x) => x.kind === 'r'); if (c) { p.country = c.ref; const y = (await all2()).get(c.ref)!; ar = y.name_ar; en = y.name_en; return true; } if (r) { const y = (await api.region(r.ref))!; p.region = r.ref; p.country = y.country_id; ar = y.name_ar ?? y.name_en; en = y.name_en; return true; } return false; };
    let a = clean(w); for (let k = 0; k < w.length; k++) { const b = clean(w.slice(k)); if (b && (await place(b))) { a = clean(w.slice(0, k)); break; } }
    const f = a ? sayField(a) : null, y = JOB_FIELDS.find((x) => x[0] === f); if (f) p.field = f; else if (a) p.q = a;
    return { type: 'jobs', scope: 'filter', id: Object.values(p).join('-') || 'all', count: (await api.jobs({ ...p, limit: 1 })).total, params: p, name_ar: ['وظائف', y?.[1] ?? a, p.work && 'عن بعد', ar].filter(Boolean).join('، '), name_en: ['Jobs', y?.[2] ?? a, p.work && 'remote', en].filter(Boolean).join(', ') };
  }
  /** Arabic spellings of foreign names: "اورانج" finds Orange. The best known company that sounds the same wins. */
  let soundP: Promise<Map<string, [number, number, string][]>> | null = null;
  async function sound(q: string): Promise<number | null> {
    if (!/[\u0621-\u064a]/.test(q)) return null; const k = sounds(q); if (k.length < 2) return null;
    const m = await (soundP ??= db.all(`SELECT k.id, k.name_en, COALESCE(k.size_class, 0) AS size, k.completeness AS full FROM companies k WHERE k.name_en IS NOT NULL AND (k.size_class >= 3 OR k.logo_url IS NOT NULL)`).then((rows) => { const o = new Map<string, [number, number, string][]>(); for (const r of rows) { const w = coreName(r.name_en).split(' '); for (let i = 1; i <= Math.min(3, w.length); i++) { const z = w.slice(0, i).join(' '), s = sounds(z); if (s.length > 1) (o.get(s) ?? o.set(s, []).get(s)!).push([Number(r.id), Number(r.size) * 100 + Number(r.full) - (i === w.length ? 0 : w.length > i + 1 ? 150 : 90), z]); } } return o; }).catch((e) => { soundP = null; throw e; }));
    const v = soundsFull(q), far = Math.max(1, Math.floor((v.length + 2) / 5)); return (m.get(k) ?? []).map(([id, w, z]) => [id, w, distance(v, soundsFull(z), 6)] as const).filter((x) => x[2] <= far).map(([id, w, d]) => [id, w - 130 * d] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }
  const all2 = async () => new Map((await all()).map((c) => [c.id, c]));
  async function hydrate(refs: Ref[], f: SearchFilter): Promise<Hit[]> {
    const cs = new Map((await all()).map((c) => [c.id, c]));
    const ids = (k: string) => [...new Set(refs.filter((r) => r.kind === k).map((r) => r.ref))];
    const get = async (list: string[], sql: (m: string) => string, cast: (s: string) => Param) => {
      const out = new Map<string, Row>();
      for (let i = 0; i < list.length; i += 400) { const part = list.slice(i, i + 400); for (const r of await db.all(sql(marks(part.length)), part.map(cast))) out.set(String(r.id), r); }
      return out;
    };
    const rm = await get(ids('r'), (m) => `SELECT id, country_id, name_en, name_ar FROM regions WHERE id IN (${m})`, (s) => s);
    const tm = await get(ids('t'), (m) => `SELECT t.id, t.country_id, t.region_id, t.name_en, t.name_ar, t.population, r.name_en AS region_en, r.name_ar AS region_ar FROM cities t LEFT JOIN regions r ON r.id = t.region_id WHERE t.id IN (${m})`, Number);
    const km = await get(ids('k'), (m) => `SELECT k.id, k.country_id, k.region_id, k.name_en, k.name_ar, r.name_en AS region_en, r.name_ar AS region_ar, (SELECT sub_industry_id FROM company_industries i WHERE i.company_id = k.id AND i.is_main = 1 LIMIT 1) AS sub_id FROM companies k LEFT JOIN regions r ON r.id = k.region_id WHERE k.id IN (${m})`, Number);
    const out: Hit[] = [], seen = new Set<string>();
    for (const r of refs) {
      const key = r.kind + r.ref; if (seen.has(key)) continue; seen.add(key);
      const row: Row | undefined = r.kind === 'c' ? cs.get(r.ref) : r.kind === 'r' ? rm.get(r.ref) : r.kind === 'k' ? km.get(r.ref) : tm.get(r.ref);
      if (!row) continue;
      const cid = r.kind === 'c' ? row.id : row.country_id;
      if (f.country && cid !== f.country) continue;
      if (f.continent && cs.get(cid)?.continent_id !== f.continent) continue;
      out.push({ kind: KIND[r.kind]!, id: String(row.id), country_id: cid, name_en: row.name_en ?? row.name_ar, name_ar: row.name_ar, sub_id: num(row.sub_id), population: num(row.population), region_en: row.region_en, region_ar: row.region_ar, region_id: r.kind === 'r' ? row.id : row.region_id } as any);
    }
    return out;
  }
  /** After a place or an activity was added or corrected: the lists held in memory are read again. */
  const refresh = () => { countriesP = null; wordsP = null; fuzzyP = null; soundP = null; refreshSectors(); };
  return Object.assign(api, { refresh }) as typeof api & Ask & { refresh: () => void };
}
const toRegion = (r: Row): Region => ({ ...r, lat: num(r.lat), lon: num(r.lon), city_count: Number(r.city_count), bbox: r.bbox ? JSON.parse(r.bbox) : null }) as Region;
const toCity = (r: Row): City => ({ ...r, id: Number(r.id), lat: Number(r.lat), lon: Number(r.lon), population: num(r.population) }) as City;
export type Api = ReturnType<typeof createApi>;
export { API_METHODS, MATCH_METHODS } from './methods.ts';
export const label = (x: Named, lang: string) => (lang === 'ar' ? x.name_ar || x.name_en : x.name_en);
