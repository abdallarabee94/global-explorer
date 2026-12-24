/** Pieces the job screens share: a job line, the pills under a title, reading boards, and the alerts count. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CollectStatus, JobFilter, JobRow, JobStats } from '../../core/types.ts';
import { date, fmt, type Lang } from '../lib/i18n.ts';
import { link } from '../lib/router.ts';
import { useStore, type State } from '../lib/store.ts';
import type { Api } from '../../core/api.ts';
import { dueApps, focusName, payText, saved, toJobFilter, typeName, workName, levelName, type Rule, type SavedJob, toNewsFilter } from '../lib/jobs.ts';
import { updates } from '../lib/update.ts';
import { toFilter, type Refs } from '../lib/companies.ts';
import { Logo, useRefs } from './company.tsx';
import { FOCUS } from '../../core/focus.ts';
import { checkDaily, useDaily } from '../lib/daily.ts';
import { Gloss, Icon, Sec, useApp, useQuery, type Tone } from './ctx.tsx';
import { Score, stopText } from './match.tsx';
import type { Match } from '../../core/match.ts';

export const asSaved = (j: JobRow): SavedJob => ({ id: j.id, title: j.title, company: j.company_name ?? '', company_id: j.company_id, country: j.country_id ?? '', place: j.location_text ?? '', url: j.apply_url, at: new Date().toISOString() });
export const jobPlace = (j: JobRow, n: (x: { name_en: string | null; name_ar: string | null }) => string, r?: Refs, lands?: string) => (lands && (j.lands ?? 0) > 3 ? `${j.lands} ${lands}` : '') || [j.city_en && n({ name_en: j.city_en, name_ar: j.city_ar }), j.country_id && r?.countries.get(j.country_id) && n(r.countries.get(j.country_id)!)].filter(Boolean).join('، ') || j.location_text || '';
export const ago = (iso: string, lang: Lang) => { const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5); return d <= 0 ? (lang === 'ar' ? 'النهارده' : 'today') : d <= 30 ? new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en', { numeric: 'auto' }).format(-d, 'day') : date(iso, lang); };
export function Pills({ j }: { j: JobRow }) {
  const { t, lang } = useApp(), p: [string, string][] = []; for (const k of j.focus ?? []) p.push(['f t-' + FOCUS_LOOK[k]?.[1], focusName(k, lang)]); const pay = payText(j, lang); if (pay) p.push(['pay', pay]); if (j.workplace) p.push(['', workName(j.workplace, lang)!]); if (j.employment && j.employment !== 'full') p.push(['', typeName(j.employment, lang)!]); if (j.level) p.push(['', levelName(j.level, lang)!]); if (j.egypt_ok === 1 && j.country_id !== 'EG') p.push(['good', t('egyptT')]); if (j.visa === 1) p.push(['good', t('visaT')]); if (j.relocation === 1) p.push(['good', t('moveT')]);
  return p.length ? <span className="pills">{p.map(([k, x]) => <i key={x} className={k}><bdi>{x}</bdi></i>)}</span> : null;
}
export function SaveJob({ j }: { j: JobRow }) { const s = useStore(), { t } = useApp(), on = saved.has(s, j.id); return <button type="button" className={'iconbtn star' + (on ? ' on' : '')} aria-pressed={on} aria-label={`${t(on ? 'savedJob' : 'saveJob')}: ${j.title}`} title={t(on ? 'savedJob' : 'saveJob')} onClick={() => saved.toggle(asSaved(j))}><Icon i="star" fill={on} /></button>; }
export function JobLine({ j, r, m }: { j: JobRow; r?: Refs; m?: Match }) {
  const { t, n, lang } = useApp(), who = (lang === 'ar' && j.company_ar) || j.company_name || '';
  return <div className="row job"><Logo c={{ id: j.company_id ?? j.job_source_id, name_en: j.company_name, name_ar: j.company_ar, logo_url: j.logo_url }} /><a className="grow" href={link('job', j.id)}><b dir="auto">{j.title}</b><small><bdi>{who}</bdi>{jobPlace(j, n, r, t('landsN')) && <> · <bdi>{jobPlace(j, n, r, t('landsN'))}</bdi></>} · {ago(j.posted_on ?? j.first_seen_at, lang)}</small><Pills j={j} />{m && <><Score m={m} />{stopText(m, lang) && <small className="stop">{stopText(m, lang)}</small>}</>}</a><SaveJob j={j} /></div>;
}
/** The state of the job reading, asked again every few seconds while a screen shows it. */
export function useJobRun(): { s: CollectStatus | null; busy: boolean; start: () => Promise<void>; read: () => Promise<void>; ver: number } {
  const { t, toast } = useApp(), [s, setS] = useState<CollectStatus | null>(null), [ver, bump] = useState(0), was = useRef(''), alive = useRef(true);
  const read = async () => { try { const x = await updates.status(); if (!alive.current) return; setS(x); const k = x.tasks.filter((y) => y.kind.startsWith('jobs_')).map((y) => y.done).join() + x.running; if (was.current && was.current !== k) bump((v) => v + 1); was.current = k; } catch (e) { console.error(e); } };
  useEffect(() => { alive.current = true; void read(); const i = setInterval(read, 4000), f = () => bump((v) => v + 1); window.addEventListener('ge-jobs', f); return () => { alive.current = false; clearInterval(i); window.removeEventListener('ge-jobs', f); }; }, []);
  return { s, ver, read, busy: !!s?.running && !s.paused && !!s.now?.startsWith('jobs_'), start: async () => { try { await updates.act('start', 'jobs'); await read(); } catch (e) { const m = String(e); toast(t(m.includes('forbidden') ? 'forbidden' : m.includes('web') ? 'jobsWeb' : 'loadFail')); } } };
}
export function RunJobs({ run, main }: { run: ReturnType<typeof useJobRun>; main?: boolean }) {
  const { t, lang } = useApp(), [go, setGo] = useState(false); if (!updates.can) return <p className="note">{t('jobsWeb')}</p>; const done = run.s?.tasks.filter((x) => x.kind.startsWith('jobs_')).reduce((a, x) => a + x.done, 0) ?? 0;
  return run.busy ? <span className="muted running" role="status"><i className="dotrun" />{t('jobsBusy')}{done > 0 && ` (${fmt(done, lang)})`}</span> : <button type="button" className={'btn' + (main ? ' main' : ' small')} disabled={go} onClick={async () => { setGo(true); await run.start(); setGo(false); }}><Icon i="file" />{t(main ? 'jobsGet' : 'jobsUpdate')}</button>;
}
export const FOCUS_LOOK: Record<string, [Parameters<typeof Icon>[0]['i'], Tone]> = { it: ['screen', 'blue'], workspace: ['grid', 'green'], domain: ['globe', 'violet'], hosting: ['server', 'amber'], cloud: ['cloud', 'sky'], customer: ['headset', 'rose'] };
const clock = (iso: string, lang: Lang) => `${ago(iso, lang)}، ${new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))}`;
/** The dark card on top: how many jobs stand in the person's fields, and when they were last brought in. */
export function JobsCard({ st, run, to }: { st: JobStats; run: ReturnType<typeof useJobRun>; to?: string }) {
  const { t, lang, toast } = useApp(), d = useDaily(), at = d.info?.at ?? st.newest, old = !!d.info && Date.now() - Date.parse(d.info.at) > 50 * 3600e3, go = async () => { const fresh = await checkDaily(); toast(t(fresh ? 'dailyGot' : 'dailySame')); };
  const head = <><small>{t('mineT')}</small><b className="bignum">{fmt(st.mine, lang)}</b><span>{t('mineN')}</span></>;
  return <div className="navy"><i className="ball b1" /><i className="ball b2" /><i className="ball b3" />{to ? <a className="navyin" href={to}>{head}</a> : <div className="navyin">{head}</div>}
    <p className="navyline"><a href="#/jobs?focus=mine&egypt=1"><b>{fmt(st.mine_egypt, lang)}</b> {t('openEg')}</a><a href="#/jobs?focus=mine&days=1"><b>{fmt(st.mine_today, lang)}</b> {t('newN')}</a></p>
    <div className="navyfoot">{at && <span className="okpill">{t('dailyAt')}: {clock(at, lang)}</span>}{d.on && <button type="button" className="roundbtn" disabled={d.busy} aria-label={t('dailyGet')} title={t('dailyGet')} onClick={go}><Icon i="refresh" /></button>}{!d.on && <RunJobs run={run} />}</div>
    {d.busy && <p className="navynote" role="status">{t('dailyBusy')}</p>}{!d.busy && d.error && <p className="navynote" role="status">{t(d.error === 'offline' ? 'dailyOff' : 'dailyFail')}</p>}{!d.error && old && <p className="navynote">{t('dailyOld')}</p>}</div>;
}
/** The six kinds of work, each with its own count. */
export function FocusTiles({ st, on, onPick }: { st: JobStats; on?: string; onPick?: (k: string) => void }) {
  const { lang } = useApp(); return <div className="tiles">{FOCUS.map(([k]) => { const [i, tone] = FOCUS_LOOK[k]!, c = <><Gloss i={i} tone={tone} /><span className="grow"><b>{focusName(k, lang)}</b><small>{fmt(st.focus[k] ?? 0, lang)}</small></span></>; return onPick ? <button type="button" key={k} className={'tile t-' + tone} aria-pressed={on === k} onClick={() => onPick(k)}>{c}</button> : <a key={k} className={'tile t-' + tone} href={'#/jobs?focus=' + k}>{c}</a>; })}</div>;
}
/** How many new things stand behind one alert since it was last opened. */
export async function freshFor(api: Api, r: Rule, watch: number[], s: State): Promise<number> {
  const since = r.seen; if (r.f.news) return (await api.news({ ...toNewsFilter(r.f, watch), since, limit: 1 })).total; if (r.f.co) return (await api.companies({ ...toFilter(r.f), since, limit: 1 })).total;
  if (r.f.fit) return (await api.matches({ since, min: Number(r.f.min) || 60, limit: 1 }, s.me)).total; if (r.f.chg) { const ids = favCompanies(s); return ids.length ? (await api.companies({ ids: ids.join(','), changed: since, limit: 1 })).total : 0; }
  if (r.f.many) return (await api.hiring({ since, limit: 200 })).filter((x) => x.jobs >= (Number(r.f.least) || 10)).length; return (await api.jobs({ ...toJobFilter(r.f, watch), since, limit: 1 } as JobFilter)).total;
}
/** Every company the person marked: favourites and lists. */
export const favCompanies = (s: State) => [...new Set([...s.favs.filter((x) => x.kind === 'company').map((x) => +x.id), ...s.lists.flatMap((l) => l.items.map((x) => x.id))])].slice(0, 3000);
export interface News { total: number; by: Map<string, number>; due: ReturnType<typeof dueApps> }
/** New jobs behind each alert since it was last opened, and dates that need the person. */
export function useNews(): News {
  const { api, t, lang } = useApp(), s = useStore(), [v, set] = useState<Map<string, number>>(new Map()), [tick, bump] = useState(0), last = useRef(-1), key = JSON.stringify([s.rules, tick, s.rules.some((r) => r.f.fit) && s.me, s.rules.some((r) => r.f.chg) && s.favs.length]);
  useEffect(() => { const i = setInterval(() => bump((x) => x + 1), 90_000), f = () => bump((x) => x + 1); window.addEventListener('ge-jobs', f); return () => { clearInterval(i); window.removeEventListener('ge-jobs', f); }; }, []);
  useEffect(() => { let on = true; if (!s.rules.length) { set(new Map()); return; } void (async () => { const m = new Map<string, number>(); const watch = s.rules.some((r) => r.f.watch) ? (await updates.status().catch(() => null))?.settings.jobs.watch ?? [] : []; for (const r of s.rules) if (r.on) { try { m.set(r.id, await freshFor(api, r, watch, s)); } catch (e) { console.error(e); } } if (!on) return; set(m); const n = [...m.values()].reduce((a, b) => a + b, 0), b = (window as any).GEAndroid; if (last.current >= 0 && n > last.current && document.hidden && typeof b?.tell === 'function') b.tell(`${t('newAll')}: ${fmt(n, lang)}`, s.rules.filter((r) => m.get(r.id)).map((r) => r.name).join('، ')); last.current = n; })(); return () => { on = false; }; }, [key]);
  const due = dueApps(s.apps); return { total: [...v.values()].reduce((a, b) => a + b, 0) + due.length, by: v, due };
}
export const Bars = ({ rows, onPick }: { rows: { key: string; label: ReactNode; n: number; href?: string }[]; onPick?: (k: string) => void }) => { const { lang } = useApp(), top = Math.max(1, ...rows.map((x) => x.n)); return <div className="bars">{rows.map((x) => { const c = <><span className="lbl" dir="auto">{x.label}</span><span className="track"><i style={{ width: `${(x.n / top) * 100}%` }} /></span><b>{fmt(x.n, lang)}</b></>; return x.href ? <a key={x.key} href={x.href}>{c}</a> : onPick ? <button type="button" key={x.key} onClick={() => onPick(x.key)}>{c}</button> : <div key={x.key}>{c}</div>; })}</div>; };

