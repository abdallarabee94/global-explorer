/** Export, import and small helpers for the company screens. */
import type { Api } from '../../core/api.ts';
import type { CompanyFilter, CompanyFull, CompanyInput, Country, Industry, Source, Sub } from '../../core/types.ts';
import { POLICY, REMOTE_FROM, SIZES, date, tr, type Lang } from './i18n.ts';
import { copyText, csv, printHtml, saveFile } from './data.ts';
import { readCsv, readXlsx, writeXlsx, type Cell } from './xlsx.ts';

export const LISTS = ['شركات أريد التقديم فيها', 'شركات أريد التواصل معها', 'شركات التكنولوجيا', 'شركات المقاولات', 'شركات الأدوية', 'شركات الخليج', 'الشركات العالمية', 'شركات العمل عن بعد', 'شركات التوظيف', 'شركات مصر', 'شركات السعودية', 'شركات الإمارات', 'شركات أوروبا', 'شركات أمريكا', 'شركات مناسبة للـ CV الخاص بي', 'شركات أريد متابعتها'];
export const MAX_FILE = 20000, MAX_PDF = 1000;
export const FILTERS = ['q', 'country', 'also', 'region', 'city', 'continent', 'group', 'rel', 'industry', 'sub', 'from', 'within', 'conts', 'hires', 'size', 'site', 'careers', 'remote', 'multi', 'source', 'issue', 'status', 'origin', 'changed'] as const;
/** The address bar holds text; the queries want numbers where numbers belong. */
export function toFilter(q: Record<string, string>): CompanyFilter {
  const f: Record<string, unknown> = {}; for (const k of [...FILTERS, 'sort', 'dir', 'since']) if (q[k]) f[k] = k === 'city' || k === 'size' || k === 'conts' ? Number(q[k]) : q[k]; return f as CompanyFilter;
}
export interface Refs { countries: Map<string, Country>; subs: Map<number, Sub>; sources: Map<string, Source>; inds: Industry[] }
let kept = new WeakMap<Api, Promise<Refs>>();
/** Countries or activities were changed by hand, so the next page reads them again. */
if (typeof window !== 'undefined') window.addEventListener('ge-refs', () => { kept = new WeakMap(); });
export const refs = (api: Api): Promise<Refs> => { let p = kept.get(api); if (!p) { p = load(api); kept.set(api, p); p.catch(() => kept.delete(api)); } return p; };
async function load(api: Api): Promise<Refs> {
  const [c, i, s] = await Promise.all([api.countries(), api.industries(), api.sources()]);
  return { countries: new Map(c.map((x) => [x.id, x])), subs: new Map(i.flatMap((x) => x.subs).map((x) => [x.id, x])), sources: new Map(s.map((x) => [x.id, x])), inds: i };
}
export const all = async (api: Api, f: CompanyFilter, max: number) => { const out: CompanyFull[] = []; for (let p = 1; out.length < max; p++) { const r = await api.companiesFull({ ...f, page: p, limit: 1000 }); out.push(...r.rows); if (!r.rows.length || out.length >= r.total) break; } return out.slice(0, max); };
export const byIds = async (api: Api, ids: number[]) => { const m = new Map<number, CompanyFull>(); for (let i = 0; i < ids.length; i += 400) for (const c of (await api.companiesFull({ ids: ids.slice(i, i + 400).join(','), limit: 400 })).rows) m.set(c.id, c); return m; };

