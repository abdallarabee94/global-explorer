/** Stage 2: pipeline/out/*.json -> database. Usage: node pipeline/build-db.ts [data/explorer.sqlite | postgres://...] */
import { loadExtras } from '../src/server/main.ts';
import { readFileSync } from 'node:fs';
import { openDb } from '../src/server/db.ts';
import { migrate } from '../src/server/migrate.ts';
import { norm, starts } from '../src/core/norm.ts';
import { loadCompanies } from './load-companies.ts';

const root = new URL('..', import.meta.url).pathname;
const url = process.argv[2] ?? root + 'data/explorer.sqlite';
const J = (n: string) => JSON.parse(readFileSync(`${root}pipeline/${n}.json`, 'utf8'));
const at = process.env.RETRIEVED_AT ?? '2026-12-22';
const db = await openDb(url);
const ran = await migrate(db, root + 'db/migrations');
if (ran.length) console.log('migrations:', ran.join(', '));
if ((await db.all('SELECT COUNT(*) AS n FROM countries'))[0]!.n > 0) { console.log('places are already loaded; delete the database file to rebuild'); process.exit(0); }

const [conts, countries, regions, cities, hubs, sources] = [J('out/continents'), J('out/countries'), J('out/regions'), J('out/cities'), J('out/transport'), J('sources')];
const b = (v: any) => (v == null ? null : v ? 1 : 0);
const rc: Record<string, number> = {}, cc: Record<string, number> = {}, rcity: Record<string, number> = {};
for (const r of regions) rc[r.country] = (rc[r.country] ?? 0) + 1;
for (const c of cities) { cc[c[1]] = (cc[c[1]] ?? 0) + 1; if (c[2]) rcity[`${c[1]}.${c[2]}`] = (rcity[`${c[1]}.${c[2]}`] ?? 0) + 1; }

const idx = new Map<string, [string, string, string, number, number]>();
const add = (kind: string, ref: string, w: number, names: (string | null | undefined)[]) => {
  for (const name of names) {
    if (!name) continue;
    starts(norm(name)).forEach((s, i) => {
      const k = `${s}\0${kind}\0${ref}`, whole = i === 0 ? 1 : 0, o = idx.get(k);
      if (!o || whole > o[4]) idx.set(k, [s, kind, ref, w, whole]);
    });
  }
};
const lg = (n: number | null) => Math.round(Math.log10((n ?? 0) + 1) * 100);
const PRE = /^(محافظة|منطقة|إمارة|ولاية|مقاطعة|إقليم) /;
for (const c of countries) add('c', c.id, 900 + Math.round(lg(c.population) / 4), [c.name_ar, c.name_en, c.official_ar, c.official_en, ...c.native, ...c.aliases, c.iso3]);
for (const r of regions) add('r', r.id, 600 + Math.min(200, r.iso ? 60 : 0) + (rcity[r.id] ? 20 : 0), [r.name_ar, r.name_ar?.replace(PRE, ''), r.name_en, ...r.aliases, ...r.aliases.map((a: string) => a.replace(PRE, ''))]);
for (const c of cities) add('t', String(c[0]), lg(c[7]), [c[4], c[3], ...c[9]]);

