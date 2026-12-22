/** The person's CVs. Files and text stay in this browser or app; nothing here is sent anywhere. */
import { useSyncExternalStore } from 'react';
import { emptyCv, parseCv, type CvData } from '../../core/cv.ts';
import type { Profile } from '../../core/match.ts';
import type { JobFull } from '../../core/types.ts';
import { degreesOf } from '../../core/jobtext.ts';
import { norm } from '../../core/norm.ts';
import { readCv } from './cvfile.ts';
import { dropKv, follow, get, own, readAll, set, writeKv, type State } from './store.ts';
import type { Application } from './jobs.ts';

export interface Cv { id: string; name: string; kind: 'pdf' | 'docx' | 'txt' | 'made'; file: Uint8Array | null; fileName: string; text: string; data: CvData; created: string; updated: string; parent: string | null; job: { id: number; title: string; company: string } | null }
let list: Cv[] = []; const subs = new Set<() => void>(), put = (l: Cv[]) => { list = l; subs.forEach((f) => f()); }, uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), now = () => new Date().toISOString(), str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const arr = <T,>(v: unknown, f: (x: any) => T, max: number): T[] => (Array.isArray(v) ? v.filter((x) => x != null).slice(0, max).map(f) : []);
/** Keeps only fields of the right shape, for a backup from another device. */
export function cleanCv(x: any): CvData { const y = x && typeof x === 'object' ? x : {}, s = (n: number) => (v: any) => str(v, n); return { ...emptyCv(), name: str(y.name, 120), headline: str(y.headline, 200), email: str(y.email, 120), phone: str(y.phone, 40), links: arr(y.links, s(300), 10).filter(Boolean), place: str(y.place, 120), summary: str(y.summary, 4000), jobs: arr(y.jobs, (j) => ({ title: str(j.title, 150), company: str(j.company, 150), place: str(j.place, 100), from: str(j.from, 10), to: str(j.to, 10), lines: arr(j.lines, s(800), 60).filter(Boolean) }), 60), education: arr(y.education, (e) => ({ title: str(e.title, 200), school: str(e.school, 200), year: str(e.year, 10) }), 20), certs: arr(y.certs, s(200), 60).filter(Boolean), skills: arr(y.skills, s(60), 120).filter(Boolean), langs: arr(y.langs, (l) => ({ code: str(l.code, 3), level: str(l.level, 10) }), 20).filter((l) => l.code), years: typeof y.years === 'number' && y.years >= 0 && y.years < 70 ? y.years : null }; }
const shape = (x: any): Cv | null => (x && typeof x.id === 'string' && x.id && typeof x.name === 'string' ? { id: x.id.slice(0, 40), name: str(x.name, 120) || 'CV', kind: ['pdf', 'docx', 'txt', 'made'].includes(x.kind) ? x.kind : 'made', file: x.file instanceof Uint8Array ? x.file : null, fileName: str(x.fileName, 200), text: str(x.text, 200_000), data: cleanCv(x.data), created: str(x.created, 30) || now(), updated: str(x.updated, 30) || now(), parent: typeof x.parent === 'string' ? x.parent : null, job: x.job && Number.isSafeInteger(x.job.id) ? { id: x.job.id, title: str(x.job.title, 250), company: str(x.job.company, 200) } : null } : null);
export async function loadCvs() { try { put((await readAll(own('cv:'))).map(shape).filter((x): x is Cv => !!x).sort((a, b) => b.created.localeCompare(a.created))); } catch (e) { console.error('saved CVs could not be read', e); } }
export const useCvs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => list);
const keep = async (c: Cv) => { await writeKv(own('cv:' + c.id), c); follow.cv?.(c.id, false); put(list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [c, ...list]); };
export const cvs = {
  get: (id: string | null | undefined) => list.find((c) => c.id === id) ?? null, all: () => list,
  async read(name: string, bytes: Uint8Array): Promise<Cv> { const { kind, text } = await readCv(name, bytes), at = now(), c: Cv = { id: uid(), name: name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 120) || 'CV', kind, file: bytes, fileName: name.slice(0, 200), text, data: parseCv(text), created: at, updated: at, parent: null, job: null }; await keep(c); return c; },
  async make(name: string, data: CvData, from: Partial<Cv> = {}): Promise<Cv> { const at = now(), c: Cv = { id: uid(), name: name.slice(0, 120), kind: 'made', file: null, fileName: '', text: '', data, created: at, updated: at, parent: null, job: null, ...from }; await keep(c); return c; },
  async save(id: string, p: Partial<Pick<Cv, 'name' | 'data' | 'job'>>) { const c = cvs.get(id); if (c) await keep({ ...c, ...p, updated: now() }); },
  async drop(id: string) { await dropKv([own('cv:' + id)]); follow.cv?.(id, true); put(list.filter((c) => c.id !== id)); if (get().cv === id) void set({ cv: null }); void set((s: State) => (s.apps.some((a) => a.cv_id === id) ? { apps: s.apps.map((a) => (a.cv_id === id ? { ...a, cv_id: '' } : a)) } : {})); },
  /** For the backup file and back. */
  out: () => list.map(pack), pack, unpack: (x: any): Cv | null => shape({ ...x, file: typeof x?.file === 'string' ? unb64(x.file) : null }),
  async load(l: unknown) { if (!Array.isArray(l)) return; await dropKv(list.map((c) => own('cv:' + c.id))); for (const c of list) follow.cv?.(c.id, true); put([]); for (const x of l.slice(0, 200)) { const c = cvs.unpack(x); if (c) await keep(c); } },
};
function pack(c: Cv) { return { ...c, file: c.file ? b64(c.file) : null }; }
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }, unb64 = (s: string) => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return null; } };

