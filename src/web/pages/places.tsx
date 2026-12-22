import { useEffect, useMemo, useState } from 'react';
import type { City, Country, CountryFilter, Region } from '../../core/types.ts';
import { INCOME, TYPES, date, fmt, money, short } from '../lib/i18n.ts';
import { link, parse, setQuery, useHash } from '../lib/router.ts';
import { set, useStore, visited } from '../lib/store.ts';
import { csv, saveFile } from '../lib/data.ts';
import { Flag, Icon, Sec, Seg, useApp, useQuery } from '../ui/ctx.tsx';
import { MapView, type Area, type Dot } from '../ui/Map.tsx';
import { CityRow, CountryCard, CountryRow, CountryTable, Crumb, Facts, PageHead, Steps } from '../ui/parts.tsx';
import { CompaniesHere } from '../ui/company.tsx';
import { JobsHere } from '../ui/job.tsx';

export const Busy = () => <div className="busy" role="status" aria-label="…" />;
export const Missing = () => { const { t } = useApp(); return <div className="empty"><p>{t('notFound')}</p><a className="btn" href="#/">{t('home')}</a></div>; };
export const Fail = ({ e }: { e: string }) => { const { t } = useApp(); return <div className="empty"><p>{t('loadFail')}</p><small dir="ltr">{e}</small></div>; };
const uniq = <T,>(a: T[], k: (x: T) => string) => [...new Map(a.map((x) => [k(x), x])).values()];

