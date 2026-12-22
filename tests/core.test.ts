import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, type WritableDb } from '../src/server/db.ts';
import { createApi, type Api } from '../src/core/api.ts';
import { distance, norm } from '../src/core/norm.ts';

const url = process.env.TEST_DB ?? new URL('../data/explorer.sqlite', import.meta.url).pathname;
let db: WritableDb, api: Api;
before(async () => { db = await openDb(url); api = createApi(db); });
after(() => db.close());
const top = async (q: string, f = {}) => { const r = await api.search(q, f); return r.hits[0] && `${r.hits[0].kind}:${r.hits[0].id}`; };

test('normalisation', () => {
  assert.equal(norm('الإسكندرية'), norm('اسكندريه'));
  assert.equal(norm('بنى سويف'), 'بني سويف');
  assert.equal(norm('Banī Suwayf'), 'bani suwayf');
  assert.equal(distance('cairo', 'ciaro', 2), 1);
});
test('counts match the rows', async () => {
  const s = await api.stats(); const c = await api.continents();
  assert.equal(s.continents, 7); assert.equal(s.countries, 250); assert.equal(s.un_members, 193);
  assert.equal(c.reduce((a, x) => a + x.countries, 0), s.countries);
  assert.equal(c.reduce((a, x) => a + x.regions, 0), s.regions);
  assert.equal(c.reduce((a, x) => a + x.cities, 0), s.cities);
});
test('no orphans, no duplicates', async () => {
  const n = async (q: string) => Number((await db.all(q))[0]!.n);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM cities t LEFT JOIN regions r ON r.id = t.region_id WHERE t.region_id IS NOT NULL AND (r.id IS NULL OR r.country_id <> t.country_id)`), 0);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM countries c LEFT JOIN cities t ON t.id = c.capital_city_id WHERE c.capital_city_id IS NOT NULL AND (t.id IS NULL OR t.country_id <> c.id)`), 0);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM (SELECT iso FROM regions WHERE iso IS NOT NULL GROUP BY iso HAVING COUNT(*) > 1) x`), 0);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM cities WHERE lat < -90 OR lat > 90 OR lon < -180 OR lon > 180`), 0);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM countries WHERE population IS NOT NULL AND population_source IS NULL`), 0);
});
test('all 27 Egyptian governorates of the specification', async () => {
  const want = 'القاهرة الجيزة الإسكندرية القليوبية بني-سويف المنيا الفيوم أسيوط سوهاج قنا الأقصر أسوان الشرقية الغربية المنوفية الدقهلية البحيرة كفر-الشيخ دمياط بورسعيد الإسماعيلية السويس شمال-سيناء جنوب-سيناء البحر-الأحمر الوادي-الجديد مطروح'.split(' ').map((x) => 'محافظة ' + x.replace('-', ' ')).sort();
  const r = await api.regions({ country: 'EG' });
  assert.deepEqual(r.map((x) => x.name_ar).sort(), want);
  assert.ok(r.every((x) => x.has_shape && x.iso && x.city_count > 0));
});
test('country page', async () => {
  const e = (await api.country('EG'))!;
  assert.equal(e.capital_ar, 'القاهرة'); assert.equal(e.phone, '+20'); assert.equal(e.currencies[0]!.code, 'EGP');
  assert.equal(e.capital_tz, 'Africa/Cairo'); assert.ok(e.population_year! >= 2024); assert.deepEqual(e.borders.sort(), ['IL', 'LY', 'PS', 'SD']);
  assert.equal(await api.country('ZZ'), null);
});
test('country filters', async () => {
  const ar = await api.countries({ language: 'ara', continent: 'AF' });
  assert.ok(ar.some((c) => c.id === 'EG') && ar.every((c) => c.continent_id === 'AF' && c.languages.some((l) => l.code === 'ara')));
  const eur = await api.countries({ currency: 'EUR', sort: 'population' });
  assert.equal(eur[0]!.id, 'DE');
  assert.ok((await api.countries({ popMin: 1e8 })).every((c) => c.population! >= 1e8));
  assert.equal((await api.countries({ un: 'member' })).length, 193);
  assert.deepEqual((await api.countries({ q: 'السعود' })).map((c) => c.id), ['SA']);
  const asc = await api.countries({ sort: 'gdp', dir: 'asc' }); const v = asc.map((c) => c.gdp_usd).filter((x) => x != null) as number[];
  assert.deepEqual(v, [...v].sort((a, b) => a - b)); assert.equal(asc.at(-1)!.gdp_usd, null);
});
test('cities: paging, filter, sort', async () => {
  const a = await api.cities({ country: 'EG', size: 50 }), b = await api.cities({ country: 'EG', size: 50, page: 2 });
  assert.equal(a.total, (await api.country('EG'))!.city_count); assert.equal(a.rows[0]!.name_ar, 'القاهرة');
  assert.equal(new Set([...a.rows, ...b.rows].map((x) => x.id)).size, 100);
  assert.ok((await api.cities({ country: 'DE', popMin: 500000 })).rows.every((c) => c.population! >= 500000));
  const q = await api.cities({ region: 'EG.18', q: 'سمسطا' }); assert.ok(q.total >= 1 && q.rows.every((c) => c.region_id === 'EG.18'));
  const z = await api.cities({ country: 'EG', sort: 'name', dir: 'asc' }); assert.ok(z.rows[0]!.name_en < z.rows[5]!.name_en);
});
test('search: Arabic, English, short and alternative names', async () => {
  for (const [q, want] of [['مصر', 'country:EG'], ['egypt', 'country:EG'], ['EG', 'country:EG'], ['السعودية', 'country:SA'], ['uae', 'country:AE'], ['usa', 'country:US'], ['بريطانيا', 'country:GB'], ['أمريكا', 'country:US'], ['لندن', 'city:2643743'], ['new york', 'city:5128581'], ['york city', 'city:5128581'], ['دبي', 'region:AE.03'], ['ليماسول', 'region:CY.05']] as const) assert.equal(await top(q), want, q);
  assert.equal(await top('محافظة بني سويف'), 'region:EG.18');
  assert.equal(await top('مدينة بني سويف'), 'city:359173');
  assert.equal(await top('Beni Suef'), 'region:EG.18');
});
test('search: typing mistakes', async () => {
  for (const [q, want] of [['egipt', 'country:EG'], ['germny', 'country:DE'], ['اسكندريا', 'EG.06'], ['السعوديه', 'SA'], ['franse', 'country:FR'], ['ابوظبى', 'AE.01'], ['alexandira', 'EG.06']] as const) { const r = await api.search(q); assert.ok(r.hits.slice(0, 3).some((h) => `${h.kind}:${h.id}` === want || h.id === want), `${q} -> ${JSON.stringify(r.hits.slice(0, 3).map((h) => h.id + h.name_en))}`); }
  assert.equal((await api.search('xqzjwvkpt')).hits.length, 0);
  assert.equal((await api.search('  ')).hits.length, 0);
  assert.equal((await api.search(`'; DROP TABLE cities; --`)).lists.length, 0);
});
test('search: places inside places and lists', async () => {
  assert.equal((await api.search('محافظات السعودية')).lists[0]!.count, 13);
  assert.deepEqual((await api.search('مدن في بني سويف')).lists.map((l) => l.scope), ['region']);
  assert.equal((await api.search('دول أفريقيا')).lists[0]!.id, 'AF');
  assert.equal((await api.search('cities in germany')).lists[0]!.id, 'DE');
  const r = await api.search('ناصر بني سويف'); assert.equal(r.hits[0]!.id, '358600');
  const s = await api.search('alexandria usa'); assert.ok(s.hits.length && s.hits.every((h) => h.country_id === 'US'));
  assert.ok((await api.search('san', { country: 'CR' })).hits.every((h) => h.country_id === 'CR'));
});
test('nearby', async () => {
  const c = (await api.city(359173))!; const n = await api.nearby(c.lat, c.lon, 10, c.id);
  assert.equal(n.length, 10); assert.ok(n.every((x, i) => i === 0 || x.distance! >= n[i - 1]!.distance!)); assert.ok(n[0]!.distance! < 30);
  assert.ok((await api.nearby(-48, -123, 3)).length <= 3);
});
test('every country gives a page, and speed is fine', async () => {
  const cs = await api.countries(); const t = performance.now();
  for (const c of cs) { await api.regions({ country: c.id }); await api.cities({ country: c.id }); await api.hubs(c.id); }
  const ms = (performance.now() - t) / cs.length; assert.ok(ms < 60, `${ms} ms per country`);
});
