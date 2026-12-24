/** What the job screens share: filters from the address, words for each value, files, and the person's own applications. */
import type { Api } from '../../core/api.ts';
import { EMPLOYMENT, JOB_FIELDS, LEVELS, QUALS, WORKPLACES, type Named3 } from '../../core/jobtext.ts';
import type { JobFilter, JobRow, NewsFilter } from '../../core/types.ts';
import type { MatchFilter, MatchRow, Profile } from '../../core/match.ts';
import { FOCUS } from '../../core/focus.ts';
import { fmt, type Lang } from './i18n.ts';
import { get, set, type State } from './store.ts';
import { csv, printHtml, saveFile } from './data.ts';
import { writeXlsx, type Cell } from './xlsx.ts';

export const word = (l: Named3[], k: string | null | undefined, lang: Lang) => { const x = l.find((y) => y[0] === k); return x ? x[lang === 'ar' ? 1 : 2] : null; };
export const fieldName = (k: string | null, lang: Lang) => word(JOB_FIELDS, k, lang) ?? '', levelName = (k: string | null, lang: Lang) => word(LEVELS, k, lang), workName = (k: string | null, lang: Lang) => word(WORKPLACES, k, lang), typeName = (k: string | null, lang: Lang) => word(EMPLOYMENT, k, lang), qualName = (k: string, lang: Lang) => word(QUALS, k, lang) ?? k;
export const focusName = (k: string | null | undefined, lang: Lang) => word(FOCUS, k, lang) ?? '';
/** A link that already narrows the list to something else shows every job of it; the plain list opens on the person's own fields. */
export const scopeOf = (f: Record<string, string>) => f.focus ?? (Object.keys(f).some((k) => !['sort', 'min', 'since', 'days'].includes(k)) ? 'all' : 'mine');
const PER: Record<string, [string, string]> = { hour: ['في الساعة', 'an hour'], day: ['في اليوم', 'a day'], week: ['في الأسبوع', 'a week'], month: ['في الشهر', 'a month'], year: ['في السنة', 'a year'] };
export const LANG_NAMES = ['ar', 'en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'tr', 'ru', 'zh', 'ja', 'ko', 'hi', 'ur', 'pl', 'he', 'el', 'sv', 'da', 'no', 'fi'];
export const langName = (c: string, lang: Lang) => { try { return new Intl.DisplayNames([lang === 'ar' ? 'ar' : 'en'], { type: 'language' }).of(c) ?? c; } catch { return c; } };
/** Pay exactly as advertised. */
export function payText(j: Pick<JobRow, 'salary_min' | 'salary_max' | 'salary_currency' | 'salary_period'>, lang: Lang): string | null { const a = j.salary_min, b = j.salary_max; if ((a == null && b == null) || !j.salary_currency) return null; const f = (n: number) => fmt(n, lang, { maximumFractionDigits: n < 200 ? 2 : 0 }), v = a != null && b != null && a !== b ? `${f(a)} - ${f(b)}` : f((a ?? b)!); return `${v} ${j.salary_currency} ${PER[j.salary_period ?? '']?.[lang === 'ar' ? 0 : 1] ?? ''}`.trim(); }

export const JOB_FILTERS = ['q', 'country', 'region', 'continent', 'group', 'industry', 'focus', 'field', 'company', 'board', 'work', 'type', 'level', 'years', 'paid', 'cur', 'pay', 'egypt', 'intl', 'visa', 'move', 'lang', 'days', 'watch'] as const;
export function toJobFilter(f: Record<string, string>, watch: number[]): JobFilter { const o: Record<string, unknown> = {}; for (const k of [...JOB_FILTERS, 'sort', 'since']) if (f[k]) o[k] = ['company', 'board', 'years', 'pay', 'days'].includes(k) ? Number(f[k]) : f[k]; if (f.watch) o.watch = watch.join(','); return o as JobFilter; }
export const NEWS_FILTERS = ['q', 'kind', 'country', 'group', 'continent', 'company', 'industry', 'watch', 'known', 'official', 'days'] as const;
export function toNewsFilter(f: Record<string, string>, watch: number[]): NewsFilter { const o: Record<string, unknown> = {}; for (const k of [...NEWS_FILTERS, 'since', 'sort']) if (f[k]) o[k] = k === 'company' || k === 'days' ? Number(f[k]) : f[k]; if (f.watch) o.watch = watch.join(',') || '0'; return o as NewsFilter; }
export async function allJobs(api: Api, f: JobFilter, max: number): Promise<JobRow[]> { const out: JobRow[] = []; for (let p = 1; out.length < max; p++) { const x = await api.jobs({ ...f, page: p, limit: Math.min(1000, max) }); out.push(...x.rows); if (!x.rows.length || out.length >= x.total) break; } return out.slice(0, max); }
export async function everyMatch(api: Api, f: MatchFilter, me: Profile, max: number): Promise<MatchRow[]> { const out: MatchRow[] = []; for (let p = 1; out.length < max; p++) { const x = await api.matches({ ...f, page: p, limit: Math.min(1000, max) }, me); out.push(...x.rows); if (!x.rows.length || out.length >= x.total) break; } return out.slice(0, max); }

type Tr = (k: any) => string;
export function jobTable(rows: JobRow[], lang: Lang, t: Tr, country: (id: string | null) => string): { head: string[]; body: Cell[][] } {
  const na = t('na'), yes = (v: number | null) => (v == null ? na : t(v === 1 ? 'yesT' : v === 2 ? 'areaT' : 'noT'));
  return { head: [t('jobTitle'), t('company'), t('country'), t('placeT'), t('fieldT'), t('workT'), t('typeT'), t('levelT'), t('yearsT'), t('payT'), t('egyptT'), t('visaT'), t('moveT'), t('postedT'), t('expiresT'), t('checkedT'), t('source'), t('applyLink')], body: rows.map((j) => [j.title, (lang === 'ar' && j.company_ar) || j.company_name || na, country(j.country_id) || na, j.location_text || na, fieldName(j.field, lang), workName(j.workplace, lang) ?? na, typeName(j.employment, lang) ?? na, levelName(j.level, lang) ?? na, j.years_min ?? na, payText(j, lang) ?? na, yes(j.egypt_ok), yes(j.visa), yes(j.relocation), j.posted_on ?? na, j.expires_on ?? na, j.verified_at.slice(0, 10), j.system, j.apply_url]) };
}
export type JobFmt = 'xlsx' | 'csv' | 'txt' | 'pdf';
const html = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export async function saveTable(name: string, title: string, x: { head: string[]; body: Cell[][] }, f: JobFmt, lang: Lang) {
  if (f === 'xlsx') await saveFile(name + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', writeXlsx(title.slice(0, 28).replace(/[\\/?*[\]:]/g, ' '), x.head, x.body, lang === 'ar'));
  else if (f === 'csv') await saveFile(name + '.csv', 'text/csv;charset=utf-8', csv(x.head, x.body as (string | number | null)[][]));
  else if (f === 'txt') await saveFile(name + '.txt', 'text/plain;charset=utf-8', '\ufeff' + x.body.map((r) => x.head.map((h, i) => `${h}: ${r[i] ?? ''}`).join('\r\n')).join('\r\n\r\n'));
  else printHtml(title, `<h1>${html(title)}</h1><table><thead><tr>${x.head.map((h) => `<th>${html(h)}</th>`).join('')}</tr></thead><tbody>${x.body.map((r) => `<tr>${r.map((v) => `<td dir="auto">${html(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
}
/** The same search on sites whose terms keep automated readers out. The app only opens the page; it reads nothing there. */
export function elsewhere(q: string, cc: string | null, country: string): [string, string][] { const w = encodeURIComponent(q), at = encodeURIComponent(country); const out: [string, string][] = [['LinkedIn', `https://www.linkedin.com/jobs/search/?keywords=${w}${country ? `&location=${at}` : ''}`], ['Indeed', `https://${cc && cc !== 'US' ? (cc === 'GB' ? 'uk' : cc.toLowerCase()) : 'www'}.indeed.com/jobs?q=${w}`]]; if (!cc || cc === 'EG') out.push(['Bayt', 'https://www.bayt.com/en/egypt/jobs/'], ['Wuzzuf', `https://wuzzuf.net/search/jobs/?q=${w}`]); return out; }

// ---------- the person's own applications ----------
export const STATUSES: Named3[] = [['new', 'لم أقدم بعد', 'Not applied yet'], ['preparing', 'جاري تجهيز الطلب', 'Preparing'], ['applied', 'تم التقديم', 'Applied'], ['review', 'تحت المراجعة', 'Under review'], ['contacted', 'تم التواصل', 'Contacted'], ['test', 'اختبار توظيف', 'Assessment'], ['interview1', 'مقابلة أولى', 'First interview'], ['interview2', 'مقابلة ثانية', 'Second interview'], ['final', 'مقابلة نهائية', 'Final interview'], ['offer', 'تم إرسال عرض وظيفي', 'Offer received'], ['accepted', 'تم القبول', 'Accepted'], ['rejected', 'تم الرفض', 'Rejected'], ['waiting', 'في انتظار الرد', 'Waiting for a reply'], ['followup', 'يحتاج إلى متابعة', 'Needs follow-up']];
export const CLOSED = ['accepted', 'rejected'];
export interface Application { id: string; status: string; title: string; company: string; company_id: number | null; job_id: number | null; country: string; city: string; applied_on: string; url: string; cv: string; cv_id: string; letter: string; email: string; expected: string; offered: string; interview_at: string; follow_at: string; notes: string; log: { at: string; from: string | null; to: string | null; note: string }[]; created: string; updated: string }
export interface SavedJob { id: number; title: string; company: string; company_id: number | null; country: string; place: string; url: string; at: string }
export interface Rule { id: string; name: string; f: Record<string, string>; on: boolean; seen: string }
export const TEXTS = ['title', 'company', 'country', 'city', 'applied_on', 'url', 'cv', 'letter', 'email', 'expected', 'offered', 'interview_at', 'follow_at', 'notes'] as const;
const uid = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), now = () => new Date().toISOString(), today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const blank = (): Application => ({ id: '', status: 'new', title: '', company: '', company_id: null, job_id: null, country: '', city: '', applied_on: '', url: '', cv: '', cv_id: '', letter: '', email: '', expected: '', offered: '', interview_at: '', follow_at: '', notes: '', log: [], created: '', updated: '' });
const edit = (f: (a: Application[]) => Application[]) => { void set((s) => { const apps = f(s.apps); remind(apps); return { apps }; }); };
export const apps = {
  add(p: Partial<Application>): string { const id = uid('a'), at = now(); edit((l) => [{ ...blank(), ...p, id, created: at, updated: at, log: [{ at, from: null, to: p.status ?? 'new', note: '' }] }, ...l]); return id; },
  save(id: string, p: Partial<Application>) { edit((l) => l.map((a) => { if (a.id !== id) return a; const at = now(), n = { ...a, ...p, updated: at }; if (p.status && p.status !== a.status) { n.log = [...a.log, { at, from: a.status, to: p.status, note: '' }]; if (p.status === 'applied' && !n.applied_on) n.applied_on = today(); } else { const ch = [...TEXTS, 'cv_id' as const].filter((k) => p[k] !== undefined && p[k] !== a[k]); if (ch.length) n.log = [...a.log, { at, from: null, to: null, note: ch.join(',') }]; } n.log = n.log.slice(-200); return n; })); },
  drop: (id: string) => edit((l) => l.filter((a) => a.id !== id)),
};
export const saved = { has: (s: State, id: number) => s.jobs.some((x) => x.id === id), toggle: (j: SavedJob) => set((s) => ({ jobs: s.jobs.some((x) => x.id === j.id) ? s.jobs.filter((x) => x.id !== j.id) : [j, ...s.jobs].slice(0, 3000) })) };
export const rules = { add: (name: string, f: Record<string, string>) => set((s) => ({ rules: [{ id: uid('r'), name: name.slice(0, 80), f, on: true, seen: now() }, ...s.rules].slice(0, 60) })), edit: (id: string, p: Partial<Rule>) => set((s) => ({ rules: s.rules.map((r) => (r.id === id ? { ...r, ...p } : r)) })), drop: (id: string) => set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })) };

/** Dates that need the person: a follow-up that is due, or an interview in the next two days. */
export function dueApps(l: Application[]): { app: Application; kind: 'follow' | 'interview'; at: string }[] { const d = today(), soon = Date.now() + 48 * 3600e3, out: { app: Application; kind: 'follow' | 'interview'; at: string }[] = []; for (const a of l) { if (CLOSED.includes(a.status)) continue; if (a.follow_at && a.follow_at <= d) out.push({ app: a, kind: 'follow', at: a.follow_at }); const i = a.interview_at ? new Date(a.interview_at).getTime() : NaN; if (i > Date.now() - 3600e3 && i <= soon) out.push({ app: a, kind: 'interview', at: a.interview_at }); } return out.sort((x, y) => x.at.localeCompare(y.at)); }
/** The next times to say that the summary is ready. Android keeps them; opening the app sets the ones after. */
function digestDates(d: State['digest'], ar: boolean) { if (d.every === 'off') return []; const out: { id: number; at: number; title: string; body: string }[] = [], day = new Date(); day.setHours(d.hour, 0, 0, 0); for (let i = 0; out.length < (d.every === 'day' ? 30 : 12) && i < 100; i++, day.setDate(day.getDate() + 1)) if (day.getTime() > Date.now() && (d.every === 'day' || day.getDay() === 6)) out.push({ id: 900000 + i, at: day.getTime(), title: ar ? (d.every === 'day' ? 'ملخص اليوم' : 'ملخص الأسبوع') : d.every === 'day' ? 'Daily summary' : 'Weekly summary', body: ar ? 'افتح التطبيق وشوف الوظايف والأخبار الجديدة' : 'Open the app to see new jobs and news' }); return out; }
/** Hands the dates to Android, which reminds even when the app is closed: an hour before an interview, and at 10 in the morning of a follow-up day. */
export function remind(l: Application[]) { const b = (window as any).GEAndroid; if (typeof b?.reminders !== 'function') return; const ar = document.documentElement.lang !== 'en', out: { id: number; at: number; title: string; body: string }[] = []; for (const [i, a] of l.entries()) { if (CLOSED.includes(a.status)) continue; const what = [a.title, a.company].filter(Boolean).join(' · '), v = a.interview_at ? new Date(a.interview_at).getTime() - 3600e3 : NaN, f = a.follow_at ? new Date(a.follow_at + 'T10:00').getTime() : NaN; if (v > Date.now()) out.push({ id: i * 2 + 1, at: v, title: ar ? 'مقابلة بعد ساعة' : 'Interview in an hour', body: what }); if (f > Date.now()) out.push({ id: i * 2 + 2, at: f, title: ar ? 'موعد متابعة طلب وظيفة' : 'Time to follow up', body: what }); } out.push(...digestDates(get().digest, ar)); b.reminders(JSON.stringify(out.sort((x, y) => x.at - y.at).slice(0, 200))); }
export const dayOf = today;