/** All countries, or the countries of one continent, with filters, sorting, four views and export. */
export function Countries({ continent }: { continent?: string }) {
  const { api, t, n, lang, toast } = useApp(), s = useStore(), hash = useHash();
  const q = parse(hash).query; const f = Object.fromEntries(q) as Record<string, string>;
  const [open, setOpen] = useState(false), [showMap, setMap] = useState(f.view === 'map');
  const put = (k: string, v: string) => { setQuery({ ...f, [k]: v || undefined }); window.dispatchEvent(new HashChangeEvent('hashchange')); };
  const all = useQuery(() => api.countries({ continent }), [continent]).data;
  const conts = useQuery(() => api.continents(), []).data;
  const mil = (x?: string) => (x && Number.isFinite(+x) ? +x * 1e6 : undefined);
  const cf: CountryFilter = { continent: continent ?? f.continent, q: f.q, subregion: f.sub, language: f.lang, currency: f.cur, un: f.un as any, landlocked: f.coast as any, popMin: mil(f.min), popMax: mil(f.max), sort: (f.sort as any) || 'name', dir: (f.dir as any) || (f.sort && f.sort !== 'name' ? 'desc' : 'asc') };
  const { data: rows, error } = useQuery(() => api.countries(cf), [JSON.stringify(cf)]);
  const areas = useMemo(() => new Map((rows ?? []).map((c) => [c.id, { id: c.id, label: n(c), active: true, onClick: () => { location.hash = link('country', c.id); } } as Area])), [rows, lang]);
  if (error) return <Fail e={error} />; if (!rows || !all || !conts) return <Busy />;
  const cont = conts.find((c) => c.id === continent); if (continent && !cont) return <Missing />;
  const by = (a: { name_ar: string | null; name_en: string }, b: typeof a) => n(a).localeCompare(n(b), lang);
  const langs = uniq(all.flatMap((c) => c.languages), (x) => x.code).sort(by), curs = uniq(all.flatMap((c) => c.currencies), (x) => x.code).sort(by);
  const subs = uniq(all.filter((c) => c.subregion_en).map((c) => ({ name_en: c.subregion_en!, name_ar: c.subregion_ar })), (x) => x.name_en).sort(by);
  const active = ['continent', 'sub', 'lang', 'cur', 'un', 'coast', 'min', 'max', 'q'].filter((k) => f[k]).length;
  const sorts: [string, string][] = [['name', t('name')], ['population', t('population')], ['area', t('area')], ['gdp', t('gdp')], ['density', t('density')], ['regions', t('regions')], ['cities', t('cities')]];
  const metric = (c: Country) => ({ area: c.area_km2 && `${fmt(c.area_km2, lang)} ${t('km2')}`, gdp: c.gdp_usd && money(c.gdp_usd, lang), density: c.population && c.area_km2 && `${fmt(c.population / c.area_km2, lang, { maximumFractionDigits: 1 })} ${t('perKm')}`, regions: fmt(c.region_count, lang), cities: fmt(c.city_count, lang) } as Record<string, any>)[f.sort ?? ''] ?? (c.population ? short(c.population, lang) : t('na'));
  const sel = (k: string, name: string, opts: [string, string][]) => <label>{name}<select value={f[k] ?? ''} onChange={(e) => put(k, e.target.value)}><option value="">{t('all')}</option>{opts.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select></label>;
  const save = async () => { try { await saveFile(`countries${continent ? '-' + continent : ''}.csv`, 'text/csv;charset=utf-8', csv([t('country'), t('nameEn'), 'ISO', t('continent'), t('capital'), t('population'), t('year'), `${t('area')} (${t('km2')})`, `${t('gdp')} (USD)`, t('year'), t('currency'), t('language'), t('phone'), t('regions'), t('cities'), t('source')], rows.map((c) => [n(c), lang === 'ar' ? c.name_en : c.name_ar, c.id, n(conts.find((x) => x.id === c.continent_id)!), lang === 'ar' ? c.capital_ar ?? c.capital_en : c.capital_en, c.population, c.population_year, c.area_km2, c.gdp_usd, c.gdp_year, c.currencies.map((x) => x.code).join(' '), c.languages.map(n).join(' / '), c.phone, c.region_count, c.city_count, 'World Bank; GeoNames; world-countries; CLDR'].map((x) => x ?? t('na'))))); toast(t('exported')); } catch { toast(t('loadFail')); } };
  return <>
    <PageHead over={cont && <Crumb to="#/continents">{t('continents')}</Crumb>} title={cont ? n(cont) : t('countries')} sub={cont ? `${fmt(cont.countries, lang)} ${t('countriesTerr')} · ${fmt(cont.un_members, lang)} ${t('un')} · ${short(cont.population, lang)} ${t('people')}` : undefined} />
    {cont && <div className="stats three"><div><b>{fmt(cont.countries, lang)}</b><span>{t('countriesTerr')}</span></div><div><b>{fmt(cont.regions, lang)}</b><span>{t('regions')}</span></div><div><b>{fmt(cont.cities, lang)}</b><span>{t('cities')}</span></div></div>}
    <div className="bar"><input type="search" value={f.q ?? ''} onChange={(e) => put('q', e.target.value)} placeholder={t('name')} aria-label={`${t('search')} ${t('countries')}`} /><button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon i="filter" />{t('filters')}{active > 0 && <i className="count">{active}</i>}</button></div>
    {open && <div className="filters">
      {!continent && sel('continent', t('continent'), conts.map((c) => [c.id, n(c)]))}
      {sel('sub', t('subregion'), subs.map((x) => [x.name_en, n(x)]))}{sel('lang', t('language'), langs.map((x) => [x.code, n(x)]))}{sel('cur', t('currency'), curs.map((x) => [x.code, `${n(x)} (${x.code})`]))}
      {sel('un', t('membership'), [['member', t('un')], ['other', t('notUn')]])}{sel('coast', t('coastQ'), [['0', t('coast')], ['1', t('landlocked')]])}
      <label>{t('popFrom')} ({t('million')})<input type="number" min="0" inputMode="decimal" value={f.min ?? ''} onChange={(e) => put('min', e.target.value)} /></label><label>{t('popTo')} ({t('million')})<input type="number" min="0" inputMode="decimal" value={f.max ?? ''} onChange={(e) => put('max', e.target.value)} /></label>
      <button type="button" className="btn ghost" onClick={() => { setQuery({ sort: f.sort, dir: f.dir, view: f.view }); window.dispatchEvent(new HashChangeEvent('hashchange')); }}>{t('clear')}</button></div>}
    <div className="bar wrap"><label className="inline">{t('sort')}<select value={f.sort ?? 'name'} onChange={(e) => { setQuery({ ...f, sort: e.target.value === 'name' ? undefined : e.target.value, dir: undefined }); window.dispatchEvent(new HashChangeEvent('hashchange')); }}>{sorts.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select></label>
      <button type="button" className="iconbtn" aria-label={t(cf.dir === 'asc' ? 'asc' : 'desc')} title={t(cf.dir === 'asc' ? 'asc' : 'desc')} onClick={() => put('dir', cf.dir === 'asc' ? 'desc' : 'asc')}><Icon i={cf.dir === 'asc' ? 'up' : 'down'} /></button>
      <Seg label={t('list')} value={showMap ? 'map' : s.view} options={[['cards', t('cards')], ['list', t('list')], ['table', t('table')], ['map', t('map')]]} onChange={(v) => { if (v === 'map') setMap(true); else { setMap(false); set({ view: v as any }); } }} /></div>
    <p className="muted resline"><span role="status">{fmt(rows.length, lang)} {t('results')}</span><button type="button" className="textbtn" onClick={save}><Icon i="file" />{t('exportCsv')}</button></p>
    {!rows.length ? <div className="empty"><p>{t('none')}</p></div> : showMap ? <><MapView label={t('map')} world={areas} tall /><p className="note">{t('disputed')}</p></> :
      <Steps items={rows} size={60} key={JSON.stringify(cf)}>{(x) => s.view === 'table' ? <CountryTable rows={x} /> : s.view === 'list' ? <div className="rows">{x.map((c) => <CountryRow key={c.id} c={c} extra={metric(c)} />)}</div> : <div className="cards">{x.map((c) => <CountryCard key={c.id} c={c} />)}</div>}</Steps>}
  </>;
}

export function Continents() {
  const { api, t, n, lang } = useApp(); const d = useQuery(() => api.continents(), []).data; if (!d) return <Busy />;
  return <><PageHead title={t('continents')} /><div className="cards wide">{d.map((c) => <a key={c.id} className="card cont" href={link('continent', c.id)}><b>{n(c)}</b><small>{lang === 'ar' ? c.name_en : c.name_ar}</small><dl><div><dt>{t('countriesTerr')}</dt><dd>{fmt(c.countries, lang)}</dd></div><div><dt>{t('regions')}</dt><dd>{fmt(c.regions, lang)}</dd></div><div><dt>{t('cities')}</dt><dd>{fmt(c.cities, lang)}</dd></div><div><dt>{t('population')}</dt><dd>{short(c.population, lang)}</dd></div></dl></a>)}</div></>;
}

export function Clock({ tz }: { tz: string }) {
  const { lang } = useApp(); const [now, tick] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => tick(new Date()), 15000); return () => clearInterval(i); }, []);
  const l = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'; let off = '';
  try { off = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? ''; } catch { return null; }
  return <>{new Intl.DateTimeFormat(l, { timeZone: tz, hour: 'numeric', minute: '2-digit', weekday: 'long' }).format(now)} <small dir="ltr">({off})</small></>;
}
const mapsUrl = (lat: number, lon: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=11/${lat}/${lon}`;

/** Cities of a country or a region: search, size filter, sort, paging, export. */
export function CityList({ country, region, total }: { country: string; region?: string; total: number }) {
  const { api, t, n, lang, toast } = useApp();
  const [q, setQ] = useState(''), [min, setMin] = useState(0), [sort, setSort] = useState<'population' | 'name'>('population'), [page, setPage] = useState(1), [rows, setRows] = useState<City[]>([]), [found, setFound] = useState(total), [busy, setBusy] = useState(false);
  useEffect(() => { setPage(1); }, [q, min, sort, country, region]);
  useEffect(() => { let on = true; setBusy(true); api.cities({ country, region, q: q || undefined, popMin: min || undefined, sort, page, dir: sort === 'name' ? 'asc' : 'desc' }).then((r) => { if (!on) return; setRows((o) => (page === 1 ? r.rows : [...o, ...r.rows])); setFound(r.total); setBusy(false); }, (e) => { console.error(e); if (on) { setBusy(false); toast(t('loadFail')); } }); return () => { on = false; }; }, [q, min, sort, page, country, region]);
  const save = async () => { try { const out: City[] = []; for (let p = 1; ; p++) { const r = await api.cities({ country, region, q: q || undefined, popMin: min || undefined, sort, dir: sort === 'name' ? 'asc' : 'desc', page: p, size: 500 }); out.push(...r.rows); if (out.length >= r.total || !r.rows.length) break; } await saveFile(`cities-${region ?? country}.csv`, 'text/csv;charset=utf-8', csv([t('city'), t('nameEn'), t('region'), t('population'), 'lat', 'lon', t('timezone'), 'GeoNames ID', t('source')], out.map((c) => [n(c), lang === 'ar' ? c.name_en : c.name_ar, lang === 'ar' ? c.region_ar ?? c.region_en : c.region_en, c.population ?? t('na'), c.lat, c.lon, c.tz, c.id, 'GeoNames (CC BY 4.0)']))); toast(t('exported')); } catch (e) { console.error(e); toast(t('loadFail')); } };
  return <><div className="bar"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${t('search')}: ${t('cities')}`} aria-label={`${t('search')} ${t('cities')}`} /></div>
    <div className="bar wrap"><label className="inline">{t('citySize')}<select value={min} onChange={(e) => setMin(+e.target.value)}><option value={0}>{t('all')}</option>{[5000, 20000, 100000, 500000, 1000000].map((v) => <option key={v} value={v}>+{fmt(v, lang)}</option>)}</select></label><Seg label={t('sort')} value={sort} onChange={setSort} options={[['population', t('population')], ['name', t('name')]]} /></div>
    <p className="muted resline"><span role="status">{fmt(found, lang)} {t('results')}</span>{found > 0 && <button type="button" className="textbtn" onClick={save}><Icon i="file" />{t('exportCsv')}</button>}</p>
    <div className="rows" aria-busy={busy}>{rows.map((c) => <CityRow key={c.id} c={c} where={!region} />)}</div>
    {!busy && !found && <div className="empty"><p>{t('none')}</p></div>}
    {rows.length < found && <button type="button" className="btn wide" disabled={busy} onClick={() => setPage(page + 1)}>{t('showMore')} ({fmt(found - rows.length, lang)})</button>}<p className="note">{t('cityNote')}</p></>;
}

