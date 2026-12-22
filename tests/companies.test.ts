import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, type WritableDb } from '../src/server/db.ts';
import { buildServer } from '../src/server/main.ts';
import { createApi, type Api } from '../src/core/api.ts';
const url = process.env.TEST_DB ?? new URL('../data/explorer.sqlite', import.meta.url).pathname;
let db: WritableDb, api: Api; before(async () => { db = await openDb(url); api = createApi(db); }); after(() => db.close());
const n = async (q: string) => Number((await db.all(q))[0]!.n);
test('every company and every fact has a source; nothing points nowhere', async () => {
  assert.ok(await n('SELECT COUNT(*) AS n FROM companies') > 60000);
  for (const q of [`companies k LEFT JOIN data_sources s ON s.id = k.source_id WHERE s.id IS NULL`, `company_contacts WHERE source_url = '' OR value = ''`, `companies k LEFT JOIN regions r ON r.id = k.region_id WHERE k.region_id IS NOT NULL AND r.country_id <> k.country_id`, `companies k JOIN cities t ON t.id = k.city_id WHERE t.country_id <> k.country_id`, `companies k JOIN cities t ON t.id = k.city_id WHERE k.region_id IS NOT NULL AND t.region_id <> k.region_id`, `company_websites WHERE url NOT LIKE 'http%'`, `companies WHERE status = 'verified'`]) assert.equal(await n(`SELECT COUNT(*) AS n FROM ${q}`), 0, q);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM company_contacts WHERE kind IN ('email','hr_email','phone') AND source_id <> 'user'`), 0, 'no source gives e-mails or phones, so none may appear');
  assert.equal(await n(`SELECT COUNT(*) AS n FROM company_financials WHERE source_id NOT IN ('sec_largest', 'sp500') OR source_url IS NULL OR currency IS NULL OR fiscal_year < 2024`), 0, 'every figure has its source, year and currency'); assert.equal(await n(`SELECT COUNT(*) AS n FROM jobs`), 0);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM (SELECT norm, country_id FROM companies WHERE country_id IS NOT NULL AND source_id = 'finance_database' GROUP BY norm, country_id HAVING COUNT(*) > 1) x`), 0);
});
test('sector counts add up in the world and in a country', async () => {
  for (const f of [{}, { country: 'EG' }, { region: 'EG.18' }]) { const i = await api.industries(f); const s = i.flatMap((x) => x.subs).find((x) => x.slug === 'universities')!; assert.equal(s.n, (await api.companies({ ...f, sub: 'universities' })).total); const h = i.find((x) => x.slug === 'health')!; assert.equal(h.n, (await api.companies({ ...f, industry: 'health' })).total); }
});
test('filters', async () => {
  const hq = await api.companies({ country: 'EG', rel: 'hq', limit: 200 }), any = await api.companies({ country: 'EG' }); assert.ok(hq.total > 200 && any.total > hq.total); assert.ok(hq.rows.every((c) => c.country_id === 'EG'));
  const both = await api.companiesFull({ country: 'EG', also: 'SA', limit: 100 }); assert.ok(both.total > 10); for (const c of both.rows) { const all = [c.country_id, ...c.presence]; assert.ok(all.includes('EG') && all.includes('SA')); }
  const remote = await api.companies({ remote: '1', limit: 200 }); assert.ok(remote.total > 800 && remote.rows.every((c) => c.remote_policy));
  assert.ok((await api.companies({ sub: 'pharma', continent: 'AF' })).total > 5); assert.ok((await api.companies({ group: 'gulf' })).total > 500);
  const s = await api.companies({ country: 'US', sort: 'size', limit: 200 }); const v = s.rows.map((c) => c.size_class ?? 0); assert.deepEqual(v, [...v].sort((a, b) => b - a));
  assert.equal((await api.companies({ sub: 'nope' })).total, 0); assert.equal((await api.companies({ ids: '' })).total, 0);
  const p1 = await api.companies({ country: 'DE', limit: 50 }), p2 = await api.companies({ country: 'DE', limit: 50, page: 2 }); assert.equal(new Set([...p1.rows, ...p2.rows].map((c) => c.id)).size, 100);
});
test('the search sentences of the specification', async () => {
  const h = async (q: string) => (await api.search(q)).lists.find((l) => l.type === 'companies');
  const eq = async (q: string, p: object) => { const x = await h(q); assert.ok(x, q); assert.deepEqual(x.params, p, q); const { total } = await api.companies(p); assert.equal(x.count, total); return total; };
  assert.ok(await eq('شركات الأدوية في مصر', { sub: 'pharma', country: 'EG' }) > 5); assert.ok(await eq('شركات المقاولات في السعودية', { sub: 'contracting', country: 'SA' }) > 5);
  await eq('شركات التكنولوجيا في الإمارات', { industry: 'tech', country: 'AE' }); assert.ok(await eq('أكبر البنوك في ألمانيا', { sort: 'size', sub: 'banks', country: 'DE' }) > 10);
  await eq('شركات خدمة العملاء في أمريكا', { sub: 'customer-service', country: 'US' }); await eq('شركات التكنولوجيا في القاهرة', { industry: 'tech', region: 'EG.11' }); await eq('شركات المقاولات في بني سويف', { sub: 'contracting', region: 'EG.18' });
  await eq('شركات الفوركس في قبرص', { sub: 'forex', country: 'CY' }); assert.ok(await eq('شركات البرمجيات عن بعد', { remote: '1', sub: 'software' }) >= 0); assert.ok(await eq('شركات الأدوية في أفريقيا', { sub: 'pharma', continent: 'AF' }) > 5);
  await eq('شركات الشحن في دبي', { sub: 'freight', region: 'AE.03' }); assert.ok(await eq('شركات في مصر والسعودية', { country: 'EG', also: 'SA' }) > 10); await eq('بنوك الخليج', { sub: 'banks', group: 'gulf' });
  await eq('software companies in germany', { sub: 'software', country: 'DE' }); await eq('banks in egypt and saudi arabia', { sub: 'banks', country: 'EG', also: 'SA' }); await eq('جامعات بني سويف', { sub: 'universities', region: 'EG.18' });
  assert.equal(await h('شركات زعبلاوي'), undefined); assert.equal(await h('بني سويف'), undefined);
});
test('company names: found, and places still come first', async () => {
  assert.match((await api.search('vodafone')).hits[0]!.name_en, /Vodafone/); assert.match((await api.search('مصر للبترول')).hits[0]!.name_en, /Misr Petroleum/); assert.equal((await api.search('مصر')).hits[0]!.id, 'EG');
  assert.ok((await api.search('orange', { kind: 'company' })).hits.every((x) => x.kind === 'company')); assert.ok((await api.search('microsft')).hits.slice(0, 5).some((x) => /^Microsoft/.test(x.name_en)));
});
test('company page', async () => {
  const id = Number((await api.search('vodafone group', { kind: 'company' })).hits[0]!.id), c = (await api.company(id))!; assert.ok(c.websites[0]!.url.startsWith('http') && c.subs.length && c.source_url && c.presence.includes('EG') && c.verified_at === null); assert.equal(await api.company(5), null);
});
test('checking imported rows', async () => {
  const r = await api.checkCompanies([
    { name_ar: 'شركة تجربة الاستيراد', country: 'مصر', region: 'بني سويف', city: 'بني سويف', sector: 'مقاولات', website: 'example-import-test.com', email: 'jobs@example-import-test.com', phone: '+20 82 000', founded_year: '1999', employees: '1,200' },
    { name_en: 'Vodafone', country: 'UK', website: 'https://www.vodafone.com/about' }, { country: 'Egypt' }, { name_en: 'X test co', country: 'Narnia', city: 'Y' }, { name_en: 'Q test co', country: 'EG', region: 'zz', city: 'zz', sector: 'zz', website: 'javascript:alert(1)', email: 'bad', phone: 'abc', founded_year: '3000', employees: 'many' }, { name_en: 'Q TEST CO', country: 'Egypt' }, { name_en: 'No source co', country: 'EG', email: 'a@b.co' }]);
  assert.deepEqual([r[0]!.errors, r[0]!.warnings, r[0]!.duplicate, r[0]!.row.employees, r[0]!.row.website], [[], [], null, '1200', 'https://example-import-test.com']); assert.equal(r[0]!.resolved.region_id, 'EG.18'); assert.equal(r[0]!.resolved.city_id, 359173); assert.ok(r[0]!.resolved.sub_id);
  assert.match(r[1]!.duplicate!.name, /Vodafone/); assert.ok(r[2]!.errors.includes('noName')); assert.ok(r[3]!.errors.includes('badCountry')); for (const w of ['badRegion', 'badCity', 'badSector', 'badLink', 'badEmail', 'badPhone', 'badYear', 'badEmployees']) assert.ok(r[4]!.warnings.includes(w), w); assert.ok(r[5]!.errors.includes('repeatedInFile')); assert.ok(r[6]!.warnings.includes('contactNoSource') && !r[6]!.row.email);
});
test('server: add, find, delete, and refuse others', async () => {
  const app = buildServer(db), rows = [{ name_ar: 'شركة زعبلاوي للاختبار', country: 'مصر', region: 'بني سويف', sector: 'برمجيات', website: 'https://zabalawi-test.example.com', email: 'hr@zabalawi-test.example.com' }, { country: 'x' }];
  const before = await n('SELECT COUNT(*) AS n FROM companies');
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/companies', payload: { rows }, remoteAddress: '192.168.1.9' })).statusCode, 403); assert.equal((await app.inject({ method: 'POST', url: '/api/v1/companies', payload: { rows: [{ name_en: { a: 1 } }] } })).statusCode, 400);
  const ids = (await app.inject({ method: 'POST', url: '/api/v1/companies', payload: { rows } })).json().ids; assert.equal(ids.length, 1);
  try { const c = (await api.company(ids[0]))!; assert.equal(c.origin, 'user'); assert.equal(c.contacts[0]!.source_url, 'https://zabalawi-test.example.com'); assert.equal((await api.search('زعبلاوي')).hits[0]!.id, String(ids[0])); assert.ok((await api.companies({ region: 'EG.18', sub: 'software' })).rows.some((x) => x.id === ids[0])); assert.equal((await api.checkCompanies([rows[0]!]))[0]!.duplicate!.id, ids[0]); }
  finally { assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/companies/${ids[0]}` })).statusCode, 200); }
  assert.equal(await n('SELECT COUNT(*) AS n FROM companies'), before); assert.equal((await api.search('زعبلاوي')).hits.length, 0); assert.equal((await app.inject({ method: 'DELETE', url: '/api/v1/companies/12' })).statusCode, 400); await app.close();
});
