/** Adding and correcting places and activities, and the pieces of a company that are kept by hand: its logo and its family. */
import { useState, type ReactNode } from 'react';
import type { Change, CompanyFull, CompanyRow, SectorRow } from '../../core/types.ts';
import { OWN_CITY } from '../../core/ids.ts';
import { fmt, type Key } from '../lib/i18n.ts';
import { link, parse, setQuery, useHash } from '../lib/router.ts';
import { updates } from '../lib/update.ts';
import type { Refs } from '../lib/companies.ts';
import { Icon, Sec, Seg, useApp, useQuery } from '../ui/ctx.tsx';
import { PageHead } from '../ui/parts.tsx';
import { CompanyLine, Logo, useRefs } from '../ui/company.tsx';
import { Busy } from './places.tsx';

/** Saves changes and says how it went. */
export function useChange() {
  const { t, toast } = useApp(); return async (l: Change[]): Promise<boolean> => { try { await updates.change(l); toast(t('savedT')); return true; } catch (e) { const m = String(e); console.warn(m); toast(t(m.includes('forbidden') ? 'forbidden' : 'notAllowed')); return false; } };
}
type Kind = 'country' | 'region' | 'city' | 'sector';
const seconds = () => Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 1000), NUM = ['lat', 'lon', 'population', 'population_year', 'area_km2'];
const COLS: Record<Exclude<Kind, 'sector'>, [string, Key][]> = {
  country: [['name_ar', 'nameArT'], ['name_en', 'nameEnT'], ['official_ar', 'officialAr'], ['official_en', 'officialEn'], ['capital_en', 'capital'], ['population', 'population'], ['population_year', 'year'], ['area_km2', 'area'], ['lat', 'latT'], ['lon', 'lonT'], ['gov_website', 'gov']],
  region: [['name_ar', 'nameArT'], ['name_en', 'nameEnT'], ['lat', 'latT'], ['lon', 'lonT']], city: [['name_ar', 'nameArT'], ['name_en', 'nameEnT'], ['population', 'population'], ['lat', 'latT'], ['lon', 'lonT']] };