export function CountryPage({ id }: { id: string }) {
  const { api, t, n, lang } = useApp();
  const { data, error } = useQuery(async () => { const c = await api.country(id); if (!c) return null; const [regions, top, hubs, conts, all] = await Promise.all([api.regions({ country: id }), api.cities({ country: id, size: 150 }), api.hubs(id), api.continents(), api.countries()]); return { c, regions, top: top.rows, hubs, cont: conts.find((x) => x.id === c.continent_id)!, all }; }, [id]);
  const [rq, setRq] = useState('');
  useEffect(() => { if (data?.c.id === id) visited({ kind: 'country', id }); setRq(''); }, [data?.c.id, id]);
  const areas = useMemo(() => new Map((data?.regions ?? []).filter((r) => r.has_shape).map((r) => [r.id, { id: r.id, label: n(r), onClick: () => { location.hash = link('region', r.id); } } as Area])), [data, lang]);
  const world = useMemo(() => (data && !areas.size ? new Map([[id, { id, label: n(data.c), active: true } as Area]]) : undefined), [data, areas]);
  const dots = useMemo<Dot[]>(() => (data ? [...data.top.map((c) => ({ id: String(c.id), lat: c.lat, lon: c.lon, label: n(c), sub: c.population ? short(c.population, lang) : undefined, kind: c.id === data.c.capital_city_id ? 'capital' as const : 'city' as const, onClick: () => { location.hash = link('city', c.id); } })), ...data.hubs.map((h) => ({ id: 'h' + h.id, lat: h.lat, lon: h.lon, label: n(h), sub: t(h.kind === 'airport' ? 'airports' : 'ports'), kind: h.kind }))] : []), [data, lang]);
  const focus = useMemo(() => { const c = data?.c; if (!c) return null; const b = data.regions.filter((r) => r.bbox).map((r) => r.bbox!); if (b.length) { const w = Math.max(...b.map((x) => x[2]!)) - Math.min(...b.map((x) => x[0]!)); const use = w > 180 ? b.filter((x) => Math.abs((x[0]! + x[2]!) / 2 - c.lon) < 70) : b; if (use.length) return [Math.min(...use.map((x) => x[0]!)), Math.min(...use.map((x) => x[1]!)), Math.max(...use.map((x) => x[2]!)), Math.max(...use.map((x) => x[3]!))] as [number, number, number, number]; } return null; }, [data]);
  if (error) return <Fail e={error} />; if (data === undefined || (data && data.c.id !== id)) return <Busy />; if (data === null) return <Missing />;
  const { c, regions, hubs, cont, all } = data; const nm = new Map(all.map((x) => [x.id, x]));
  const shown = rq ? regions.filter((r) => `${r.name_ar ?? ''} ${r.name_en}`.toLowerCase().includes(rq.trim().toLowerCase())) : regions;
  const y = (v: number | null) => <small> ({v ? `${t('year')} ${v}` : t('noYear')})</small>;
  return <>
    <PageHead flag={c.id} refr={{ kind: 'country', id: c.id }} over={<><Crumb to="#/continents">{t('continents')}</Crumb><Crumb to={link('continent', cont.id)}>{n(cont)}</Crumb></>} title={n(c)} sub={lang === 'ar' ? c.official_ar : c.official_en} />
    <div className="stats three"><a href="#regions" onClick={(e) => { e.preventDefault(); document.getElementById('regions')?.scrollIntoView(); }}><b>{fmt(c.region_count, lang)}</b><span>{t('regions')}</span></a><a href="#cities" onClick={(e) => { e.preventDefault(); document.getElementById('cities')?.scrollIntoView(); }}><b>{fmt(c.city_count, lang)}</b><span>{t('cities')}</span></a><div><b>{c.population != null ? short(c.population, lang) : t('na')}</b><span>{t('people')}</span></div></div>
    <MapView label={`${t('map')} ${n(c)}`} regionsOf={areas.size ? c.id : undefined} areas={areas.size ? areas : undefined} world={world} dots={dots} focus={focus} center={focus ? null : [c.lat, c.lon, 4]} />
    {!areas.size && <p className="note">{t('noShape')}</p>}
    <div data-share hidden>{`${n(c)}: ${t('capital')} ${(lang === 'ar' ? c.capital_ar : c.capital_en) ?? c.capital_en ?? t('na')}، ${t('population')} ${c.population != null ? fmt(c.population, lang) : t('na')}`}</div>
    <Sec title={t('about')}><Facts entity="country" id={c.id} rows={[
      [t('nameEn'), lang === 'ar' ? c.name_en : c.name_ar, 'names'], [t('official'), lang === 'ar' ? c.official_ar : c.official_en, 'names'],
      [t('capital'), c.capital_en && (c.capital_city_id ? <a href={link('city', c.capital_city_id)}>{lang === 'ar' ? c.capital_ar ?? c.capital_en : c.capital_en}</a> : c.capital_en), 'capital'],
      [t('localTime'), c.capital_tz && <Clock tz={c.capital_tz} />, 'time'],
      [t('population'), c.population != null && <>{fmt(c.population, lang)}{y(c.population_year)}</> || null, 'population'],
      [t('area'), c.area_km2 && `${fmt(c.area_km2, lang)} ${t('km2')}`, 'area'],
      [t('density'), c.population && c.area_km2 && `${fmt(c.population / c.area_km2, lang, { maximumFractionDigits: 1 })} ${t('perKm')}`],
      [t('gdp'), c.gdp_usd && <>{money(c.gdp_usd, lang)}{y(c.gdp_year)}</>, 'gdp'], [t('income'), c.income_group && (lang === 'ar' ? INCOME[c.income_group] ?? c.income_group : c.income_group), 'income'],
      [t('currency'), c.currencies.length ? c.currencies.map((x) => `${n(x)} (${x.code})`).join('، ') : null, 'currency'], [t('symbol'), c.currencies.map((x) => x.symbol).filter(Boolean).join('، ') || null, 'currency'],
      [t('language'), c.languages.length ? c.languages.map(n).join('، ') : null, 'language'],
      [t('phone'), c.phone && <span dir="ltr">{c.phone}</span>, 'phone'], [t('codes'), <span dir="ltr">{[c.id, c.iso3, c.iso_num].filter(Boolean).join(' · ')}</span>, 'codes'], [t('tld'), c.tld && <span dir="ltr">{c.tld}</span>, 'codes'],
      [t('gov'), c.gov_website && <a href={c.gov_website} target="_blank" rel="noopener">{c.gov_website}</a>],
      [t('subregion'), lang === 'ar' ? c.subregion_ar : c.subregion_en, 'codes'], [t('location'), <a dir="ltr" href={mapsUrl(c.lat, c.lon)} target="_blank" rel="noopener">{c.lat}, {c.lon}</a>, 'codes'], [t('coastQ'), t(c.landlocked ? 'landlocked' : 'coast'), 'codes'], [t('membership'), t(c.un_member ? 'un' : 'notUn'), 'codes'],
      [t('timezones'), c.timezones.length ? <span dir="ltr">{c.timezones.join(', ')}</span> : null, 'time'],
    ]} />{(lang === 'ar' ? c.note_ar : c.note_en) && <p className="note">{lang === 'ar' ? c.note_ar : c.note_en}</p>}</Sec>
    {c.borders.length > 0 && <Sec title={t('borders')}><div className="chips">{c.borders.map((b) => nm.get(b) && <a key={b} className="chip" href={link('country', b)}><Flag id={b} />{n(nm.get(b)!)}</a>)}</div></Sec>}
    <Sec id="regions" title={`${t('regions')} (${fmt(regions.length, lang)})`}>{regions.length > 12 && <div className="bar"><input type="search" value={rq} onChange={(e) => setRq(e.target.value)} placeholder={`${t('search')}: ${t('regions')}`} aria-label={`${t('search')} ${t('regions')}`} /></div>}
      {!regions.length ? <p className="na">{t('na')}</p> : !shown.length ? <div className="empty"><p>{t('none')}</p></div> : <Steps items={[...shown].sort((a, b) => n(a).localeCompare(n(b), lang))} size={30} key={rq}>{(x) => <div className="rows two">{x.map((r) => <RegionRow key={r.id} r={r} />)}</div>}</Steps>}</Sec>
    <JobsHere f={{ country: c.id }} />
    <CompaniesHere f={{ country: c.id }} />
    <Sec id="cities" title={t('cities')}><CityList country={c.id} total={c.city_count} /></Sec>
    {hubs.length > 0 && <Sec title={t('hubs')}><Steps items={hubs} size={20}>{(x) => <div className="rows two">{x.map((h) => <a key={h.id} className="row" href={mapsUrl(h.lat, h.lon)} target="_blank" rel="noopener"><Icon i={h.kind === 'airport' ? 'plane' : 'pin'} /><span className="grow"><b>{n(h)}</b><small>{t(h.kind === 'airport' ? 'airports' : 'ports')}{lang === 'ar' && h.name_ar ? ` · ${h.name_en}` : ''}</small></span>{h.iata && <span className="num" dir="ltr">{h.iata}</span>}</a>)}</div>}</Steps><p className="note">{t('hubsNote')}</p></Sec>}
    <p className="note">{t('disputed')}</p></>;
}
export function RegionRow({ r }: { r: Region }) {
  const { n, t, lang } = useApp();
  return <a className="row" href={link('region', r.id)}><span className="grow"><b>{n(r)}</b><small>{lang === 'ar' && r.name_ar ? r.name_en : '\u00a0'}</small></span><span className="num">{fmt(r.city_count, lang)} <small>{t('cities')}</small></span></a>;
}
export function RegionPage({ id }: { id: string }) {
  const { api, t, n, lang } = useApp();
  const { data, error } = useQuery(async () => { const r = await api.region(id); if (!r) return null; const [c, all, top] = await Promise.all([api.country(r.country_id), api.regions({ country: r.country_id }), api.cities({ region: id, size: 400 })]); return { r, c: c!, all, top: top.rows }; }, [id]);
  useEffect(() => { if (data?.r.id === id) visited({ kind: 'region', id }); }, [data?.r.id, id]);
  const areas = useMemo(() => new Map((data?.all ?? []).filter((r) => r.has_shape).map((r) => [r.id, { id: r.id, label: n(r), active: r.id === id, onClick: r.id === id ? undefined : () => { location.hash = link('region', r.id); } } as Area])), [data, lang]);
  const dots = useMemo<Dot[]>(() => (data?.top ?? []).map((c) => ({ id: String(c.id), lat: c.lat, lon: c.lon, label: n(c), sub: c.population ? short(c.population, lang) : undefined, onClick: () => { location.hash = link('city', c.id); } })), [data, lang]);
  if (error) return <Fail e={error} />; if (data === undefined || (data && data.r.id !== id)) return <Busy />; if (data === null) return <Missing />;
  const { r, c } = data; const known = data.top.filter((x) => x.population);
  return <>
    <PageHead flag={c.id} refr={{ kind: 'region', id }} over={<><Crumb to={link('continent', c.continent_id)}>{t('continent')}</Crumb><Crumb to={link('country', c.id)}>{n(c)}</Crumb></>} title={n(r)} sub={lang === 'ar' && r.name_ar ? r.name_en : undefined} />
    {(r.has_shape || dots.length > 0) && <MapView label={`${t('map')} ${n(r)}`} regionsOf={areas.size ? c.id : undefined} areas={areas.size ? areas : undefined} dots={dots} focus={r.bbox && r.bbox[2]! - r.bbox[0]! < 180 ? (r.bbox as any) : null} center={r.bbox && r.bbox[2]! - r.bbox[0]! < 180 ? null : dots[0] ? [dots[0].lat, dots[0].lon, 6] : [c.lat, c.lon, 4]} />}
    <div data-share hidden>{`${n(r)}، ${n(c)}: ${fmt(r.city_count, lang)} ${t('cities')}`}</div>
    <Sec title={t('about')}><Facts entity="region" id={id} rows={[
      [t('country'), <a href={link('country', c.id)}>{n(c)}</a>], [t('nameEn'), lang === 'ar' ? r.name_en : r.name_ar, 'names'], [t('type'), r.type_en && (lang === 'ar' ? TYPES[r.type_en] ?? r.type_en : r.type_en), 'codes'], [t('isoCode'), r.iso && <span dir="ltr">{r.iso}</span>, 'codes'],
      [t('cities'), fmt(r.city_count, lang)], [t('largest'), known.length ? known.slice(0, 3).map(n).join('، ') : null], [t('population'), null], [t('location'), r.lat != null && r.lon != null && <a dir="ltr" href={mapsUrl(r.lat, r.lon)} target="_blank" rel="noopener">{r.lat}, {r.lon}</a> || null, 'shape'],
    ]} /></Sec>
    <JobsHere f={{ country: c.id, region: id }} />
    <CompaniesHere f={{ country: c.id, region: id }} />
    <Sec title={`${t('cities')} (${fmt(r.city_count, lang)})`}><CityList country={c.id} region={id} total={r.city_count} /></Sec></>;
}
export function CityPage({ id }: { id: number }) {
  const { api, t, n, lang } = useApp();
  const { data, error } = useQuery(async () => { const c = Number.isFinite(id) ? await api.city(id) : null; if (!c) return null; const [k, near] = await Promise.all([api.country(c.country_id), api.nearby(c.lat, c.lon, 12, c.id)]); return { c, k: k!, near }; }, [id]);
  useEffect(() => { if (data?.c.id === id) visited({ kind: 'city', id: String(id) }); }, [data?.c.id, id]);
  const dots = useMemo<Dot[]>(() => (data ? [{ id: 'me', lat: data.c.lat, lon: data.c.lon, label: n(data.c), kind: 'me' }, ...data.near.map((c) => ({ id: String(c.id), lat: c.lat, lon: c.lon, label: n(c), onClick: () => { location.hash = link('city', c.id); } }))] : []), [data, lang]);
  const areas = useMemo(() => (data?.c.region_id ? new Map([[data.c.region_id, { id: data.c.region_id, label: lang === 'ar' ? data.c.region_ar ?? data.c.region_en! : data.c.region_en!, active: true } as Area]]) : undefined), [data, lang]);
  if (error) return <Fail e={error} />; if (data === undefined || (data && data.c.id !== id)) return <Busy />; if (data === null) return <Missing />;
  const { c, k, near } = data, reg = c.region_en && (lang === 'ar' ? c.region_ar ?? c.region_en : c.region_en);
  return <>
    <PageHead flag={k.id} refr={{ kind: 'city', id: String(c.id) }} over={<><Crumb to={link('country', k.id)}>{n(k)}</Crumb>{c.region_id && <Crumb to={link('region', c.region_id)}>{reg}</Crumb>}</>} title={n(c)} sub={lang === 'ar' && c.name_ar ? c.name_en : undefined} />
    <MapView label={`${t('map')} ${n(c)}`} regionsOf={areas ? k.id : undefined} areas={areas} dots={dots} center={[c.lat, c.lon, 9]} />
    <div data-share hidden>{`${n(c)}، ${reg ? reg + '، ' : ''}${n(k)}: ${t('population')} ${c.population != null ? fmt(c.population, lang) : t('na')}`}</div>
    <Sec title={t('about')}><Facts entity="city" id={String(c.id)} rows={[
      [t('country'), <a href={link('country', k.id)}>{n(k)}</a>], [t('region'), c.region_id && <a href={link('region', c.region_id)}>{reg}</a>, 'names'], [t('nameEn'), lang === 'ar' ? c.name_en : c.name_ar, 'names'],
      [t('population'), c.population != null ? <>{fmt(c.population, lang)}<small> ({t('noYear')})</small></> : null, 'population'], [t('localTime').replace(' في العاصمة', '').replace(' in the capital', ''), c.tz && <Clock tz={c.tz} />, 'time'], [t('timezone'), c.tz && <span dir="ltr">{c.tz}</span>, 'time'],
      [t('location'), <a dir="ltr" href={mapsUrl(c.lat, c.lon)} target="_blank" rel="noopener">{c.lat}, {c.lon}</a>, 'location'],
    ]} /></Sec>
    <JobsHere f={{ city: c.id }} />
    <CompaniesHere f={{ city: c.id }} />
    <Sec title={t('neighbourhood')}><div className="rows two">{near.map((x) => <CityRow key={x.id} c={x} />)}</div></Sec></>;
}
