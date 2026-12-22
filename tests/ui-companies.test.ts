import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { boot, errors, prints, saved, until, wait } from './ui.ts';
import { readCsv, readXlsx, writeXlsx } from '../src/web/lib/xlsx.ts';
let w: any, d: any;
const $ = (s: string) => d.querySelector(s) as any, $$ = (s: string) => [...d.querySelectorAll(s)] as any[], text = () => $('#main').textContent as string, h1 = () => $('h1')?.textContent as string;
const open = async (h: string, ready: () => boolean) => { w.location.hash = h; await until(ready); };
const btn = (t: string, s = 'button,a,label', at = 0) => { const x = $$(s).filter((e) => (e.textContent.trim() === t || e.getAttribute('aria-label') === t))[at]; assert.ok(x, 'button ' + t); return x; };
const type = async (el: any, v: string) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v); el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); await wait(300); };
const click = async (el: any) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await wait(50); };
const field = (n: string, s = '.filters label') => { const x = $$(s).find((e) => e.textContent.startsWith(n)); assert.ok(x, 'field ' + n); return x.querySelector('select,input,textarea'); };
const count = () => parseInt(($('.resline span')?.textContent ?? 'x').replace(/,/g, '')), last = (n: string) => saved.findLast((x) => x.name.endsWith(n)), toast = () => $('.toast').textContent as string;
const upload = async (name: string, bytes: Uint8Array) => { const i = $('input[type=file]'); Object.defineProperty(i, 'files', { value: [{ name, arrayBuffer: async () => bytes.slice().buffer, text: async () => new TextDecoder().decode(bytes) }], configurable: true }); i.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(100); };
before(async () => { w = await boot({ apk: true }); d = w.document; await until(() => !!$('.hero')); });

