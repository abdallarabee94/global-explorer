import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { boot, errors, saved, until, wait } from './ui.ts';
let w: any, d: any;
const $ = (s: string) => d.querySelector(s) as any, $$ = (s: string) => [...d.querySelectorAll(s)] as any[], text = () => $('#main').textContent as string;
const open = async (h: string, ready: () => boolean) => { w.location.hash = h; await until(ready); };
const btn = (t: string, s = 'button,a,label') => { const x = $$(s).find((e) => (e.textContent.trim() === t || e.getAttribute('aria-label') === t)); assert.ok(x, 'button ' + t); return x; };
const type = async (el: any, v: string) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v); el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); await wait(260); };
const click = async (el: any) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await wait(40); };
before(async () => { w = await boot({ apk: true }); d = w.document; });

test('home shows real counts and every section', async () => {
  await until(() => $$('[data-section]').length === 14 && text().includes('235,881'));
  assert.ok(text().includes('3,540') && text().includes('250')); assert.equal($$('.flags a').length, 17);
  await until(() => text().includes('68,852') && $$('[data-section=companies] .row').length === 6 && $$('[data-section=sectors] .chip').length === 13); await until(() => $$('.leaflet-interactive').length > 200); assert.equal(d.documentElement.dir, 'rtl');
});
test('the path of the specification: Africa > Egypt > Beni Suef > a town', async () => {
  await open('#/continents', () => $$('.cont').length === 7);
  await open($$('.cont').find((x) => x.textContent.includes('أفريقيا')).getAttribute('href'), () => $('h1')?.textContent === 'أفريقيا' && $$('.ccard').length > 50);
  await open($$('.ccard').find((x) => x.textContent.includes('مصر')).getAttribute('href'), () => $('h1')?.textContent === 'مصر');
  for (const s of ['القاهرة', '+20', 'جنيه مصري', 'EGP', 'العربية', '1,002,450', '.eg', 'غير متوفر', 'محافظة بني سويف']) assert.ok(text().includes(s), s); await until(() => text().includes('World Bank'));
  await until(() => $$('.mapbox path.leaflet-interactive').length === 27);
  await open('#/region/EG.18', () => $('h1')?.textContent === 'محافظة بني سويف' && text().includes('الواسطى') || text().includes('الفشن'));
  await open('#/city/359173', () => $('h1')?.textContent === 'بني سويف'); await until(() => $$('.rows .row').length >= 12);
  assert.ok(text().includes('Africa/Cairo') && text().includes('GeoNames'));
});
test('filters, sorting, views and export', async () => {
  await open('#/countries', () => $('h1')?.textContent === 'الدول' && text().includes('250 نتيجة'));
  await click(btn('الفلاتر')); const sel = (n: string) => $$('.filters label').find((x) => x.textContent.startsWith(n)).querySelector('select,input');
  await type(sel('القارة'), 'AF'); await type(sel('اللغة'), 'ara'); await until(() => /^\d+ نتيجة/.test($('.resline span').textContent) && !text().includes('250 نتيجة'));
  const n = parseInt($('.resline span').textContent); assert.ok(n > 8 && n < 16, String(n));
  await type(sel('سكان من'), '50'); await until(() => parseInt($('.resline span').textContent) < n); assert.ok(text().includes('مصر'));
  await click(btn('جدول')); assert.ok($('table')); await click(btn('قائمة')); assert.ok($('.rows')); await click(btn('الخريطة', '.seg button')); assert.ok($('.mapbox')); await click(btn('بطاقات'));
  await click(btn('تصدير Excel (CSV)')); await until(() => saved.some((s) => s.name === 'countries.csv')); const f = saved.find((s) => s.name === 'countries.csv')!; assert.ok(f.text.startsWith('\ufeff') && f.text.includes('مصر,Egypt,EG,أفريقيا,القاهرة'));
  await click(btn('مسح الفلاتر')); await until(() => text().includes('250 نتيجة'));
  await type($$('.bar select')[0], 'population'); await until(() => /الهند|الصين/.test($('.ccard').textContent));
  await click(btn('من الأعلى للأقل')); await until(() => !/الهند|الصين/.test($('.ccard').textContent));
  await type($('.bar input[type=search]'), 'السعود'); await until(() => text().includes('1 نتيجة') && $$('.ccard').length === 1);
});
test('city list: search, size, paging, export', async () => {
  await open('#/country/EG', () => $('h1')?.textContent === 'مصر' && $$('#cities .row').length === 40);
  await click($$('#cities .btn.wide')[0]); await until(() => $$('#cities .row').length === 80);
  await type($('#cities input'), 'سمسطا'); await until(() => $$('#cities .row').length === 2); await type($('#cities input'), ''); await until(() => $$('#cities .row').length === 40);
  await type($('#cities select'), '1000000'); await until(() => $$('#cities .row').length < 10);
  await click($$('#cities .textbtn')[0]); await until(() => saved.some((s) => s.name === 'cities-EG.csv'));
});
test('search, history, saved searches, mistakes', async () => {
  await open('#/search', () => !!$('form input')); const q = () => $('form input');
  await type(q(), 'محافظات السعودية'); await until(() => !!$('.listhint')); assert.ok($('.listhint').textContent.includes('13'));
  await type(q(), 'egipt'); await until(() => text().includes('أقرب النتايج') && $('.rows .row').textContent.includes('مصر'));
  await type(q(), 'بني سويف'); await until(() => $('.rows .row')?.textContent.includes('محافظة بني سويف')); await click(btn('حفظ البحث ده')); $('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await click(btn('مدينة', '.seg button')); await until(() => $$('.rows .row').length > 0 && $$('.rows .row small').every((x) => x.textContent.startsWith('مدينة')));
  await type(q(), 'zzzxqwv'); await until(() => text().includes('مفيش نتايج')); await type(q(), ''); await until(() => text().includes('عمليات بحث محفوظة') && text().includes('سجل البحث')); await click($$('.plainbtn')[0]); await until(() => q().value === 'بني سويف');
});
test('map: colours, find a place', async () => {
  await open('#/map', () => $('h1')?.textContent === 'الخريطة' && $$('.leaflet-interactive').length > 200);
  for (const m of ['population', 'gdp', 'density', 'cities']) { await type($('.block select'), m); assert.equal($$('.legend span').length, 5); }
  await type($('.pop input'), 'برلين'); await until(() => $$('.drop button').length > 0); await click($$('.drop button')[0]); assert.ok(!$('.drop')); await click(btn('خريطة الشوارع')); await wait(50); assert.ok($('.leaf.street')); await click(btn('خريطة الشوارع'));
});
test('favourites, settings, backup and restore; everything survives a restart', async () => {
  await open('#/country/SA', () => $('h1')?.textContent === 'المملكة العربية السعودية'); await click(btn('حفظ في المفضلة')); await click(btn('مشاركة')); assert.ok(saved.at(-1)!.text.includes('الرياض'));
  await open('#/favourites', () => text().includes('المملكة العربية السعودية'));
  await open('#/settings', () => text().includes('ترتيب الصفحة الرئيسية')); await click(btn('ليلي')); assert.equal(d.documentElement.dataset.theme, 'dark'); await click(btn('English')); assert.equal(d.documentElement.dir, 'ltr'); assert.ok(text().includes('Home page sections')); await click(btn('العربية'));
  await click(btn('إخفاء')); await click(btn('لتحت: الخريطة')); await click($('.sws button:nth-child(3)')); await click(btn('حذف مصر')); await type($('.addc'), 'JP');
  await click(btn('نسخة احتياطية من بياناتي')); await until(() => saved.some((s) => s.name.endsWith('.json'))); const b = JSON.parse(saved.findLast((s) => s.name.endsWith('.json'))!.text);
  assert.deepEqual([b.state.theme, b.state.home[0].on, b.state.favs[0].id, b.state.priority.includes('EG'), b.state.priority.includes('JP')], ['dark', false, 'SA', false, true]);
  await click(btn('مسح كل بياناتي')); assert.ok(text().includes('متأكد؟')); await click(btn('متأكد؟ اضغط تاني للمسح')); assert.equal(d.documentElement.dataset.theme, 'light');
  const up = async (t: string) => { const i = $('input[type=file]'); Object.defineProperty(i, 'files', { value: [{ text: async () => t }], configurable: true }); i.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(80); };
  await up('{"x":1}'); assert.ok(d.querySelector('.toast').textContent.includes('مش نسخة احتياطية')); await up(JSON.stringify(b)); assert.equal(d.documentElement.dataset.theme, 'dark');
  await wait(100); const st: any = await new Promise((ok) => { const r = indexedDB.open('global-explorer', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => ok(q.result); }; }); assert.equal(st.favs[0].id, 'SA'); assert.equal(st.theme, 'dark');
  await open('#/', () => $$('[data-section]').length === 13);
});
test('the other pages, and unknown addresses', async () => {
  await open('#/coverage', () => $$('tbody tr').length === 250); await type($('select'), 'AS'); assert.ok($$('tbody tr').length < 60);
  await open('#/sources', () => $$('.src').length === 30); await open('#/more', () => $$('.rows .row').length === 33);
  for (const h of ['#/country/ZZ', '#/region/ZZ.1', '#/city/1', '#/city/abc', '#/continent/ZZ', '#/nothing']) await open(h, () => text().includes('مش موجودة'));
});
test('250 country pages open', async () => {
  const { DatabaseSync } = await import('node:sqlite'); const list = new DatabaseSync(new URL('../data/explorer.sqlite', import.meta.url).pathname, { readOnly: true }).prepare('SELECT id, name_ar FROM countries').all();
  for (const c of list as any[]) await open('#/country/' + c.id, () => $('h1')?.textContent === c.name_ar && !$('.busy'));
});
test('no errors were logged', () => assert.deepEqual(errors, []));