export type What = 'all' | 'sites' | 'emails'; export type Fmt = 'xlsx' | 'csv' | 'json' | 'txt' | 'pdf';
export interface Extra { note?: string; tags?: string[] }
const nm = (x: { name_en: string | null; name_ar: string | null } | undefined, l: Lang) => (x ? (l === 'ar' ? x.name_ar || x.name_en : x.name_en || x.name_ar) : null);
const kind = (c: CompanyFull, k: string) => c.websites.find((w) => w.kind === k)?.url ?? null;
const con = (c: CompanyFull, k: string) => c.contacts.filter((x) => x.kind === k).map((x) => x.value).join(' ; ') || null;
export const isSocial = (k: string) => !['email', 'hr_email', 'phone'].includes(k);
/** Every column of an export, in order. The first text is the heading, and imports read the same headings back. */
export function columns(l: Lang, r: Refs, extra?: Map<number, Extra>): [string, (c: CompanyFull) => Cell][] {
  const t = tr(l), two = (a: [string, string] | undefined) => (a ? a[l === 'ar' ? 0 : 1] : null);
  return [
    [l === 'ar' ? 'الاسم بالعربي' : 'Arabic name', (c) => c.name_ar], [l === 'ar' ? 'الاسم بالإنجليزي' : 'English name', (c) => c.name_en],
    [t('country'), (c) => nm(r.countries.get(c.country_id ?? ''), l)], [t('region'), (c) => nm({ name_en: c.region_en, name_ar: c.region_ar }, l)], [t('city'), (c) => nm({ name_en: c.city_en, name_ar: c.city_ar }, l) || c.city_text],
    [t('subSector'), (c) => nm(r.subs.get(c.sub_id ?? -1), l)], [l === 'ar' ? 'أنشطة تانية' : 'Other activities', (c) => c.subs.filter((s) => s.id !== c.sub_id).map((s) => nm(r.subs.get(s.id), l)).join(' ; ') || null],
    [t('site'), (c) => c.website], [t('careers'), (c) => kind(c, 'careers')], [t('email'), (c) => con(c, 'email')], [t('hrEmail'), (c) => con(c, 'hr_email')], [t('phoneNo'), (c) => con(c, 'phone')],
    ['LinkedIn', (c) => con(c, 'linkedin')], ['Facebook', (c) => con(c, 'facebook')], ['Instagram', (c) => con(c, 'instagram')], ['X', (c) => con(c, 'twitter')], ['YouTube', (c) => con(c, 'youtube')],
    [t('address'), (c) => c.address], [t('sizeClass'), (c) => two(SIZES[c.size_class ?? 0])], [t('founded'), (c) => c.founded_year], [t('employees'), (c) => c.employees ?? c.size_band], [t('exchange'), (c) => [c.stock_exchange, c.ticker].filter(Boolean).join(' · ') || null], ['ISIN', (c) => c.isin],
    [t('worksIn'), (c) => c.presence.map((p) => nm(r.countries.get(p), l)).join(' ; ') || null], [t('remotePolicy'), (c) => two(POLICY[c.remote_policy ?? '']) ?? c.remote_policy], [t('remoteRegion'), (c) => two(REMOTE_FROM[c.remote_region ?? '']) ?? c.remote_region],
    [t('description'), (c) => (l === 'ar' ? c.description_ar ?? c.description_en : c.description_en ?? c.description_ar)], [t('complete') + ' %', (c) => c.completeness], [t('source'), (c) => (c.origin === 'user' ? t('userAdded') : r.sources.get(c.source_id)?.name ?? c.source_id)], [t('sourceUrl'), (c) => c.source_url], [t('sourceDate'), (c) => c.source_date ?? r.sources.get(c.source_id)?.retrieved_at?.slice(0, 10) ?? c.created_at.slice(0, 10)], ['ID', (c) => c.id],
    ...(extra ? [[t('note'), (c: CompanyFull) => extra.get(c.id)?.note ?? null], [l === 'ar' ? 'وسوم' : 'Tags', (c: CompanyFull) => extra.get(c.id)?.tags?.join(' ; ') || null]] as [string, (c: CompanyFull) => Cell][] : []),
  ];
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** One company as plain text: what "copy details" and the text file give. */
export function asText(c: CompanyFull, l: Lang, r: Refs, extra?: Map<number, Extra>) { const na = tr(l)('na'); return [nm(c, l) ?? '', ...columns(l, r, extra).filter(([h], i) => i > 1 && h !== 'ID').map(([h, f]) => `${h}: ${f(c) ?? na}`)].join('\n'); }
export const links = (rows: CompanyFull[]) => [...new Set(rows.map((c) => c.website).filter(Boolean))].join('\n');

export async function exportFile(rows: CompanyFull[], fmt: Fmt, what: What, name: string, title: string, l: Lang, r: Refs, extra?: Map<number, Extra>) {
  const t = tr(l), na = t('na'); let cols = columns(l, r, extra); const label: [string, (c: CompanyFull) => Cell] = [t('name'), (c) => nm(c, l)], country = cols[2]!;
  if (what === 'sites') { rows = rows.filter((c) => c.website); cols = [label, country, cols[7]!, cols[8]!]; }
  if (what === 'emails') { rows = rows.filter((c) => c.contacts.some((x) => /email/.test(x.kind))); cols = [label, country, cols[9]!, cols[10]!, cols[29]!]; }
  if (!rows.length) return 0;
  const head = cols.map(([h]) => h), body = rows.map((c) => cols.map(([, f]) => f(c)));
  if (fmt === 'xlsx') await saveFile(`${name}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', writeXlsx(title, head, body.map((x) => x.map((v) => v ?? na)), l === 'ar'));
  else if (fmt === 'csv') await saveFile(`${name}.csv`, 'text/csv;charset=utf-8', csv(head, body.map((x) => x.map((v) => v ?? na))));
  else if (fmt === 'json') await saveFile(`${name}.json`, 'application/json', JSON.stringify({ app: 'global-explorer', kind: 'companies', title, at: new Date().toISOString(), companies: body.map((x) => Object.fromEntries(x.map((v, i) => [head[i], v ?? null]))) }, null, 1));
  else if (fmt === 'txt') await saveFile(`${name}.txt`, 'text/plain;charset=utf-8', '\ufeff' + (what === 'all' ? rows.map((c) => asText(c, l, r, extra)).join('\n\n----------\n\n') : body.map((x) => x.filter((v) => v != null).join(' | ')).join('\n')));
  else printHtml(name, `<h1>${esc(title)}</h1><p>${rows.length} · ${esc(date(new Date().toISOString(), l))}</p>` + (rows.length === 1 && what === 'all' ? `<table>${cols.map(([h, f]) => `<tr><th>${esc(h)}</th><td>${esc(f(rows[0]!) ?? na)}</td></tr>`).join('')}</table>` : (() => { const c = what === 'all' ? [label, country, cols[4]!, cols[5]!, cols[7]!, cols[28]!, ...(extra ? cols.slice(-2) : [])] : cols; return `<table><thead><tr>${c.map(([h]) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr>${c.map(([, f]) => `<td>${esc(f(x) ?? na)}</td>`).join('')}</tr>`).join('')}</tbody></table>`; })()));
  return rows.length;
}
export async function copyLinks(rows: CompanyFull[]) { const s = links(rows); if (s) await copyText(s); return s ? s.split('\n').length : 0; }

