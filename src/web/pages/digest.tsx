/** What is new in a day or a week, in one page, and the blocks on the home page that belong to the person. */
import { useState } from 'react';
import { date, fmt, type Key } from '../lib/i18n.ts';
import { link, parse, setQuery, useHash } from '../lib/router.ts';
import { copyText, printHtml } from '../lib/data.ts';
import { dueApps, fieldName, remind, rules } from '../lib/jobs.ts';
import { get, set, useStore } from '../lib/store.ts';
import { updates } from '../lib/update.ts';
import type { Refs } from '../lib/companies.ts';
import { Icon, Flag, Sec, Seg, useApp, useQuery } from '../ui/ctx.tsx';
import { PageHead } from '../ui/parts.tsx';
import { Bars, JobLine, favCompanies, useNews } from '../ui/job.tsx';
import { CompanyLine, useRefs } from '../ui/company.tsx';
import { NewsLine } from '../ui/news.tsx';
import { Busy, Fail } from './places.tsx';

const start = (days: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - days + 1); return d.toISOString(); };
export function DigestPage() {
  const { api, t, n, lang, toast } = useApp(), s = useStore(), r = useRefs(), q = parse(useHash()).query, days = q.get('days') === '7' ? 7 : 1, since = q.get('since') && !Number.isNaN(Date.parse(q.get('since')!)) ? q.get('since')! : start(days), ids = favCompanies(s), k = JSON.stringify([since, ids.length, s.me]);
  const { data: d, error } = useQuery(async () => { const watch = (await updates.status().catch(() => null))?.settings.jobs.watch ?? [], none = { rows: [], total: 0 }; const [fit, jobs, egypt, watched, news, found, changed, many] = await Promise.all([api.matches({ since, min: 60, limit: 6 }, s.me), api.jobs({ since, limit: 1 }), api.jobs({ since, egypt: '1', limit: 1 }), watch.length ? api.jobs({ since, watch: watch.join(','), limit: 6 }) : none, api.news({ since, kind: 'growth', limit: 6, sort: 'found' }), api.companies({ since, origin: 'found', limit: 6, sort: 'new' }), ids.length ? api.companies({ ids: ids.join(','), changed: since, limit: 10 }) : none, api.hiring({ since, limit: 60 })]); return { k, fit, jobs, egypt, watched, news, found, changed, many: many.filter((x) => x.jobs >= 10).slice(0, 8) }; }, [k]);
  if (error) return <Fail e={error} />; if (!d || !r || d.k !== k) return <Busy />;
  const mine = s.apps.filter((a) => a.log.some((x) => x.at >= since && x.to)), due = dueApps(s.apps), title = q.get('since') ? `${t('digestT')} · ${t('sinceT')} ${date(since, lang)}` : t(days === 7 ? 'digestW' : 'digestD'), quiet = !d.jobs.total && !d.news.total && !d.found.total && !d.changed.total && !due.length && !mine.length;
  const lines = (): string[] => [title, '', `${t('newJobs')}: ${fmt(d.jobs.total, lang)}`, `${t('egyptT')}: ${fmt(d.egypt.total, lang)}`, ...d.fit.rows.map((x) => `- ${x.title} · ${x.company_name ?? ''} (${fmt(x.m.score, lang)}/100) ${x.apply_url}`), '', `${t('growthT')}: ${fmt(d.news.total, lang)}`, ...d.news.rows.map((x) => `- ${x.title} ${x.source_url}`), '', `${t('newCo')}: ${fmt(d.found.total, lang)}`, ...d.found.rows.map((x) => `- ${n(x)}`), ...(due.length ? ['', t('dueT'), ...due.map((x) => `- ${x.app.title} · ${x.app.company} (${x.at.slice(0, 10)})`)] : [])];
  const box = (v: number, key: Key, to: string) => <a href={to}><b>{fmt(v, lang)}</b><span>{t(key)}</span></a>, at = (x: Record<string, string>) => new URLSearchParams({ ...x, since });
  return <><PageHead title={title} /><div className="bar wrap"><Seg label={t('digestT')} value={q.get('since') ? '' : String(days)} options={[['1', t('todayT')], ['7', t('weekT')]]} onChange={(v) => { setQuery({ days: v }); window.dispatchEvent(new HashChangeEvent('hashchange')); }} /><button type="button" className="textbtn" onClick={async () => { try { await copyText(lines().join('\n')); toast(t('copiedText')); } catch { toast(t('loadFail')); } }}><Icon i="copy" />{t('copyAll')}</button><button type="button" className="textbtn" onClick={() => { try { const e = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!); printHtml(title, `<h1>${e(title)}</h1>${lines().slice(2).map((x) => `<p dir="auto">${e(x)}</p>`).join('')}`); } catch { toast(t('loadFail')); } }}><Icon i="file" />PDF</button></div>
    <div className="stats">{box(d.jobs.total, 'newJobs', '#/jobs?' + at({ sort: 'found' }))}{box(d.egypt.total, 'egyptT', '#/jobs?' + at({ egypt: '1', sort: 'found' }))}{box(d.news.total, 'growthT', '#/news?' + at({ kind: 'growth', sort: 'found' }))}{box(d.found.total, 'newCo', '#/companies?' + at({ origin: 'found', sort: 'new' }))}</div>
    {quiet && <div className="empty"><p>{t('digestNone')}</p><a className="btn" href="#/updates">{t('updates')}</a></div>}
    {due.length > 0 && <Sec title={t('dueT')}><div className="rows">{due.map((x) => <a className="row" key={x.app.id + x.kind} href={link('application', x.app.id)}><Icon i={x.kind === 'interview' ? 'mic' : 'mail'} /><span className="grow"><b dir="auto">{x.app.title}</b><small>{t(x.kind === 'interview' ? 'dueInterview' : 'dueFollow')} · <bdi>{x.app.company}</bdi></small></span><span className="num">{date(x.at.slice(0, 10), lang)}</span></a>)}</div></Sec>}
    {d.fit.rows.length > 0 && <Sec title={`${t('fitJobs')} (${fmt(d.fit.total, lang)})`} extra={<a href={'#/jobs?' + at({ sort: 'match', min: '60' })}>{t('all')}</a>}><div className="rows">{d.fit.rows.map((j) => <JobLine key={j.id} j={j} r={r} m={j.m} />)}</div></Sec>}
    {d.watched.rows.length > 0 && <Sec title={`${t('watchNew')}: ${t('watchT')} (${fmt(d.watched.total, lang)})`} extra={<a href={'#/jobs?' + at({ watch: '1', sort: 'found' })}>{t('all')}</a>}><div className="rows">{d.watched.rows.map((j) => <JobLine key={j.id} j={j} r={r} />)}</div></Sec>}
    {d.changed.rows.length > 0 && <Sec title={`${t('chgCo')} (${fmt(d.changed.total, lang)})`}><div className="rows">{d.changed.rows.map((c) => <CompanyLine key={c.id} c={c} r={r} />)}</div></Sec>}
    {d.many.length > 0 && <Sec title={t('manyCo')}><Bars rows={d.many.map((x) => ({ key: x.key, label: x.name, n: x.jobs, href: '#/jobs?' + at(x.company_id ? { company: String(x.company_id) } : { board: String(x.source) }) }))} /></Sec>}
    {d.news.rows.length > 0 && <Sec title={t('growthT')} extra={<a href={'#/news?' + at({ kind: 'growth', sort: 'found' })}>{t('all')}</a>}><div className="rows">{d.news.rows.map((x) => <NewsLine key={x.id} x={x} r={r} />)}</div></Sec>}
    {d.found.rows.length > 0 && <Sec title={t('newCo')} extra={<a href={'#/companies?' + at({ origin: 'found', sort: 'new' })}>{t('all')}</a>}><div className="rows">{d.found.rows.map((c) => <CompanyLine key={c.id} c={c} r={r} />)}</div></Sec>}
    {mine.length > 0 && <Sec title={t('appsMoved')}><div className="rows">{mine.slice(0, 20).map((a) => <a className="row" key={a.id} href={link('application', a.id)}><Icon i="bag" /><span className="grow"><b dir="auto">{a.title}</b><small><bdi>{a.company}</bdi></small></span></a>)}</div></Sec>}
    <DigestSwitch /></>;
}
/** When to be told that the summary is ready. The phone does the telling; e-mail would need a mail account of the person's own. */
export function DigestSwitch() {
  const { t, lang } = useApp(), s = useStore(), d = s.digest, can = typeof (window as any).GEAndroid?.reminders === 'function', put = (x: Partial<typeof d>) => { void set((o) => ({ digest: { ...o.digest, ...x } })); if (x.every !== 'off') (window as any).GEAndroid?.askNotify?.(); remind(get().apps); };
  return <Sec title={t('digestT')} extra={<a href="#/digest">{t('open')}</a>}>{can ? <div className="form"><div className="line"><span>{t('digestTell')}</span><Seg label={t('digestTell')} value={d.every} options={[['off', t('offT')], ['day', t('everyDay')], ['week', t('everyWeek')]]} onChange={(v) => put({ every: v })} /></div>{d.every !== 'off' && <label className="line"><span>{t('atHour')}</span><select value={d.hour} onChange={(e) => put({ hour: +e.target.value })}>{Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { hour: 'numeric' }).format(new Date(2026, 0, 1, i))}</option>)}</select></label>}</div> : <p className="muted">{t('digestWeb')}</p>}<p className="note">{t('digestMail')}</p></Sec>;
}
/** Alerts that need more than a saved search. */
export function ReadyAlerts() {
  const { t, lang, toast } = useApp(), s = useStore(), [min, setMin] = useState('70'), [least, setLeast] = useState('10'), have = (k: string) => s.rules.some((x) => x.f[k]), add = (name: string, f: Record<string, string>) => { void rules.add(name, f); (window as any).GEAndroid?.askNotify?.(); toast(t('alertMade')); };
  return <Sec title={t('readyAlerts')}><div className="rows"><div className="row"><span className="grow"><b>{t('fitJobs')}</b><small>{t('fitNote')}</small></span><select aria-label={t('minScore')} value={min} onChange={(e) => setMin(e.target.value)}>{[50, 60, 70, 80].map((x) => <option key={x} value={x}>{fmt(x, lang)}+</option>)}</select><button type="button" className="btn small" disabled={have('fit')} aria-label={`${t('addT')}: ${t('fitJobs')}`} onClick={() => add(`${t('fitJobs')} (${min}+)`, { fit: '1', min })}>{t(have('fit') ? 'onT' : 'addT')}</button></div>
    <div className="row"><span className="grow"><b>{t('chgCo')}</b><small>{t('chgNote')}</small></span><button type="button" className="btn small" disabled={have('chg')} aria-label={`${t('addT')}: ${t('chgCo')}`} onClick={() => add(t('chgCo'), { chg: '1' })}>{t(have('chg') ? 'onT' : 'addT')}</button></div>
    <div className="row"><span className="grow"><b>{t('manyCo')}</b><small>{t('manyNote')}</small></span><select aria-label={t('leastN')} value={least} onChange={(e) => setLeast(e.target.value)}>{[5, 10, 25, 50].map((x) => <option key={x} value={x}>{fmt(x, lang)}+</option>)}</select><button type="button" className="btn small" disabled={have('many')} aria-label={`${t('addT')}: ${t('manyCo')}`} onClick={() => add(`${t('manyCo')} (${least}+)`, { many: '1', least })}>{t(have('many') ? 'onT' : 'addT')}</button></div></div><p className="note">{t('otherAlerts')}</p></Sec>;
}

