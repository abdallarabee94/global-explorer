/** The score of a job for the person: a small badge in lists, and the full reasons on the job page. */
import type { Match, MatchRow, Part } from '../../core/match.ts';
import { CLASSES, PART_NAMES, WHY, fmt, type Lang } from '../lib/i18n.ts';
import { langName, levelName, typeName, workName } from '../lib/jobs.ts';
import { useStore } from '../lib/store.ts';
import { useApp, useQuery, Icon, Sec } from './ctx.tsx';

const at = (lang: Lang) => (lang === 'ar' ? 0 : 1);
export function why(p: Pick<Part, 'k' | 'why' | 'n' | 'm' | 'list'>, lang: Lang): string {
  const say = (x: string) => (p.k === 'langs' ? langName(x, lang) : p.k === 'work' ? workName(x, lang) ?? x : p.k === 'type' ? typeName(x, lang) ?? x : p.k === 'years' ? levelName(x, lang) ?? x : x), l = (p.list ?? []).filter(Boolean).map(say).join(lang === 'ar' ? '، ' : ', ');
  if (p.why === 'freshDays' && !p.n) return lang === 'ar' ? 'اتنشر النهارده' : 'Posted today'; return (WHY[p.why]?.[at(lang)] ?? '').replace('{n}', fmt(p.n ?? 0, lang)).replace('{m}', fmt(p.m ?? 0, lang)).replace('{l}', l);
}
/** The strongest reasons in a few words, for tables and lines. */
export const topReasons = (m: Match, lang: Lang, n = 2) => m.parts.filter((p) => p.got !== null && ['title', 'skills', 'open', 'langs', 'years'].includes(p.k) && p.got / p.max >= 0.6).sort((a, b) => b.got! - a.got!).slice(0, n).map((p) => why(p, lang)).join(lang === 'ar' ? '، ' : '; ');
export function Score({ m }: { m: Match }) { const { lang, t } = useApp(); return <span className={'score ' + m.cls} title={`${t('scoreT')}: ${m.score}/100`}><b>{fmt(m.score, lang)}</b><small>{CLASSES[m.cls]![at(lang)]}</small></span>; }
export const stopText = (m: Match, lang: Lang) => { const p = m.stop ? m.parts.find((x) => x.why === m.stop) : null; return m.stop ? (p ? why(p, lang) : WHY[m.stop]?.[at(lang)] ?? '') : ''; };
export function ScoreCard({ id, onTailor, busy }: { id: number; onTailor: () => void; busy: boolean }) {
  const { api, t, lang } = useApp(), s = useStore(), m = useQuery(() => api.matchOne(id, s.me), [id, s.me]).data; if (!m) return null; const stop = stopText(m, lang);
  return <Sec id="score" title={t('scoreT')} extra={<a href="#/profile">{t('meT')}</a>}><div className="card scorecard"><div className="line"><Score m={m} /><span className="grow"><small>{t('fitT')}: <b>{fmt(m.fit, lang)}%</b> · {fmt(m.known, lang)}% {t('knownT')}</small>{stop && <small className="warn">{stop}</small>}</span></div>
    <details><summary>{t('whyT')}</summary><ul className="parts">{m.parts.map((p) => <li key={p.k} className={p.got === null ? 'off' : ''}><span>{PART_NAMES[p.k]![at(lang)]}</span><span className="track"><i style={{ width: `${p.got === null ? 0 : (p.got / p.max) * 100}%` }} /></span><b>{p.got === null ? t('notCounted') : `${fmt(p.got, lang, { maximumFractionDigits: 1 })}/${fmt(p.max, lang)}`}</b><small>{why(p, lang)}</small></li>)}</ul></details>
    {m.have.length > 0 && <p><b>{t('haveT')}</b><br /><span className="chips">{m.have.map((x) => <span className="chip" key={x} dir="ltr">{x}</span>)}</span></p>}{m.miss.length > 0 && s.me.skills.length > 0 && <p><b>{t('missT')}</b><br /><span className="chips">{m.miss.map((x) => <span className="chip dash" key={x} dir="ltr">{x}</span>)}</span></p>}{!s.me.skills.length && <p className="note">{t('nNoCv')} <a href="#/cvs">{t('addCv')}</a></p>}
    <div className="acts2"><button type="button" className="btn" disabled={busy} onClick={onTailor}><Icon i="file" />{t('cvTailor')}</button><a className="btn" href={`#/message/new?job=${id}`}><Icon i="mail" />{t('writeLetter')}</a></div></div></Sec>;
}
export type { MatchRow };
