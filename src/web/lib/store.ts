/** The person's own data: kept in IndexedDB on the device. It leaves the device only to the person's own account, when they sign in on a server that has accounts. */
import { useSyncExternalStore } from 'react';
import type { Kind } from '../../core/types.ts';
import type { Lang } from './i18n.ts';
import { DEFAULT_PROFILE, cleanProfile, type Profile } from '../../core/match.ts';
import { KINDS, type Letter } from './letters.ts';
import { STATUSES, TEXTS, blank, type Application, type Rule, type SavedJob } from './jobs.ts';

export interface Ref { kind: Kind; id: string }
export const SECTIONS = ['jobs', 'stats', 'sectors', 'priority', 'map', 'continents', 'companies', 'recents', 'biggest', 'richest', 'news', 'board', 'hiring', 'newest'] as const;
/** The figures the home page can show; the person picks. */
export const STATS = ['continents', 'countriesTerr', 'regions', 'cities', 'companies', 'factoriesT', 'sectorsN', 'multi', 'openJobs', 'hRemote', 'jobsToday', 'anToday', 'anChanged', 'egyptT', 'un', 'airports', 'ports', 'languages', 'hasSite', 'hiresRemote'] as const; export type Stat = (typeof STATS)[number];
export interface Item { id: number; note: string; tags: string[]; at: string }
export interface List { id: string; name: string; note: string; items: Item[] }
export type Section = (typeof SECTIONS)[number];
export const REC_STATUS = ['new', 'sent', 'replied', 'meeting', 'silent', 'closed'] as const;
/** A recruitment contact the person keeps, with where it was published and how the talk stands. */
export interface Person { id: string; name: string; title: string; company: string; company_id: number | null; country: string; city: string; email: string; linkedin: string; url: string; status: (typeof REC_STATUS)[number]; note: string; last: string; at: string }
export interface Compared { id: string; name: string; kind: 'companies' | 'countries'; ids: string }
export interface State {
  lang: Lang; /** Which look the choices below were made for. */ look: number; theme: 'auto' | 'light' | 'dark'; accent: string; bg: 'plain' | 'grid' | 'warm';
  view: 'cards' | 'list' | 'table'; home: { id: Section; on: boolean }[]; priority: string[];
  favs: (Ref & { at: string })[]; lists: List[]; recents: Ref[]; history: string[]; searches: { q: string; kind: string; continent: string }[];
  jobs: SavedJob[]; apps: Application[]; rules: Rule[]; me: Profile; cv: string | null; letters: Letter[]; asks: string[]; people: Person[]; compare: number[]; compares: Compared[]; weights: Record<string, number>; stats: Stat[]; sectors: string[]; digest: { every: 'off' | 'day' | 'week'; hour: number; seen: string }; appView: 'table' | 'cards' | 'board' | 'calendar' | 'stats';
}
export const ACCENTS = ['#2449b8', '#0b7a75', '#b4491f', '#7a3f9d', '#2d7d3a', '#a8324a'];
export const defaults = (): State => ({
  lang: 'ar', look: 3, theme: 'light', accent: ACCENTS[0]!, bg: 'grid', view: 'cards', home: SECTIONS.map((id) => ({ id, on: true })),
  priority: ['EG', 'SA', 'AE', 'QA', 'KW', 'BH', 'OM', 'DE', 'GB', 'FR', 'NL', 'CY', 'CH', 'IE', 'US', 'CA', 'AU'],
  favs: [], lists: [], recents: [], history: [], searches: [], jobs: [], apps: [], rules: [], me: DEFAULT_PROFILE, cv: null, letters: [], asks: [], people: [], compare: [], compares: [], weights: { egypt: 2, open: 1, remote: 1 }, stats: STATS.slice(0, 14), sectors: [], digest: { every: 'off', hour: 9, seen: '' }, appView: 'cards',
});
let state = defaults(), dbp: Promise<IDBDatabase> | null = null, writing: Promise<void> = Promise.resolve();
const subs = new Set<() => void>();
const open = () => (dbp ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('global-explorer', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));