// ---------- blocks on the home page ----------
/** The person's own things: what waits for them, what they saved, what they applied to. */
export function HomeBoard() {
  const { t, lang } = useApp(), s = useStore(), news = useNews(), box = (v: number, k: Key, to: string) => <a href={to}><b>{fmt(v, lang)}</b><span>{t(k)}</span></a>, open = s.apps.filter((a) => !['accepted', 'rejected'].includes(a.status)).length;
  return <Sec title={t('boardT')} extra={<a href="#/digest">{t('digestT')}</a>}><div className="stats">{box(favCompanies(s).length, 'savedCo', '#/favourites')}{box(s.jobs.length, 'savedJobs', '#/saved-jobs')}{box(open, 'openApps', '#/applications')}{box(news.total, 'newAll', '#/alerts')}</div></Sec>;
}
/** Who is hiring now: countries, employers and kinds of work, counted from the adverts read so far. */
export function HomeHiring({ r }: { r?: Refs }) {
  const { api, t, n, lang } = useApp(), d = useQuery(async () => { const [m, h, f] = await Promise.all([api.jobMap({}), api.hiring({ limit: 5 }), api.jobFields(start(7))]); return { m: m.slice(0, 5), h: h.slice(0, 5), f: f.slice(0, 5) }; }, []).data; if (!d || !r || !d.m.length) return null;
  return <Sec title={t('hiringT')} extra={<a href="#/hiring">{t('all')}</a>}><p className="muted">{t('hireCountries')}</p><div className="chips">{d.m.map((x) => r.countries.get(x.country_id) && <a className="chip" key={x.country_id} href={'#/jobs?country=' + x.country_id}><Flag id={x.country_id} />{n(r.countries.get(x.country_id)!)} <small>{fmt(x.jobs, lang)}</small></a>)}</div><p className="muted gap">{t('topEmployers')}</p><Bars rows={d.h.map((x) => ({ key: x.key, label: x.name, n: x.jobs, href: '#/jobs?' + new URLSearchParams(x.company_id ? { company: String(x.company_id) } : { board: String(x.source) }) }))} />{d.f.length > 0 && <><p className="muted gap">{t('fieldsWeek')}</p><Bars rows={d.f.map((x) => ({ key: x.key, label: fieldName(x.key, lang), n: x.n, href: '#/jobs?field=' + x.key }))} /></>}<p className="note">{t('hiringNote')}</p></Sec>;
}
export function HomeNewest({ r }: { r?: Refs }) {
  const { api, t } = useApp(), d = useQuery(async () => (await Promise.all(['found', 'user'].map((origin) => api.companies({ origin, sort: 'new', limit: 5 })))).flatMap((x) => x.rows).slice(0, 6), []).data; if (!d?.length) return null;
  return <Sec title={t('newestCo')} extra={<a href="#/companies?origin=found&sort=new">{t('all')}</a>}><div className="rows two">{d.map((c) => <CompanyLine key={c.id} c={c} r={r} />)}</div></Sec>;
}
