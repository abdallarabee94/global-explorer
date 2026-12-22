/** Pieces the company screens share: logo, row, export panel, "add to a list". */
import { useState, type ReactNode } from 'react';
import type { CompanyFilter, CompanyFull, CompanyRow } from '../../core/types.ts';
import { cash, fmt, type Key } from '../lib/i18n.ts';
import { link } from '../lib/router.ts';
import { lists, useStore } from '../lib/store.ts';
import { LISTS, MAX_FILE, MAX_PDF, copyLinks, exportFile, refs, type Extra, type Fmt, type Refs, type What } from '../lib/companies.ts';
import { Icon, Sec, useApp, useQuery } from './ctx.tsx';

export const useRefs = (): Refs | undefined => { const { api } = useApp(); return useQuery(() => refs(api), [api]).data; };
type Named = { name_en: string | null; name_ar: string | null };
/** The real logo when Wikimedia has one and there is internet; the first letters everywhere else. */
export function Logo({ c, big }: { c: Named & { logo_url?: string | null; id: number | string }; big?: boolean }) {
  const { n } = useApp(), [ok, set] = useState(false), w = n(c).replace(/^(the|شركة|شركه) /i, '').split(/[\s.&-]+/).filter((x) => /[\p{L}\d]/u.test(x)), a = /[A-Za-z]/.test(w[0]?.[0] ?? '') ? ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() : w[0]?.[0] ?? '?';
  return <span className={'logo' + (big ? ' big' : '')} data-h={Number(c.id) % 6} aria-hidden="true">{!ok && a}{c.logo_url && <img src={c.logo_url.startsWith('data:') ? c.logo_url : `${c.logo_url}?width=${big ? 256 : 96}`} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={() => set(true)} onError={(e) => { e.currentTarget.style.display = 'none'; }} style={ok ? undefined : { position: 'absolute', opacity: 0 }} />}</span>;
}
export const place = (c: CompanyRow, n: (x: Named) => string, r?: Refs) => [n({ name_en: c.city_en, name_ar: c.city_ar }) || c.city_text || n({ name_en: c.region_en, name_ar: c.region_ar }), n(r?.countries.get(c.country_id ?? '') ?? { name_en: null, name_ar: null })].filter(Boolean).join('، ');
/** The figure a list was ordered by, with its year, since figures of different years sit side by side. */
export const figText = (c: CompanyRow, sort: string | undefined, lang: 'ar' | 'en', t: (k: Key) => string): string | null => (!c.fig ? null : sort === 'founded' ? `${t('founded')} ${c.fig.v}` : `${c.fig.currency ? cash(c.fig.v, c.fig.currency, lang) : `${fmt(c.fig.v, lang)} ${t(sort === 'employees' ? 'employeeN' : sort === 'branches' ? 'branchN' : 'jobN')}`}${c.fig.year ? ` (${c.fig.year})` : ''}`);
export function CompanyLine({ c, r, end, sort }: { c: CompanyRow; r?: Refs; end?: ReactNode; sort?: string }) {
  const { n, t, lang } = useApp(), fig = figText(c, sort, lang, t), sub = c.sub_id != null && r?.subs.get(c.sub_id);
  return <div className="row"><Logo c={c} /><a className="grow" href={link('company', c.id)}><b>{n(c)}</b><small>{[sub && n(sub), place(c, n, r) || (c.worldwide ? t('worldwide') : null)].filter(Boolean).join(' · ') || '\u00a0'}</small>{fig && <bdi className="num amt">{fig}</bdi>}</a>{end ?? (c.website && <a className="iconbtn" href={c.website} target="_blank" rel="noopener" aria-label={`${t('visit')}: ${n(c)}`} title={t('visit')}><Icon i="globe" /></a>)}</div>;
}
export function CompanyTable({ rows, r, sort }: { rows: CompanyRow[]; r?: Refs; sort?: { id: string; name: string } }) {
  const { n, t, lang } = useApp(), v = (x: ReactNode) => x || <span className="na">{t('na')}</span>;
  return <div className="scroll"><table><thead><tr><th>{t('company')}</th>{sort && <th>{sort.name}</th>}<th>{t('country')}</th><th>{t('city')}</th><th>{t('subSector')}</th><th>{t('site')}</th><th>{t('complete')}</th></tr></thead><tbody>{rows.map((c) => <tr key={c.id}><th><a href={link('company', c.id)}><Logo c={c} />{n(c)}</a></th>{sort && <td><bdi>{v(figText(c, sort.id, lang, t))}</bdi></td>}<td>{v(c.country_id && r && n(r.countries.get(c.country_id)!))}</td><td>{v(n({ name_en: c.city_en, name_ar: c.city_ar }) || c.city_text)}</td><td>{v(c.sub_id != null && r?.subs.get(c.sub_id) && n(r.subs.get(c.sub_id)!))}</td><td>{v(c.website && <a dir="ltr" href={c.website} target="_blank" rel="noopener">{host(c.website)}</a>)}</td><td>{fmt(c.completeness, lang)}%</td></tr>)}</tbody></table></div>;
}
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/** Chooses what goes in the file and its type. `load` brings the companies only when a button is pressed. */
export function ExportPanel({ load, name, title, extra }: { load: (max: number) => Promise<CompanyFull[]>; name: string; title: string; extra?: Map<number, Extra> }) {
  const { t, lang, toast } = useApp(), r = useRefs(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [what, setWhat] = useState<What>('all'), [f, setF] = useState<Fmt>('xlsx');
  const run = async (g: () => Promise<string>) => { setBusy(true); try { toast(await g()); } catch (e) { console.error(e); toast(t('loadFail')); } setBusy(false); };
  return <><button type="button" className="textbtn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon i="file" />{t('export')}</button>
    {open && <div className="filters panel" role="group" aria-label={t('export')}>
      <label>{t('what')}<select value={what} onChange={(e) => setWhat(e.target.value as What)}><option value="all">{t('whatAll')}</option><option value="sites">{t('whatSites')}</option><option value="emails">{t('whatEmails')}</option></select></label>
      <label>{t('exportAs')}<select value={f} onChange={(e) => setF(e.target.value as Fmt)}><option value="xlsx">Excel (XLSX)</option><option value="csv">CSV</option><option value="json">JSON</option><option value="txt">TXT</option><option value="pdf">{t('pdf')}</option></select></label>
      <button type="button" className="btn" disabled={busy || !r} onClick={() => run(async () => { const n = await exportFile(await load(f === 'pdf' ? MAX_PDF : MAX_FILE), f, what, name, title, lang, r!, extra); return n ? (f === 'pdf' ? t('done') : `${t('exported')} (${fmt(n, lang)})`) : t('nothingOut'); })}>{t(busy ? 'working' : 'export')}</button>
      <button type="button" className="btn ghost" disabled={busy} onClick={() => run(async () => { const n = await copyLinks(await load(MAX_FILE)); return n ? `${fmt(n, lang)} ${t('linksN')}` : t('nothingOut'); })}><Icon i="copy" />{t('copyLinks')}</button>
      <p className="note full">{t('exportMax')}</p></div>}</>;
}
/** Puts one company, or a page of results, in one of the person's lists. */
export function AddToList({ ids, label }: { ids: () => Promise<number[]> | number[]; label: string }) {
  const { t, toast, lang } = useApp(), s = useStore(), [open, setOpen] = useState(false), [name, setName] = useState('');
  const put = async (id: string | null, title: string) => { try { const x = await ids(); if (id) lists.add(id, x); else lists.create(title, x); toast(`${t('addedTo')} ${title}`); setOpen(false); setName(''); } catch (e) { console.error(e); toast(t('loadFail')); } };
  const free = LISTS.filter((x) => !s.lists.some((l) => l.name === x));
  return <><button type="button" className="textbtn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon i="list" />{label}</button>
    {open && <div className="filters panel" role="group" aria-label={label}>{s.lists.length > 0 && <label>{t('myLists')}<select value="" onChange={(e) => { const l = s.lists.find((x) => x.id === e.target.value); if (l) void put(l.id, l.name); }}><option value="">…</option>{s.lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({fmt(l.items.length, lang)})</option>)}</select></label>}
      {free.length > 0 && <label>{t('suggested')}<select value="" onChange={(e) => e.target.value && put(null, e.target.value)}><option value="">…</option>{free.map((x) => <option key={x}>{x}</option>)}</select></label>}
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) void put(null, name.trim()); }}><label>{t('newList')}<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t('listName')} /></label><button className="btn" disabled={!name.trim()}>{t('create')}</button></form></div>}</>;
}
/** The company block on country, region and city pages. */
export function CompaniesHere({ f }: { f: CompanyFilter & { country?: string; region?: string; city?: number } }) {
  const { api, t, n, lang } = useApp(), r = useRefs(), key = JSON.stringify(f);
  const d = useQuery(async () => { const [a, hq, i] = await Promise.all([api.companies({ ...f, limit: 6 }), f.country && !f.region && !f.city ? api.companies({ ...f, rel: 'hq', limit: 1 }) : null, api.industries(f)]); return { key, a, hq, i }; }, [key]).data;
  if (!d || d.key !== key) return null; const q = (x: Record<string, string>) => '#/companies?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v)])), ...x });
  return <Sec id="companies" title={`${t('companiesHere')} (${fmt(d.a.total, lang)})`} extra={d.a.total > 0 && <a href={q({})}>{t('all')}</a>}>{!d.a.total ? <p className="na">{t('empty0')}</p> : <>
    {d.hq && <p className="muted">{t('relHq')}: {fmt(d.hq.total, lang)} · {t('relAny')}: {fmt(d.a.total, lang)}</p>}
    <div className="chips">{d.i.filter((x) => x.n).sort((a, b) => b.n! - a.n!).map((x) => <a className="chip" key={x.id} href={q({ industry: x.slug })}>{n(x)} <small>{fmt(x.n!, lang)}</small></a>)}</div>
    <div className="rows two gap">{d.a.rows.map((c) => <CompanyLine key={c.id} c={c} r={r} />)}</div><p className="note">{t('coverageCo')}</p></>}</Sec>;
}