// ---------- import ----------
export const FIELDS: [keyof CompanyInput, string, string, string][] = [
  ['name_ar', 'الاسم بالعربي', 'Arabic name', 'الاسم|اسم الشركة|اسم الشركه|الشركة|name_ar'], ['name_en', 'الاسم بالإنجليزي', 'English name', 'name|company|company name|الاسم بالإنجليزية|name_en|title'], ['country', 'دولة', 'Country', 'الدولة|البلد|country_id'], ['region', 'محافظة أو ولاية', 'Region', 'المحافظة|الولاية|المنطقة|state|governorate|province|region'], ['city', 'مدينة', 'City', 'المدينة|town'],
  ['sector', 'النشاط', 'Activity', 'القطاع|المجال|التصنيف|sector|industry|category'], ['website', 'الموقع الرسمي', 'Official site', 'الموقع|الموقع الإلكتروني|website|site|url|web'], ['careers', 'صفحة الوظائف', 'Careers page', 'careers|jobs|careers url'], ['email', 'البريد العام', 'E-mail', 'الإيميل|البريد|البريد الإلكتروني|email|mail'], ['hr_email', 'بريد التوظيف', 'Recruitment e-mail', 'hr email|hr_email|إيميل التوظيف'], ['phone', 'الهاتف', 'Phone', 'التليفون|تليفون|رقم الهاتف|telephone|mobile'],
  ['linkedin', 'LinkedIn', 'LinkedIn', 'لينكد ان|linkedin url'], ['address', 'العنوان', 'Address', 'address'], ['founded_year', 'سنة التأسيس', 'Founded', 'founded_year|year founded'], ['employees', 'عدد الموظفين', 'Employees', 'staff|headcount'], ['description', 'وصف الشركة', 'Description', 'الوصف|about|نبذة'], ['source_url', 'رابط مصدر المعلومة', 'Source link', 'المصدر|source|source_url|رابط المصدر'],
];
const h = (s: string) => s.toLowerCase().replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\s_*:-]+/g, ' ').trim();
const HEAD = new Map<string, keyof CompanyInput>(); for (const [k, a, e] of FIELDS) { HEAD.set(h(a), k); HEAD.set(h(e), k); } for (const [k, , , o] of FIELDS) for (const x of o.split('|')) if (!HEAD.has(h(x))) HEAD.set(h(x), k);
const EMPTY = /^(غير متوفر|not available|n\/a|null|-|—)$/i;
function toRow(o: [string, unknown][]): CompanyInput { const r: Record<string, string> = {}; for (const [k, v] of o) { const f = HEAD.get(h(k)), s = v == null || typeof v === 'object' ? '' : String(v).trim(); if (f && s && !EMPTY.test(s) && !r[f] && !(f === 'source_url' && !/\.[a-z]{2,}/i.test(s))) r[f] = f === 'description' ? s.slice(0, 2000) : s.split(' ; ')[0]!; } const ar = /[\u0621-\u064a]/; if (r.name_ar && !r.name_en && !ar.test(r.name_ar)) { r.name_en = r.name_ar; delete r.name_ar; } else if (r.name_en && !r.name_ar && ar.test(r.name_en) && !/[a-z]/i.test(r.name_en)) { r.name_ar = r.name_en; delete r.name_en; } return r as CompanyInput; }
/** Reads an Excel, CSV or JSON file into rows that the review step can check. Unknown columns are reported, not guessed. */
export async function readRows(name: string, b: Uint8Array): Promise<{ rows: CompanyInput[]; unknown: string[] }> {
  if (b[0] === 0x50 && b[1] === 0x4b) return table(readXlsx(b));
  let s: string; try { s = new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1256').decode(b); }
  s = s.replace(/^\ufeff/, '');
  if (/\.json$/i.test(name) || /^\s*[[{]/.test(s)) { const j = JSON.parse(s), a = Array.isArray(j) ? j : j.companies; if (!Array.isArray(a)) throw new Error('no list'); const keys = new Set<string>(); const rows = a.filter((x) => x && typeof x === 'object').map((x) => { Object.keys(x).forEach((k) => keys.add(k)); return toRow(Object.entries(x)); }); return { rows: rows.filter((x) => Object.keys(x).length), unknown: [...keys].filter((k) => !HEAD.has(h(k))) }; }
  return table(readCsv(s));
}
function table(t: string[][]) { const at = t.slice(0, 10).findIndex((r) => r.some((x) => ['name_ar', 'name_en'].includes(HEAD.get(h(x ?? '')) ?? ''))); if (at < 0) throw new Error('no name column'); const head = t[at]!; return { rows: t.slice(at + 1).map((r) => toRow(head.map((k, i) => [k, r[i]]))).filter((x) => Object.keys(x).length), unknown: head.filter((k) => k.trim() && !HEAD.has(h(k))) }; }
export const template = (l: Lang) => writeXlsx(l === 'ar' ? 'شركات' : 'Companies', FIELDS.map((f) => f[l === 'ar' ? 1 : 2]), [], l === 'ar');