const RANK = ['highschool', 'diploma', 'bachelor', 'master', 'phd'];
/** The job profile with what this CV says. What the CV does not say stays as it was. */
export function fromCv(me: Profile, d: CvData): Profile { const q = degreesOf(d.education.map((e) => e.title).join('\n')).sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0]; return { ...me, skills: d.skills.length ? d.skills : me.skills, years: d.years != null ? Math.floor(d.years) : me.years, langs: d.langs.length ? d.langs.map((l) => l.code) : me.langs, degree: q ?? me.degree }; }
/** Uses of one CV: which applications carried it, and how many got an answer. */
const HEARD = ['contacted', 'test', 'interview1', 'interview2', 'final', 'offer', 'accepted', 'rejected'];
export function usage(apps: Application[], id: string): { apps: Application[]; sent: number; answered: number; companies: string[] } { const l = apps.filter((a) => a.cv_id === id), sent = l.filter((a) => a.applied_on || !['new', 'preparing'].includes(a.status)), been = (a: Application) => HEARD.includes(a.status) || a.log.some((x) => x.to && HEARD.includes(x.to)); return { apps: l, sent: sent.length, answered: sent.filter(been).length, companies: [...new Set(l.map((a) => a.company).filter(Boolean))] }; }

type Ad = Pick<JobFull, 'title' | 'skills'>;
const words = (j: Ad) => [...j.skills.map((s) => s.toLowerCase()), ...norm(j.title).split(' ').filter((w) => w.length > 3)], hits = (l: string, w: string[]) => { const x = l.toLowerCase(), y = ' ' + norm(l) + ' '; return w.filter((k) => x.includes(k) || y.includes(' ' + k + ' ')).length; };
/** The same CV in an order that suits one job: matching skills and lines first. Not a word is added. */
export function tailor(d: CvData, j: Ad): CvData { const w = words(j), by = <T,>(l: T[], f: (x: T) => string) => l.map((x, i) => [x, hits(f(x), w), i] as const).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([x]) => x); return { ...d, skills: by(d.skills, (x) => x), certs: by(d.certs, (x) => x), jobs: d.jobs.map((x) => ({ ...x, lines: by(x.lines, (l) => l) })) }; }
export type Tip = [code: string, list?: string[]];
/** What would make the CV stronger, from the CV itself and, for one job, from what its advert asks for. */
export function tips(d: CvData, j?: Ad | null): Tip[] {
  const o: Tip[] = [], all = [d.headline, d.summary, ...d.jobs.flatMap((x) => [x.title, ...x.lines])].join('\n').toLowerCase(), have = new Set(d.skills.map((s) => s.toLowerCase()));
  if (j) { const miss = j.skills.filter((s) => !have.has(s.toLowerCase()) && !all.includes(s.toLowerCase())), hid = j.skills.filter((s) => have.has(s.toLowerCase()) && !all.includes(s.toLowerCase())); if (miss.length) o.push(['tipMiss', miss]); if (hid.length) o.push(['tipShow', hid]); const t = norm(j.title).split(' ').filter((w) => w.length > 3); if (t.length && !t.some((w) => norm(`${d.headline} ${d.jobs.map((x) => x.title).join(' ')}`).split(' ').includes(w))) o.push(['tipTitle']); }
  if (!d.email) o.push(['tipEmail']); if (!d.phone) o.push(['tipPhone']); if (!d.links.some((l) => /linkedin/i.test(l))) o.push(['tipLinkedin']); if (!d.summary) o.push(['tipSummary']); if (!d.skills.length) o.push(['tipSkills']); if (!d.jobs.length) o.push(['tipJobs']); if (d.jobs.some((x) => !x.from)) o.push(['tipDates', d.jobs.filter((x) => !x.from).map((x) => x.title || x.company)]); const bare = d.jobs.filter((x) => x.lines.length < 2); if (d.jobs.length && bare.length) o.push(['tipLines', bare.map((x) => x.title || x.company)]); const lines = d.jobs.flatMap((x) => x.lines); if (lines.length > 3 && lines.filter((l) => /\d/.test(l)).length < lines.length / 4) o.push(['tipNumbers']); if (!d.education.length) o.push(['tipEdu']); if (!d.langs.length) o.push(['tipLangs']); return o;
}
