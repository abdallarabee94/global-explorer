import { readFileSync, writeFileSync } from 'node:fs';
import type { WritableDb } from '../src/server/db.ts';
import type { Param } from '../src/core/types.ts';
import { norm, starts } from '../src/core/norm.ts';
import { boardText, sourceKey } from '../src/core/jobsync.ts';

export async function loadCompanies(db: WritableDb, root: string, at: string) {
  const comp = JSON.parse(readFileSync(root + 'pipeline/out/companies.json', 'utf8')) as any[];
  const ind: Param[][] = [], sub: Param[][] = [], sid = new Map<string, number>();
  for (const l of readFileSync(root + 'pipeline/industries.txt', 'utf8').split('\n').filter((x) => x.trim())) {
    if (l.startsWith('#')) { const [slug, ar, en] = l.slice(1).trim().split('|'); ind.push([ind.length + 1, slug!, ar!, en!, ind.length]); } else { const [slug, ar, en] = l.split('|'); sid.set(slug!, sub.length + 1); sub.push([sub.length + 1, ind.length, slug!, ar!, en!, sub.length]); }
  }
  const k: Param[][] = [], ci: Param[][] = [], w: Param[][] = [], c: Param[][] = [], p: Param[][] = [], n: Param[][] = [], fi: Param[][] = [], fa: Param[][] = [];
  const jobs = JSON.parse(readFileSync(root + 'pipeline/out/boards.json', 'utf8')) as { boards: { system: string; region: string | null; board: string; name: string; company: number | null; match: string | null }[]; careers: Record<string, [string, string]> };
  for (const x of comp) {
    const cp = jobs.careers[x.id]; if (cp && !x.sites.some((s: string[]) => s[0] === 'careers')) { x.sites.push(['careers', cp[0], 'career_ops']); x.complete += 10; }
    for (const f of x.fin) fi.push([fi.length + 1, x.id, ...f]);
    if (x.cik && x.src !== 'sec_largest') fa.push([x.id, 'registry_no', `CIK ${String(x.cik).padStart(10, '0')}`, null, 'sec_largest', `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${String(x.cik).padStart(10, '0')}&type=10-K`, at]);
    if (x.founded) fa.push([x.id, 'founded_year', String(x.founded), null, 'sp500', 'https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', at]);
    if (x.place_method === 'sp500') fa.push([x.id, 'city_id', String(x.city), null, 'sp500', 'https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', at]);
    const all = new Set([x.cc, ...Object.keys(x.presence)].filter(Boolean)), multi = x.worldwide || all.size > 1 ? 1 : 0;
    k.push([x.id, x.name, x.name_ar, norm(x.name), x.wikidata, x.cc, x.region ?? null, x.city ?? null, x.city ? null : x.city_text ?? null, x.place_method === 'sp500' ? 'source' : x.place_method ?? 'source', x.desc, x.desc_src, x.cap, x.size, x.worldwide, multi, all.size || null, x.isin, x.exchange, x.ticker, x.remote, x.remote_region, x.logo, x.aliases.length ? JSON.stringify(x.aliases) : null, x.complete, x.src, x.src_url, x.remote_date ?? x.src_date ?? null, at, at, x.cik ? `CIK ${String(x.cik).padStart(10, '0')}` : null, x.founded ?? null]);
    Object.entries(x.subs).forEach(([s, m], i) => ci.push([x.id, sid.get(s)!, i === 0 ? 1 : 0, m as string]));
    for (const [kind, url, src] of x.sites) w.push([w.length + 1, x.id, kind, url, src]);
    for (const [kind, value, src, su] of x.contacts) c.push([c.length + 1, x.id, kind, value, src, su]);
    for (const [cc, src] of Object.entries(x.presence)) p.push([x.id, cc, src as string]);
    const wt = x.cap ? 150 + x.cap * 70 : 260 + Math.min(200, all.size * 12) + (x.worldwide ? 60 : 0), idx = new Map<string, number>();
    for (const name of [x.name, x.name_ar, ...x.aliases]) if (name) starts(norm(name)).slice(0, 4).forEach((s, i) => { if (i === 0 || s.length > 3) idx.set(s, Math.max(idx.get(s) ?? 0, i ? 0 : 1)); });
    if (x.ticker && /^[A-Z]{2,5}$/.test(x.ticker)) idx.set(x.ticker.toLowerCase(), 1);
    for (const [s, whole] of idx) n.push([s, 'k', String(x.id), wt, whole]);
  }
  const boards: Param[][] = jobs.boards.map((b, i) => [sourceKey(b), b.company, b.system, boardText(b), b.region, b.name, b.match, i + 1, 1]), s = (JSON.parse(readFileSync(root + 'pipeline/sources.json', 'utf8')) as any[]).find((x) => x.id === 'career_ops');
  if (db.engine === 'sqlite') writeFileSync(root + 'data/job-boards.json', JSON.stringify({ source: [s.id, s.name, s.url, s.licence, s.licence_url, s.version, at, s.used_for_ar, s.used_for_en, s.obtained_via], boards }));
  await db.tx(async () => {
    await db.insert('industries', ['id', 'slug', 'name_ar', 'name_en', 'sort'], ind);
    await db.insert('sub_industries', ['id', 'industry_id', 'slug', 'name_ar', 'name_en', 'sort'], sub);
    await db.insert('companies', ['id', 'name_en', 'name_ar', 'norm', 'wikidata', 'country_id', 'region_id', 'city_id', 'city_text', 'place_method', 'description_en', 'description_source', 'size_class', 'size_band', 'worldwide', 'is_multinational', 'countries_count', 'isin', 'stock_exchange', 'ticker', 'remote_policy', 'remote_region', 'logo_url', 'aliases', 'completeness', 'source_id', 'source_url', 'source_date', 'created_at', 'updated_at', 'registry_no', 'founded_year'], k);
    await db.insert('company_industries', ['company_id', 'sub_industry_id', 'is_main', 'method'], ci);
    await db.insert('company_websites', ['id', 'company_id', 'kind', 'url', 'source_id'], dedupe(w, [1, 2, 3]));
    await db.insert('company_contacts', ['id', 'company_id', 'kind', 'value', 'source_id', 'source_url'], dedupe(c, [1, 2, 3]));
    await db.insert('company_presence', ['company_id', 'country_id', 'source_id'], p);
    await db.insert('company_financials', ['id', 'company_id', 'metric', 'fiscal_year', 'amount', 'currency', 'source_id', 'source_url'], dedupe(fi, [1, 2, 3, 6]));
    await db.insert('company_facts', ['company_id', 'field', 'value', 'year', 'source_id', 'source_url', 'at'], fa);
    await db.insert('search_names', ['norm', 'kind', 'ref', 'w', 'whole'], n);
    await db.insert('job_sources', ['id', 'company_id', 'system', 'board', 'region', 'name', 'match_method', 'sort', 'active'], boards);
    if (db.engine === 'postgres') for (const t of ['industries', 'sub_industries', 'companies', 'company_websites', 'company_contacts', 'company_financials']) await db.exec(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), (SELECT MAX(id) FROM ${t}))`);
  });
}
const dedupe = (r: Param[][], on: number[]) => { const s = new Set<string>(); return r.filter((x) => { const k = on.map((i) => x[i]).join('\0'); return s.has(k) ? false : (s.add(k), true); }); };