test('directory: every filter narrows, clears and pages', async () => {
  await open('#/companies', () => h1() === 'الشركات' && $$('.rows .row').length === 40 && count() === 68852);
  await click(btn('عرض المزيد (68,812)')); await until(() => $$('.rows .row').length === 80);
  await click(btn('الفلاتر')); await type(field('دولة'), 'EG'); await until(() => count() === 338 && h1().includes('مصر')); await type(field('علاقتها'), 'hq'); await until(() => count() === 274); await type(field('علاقتها'), '');
  await type(field('وكمان'), 'SA'); await until(() => count() < 100 && count() > 10); await type(field('وكمان'), ''); await until(() => count() === 338);
  await type(field('القطاع'), 'health'); await until(() => count() < 60); await type(field('النشاط'), 'pharma'); await until(() => h1().startsWith('شركات الأدوية')); const n = count(); assert.ok(n > 3 && n < 40, String(n));
  await type(field('الموقع الرسمي'), '1'); await until(() => count() < n); await click(btn('مسح الفلاتر')); await until(() => count() === 68852);
  for (const [f, v, max] of [['القارة', 'AF', 4000], ['الخليج', 'gulf', 1500], ['حجم الشركة', '6', 200], ['صفحة الوظائف', '1', 5000], ['نظام العمل', '1', 900], ['متعددة', '1', 6000], ['المصدر', 'universities', 10300]] as const) { await type(field(f), v); await until(() => count() < max && count() > 0); await click(btn('مسح الفلاتر')); await until(() => count() === 68852); }
  await type($('.bar input[type=search]'), 'اورانج'); await until(() => count() < 20); await type($('.bar input[type=search]'), 'orange'); await until(() => count() > 1 && count() < 200); await type($('.bar input[type=search]'), ''); await until(() => count() === 68852);
  for (const s of ['name', 'complete', 'presence', 'new', 'size']) await type($('.bar.wrap select'), s); await click(btn('جدول')); await until(() => $$('#main tbody tr').length === 40); await click(btn('قائمة'));
  await open('#/companies?country=EG&region=EG.11&industry=industry', () => h1().includes('القاهرة') && count() > 0);
});
test('exports: Excel, CSV, JSON, text, PDF, sites, e-mails, links', async () => {
  await open('#/companies?country=EG&sub=banks', () => h1().includes('مصر') && count() > 5); const n = count(); await click(btn('تصدير')); const go = async (f: string, what = 'all') => { await type(field('محتوى الملف'), what); await type(field('صيغة الملف'), f); await click(btn('تصدير', 'button.btn')); await until(() => !btn('تصدير', 'button.btn').disabled); };
  await go('xlsx'); const x = readXlsx(last('.xlsx')!.bytes!); assert.equal(x.length, n + 1); assert.equal(x[0]![2], 'دولة'); assert.ok(x.slice(1).some((r) => r.includes('مصر')) && x.some((r) => r.includes('غير متوفر'))); globalThis.process.env.KEEP && (await import('node:fs')).writeFileSync('/tmp/banks.xlsx', last('.xlsx')!.bytes!);
  await go('csv'); const c = readCsv(last('.csv')!.text); assert.equal(c.length, n + 1); assert.deepEqual(c[0], x[0]);
  await go('json'); const j = JSON.parse(last('.json')!.text); assert.equal(j.companies.length, n); assert.equal(j.companies[0]['البريد العام'], null);
  await go('txt'); assert.ok(last('.txt')!.text.split('----------').length === n && last('.txt')!.text.includes('المصدر: '));
  await go('pdf'); assert.ok(prints.at(-1)!.includes('مصر')); assert.equal($$('#print tbody tr').length, n);
  await go('csv', 'sites'); const s = readCsv(last('.csv')!.text); assert.ok(s.length > 2 && s[0]!.length === 4 && s.slice(1).every((r) => r[2]!.startsWith('http'))); const before = saved.length; await go('csv', 'emails'); assert.equal(saved.length, before); assert.ok(toast().includes('مفيش بيانات'));
  await click(btn('نسخ كل الروابط')); await until(() => last('copy')?.text.startsWith('http') === true); assert.equal(last('copy')!.text.split('\n').length, new Set(s.slice(1).map((r) => r[2])).size);
});
test('a large export stays whole', async () => { await open('#/companies?country=US&rel=hq', () => count() > 9000 && count() < 10000); const n = count(); await click(btn('تصدير')); await click(btn('تصدير', 'button.btn')); await until(() => last('-US.xlsx') !== undefined, 60000); assert.equal(readXlsx(last('-US.xlsx')!.bytes!).length, n + 1); });
test('company page: facts, missing values, buttons, favourite, list', async () => {
  const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(new URL('../data/explorer.sqlite', import.meta.url).pathname, { readOnly: true });
  const c = db.prepare(`SELECT k.id, k.name_en FROM companies k JOIN company_contacts c ON c.company_id = k.id JOIN company_websites w ON w.company_id = k.id WHERE k.is_multinational = 1 AND k.country_id = 'FR' AND k.stock_exchange IS NOT NULL ORDER BY k.countries_count DESC LIMIT 1`).get() as any;
  await open('#/company/' + c.id, () => $$('.facts').length === 4 && !!$('.mapbox')); for (const x of ['غير متوفر', 'الإيرادات السنوية', 'ولسه ما اتأكدناش', 'FinanceDatabase', 'Wikidata']) assert.ok(text().includes(x), x);
  assert.ok(btn('زيارة الموقع').href.startsWith('http') && btn('دوّر عليها في الخرايط').href.includes('google.com/maps')); await until(() => /[a-z]{4}.*[a-z]{4}/.test($$('.fact').find((f) => f.textContent.startsWith('وصف')).textContent));
  await click(btn('نسخ البيانات')); assert.ok(last('copy')!.text.includes('الموقع الرسمي: http')); await click(btn('مشاركة')); assert.ok(last('share')!.text.includes('http')); await click(btn('حفظ في المفضلة')); await click(btn('أضف لقائمة')); await type(field('أسماء جاهزة'), 'شركات أريد التقديم فيها'); assert.ok(toast().includes('شركات أريد التقديم فيها'));
  await click(btn('تصدير')); await type(field('صيغة'), 'pdf'); await click(btn('تصدير', 'button.btn')); await until(() => $$('#print tr').length > 25);
  await open('#/favourites', () => $$('.rows .row').length === 1); await click(btn('تصدير')); await click(btn('تصدير', 'button.btn')); await until(() => last('favourite-companies.xlsx') !== undefined);
  for (const [q, name] of [[`source_id = 'remote_jobs'`, 'نظام العمل'], [`source_id = 'universities' AND country_id = 'EG' AND region_id = 'EG.18'`, 'بني سويف'], [`source_id = 'nsi' AND name_ar IS NOT NULL`, 'Wikidata']] as const) { const k = db.prepare(`SELECT id FROM companies WHERE ${q} LIMIT 1`).get() as any; await open('#/company/' + k.id, () => $$('.facts').length === 4 && text().includes(String(k.id)) && text().includes(name)); }
  await open('#/company/5', () => text().includes('مش موجودة')); await open('#/company/abc', () => text().includes('مش موجودة'));
});
test('lists: create, add results, notes, tags, order, rename, share, export, delete', async () => {
  await open('#/companies?country=EG&sub=pharma&rel=hq', () => count() > 3); const n = $$('.rows .row').length; await click(btn('أضف النتايج لقائمة')); await type(field('قوايمي'), $$('.panel select')[0].options[1].value); await open('#/lists', () => $$('.rows .row').length === 1); await click($$('.rows .row')[0]); await until(() => $$('.litem').length === n + 1);
  const names = () => $$('.litem b').map((x) => x.textContent); const a = names(); await click(btn('تعديل ' + a[1])); await type($$('.litem textarea')[0], 'أكلّمهم الأحد'); await type($$('.litem .panel input')[0], 'مهم، القاهرة'); await click(btn('لفوق: ' + a[1])); await until(() => names()[0] === a[1]); await click(btn('تعديل ' + a[1])); assert.ok($('.inote').textContent.includes('أكلّمهم الأحد')); await click(btn('مهم', '.chip')); assert.equal($$('.litem').length, 1); await click(btn('مهم', '.chip'));
  await type($('.field textarea'), 'ملاحظة القايمة'); await click(btn('تغيير الاسم')); await type($('form input'), 'أدوية مصر'); $('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await until(() => h1() === 'أدوية مصر'); await click(btn('مشاركة')); assert.ok(last('share')!.text.startsWith('أدوية مصر\n'));
  await click(btn('تصدير')); await click(btn('تصدير', 'button.btn')); await until(() => /^list-.*xlsx$/.test(saved.at(-1)!.name)); const x = readXlsx(saved.at(-1)!.bytes!); assert.equal(x[0]!.at(-1), 'وسوم'); assert.ok(x[1]!.includes('أكلّمهم الأحد') && x[1]!.at(-1) === 'مهم ; القاهرة');
  await click(btn('تعديل ' + a[2])); await click(btn('حذف')); await until(() => $$('.litem').length === n);
  await open('#/lists', () => h1() === 'قوايمي'); await click(btn('شركات الخليج')); await until(() => h1() === 'شركات الخليج' && text().includes('القايمة فاضية')); await click(btn('حذف القايمة')); await click(btn('متأكد؟ اضغط تاني للحذف')); await until(() => h1() === 'قوايمي' && $$('.rows .row').length === 1);
});
test('import: template, Excel, CSV and JSON with review; add, edit, delete one', async () => {
  await open('#/import', () => h1() === 'استيراد شركات'); await click(btn('نزّل ملف نموذج')); const head = readXlsx(last('template.xlsx')!.bytes!)[0]!; assert.equal(head.length, 17);
  const row = (o: Record<string, string>) => head.map((h) => o[h] ?? ''); const f = writeXlsx('x', [...head, 'عمود غريب'], [row({ 'الاسم بالعربي': 'شركة تجربة الاستيراد', دولة: 'مصر', مدينة: 'بني سويف', النشاط: 'مقاولات', 'الموقع الرسمي': 'tagroba-import.example.com', 'البريد العام': 'info@tagroba-import.example.com' }), row({ دولة: 'مصر' }), row({ 'الاسم بالإنجليزي': 'Beni-Suef University', دولة: 'EG' }), row({ 'الاسم بالإنجليزي': 'Bad Mail Co', دولة: 'السعودية', 'البريد العام': 'nope' })], true);
  await upload('a.xlsx', f); await until(() => $$('.row.pick').length === 4); assert.deepEqual($$('.row.pick').map((x) => x.dataset.state), ['ok', 'error', 'dup', 'ok']); assert.deepEqual($$('.row.pick input').map((x) => x.checked), [true, false, false, true]); assert.ok(text().includes('عمود غريب') && text().includes('إيميل غلط'));
  await click($$('.btn.main').at(-1)); await until(() => h1() === 'الشركات' && count() === 2);
  await open('#/search?q=' + encodeURIComponent('تجربة الاستيراد'), () => $$('.rows .row').some((x) => x.textContent.includes('شركة تجربة الاستيراد')));
  await open('#/import', () => h1() === 'استيراد شركات'); await upload('b.csv', new TextEncoder().encode('company;country;website\n"Semi; Colon Co";Egypt;semi.example.com\n')); await until(() => $$('.row.pick').length === 1 && text().includes('Semi; Colon Co')); await click(btn('إلغاء'));
  await upload('c.json', new TextEncoder().encode(last('.json')!.text)); await until(() => $$('.row.pick').length > 5); assert.ok($$('.row.pick').every((x) => x.dataset.state !== 'ok')); await click(btn('إلغاء')); await upload('d.csv', new TextEncoder().encode('foo,bar\n1,2')); assert.ok(toast().includes('ما اتقراش')); await upload('e.xlsx', new Uint8Array([0x50, 0x4b, 1, 2, 3])); assert.ok(toast().includes('ما اتقراش'));
  await open('#/add-company', () => !!$('form.filters')); await type(field('الاسم بالعربي'), 'شركة اليد الواحدة'); await type(field('دولة'), 'EG'); await type(field('النشاط'), 'software'); await type(field('الموقع الرسمي'), 'https://yad.example.com'); await type(field('الهاتف'), '+20 82 1234567'); $('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await until(() => $$('.row.pick').length === 1); await click($$('.btn.main').at(-1)); await until(() => h1() === 'شركة اليد الواحدة' && text().includes('+20 82 1234567') && text().includes('أضفتها بنفسك'));
  const at = w.location.hash; await click(btn('حفظ في المفضلة')); w.location.hash = btn('تعديل').getAttribute('href'); await until(() => !!$('form.filters') && field('الاسم بالعربي').value === 'شركة اليد الواحدة'); assert.equal(field('النشاط').value, 'software'); await type(field('الاسم بالعربي'), 'شركة الإيد الواحدة'); $('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await until(() => $$('.row.pick').length === 1); assert.equal($('.row.pick').dataset.state, 'ok'); await click($$('.btn.main').at(-1)); await until(() => h1() === 'شركة الإيد الواحدة'); assert.equal(w.location.hash, at);
  await open('#/settings', () => h1() === 'الإعدادات'); await click(btn('نسخة احتياطية من بياناتي')); await until(() => last('backup.json') !== undefined); const b = last('backup.json')!.text; assert.equal(JSON.parse(b).companies.length, 3);
  await open(at, () => h1() === 'شركة الإيد الواحدة'); await click(btn('حذف الشركة')); await click(btn('متأكد؟ اضغط تاني للحذف')); await until(() => h1() === 'الشركات' && count() === 2);
  await open('#/settings', () => h1() === 'الإعدادات'); await upload('b.json', new TextEncoder().encode(b)); await until(() => toast().includes('اترجعت')); await open(at, () => h1() === 'شركة الإيد الواحدة'); await open('#/lists', () => $$('.rows .row').length === 1);
  const { savedCompanies } = await kv(); assert.equal(savedCompanies.length, 3);
});
const kv = () => new Promise<{ savedCompanies: any[] }>((ok) => { const r = indexedDB.open('global-explorer', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('companies'); q.onsuccess = () => ok({ savedCompanies: q.result }); }; });
test('sectors, search sentences, and companies on place pages', async () => {
  await open('#/sectors', () => $$('.sec').length === 13); await type($('select'), 'EG'); await until(() => text().includes('مصر') && w.location.hash.includes('EG')); assert.ok($$('a.chip').every((x) => x.getAttribute('href').includes('country=EG')));
  await open('#/search?q=' + encodeURIComponent('شركات الأدوية في مصر'), () => !!$('.listhint')); await type($('form input'), 'أكبر البنوك في ألمانيا'); await until(() => $('.listhint[href^="#/companies"]')?.textContent.includes('ألمانيا')); w.location.hash = $('.listhint[href^="#/companies"]').getAttribute('href'); await until(() => h1().includes('ألمانيا') && count() > 5);
  await open('#/country/EG', () => $$('#companies .row').length === 6 && $('#companies h2').textContent.includes('3')); await open('#/region/EG.11', () => !!$('#companies .chip')); await open('#/city/360630', () => !!$('#companies')); await open('#/coverage', () => $$('#main tbody tr').length === 250 && $$('#main thead th').length === 7);
  await open('#/settings', () => h1() === 'الإعدادات'); await click(btn('English')); await open('#/companies?country=EG&sub=pharma', () => h1().includes('Egypt') && !/[\u0621-\u064a]/.test($('.filters')?.textContent ?? '')); await open('#/sectors', () => h1() === 'Sectors');
});
test('a few hundred company pages of every kind open', async () => {
  const { DatabaseSync } = await import('node:sqlite'); const ids = new DatabaseSync(new URL('../data/explorer.sqlite', import.meta.url).pathname, { readOnly: true }).prepare(`SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY source_id ORDER BY id) AS n FROM companies WHERE origin = 'base') WHERE n <= 60`).all() as any[];
  for (const { id } of ids) await open('#/company/' + id, () => $$('.facts').length === 4 && $$('.fact').at(-1).textContent.includes(String(id)));
});
test('no errors were logged', () => assert.deepEqual(errors, []));
