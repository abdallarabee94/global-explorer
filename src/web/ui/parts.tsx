import { useState, type ReactNode } from 'react';
import type { City, Country, Hit, Source } from '../../core/types.ts';
import { date, fmt, money, short } from '../lib/i18n.ts';
import { link } from '../lib/router.ts';
import { isFav, toggleFav, useStore, type Ref } from '../lib/store.ts';
import { inApk } from '../lib/data.ts';
import { Flag, Icon, useApp, useQuery } from './ctx.tsx';
import { Logo, useRefs } from './company.tsx';

export function Star({ r }: { r: Ref }) {
  const s = useStore(), { t } = useApp(), on = isFav(s, r);
  return <button type="button" className={'iconbtn star' + (on ? ' on' : '')} aria-pressed={on} aria-label={t(on ? 'saved' : 'save')} title={t(on ? 'saved' : 'save')} onClick={() => toggleFav(r)}><Icon i="star" fill={on} /></button>;
}
export function ShareBtn({ title }: { title: string }) {
  const { t, toast } = useApp();
  return <button type="button" className="iconbtn" aria-label={t('share')} title={t('share')} onClick={async () => {
    const url = window.location.href, br = (window as any).GEAndroid;
    try {
      if (inApk) { br.shareText(`${title}\n${document.querySelector('[data-share]')?.textContent ?? ''}`); return; }
      if (navigator.share) { await navigator.share({ title, url }); return; }
      await navigator.clipboard.writeText(url); toast(t('copied'));
    } catch (e: any) { if (e?.name !== 'AbortError') toast(url); }
  }}><Icon i="share" /></button>;
}
export function PageHead({ over, title, sub, flag, refr, lead }: { lead?: ReactNode; over?: ReactNode; title: string; sub?: ReactNode; flag?: string; refr?: Ref }) {
  return <div className="pagehead">{lead}{flag && <Flag id={flag} big />}<div className="grow">{over && <nav className="crumbs">{over}</nav>}<h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>{refr && <div className="acts"><Star r={refr} /><ShareBtn title={title} /></div>}</div>;
}
export const Crumb = ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>;
export const Val = ({ v }: { v: ReactNode }) => { const { t } = useApp(); return v == null || v === '' || v === false ? <span className="na">{t('na')}</span> : <>{v}</>; };