/** Keeps only fields of the right shape, so a damaged or foreign file cannot break the app. */
export function clean(x: any): State {
  const d = defaults(); if (!x || typeof x !== 'object') return d;
  const oneOf = <T,>(v: any, o: readonly T[], f: T) => (o.includes(v) ? v : f) as T;
  const arr = (v: any, ok: (y: any) => boolean, max: number) => (Array.isArray(v) ? v.filter(ok).slice(0, max) : []);
  const ref = (r: any) => r && ['country', 'region', 'city', 'company'].includes(r.kind) && typeof r.id === 'string' && r.id.length < 40;
  const code = (s: any) => typeof s === 'string' && /^[A-Z]{2}$/.test(s);
  const str = (v: any, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const web = (v: any) => typeof v === 'string' && v.length < 2000 && /^https?:\/\//i.test(v);
  const home = arr(x.home, (h) => h && SECTIONS.includes(h.id), 20).map((h) => ({ id: h.id, on: !!h.on }));
  for (const [i, id] of SECTIONS.entries()) if (!home.some((h) => h.id === id)) home.splice(home.length ? i : home.length, 0, { id, on: true });
  // the look of 1.7 opens the home page on jobs; an order the person changes later stays
  if (x.look !== 3) home.sort((p, q) => Number(q.id === 'jobs') - Number(p.id === 'jobs'));
  return {
    lang: oneOf(x.lang, ['ar', 'en'], d.lang), look: 3, theme: !(x.look >= 2) && x.theme === 'auto' ? d.theme : oneOf(x.theme, ['auto', 'light', 'dark'], d.theme), accent: /^#[0-9a-f]{6}$/i.test(x.accent) && (x.look >= 2 || x.accent !== '#0b7a75') ? x.accent : d.accent, bg: oneOf(x.bg, ['plain', 'grid', 'warm'], d.bg), view: oneOf(x.view, ['cards', 'list', 'table'], d.view), home,
    priority: Array.isArray(x.priority) ? arr(x.priority, code, 250) : d.priority,
    favs: arr(x.favs, ref, 5000).map((f) => ({ kind: f.kind, id: f.id, at: String(f.at ?? '') })), lists: arr(x.lists, (l) => l && typeof l.name === 'string' && l.name.trim(), 300).map((l, i) => ({ id: str(l.id, 40) || 'l' + i, name: str(l.name, 80), note: str(l.note, 1000), items: arr(l.items, (y) => y && Number.isInteger(y.id) && y.id > 0, 5000).map((y) => ({ id: y.id, note: str(y.note, 1000), tags: arr(y.tags, (g) => typeof g === 'string', 20).map((g) => str(g, 40)), at: str(y.at, 30) })) })), recents: arr(x.recents, ref, 12).map((r) => ({ kind: r.kind, id: r.id })),
    history: arr(x.history, (h) => typeof h === 'string', 50), searches: arr(x.searches, (s) => s && typeof s.q === 'string', 100).map((s) => ({ q: s.q, kind: String(s.kind ?? ''), continent: String(s.continent ?? '') })),
    appView: oneOf(x.appView, ['table', 'cards', 'board', 'calendar', 'stats'], d.appView), jobs: arr(x.jobs, (j) => j && Number.isSafeInteger(j.id) && typeof j.title === 'string' && web(j.url), 3000).map((j) => ({ id: j.id, title: str(j.title, 250), company: str(j.company, 200), company_id: Number.isSafeInteger(j.company_id) ? j.company_id : null, country: str(j.country, 2), place: str(j.place, 300), url: j.url, at: str(j.at, 30) })),
    apps: arr(x.apps, (a) => a && typeof a === 'object' && typeof a.id === 'string' && a.id, 3000).map((a) => ({ ...blank(), ...Object.fromEntries(TEXTS.map((k) => [k, str(a[k], k === 'letter' || k === 'notes' ? 20000 : 500)])), url: web(a.url) ? a.url : '', id: str(a.id, 40), cv_id: str(a.cv_id, 40), status: STATUSES.some(([s]) => s === a.status) ? a.status : 'new', company_id: Number.isSafeInteger(a.company_id) ? a.company_id : null, job_id: Number.isSafeInteger(a.job_id) ? a.job_id : null, created: str(a.created, 30), updated: str(a.updated, 30), log: arr(a.log, (l) => l && typeof l === 'object', 200).map((l) => ({ at: str(l.at, 30), from: str(l.from, 20) || null, to: str(l.to, 20) || null, note: str(l.note, 300) })) })),
    me: cleanProfile(x.me), cv: typeof x.cv === 'string' ? x.cv.slice(0, 40) : null, asks: arr(x.asks, (q) => typeof q === 'string' && !!q.trim(), 60).map((q) => str(q, 500)),
    letters: arr(x.letters, (l) => l && typeof l.id === 'string' && typeof l.body === 'string', 1000).map((l) => ({ id: str(l.id, 40), kind: oneOf(l.kind, KINDS, 'apply'), lang: oneOf(l.lang, ['ar', 'en'] as const, 'en'), to: str(l.to, 120), company: str(l.company, 200), company_id: Number.isSafeInteger(l.company_id) ? l.company_id : null, job_id: Number.isSafeInteger(l.job_id) ? l.job_id : null, title: str(l.title, 250), subject: str(l.subject, 300), body: str(l.body, 20000), at: str(l.at, 30), sent_on: str(l.sent_on, 10) })),
    people: arr(x.people, (p) => p && typeof p.id === 'string' && (typeof p.name === 'string' || typeof p.email === 'string'), 3000).map((p) => ({ id: str(p.id, 60), name: str(p.name, 120), title: str(p.title, 120), company: str(p.company, 200), company_id: Number.isSafeInteger(p.company_id) ? p.company_id : null, country: str(p.country, 2), city: str(p.city, 100), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(p.email, 200)) ? str(p.email, 200) : '', linkedin: web(p.linkedin) ? p.linkedin : '', url: web(p.url) ? p.url : '', status: oneOf(p.status, REC_STATUS, 'new'), note: str(p.note, 2000), last: str(p.last, 10), at: str(p.at, 30) })),
    compare: arr(x.compare, (n) => Number.isSafeInteger(n) && n > 0, 8), compares: arr(x.compares, (c) => c && typeof c.name === 'string' && typeof c.ids === 'string' && /^[\w,]{1,120}$/.test(c.ids), 100).map((c, i) => ({ id: str(c.id, 40) || 'c' + i, name: str(c.name, 80), kind: oneOf(c.kind, ['companies', 'countries'] as const, 'companies'), ids: c.ids })), weights: x.weights && typeof x.weights === 'object' && !Array.isArray(x.weights) ? Object.fromEntries(Object.entries(x.weights).filter(([k, v]) => /^[a-z]{1,12}$/.test(k) && [0, 1, 2].includes(v as number)).slice(0, 20)) as Record<string, number> : d.weights,
    stats: Array.isArray(x.stats) ? STATS.filter((k) => x.stats.includes(k)) : d.stats, sectors: arr(x.sectors, (v) => typeof v === 'string' && /^[a-z0-9-]{2,50}$/.test(v), 60), digest: { every: oneOf(x.digest?.every, ['off', 'day', 'week'] as const, 'off'), hour: Number.isInteger(x.digest?.hour) && x.digest.hour >= 0 && x.digest.hour < 24 ? x.digest.hour : 9, seen: str(x.digest?.seen, 30) },
    rules: arr(x.rules, (r) => r && typeof r.name === 'string' && r.f && typeof r.f === 'object', 60).map((r, i) => ({ id: str(r.id, 40) || 'r' + i, name: str(r.name, 80), f: Object.fromEntries(Object.entries(r.f).filter(([k, v]) => /^[a-z]{1,12}$/.test(k) && typeof v === 'string').map(([k, v]) => [k, str(v, 200)])), on: r.on !== false, seen: str(r.seen, 30) || new Date().toISOString() })),
  };
}
export const readKv = async (k: string): Promise<unknown> => { const db = await open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const writeKv = async (k: string, v: unknown): Promise<void> => { const db = await open(); await new Promise<void>((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); };
export const kvKeys = async (from: string): Promise<string[]> => { const db = await open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').getAllKeys(IDBKeyRange.bound(from, from + '\uffff')); r.onsuccess = () => ok(r.result as string[]); r.onerror = () => no(r.error); }); };
export const readAll = async (from: string): Promise<unknown[]> => { const db = await open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').getAll(IDBKeyRange.bound(from, from + '\uffff')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const dropKv = async (keys: string[]): Promise<void> => { if (!keys.length) return; const db = await open(); await new Promise<void>((ok, no) => { const t = db.transaction('kv', 'readwrite'); for (const k of keys) t.objectStore('kv').delete(k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); };
/** Each signed-in person has their own copy in this browser, apart from the data kept without an account. */
let space = ''; export const setSpace = (s: string) => { space = s; }; export const own = (k: string) => space + k;
/** Called after each save, so an account can follow. */
export const follow: { state: ((s: State) => void) | null; cv: ((id: string, gone: boolean) => void) | null } = { state: null, cv: null };
/** Puts in place what another device saved, without sending it back. */
export async function adopt(x: unknown) { state = clean(x); subs.forEach((f) => f()); await writeKv(own('state'), state); }
export async function loadState() {
  try { state = clean(await readKv(own('state'))); } catch { state = defaults(); }
  subs.forEach((f) => f());
}
export function set(p: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof p === 'function' ? p(state) : p) }; subs.forEach((f) => f());
  const snap = state;
  writing = writing.then(async () => { const db = await open(); await new Promise<void>((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(snap, own('state')); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); follow.state?.(snap); }).catch((e) => console.error('save failed', e));
  return writing;
}
export const get = () => state;
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, get);
export const isFav = (s: State, r: Ref) => s.favs.some((f) => f.kind === r.kind && f.id === r.id);
export const toggleFav = (r: Ref) => set((s) => ({ favs: isFav(s, r) ? s.favs.filter((f) => !(f.kind === r.kind && f.id === r.id)) : [{ ...r, at: new Date().toISOString() }, ...s.favs] }));
export const visited = (r: Ref) => set((s) => ({ recents: [r, ...s.recents.filter((x) => !(x.kind === r.kind && x.id === r.id))].slice(0, 12) }));
export const addHistory = (q: string) => { q = q.trim(); if (q.length > 1) set((s) => ({ history: [q, ...s.history.filter((x) => x !== q)].slice(0, 50) })); };

/** The companies chosen for a comparison, from any screen. */
export const basket = { toggle(id: number): boolean { const on = state.compare.includes(id); if (!on && state.compare.length >= 8) return false; void set((s) => ({ compare: on ? s.compare.filter((x) => x !== id) : [...s.compare, id] })); return true; } };
const uid = () => 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const edit = (id: string, f: (l: List) => List) => set((s) => ({ lists: s.lists.map((l) => (l.id === id ? f(l) : l)) }));
export const lists = {
  create(name: string, first?: number[]) { const id = uid(), at = new Date().toISOString(); void set((s) => ({ lists: [...s.lists, { id, name: name.trim().slice(0, 80), note: '', items: (first ?? []).map((x) => ({ id: x, note: '', tags: [], at })) }] })); return id; },
  rename: (id: string, name: string) => name.trim() && edit(id, (l) => ({ ...l, name: name.trim().slice(0, 80) })),
  note: (id: string, note: string) => edit(id, (l) => ({ ...l, note })),
  drop: (id: string) => set((s) => ({ lists: s.lists.filter((l) => l.id !== id) })),
  add: (id: string, c: number[]) => edit(id, (l) => ({ ...l, items: [...l.items, ...c.filter((x) => !l.items.some((i) => i.id === x)).map((x) => ({ id: x, note: '', tags: [], at: new Date().toISOString() }))] })),
  take: (id: string, c: number) => edit(id, (l) => ({ ...l, items: l.items.filter((i) => i.id !== c) })),
  item: (id: string, c: number, p: Partial<Item>) => edit(id, (l) => ({ ...l, items: l.items.map((i) => (i.id === c ? { ...i, ...p } : i)) })),
  move: (id: string, i: number, d: number) => edit(id, (l) => { const a = [...l.items], [x] = a.splice(i, 1); if (x) a.splice(i + d, 0, x); return { ...l, items: a }; }),
};