/** Jobs on the home page: what is new for the person, and the latest ones open to Egypt. */
export function HomeJobs({ r }: { r?: Refs }) {
  const { api, t, lang } = useApp(), s = useStore(), run = useJobRun(), news = useNews(), d = useQuery(async () => { const st = await api.jobStats(); return { st, l: st.jobs ? (await api.jobs({ focus: 'mine', egypt: '1', limit: 5 })).rows : [] }; }, [run.ver]).data; if (!d) return null;
  return <Sec title={t('jobsT')} extra={<a href="#/jobs">{t('all')}</a>}>{news.total > 0 && <a className="row listhint" href="#/alerts"><Icon i="bell" /><span className="grow"><b>{t('alertsT')}</b><small>{news.due.length > 0 && `${t('dueT')}: ${fmt(news.due.length, lang)}`}{news.due.length > 0 && news.total > news.due.length && ' · '}{news.total > news.due.length && `${t('newAll')}: ${fmt(news.total - news.due.length, lang)}`}</small></span></a>}
    {!d.st.jobs ? <div className="card">{updates.can && <p>{t('jobsNoneTip')}</p>}<RunJobs run={run} main /></div> : <><JobsCard st={d.st} run={run} to="#/jobs" /><FocusTiles st={d.st} />{d.l.length > 0 && <div className="rows gap">{d.l.map((j) => <JobLine key={j.id} j={j} r={r} />)}</div>}<p><a className="btn main wide" href="#/jobs?focus=mine&egypt=1">{t('openEg')} ({fmt(d.st.mine_egypt, lang)})</a></p></>}{s.apps.length > 0 && <p><a className="textbtn" href="#/applications"><Icon i="list" />{t('appsT')} ({fmt(s.apps.length, lang)})</a></p>}</Sec>;
}
/** The jobs block on country, region and city pages. */
export function JobsHere({ f }: { f: { country?: string; region?: string; city?: number } }) {
  const { api, t, lang } = useApp(), r = useRefs(), k = JSON.stringify(f), d = useQuery(async () => ({ k, p: await api.jobs({ ...f, limit: 4 }) }), [k]).data; if (!d || d.k !== k || !d.p.total) return null;
  return <Sec id="jobs" title={`${t('openJobs')} (${fmt(d.p.total, lang)})`} extra={!f.city && <a href={'#/jobs?' + new URLSearchParams(f as Record<string, string>)}>{t('all')}</a>}><div className="rows">{d.p.rows.map((j) => <JobLine key={j.id} j={j} r={r} />)}</div><p className="note">{t('jobsMapNote')}</p></Sec>;
}