/** Label, value and the source each value came from. */
export function Cited({ rows, all }: { rows: [string, ReactNode, string[]?][]; all?: Source[] }) {
  const { t, lang } = useApp(), used = new Map<string, number>(), num = (id: string) => { if (!used.has(id)) used.set(id, used.size + 1); return used.get(id)!; };
  const body = rows.map(([k, v, f]) => <div className="fact" key={k}><dt>{k}</dt><dd><Val v={v} />{v != null && v !== '' && v !== false && f?.filter((x) => all?.some((s) => s.id === x)).map(num).map((i) => <sup key={i}>{i}</sup>)}</dd></div>);
  return <><dl className="facts">{body}</dl>
    {all && used.size > 0 && <ol className="srcs" aria-label={t('source')}>{[...used.keys()].map((id) => { const s = all.find((x) => x.id === id)!; return <li key={id}><a href={s.url} target="_blank" rel="noopener">{s.name}</a> <span>{t('verified')} {date(s.retrieved_at, lang)}</span></li>; })}</ol>}</>;
}
const OF: Record<string, string> = { name_en: 'names', name_ar: 'names', official_en: 'names', official_ar: 'names', population: 'population', area_km2: 'area', capital_en: 'capital', lat: 'location', lon: 'location' };
export function Facts({ rows, entity, id }: { rows: [string, ReactNode, string?][]; entity: 'country' | 'region' | 'city'; id: string }) {
  const { api } = useApp(), fs = useQuery(() => api.fieldSources(entity), [entity]).data, all = useQuery(() => api.sources(), []).data;
  const { t, lang } = useApp(), mine = useQuery(() => api.placeEdits(entity, id), [entity, id]).data, hand = new Set(mine?.edits.map((x) => OF[x.field]));
  return <><Cited all={all} rows={rows.map(([k, v, f]) => [k, v, f && !mine?.own && !hand.has(f) ? (fs ?? []).filter((x) => x.field === f).map((x) => x.source_id) : []])} />{mine?.own ? <p className="note">{t('placeOwn')}</p> : !!mine?.edits.length && <p className="note">{t('placeEdited')} {date(mine.edits[0]!.at, lang)}</p>}<p><a className="textbtn" href={'#/manage?' + new URLSearchParams({ kind: entity, id })}><Icon i="gear" />{t('fix')}</a></p></>;
}
export function CountryCard({ c }: { c: Country }) {
  const { n, t, lang } = useApp();
  return <a className="card ccard" href={link('country', c.id)}><Flag id={c.id} /><span className="grow"><b>{n(c)}</b><small>{c.capital_en ? (lang === 'ar' ? c.capital_ar ?? c.capital_en : c.capital_en) : t('na')}</small></span><span className="num">{c.population != null ? short(c.population, lang) : t('na')}</span></a>;
}
export function CountryRow({ c, extra }: { c: Country; extra?: ReactNode }) {
  const { n, lang } = useApp();
  return <a className="row" href={link('country', c.id)}><Flag id={c.id} /><span className="grow"><b>{n(c)}</b><small dir="ltr">{lang === 'ar' ? c.name_en : c.name_ar}</small></span>{extra && <span className="num">{extra}</span>}</a>;
}
export function CountryTable({ rows }: { rows: Country[] }) {
  const { t, n, lang } = useApp(); const f = (x: number | null, g: (v: number) => string) => (x == null ? <span className="na">{t('na')}</span> : g(x));
  return <div className="scroll"><table><thead><tr><th>{t('country')}</th><th>{t('capital')}</th><th>{t('population')}</th><th>{t('area')} ({t('km2')})</th><th>{t('gdp')}</th><th>{t('regions')}</th><th>{t('cities')}</th></tr></thead>
    <tbody>{rows.map((c) => <tr key={c.id}><th><a href={link('country', c.id)}><Flag id={c.id} />{n(c)}</a></th><td><Val v={c.capital_en && (lang === 'ar' ? c.capital_ar ?? c.capital_en : c.capital_en)} /></td><td>{f(c.population, (v) => fmt(v, lang))}</td><td>{f(c.area_km2, (v) => fmt(v, lang))}</td><td>{f(c.gdp_usd, (v) => money(v, lang))}</td><td>{fmt(c.region_count, lang)}</td><td>{fmt(c.city_count, lang)}</td></tr>)}</tbody></table></div>;
}
export function CityRow({ c, where = true }: { c: City; where?: boolean }) {
  const { n, t, lang } = useApp(); const reg = c.region_en ? (lang === 'ar' ? c.region_ar ?? c.region_en : c.region_en) : '';
  return <a className="row" href={link('city', c.id)}><span className="grow"><b>{n(c)}</b><small>{[lang === 'ar' && c.name_ar ? c.name_en : null, where && reg].filter(Boolean).join(' · ') || '\u00a0'}</small></span><span className="num">{c.distance != null ? `${fmt(c.distance, lang)} ${t('km')}` : c.population != null ? short(c.population, lang) : <span className="na">{t('na')}</span>}</span></a>;
}
export function HitRow({ h, names, onOpen }: { h: Hit; names: Map<string, Country>; onOpen?: () => void }) {
  const { n, t, lang } = useApp(), r = useRefs(), c = h.country_id ? names.get(h.country_id) : undefined, sub = h.sub_id != null ? r?.subs.get(h.sub_id) : undefined;
  const reg = h.kind === 'city' && h.region_en ? (lang === 'ar' ? h.region_ar ?? h.region_en : h.region_en) : null;
  return <a className="row" href={link(h.kind, h.id)} onClick={onOpen}>{h.kind === 'company' ? <Logo c={h} /> : <Flag id={h.country_id!} />}<span className="grow"><b>{n(h)}</b><small>{[t(h.kind), sub && n(sub), reg, h.kind !== 'country' && c && n(c)].filter(Boolean).join(' · ')}</small></span><span className="num">{h.population ? short(h.population, lang) : ''}</span></a>;
}
/** Shows long lists in steps so a small phone stays fast. */
export function Steps<T>({ items, size = 40, children }: { items: T[]; size?: number; children: (x: T[]) => ReactNode }) {
  const [n, set] = useState(size), { t, lang } = useApp();
  return <>{children(items.slice(0, n))}{items.length > n && <button type="button" className="btn wide" onClick={() => set(n + size)}>{t('showMore')} ({fmt(items.length - n, lang)})</button>}</>;
}
