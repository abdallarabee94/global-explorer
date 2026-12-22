/** Pieces the news screens share: one line of news, the button that reads the news, and the blocks on other pages. */
import { useEffect, useRef, useState } from 'react';
import type { CollectStatus, NewsFilter, NewsRow } from '../../core/types.ts';
import { GROWTH, NEWS_KINDS } from '../../core/news.ts';
import { cash, date, fmt, type Lang } from '../lib/i18n.ts';
import { link } from '../lib/router.ts';
import { word } from '../lib/jobs.ts';
import { updates } from '../lib/update.ts';
import type { Refs } from '../lib/companies.ts';
import { Logo } from './company.tsx';
import { Icon, Sec, useApp, useQuery } from './ctx.tsx';

export const kindName = (k: string, lang: Lang) => word(NEWS_KINDS, k, lang) ?? k;
export const newsLink = (f: Record<string, string>) => '#/news?' + new URLSearchParams(f);
export function NewsLine({ x, r, co = true }: { x: NewsRow; r?: Refs; co?: boolean }) {
  const { t, n, lang } = useApp(), c = x.country_id ? r?.countries.get(x.country_id) : null, o = x.outlet_country ? r?.countries.get(x.outlet_country) : null, where = [x.city_en && n({ name_en: x.city_en, name_ar: x.city_ar }), c && n(c)].filter(Boolean).join('، ');
  return <article className="newsrow"><header><i className={'tag' + (GROWTH.includes(x.category) ? ' good' : '')}>{kindName(x.category, lang)}</i><span className="muted">{date(x.published_on, lang)}</span>{!!x.official && <span className="muted">{t('officialT')}</span>}</header>
    <a className="title" href={x.source_url} target="_blank" rel="noopener"><b dir="auto">{x.title}</b></a>
    {(where || x.amount != null || x.jobs != null) && <p className="pills">{where && <i>{where}</i>}{x.amount != null && <i className="pay" title={t('amountIn')}><bdi>{cash(x.amount, x.currency ?? '', lang)}</bdi></i>}{x.jobs != null && <i className="good">{t('jobsIn')}: {fmt(x.jobs, lang)}</i>}</p>}
    <footer>{co && (x.company_id ? <a className="co" href={link('company', x.company_id)}><Logo c={{ id: x.company_id, name_en: x.name_en, name_ar: x.name_ar, logo_url: x.logo_url }} />{n({ name_en: x.name_en, name_ar: x.name_ar })}</a> : <span className="na">{t('noCompanyT')}</span>)}<span className="muted"><bdi>{x.site}</bdi>{!x.official && o && ` · ${t('paperFrom')} ${n(o)}`}</span>{x.careers && <a href={x.careers} target="_blank" rel="noopener">{t('careers')}</a>}</footer></article>;
}
/** The state of the news reading, asked again every few seconds while a screen shows it. */
export function useNewsRun() {
  const { t, toast } = useApp(), [s, setS] = useState<CollectStatus | null>(null), [ver, bump] = useState(0), was = useRef(''), alive = useRef(true);
  const read = async () => { try { const x = await updates.status(); if (!alive.current) return; setS(x); const k = x.tasks.filter((y) => y.kind.startsWith('news_')).map((y) => y.added).join() + x.running; if (was.current && was.current !== k) bump((v) => v + 1); was.current = k; } catch (e) { console.error(e); } };
  useEffect(() => { alive.current = true; void read(); const i = setInterval(read, 4000); return () => { alive.current = false; clearInterval(i); }; }, []);
  return { s, ver, read, busy: !!s?.running && !s.paused && !!s.now?.startsWith('news_'), start: async (what: 'news' | 'watch' = 'news') => { try { await updates.act('start', what); await read(); } catch (e) { const m = String(e); toast(t(m.includes('forbidden') ? 'forbidden' : m.includes('web') ? 'newsWeb' : 'loadFail')); } } };
}
export function RunNews({ run, main }: { run: ReturnType<typeof useNewsRun>; main?: boolean }) {
  const { t, lang } = useApp(), [go, setGo] = useState(false); if (!updates.can) return <p className="note">{t('newsWeb')}</p>; const n = run.s?.tasks.filter((x) => x.kind.startsWith('news_w')).reduce((a, x) => a + x.added, 0) ?? 0;
  return run.busy ? <span className="muted running" role="status"><i className="dotrun" />{t('newsBusy')}{n > 0 && ` (${fmt(n, lang)})`}</span> : <button type="button" className={'btn' + (main ? ' main' : ' small')} disabled={go} onClick={async () => { setGo(true); await run.start(); setGo(false); }}><Icon i="news" />{t(main ? 'newsGet' : 'newsUpdate')}</button>;
}
/** News on the page of a company, a country or the home page. Nothing is shown where there is none. */
export function NewsHere({ f, r, title, limit = 4 }: { f: NewsFilter; r?: Refs; title: string; limit?: number }) {
  const { api, t, lang } = useApp(), k = JSON.stringify(f), d = useQuery(async () => ({ k, p: await api.news({ ...f, limit }) }), [k]).data; if (!d || d.k !== k || !d.p.total) return null;
  return <Sec id="news" title={`${title} (${fmt(d.p.total, lang)})`} extra={d.p.total > limit && <a href={newsLink(Object.fromEntries(Object.entries(f).map(([a, b]) => [a, String(b)])))}>{t('all')}</a>}><div className="rows">{d.p.rows.map((x) => <NewsLine key={x.id} x={x} r={r} co={!f.company} />)}</div><p className="note">{t('newsNote')}</p></Sec>;
}
export function HomeNews({ r }: { r?: Refs }) {
  const { api, t } = useApp(), run = useNewsRun(), d = useQuery(async () => { const s = await api.newsStats(); return { s, l: s.total ? (await api.news({ kind: 'growth', limit: 3 })).rows : [] }; }, [run.ver]).data; if (!d) return null;
  return <Sec title={t('growthT')} extra={<a href="#/news">{t('newsT')}</a>}>{!d.s.total ? <div className="card">{updates.can && <p>{t('newsNone')}</p>}<RunNews run={run} main /></div> : <div className="rows">{d.l.map((x) => <NewsLine key={x.id} x={x} r={r} />)}</div>}</Sec>;
}