await db.tx(async () => {
  const cur = new Map(), lan = new Map();
  for (const c of countries) { for (const x of c.currencies) cur.set(x.code, x); for (const x of c.languages) lan.set(x.code, x); }
  await db.insert('data_sources', ['id', 'name', 'url', 'licence', 'licence_url', 'version', 'retrieved_at', 'used_for_ar', 'used_for_en', 'obtained_via'], sources.map((s: any) => [s.id, s.name, s.url, s.licence, s.licence_url, s.version, at, s.used_for_ar, s.used_for_en, s.obtained_via]));
  await db.insert('continents', ['id', 'name_en', 'name_ar', 'sort'], conts.map((c: any, i: number) => [c.id, c.name_en, c.name_ar, i]));
  await db.insert('countries', ['id', 'iso3', 'iso_num', 'geoname_id', 'continent_id', 'subregion_en', 'subregion_ar', 'name_en', 'name_ar', 'official_en', 'official_ar', 'capital_en', 'capital_city_id', 'population', 'population_year', 'population_source', 'gdp_usd', 'gdp_year', 'area_km2', 'lat', 'lon', 'landlocked', 'un_member', 'independent', 'phone', 'tld', 'income_group', 'note_ar', 'note_en', 'region_count', 'city_count', 'verified_at'],
    countries.map((c: any) => [c.id, c.iso3, c.iso_num, c.geoname_id, c.continent, c.subregion_en, c.subregion_ar, c.name_en, c.name_ar, c.official_en, c.official_ar, c.capital_en, c.capital_city, c.population, c.population_year, c.population ? c.population_src : null, c.gdp_usd, c.gdp_year, c.area_km2, c.lat, c.lon, b(c.landlocked), b(c.un_member), b(c.independent), c.phone, c.tld.join(' ') || null, c.income_group, c.note_ar, c.note_en, rc[c.id] ?? 0, cc[c.id] ?? 0, at]));
  await db.insert('currencies', ['code', 'name_en', 'name_ar', 'symbol'], [...cur.values()].map((x) => [x.code, x.name_en, x.name_ar, x.symbol ?? null]));
  await db.insert('languages', ['code', 'name_en', 'name_ar'], [...lan.values()].map((x) => [x.code, x.name_en, x.name_ar ?? null]));
  await db.insert('country_currencies', ['country_id', 'currency_code'], countries.flatMap((c: any) => c.currencies.map((x: any) => [c.id, x.code])));
  await db.insert('country_languages', ['country_id', 'language_code'], countries.flatMap((c: any) => c.languages.map((x: any) => [c.id, x.code])));
  await db.insert('country_timezones', ['country_id', 'tz', 'is_capital'], countries.flatMap((c: any) => c.timezones.map((x: string) => [c.id, x, x === c.capital_tz ? 1 : 0])));
  await db.insert('country_borders', ['country_id', 'neighbour_id'], countries.flatMap((c: any) => c.borders.map((x: string) => [c.id, x])));
  await db.insert('regions', ['id', 'country_id', 'iso', 'name_en', 'name_ar', 'type_en', 'lat', 'lon', 'bbox', 'has_shape', 'wikidata', 'city_count', 'verified_at'], regions.map((r: any) => [r.id, r.country, r.iso, r.name_en, r.name_ar, r.type_en, r.lat, r.lon, r.bbox ? JSON.stringify(r.bbox) : null, b(r.has_shape), r.wikidata ?? null, rcity[r.id] ?? 0, at]));
  await db.insert('cities', ['id', 'country_id', 'region_id', 'name_en', 'name_ar', 'name_ar_source', 'lat', 'lon', 'population', 'tz'], cities.map((c: any) => [c[0], c[1], c[2] ? `${c[1]}.${c[2]}` : null, c[3], c[4], c[10], c[5], c[6], c[7], c[8]]));
  await db.insert('transport_hubs', ['kind', 'country_id', 'name_en', 'name_ar', 'iata', 'size', 'lat', 'lon', 'rank'], hubs.map((h: any) => [h[0], h[1], h[3] || h[2], h[4], h[5], h[6], h[7], h[8], h[9]]));
  const fs = { country: { names: 'cldr world_countries', capital: 'world_countries geonames', population: 'worldbank geonames', gdp: 'worldbank', area: 'world_countries', currency: 'world_countries cldr', language: 'world_countries cldr', phone: 'world_countries', codes: 'world_countries', borders: 'world_countries', time: 'geonames', income: 'natural_earth', shape: 'natural_earth', flag: 'flag_icons' }, region: { names: 'geonames cldr natural_earth', codes: 'iso_codes', shape: 'natural_earth' }, city: { names: 'geonames natural_earth manual', population: 'geonames', location: 'geonames', time: 'geonames' }, hub: { all: 'natural_earth' } };
  await db.insert('field_sources', ['entity', 'field', 'source_id'], Object.entries(fs).flatMap(([e, m]) => Object.entries(m).flatMap(([f, s]) => (s as string).split(' ').map((x) => [e, f, x]))));
  await db.insert('search_names', ['norm', 'kind', 'ref', 'w', 'whole'], [...idx.values()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)));
  await db.insert('update_logs', ['source_id', 'job', 'started_at', 'finished_at', 'status', 'rows_ok'], [[null, 'initial_places', at, at, 'ok', countries.length + regions.length + cities.length + hubs.length]]);
});
await loadCompanies(db, root, at); await loadExtras(db, root + 'data/extras.json');
for (const t of ['continents', 'countries', 'regions', 'cities', 'transport_hubs', 'companies', 'company_websites', 'company_contacts', 'company_presence', 'search_names']) console.log(t, (await db.all(`SELECT COUNT(*) AS n FROM ${t}`))[0]!.n);
await db.close();