export function ManagePage() {
  const { t, n, lang } = useApp(), r = useRefs(), hash = useHash(), q = parse(hash).query, kind = (['country', 'region', 'city', 'sector'].includes(q.get('kind') ?? '') ? q.get('kind') : 'country') as Kind, id = q.get('id') ?? '', cc = q.get('country') ?? '';
  const put = (x: Record<string, string | undefined>) => { setQuery(x); window.dispatchEvent(new HashChangeEvent('hashchange')); }; if (!r) return <Busy />;
  const cs = [...r.countries.values()].sort((a, b) => n(a).localeCompare(n(b), lang));
  return <><PageHead title={t('manageT')} sub={t('manageNote')} /><div className="bar"><Seg label={t('manageT')} value={kind} onChange={(k) => put({ kind: k })} options={[['country', t('country')], ['region', t('region')], ['city', t('city')], ['sector', t('sector')]]} /></div>
    {kind === 'sector' ? <SectorsEdit /> : <>{kind === 'country' ? <div className="bar wrap"><label className="inline">{t('fix')}<select value={id} onChange={(e) => put({ kind, id: e.target.value || undefined })}><option value="">+ {t('newCountry')}</option>{cs.map((c) => <option key={c.id} value={c.id}>{n(c)}</option>)}</select></label></div>
      : !id && <div className="bar wrap"><label className="inline">{t('country')}<select value={cc} onChange={(e) => put({ kind, country: e.target.value || undefined })}><option value="">…</option>{cs.map((c) => <option key={c.id} value={c.id}>{n(c)}</option>)}</select></label></div>}
      {kind === 'country' || id || cc ? <PlaceForm key={kind + id + cc} kind={kind} id={id} cc={cc} onNew={(x) => put({ kind, id: x })} /> : <p className="muted">{t(kind === 'region' ? 'pickCountryR' : 'pickCountryC')}</p>}</>}</>;
}
function PlaceForm({ kind, id, cc, onNew }: { kind: Exclude<Kind, 'sector'>; id: string; cc: string; onNew: (id: string) => void }) {
  const { api, t, n } = useApp(), save = useChange(), [v, setV] = useState<Record<string, string>>({}), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  const old = useQuery(async (): Promise<Record<string, any> | null> => (!id ? null : kind === 'country' ? await api.country(id) : kind === 'region' ? await api.region(id) : await api.city(Number(id))) as any, [id, kind]).data;
  const conts = useQuery(() => api.continents(), []).data, country = id ? (old?.country_id as string | undefined) ?? '' : cc, regions = useQuery(() => (kind === 'city' && country ? api.regions({ country }) : Promise.resolve([])), [country]).data;
  if (old === undefined || !conts) return <Busy />; if (id && !old) return <p className="muted">{t('notFound')}</p>;
  const now = (k: string) => v[k] ?? (old?.[k] == null ? '' : String(old[k])), box = (k: string, label: ReactNode, o: { ltr?: boolean; max?: number } = {}) => <label key={k}>{label}<input value={now(k)} maxLength={o.max ?? 300} dir={o.ltr || NUM.includes(k) || k === 'gov_website' ? 'ltr' : 'auto'} inputMode={NUM.includes(k) ? 'decimal' : undefined} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>;
  const go = async () => {
    const set: Record<string, string | number | null> = {}, num = (s: string) => Number(s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/[,،\s]/g, '')); setBad('');
    for (const [k] of COLS[kind]) { const x = now(k).trim(); if (id && x === (old![k] == null ? '' : String(old![k]))) continue; if (!id && !x) continue; if (NUM.includes(k) && x && !Number.isFinite(num(x))) { setBad('badNum'); return; } set[k] = !x ? null : NUM.includes(k) ? num(x) : x; }
    if (kind === 'city' && now('region_id') !== (old?.region_id ?? '')) set.region_id = now('region_id') || null;
    if (!now('name_en').trim() || (kind === 'country' && !now('name_ar').trim())) { setBad('needName'); return; } if (Math.abs(num(now('lat'))) > 90 || Math.abs(num(now('lon'))) > 180) { setBad('badNum'); return; } if (kind !== 'region' && !id && (!now('lat').trim() || !now('lon').trim())) { setBad('needSpot'); return; } if (now('gov_website').trim() && !/^https?:\/\/[^\s"'<>]+$/i.test(now('gov_website').trim())) { setBad('badLink'); return; }
    let ref = id; if (!id) { if (kind === 'country') { ref = now('id').trim().toUpperCase(); const iso3 = now('iso3').trim().toUpperCase(); if (!/^[A-Z]{2}$/.test(ref) || !/^[A-Z]{3}$/.test(iso3) || !now('continent_id') || (await api.country(ref))) { setBad('needCodes'); return; } Object.assign(set, { iso3, continent_id: now('continent_id') }); } else { set.country_id = cc; ref = kind === 'region' ? `${cc}.u${seconds().toString(36)}` : String(OWN_CITY + seconds()); } }
    if (!Object.keys(set).length) { setBad('nothingNew'); return; } setBusy(true); const ok = await save([{ t: 'place', id: 0, kind, ref, set } as Change]); setBusy(false); if (ok) { setV({}); if (id) window.location.hash = link(kind, id); else onNew(ref); }
  };
  return <form className="filters" noValidate onSubmit={(e) => { e.preventDefault(); void go(); }}>{id && <p className="full"><b>{n(old as any)}</b> <a className="textbtn" href={link(kind, id)}>{t('open')}</a></p>}
    {kind === 'country' && !id && <>{box('id', t('code2'), { ltr: true, max: 2 })}{box('iso3', t('code3'), { ltr: true, max: 3 })}<label>{t('continent')}<select value={now('continent_id')} onChange={(e) => setV({ ...v, continent_id: e.target.value })}><option value="">…</option>{conts.map((c) => <option key={c.id} value={c.id}>{n(c)}</option>)}</select></label></>}
    {COLS[kind].map(([k, l]) => box(k, t(l)))}{kind === 'city' && <label>{t('region')}<select value={now('region_id')} onChange={(e) => setV({ ...v, region_id: e.target.value })}><option value="">…</option>{(regions ?? []).map((x) => <option key={x.id} value={x.id}>{n(x)}</option>)}</select></label>}
    {bad && <p className="warn full" role="alert">{t(bad as Key)}</p>}<p className="note full">{t('placeByHand')}</p><button className="btn main full" disabled={busy}>{t(busy ? 'working' : id ? 'saveT' : 'addT')}</button></form>;
}
const slugOf = (en: string) => en.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function SectorsEdit() {
  const { api, t, n, lang } = useApp(), save = useChange(), [ver, again] = useState(0), [e, setE] = useState<SectorRow | null>(null), [bad, setBad] = useState(''), d = useQuery(() => api.allSectors(), [ver]).data, box = e ?? { slug: '', parent: null, name_ar: '', name_en: '', active: true, own: true }; if (!d) return <Busy />;
  const send = async (x: SectorRow) => { if (await save([{ t: 'sector', id: 0, slug: x.slug, parent: x.parent, name_ar: x.name_ar, name_en: x.name_en, active: x.active ? 1 : 0 } as Change])) { setE(null); again(ver + 1); } }, tops = d.filter((x) => !x.parent);
  const add = () => { setBad(''); if (!box.name_ar.trim() || !box.name_en.trim()) return setBad('needBoth'); const s = box.slug || 'u-' + slugOf(box.name_en); if (!box.slug && (s.length < 4 || d.some((x) => x.slug === s))) return setBad('sectorSame'); void send({ ...box, slug: s }); };
  const row = (x: SectorRow) => <div className={'row' + (x.active ? '' : ' off')} key={x.slug}><span className="grow"><b>{n(x)}</b><small>{[lang === 'ar' ? x.name_en : x.name_ar, x.own && t('byHand')].filter(Boolean).join(' · ')}</small></span><button type="button" className="btn small" aria-label={`${t('edit')}: ${n(x)}`} onClick={() => { setE(x); window.scrollTo(0, 0); }}>{t('edit')}</button><button type="button" className="btn small" aria-pressed={x.active} aria-label={`${t(x.active ? 'hide' : 'show')}: ${n(x)}`} onClick={() => send({ ...x, active: !x.active })}>{t(x.active ? 'hide' : 'show')}</button></div>;
  return <><form className="filters" onSubmit={(ev) => { ev.preventDefault(); add(); }}><p className="full"><b>{e ? `${t('edit')}: ${n(e)}` : t('newSector')}</b></p><label>{t('nameArT')}<input value={box.name_ar} maxLength={80} onChange={(x) => setE({ ...box, name_ar: x.target.value })} /></label><label>{t('nameEnT')}<input dir="ltr" value={box.name_en} maxLength={80} onChange={(x) => setE({ ...box, name_en: x.target.value })} /></label>{!box.slug && <label>{t('underSector')}<select value={box.parent ?? ''} onChange={(x) => setE({ ...box, parent: x.target.value || null })}><option value="">{t('mainSector')}</option>{tops.map((x) => <option key={x.slug} value={x.slug}>{n(x)}</option>)}</select></label>}{bad && <p className="warn full" role="alert">{t(bad as Key)}</p>}<button className="btn main">{t(e?.slug ? 'saveT' : 'addT')}</button>{e && <button type="button" className="btn ghost" onClick={() => { setE(null); setBad(''); }}>{t('cancelT')}</button>}<p className="note full">{t('sectorHideNote')}</p></form>
    {tops.map((x) => <details key={x.slug} className="fold"><summary>{n(x)} <small>{fmt(d.filter((y) => y.parent === x.slug).length, lang)}</small></summary><div className="rows">{row(x)}{d.filter((y) => y.parent === x.slug).map(row)}</div></details>)}</>;
}

// ---------- a company's family ----------
export function FamilyHere({ c, r }: { c: CompanyFull; r: Refs }) {
  const { api, t } = useApp(), d = useQuery(async () => ({ id: c.id, f: await api.family(c.id) }), [c.id]).data, said = c.facts.find((x) => x.field === 'parent_text'); if (!d || d.id !== c.id) return null; const { parents, children, sources: s } = d.f;
  return <Sec id="family" title={t('familyT')} extra={<a href={link('fix', c.id) + '?at=family-edit'}>{t('fix')}</a>}>{!parents.length && !children.length && !said ? <p className="na">{t('familyNone')}</p> : <>{parents.length > 0 && <><p className="muted">{t('parentT')}</p><div className="rows">{parents.map((x) => <CompanyLine key={x.id} c={x} r={r} />)}</div></>}{!parents.length && said && <p>{t('parentT')}: <b dir="auto">{said.value}</b> <small className="muted">({t('notInDir')})</small></p>}
    {children.length > 0 && <><p className="muted gap">{t('childrenT')}</p><div className="rows two">{children.map((x) => <CompanyLine key={x.id} c={x} r={r} />)}</div></>}{(s || said) && <p className="note">{t('source')}: {(s?.source_url ?? said?.source_url) ? <a href={(s?.source_url ?? said?.source_url)!} target="_blank" rel="noopener">{name(r, s?.source_id ?? said!.source_id, t)}</a> : name(r, s?.source_id ?? said!.source_id, t)}</p>}</>}</Sec>;
}
const name = (r: Refs, id: string, t: (k: Key) => string) => (id === 'user' ? t('byHand') : r.sources.get(id)?.name ?? id);

/** The parts of a correction that save on their own: the logo and the mother company. */
export function FixMore({ c, r }: { c: CompanyFull; r: Refs }) {
  const { api, t, n } = useApp(), save = useChange(), [logo, setLogo] = useState(c.logo_url), [ver, again] = useState(0), [q, setQ] = useState(''), [bad, setBad] = useState(''), f = useQuery(() => api.family(c.id), [c.id, ver]).data, hits = useQuery(() => (q.trim().length > 1 ? api.companies({ q, limit: 6, sort: 'size' }) : Promise.resolve(null)), [q]).data;
  const upload = async (file?: File) => { if (!file) return; setBad(''); try { const x = await shrink(file); if (await save([{ t: 'fact', id: c.id, field: 'logo_url', value: x, src: 'user' } as Change])) setLogo(x); } catch (e) { console.warn(e); setBad('badImage'); } };
  const rel = async (x: CompanyRow, off?: 1) => { if (await save([{ t: 'rel', id: c.id, other: x.id, src: 'user', url: null, ...(off ? { off } : {}) }])) { setQ(''); again(ver + 1); } };
  return <><Sec title={t('logoT')}><div className="bar wrap"><Logo c={{ ...c, logo_url: logo }} big key={logo} /><label className="btn">{t('logoUp')}<input type="file" className="sr" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>{logo?.startsWith('data:') && <button type="button" className="btn" onClick={async () => { if (await save([{ t: 'fact', id: c.id, field: 'logo_url', value: '', src: 'user' } as Change])) setLogo(null); }}>{t('remove')}</button>}</div>{bad && <p className="warn" role="alert">{t(bad as Key)}</p>}<p className="note">{t('logoOwn')}</p></Sec>
    <Sec id="family-edit" title={t('parentT')}>{!!f?.parents.length && <div className="rows">{f.parents.map((x) => <CompanyLine key={x.id} c={x} r={r} end={<button type="button" className="iconbtn" aria-label={`${t('remove')} ${n(x)}`} onClick={() => rel(x, 1)}><Icon i="x" /></button>} />)}</div>}<div className="bar pop"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('parentPick')} aria-label={t('parentPick')} />{hits && q.trim().length > 1 && <div className="drop">{hits.rows.filter((x) => x.id !== c.id).map((x) => <button type="button" key={x.id} onClick={() => rel(x)}>{n(x)}<small>{x.country_id && r.countries.get(x.country_id) ? n(r.countries.get(x.country_id)!) : ''}</small></button>)}{!hits.rows.length && <p className="muted">{t('noHits')}</p>}</div>}</div></Sec></>;
}
/** Draws the picture small enough to keep with the company. */
async function shrink(file: File): Promise<string> {
  if (file.size > 12e6) throw new Error('too big'); const u = URL.createObjectURL(file); try { const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = u; }); for (const side of [256, 160, 96]) { const k = Math.min(1, side / Math.max(img.naturalWidth || side, img.naturalHeight || side)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round((img.naturalWidth || side) * k)); cv.height = Math.max(1, Math.round((img.naturalHeight || side) * k)); cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height); const x = cv.toDataURL('image/png'); if (x.startsWith('data:image/png') && x.length < 85_000) return x; } throw new Error('still big'); } finally { URL.revokeObjectURL(u); }
}
