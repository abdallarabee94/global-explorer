/** Signing in on a server that has accounts, and keeping the person's data the same on every device they sign in from. */
import { useSyncExternalStore } from 'react';
import type { Role } from '../../server/accounts.ts';
import { base } from './data.ts';
import { cvs, type Cv } from './cvs.ts';
import { merge, type Any } from './merge.ts';
import { adopt, clean, defaults, dropKv, follow, get, kvKeys, own, readAll, readKv, setSpace, writeKv, type State } from './store.ts';

export interface Me { id: number; login: string; name: string | null; role: Role; must_change: boolean }
export interface Account { accounts: boolean; setup: boolean; open: boolean; members_only: boolean; user: Me | null; /** Why the last save did not reach the account. */ trouble: 'offline' | 'full' | 'ended' | null; fresh: boolean }
const NONE: Account = { accounts: false, setup: false, open: false, members_only: false, user: null, trouble: null, fresh: false };
let acc = NONE; const subs = new Set<() => void>(), put = (x: Partial<Account>) => { acc = { ...acc, ...x }; subs.forEach((f) => f()); };
export const useAccount = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => acc); export const account = () => acc;
export class Refused extends Error { code: number; why: string; constructor(code: number, why: string) { super(why); this.code = code; this.why = why; } }
export async function call(method: string, path: string, body?: unknown): Promise<any> { const r = await fetch(`${base}api/v1/${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); const x = await r.json().catch(() => null); if (!r.ok) throw new Refused(r.status, String(x?.error ?? r.status)); return x; }
export const CAN_EDIT: Role[] = ['super_admin', 'admin', 'data_editor'], ADMINS: Role[] = ['super_admin', 'admin'], keeps = (r?: Role) => !!r && r !== 'read_only';

interface Mark { [name: string]: number } let marks: Mark = {}, agreed: Any = {}, timer: ReturnType<typeof setTimeout> | undefined, chain: Promise<void> = Promise.resolve(); const waiting = new Map<string, boolean>();
const keepMarks = () => writeKv(own('sync'), { marks, agreed, waiting: [...waiting] });
const failed = (e: unknown) => { const c = e instanceof Refused ? e.code : 0; put({ trouble: c === 401 || c === 403 ? 'ended' : c === 413 ? 'full' : 'offline' }); if (c === 0 || c >= 500) later(15000); else console.warn('account', String(e)); };
function later(ms: number) { clearTimeout(timer); timer = setTimeout(() => { void flush(); }, ms); }
export function flush(): Promise<void> { clearTimeout(timer); chain = chain.then(async () => { for (const [name, gone] of [...waiting]) { try { await send(name, gone); } catch (e) { failed(e); return; } } if (acc.trouble) put({ trouble: null }); }); return chain; }
async function send(name: string, gone: boolean) {
  if (gone) { await call('DELETE', 'me/data/' + encodeURIComponent(name)); delete marks[name]; if (waiting.get(name)) waiting.delete(name); await keepMarks(); return; }
  for (let i = 0; i < 3; i++) {
    const c = name === 'state' ? null : cvs.get(name.slice(3)), value: unknown = name === 'state' ? get() : c && cvs.pack(c); if (!value) { waiting.delete(name); return; }
    waiting.delete(name); try { marks[name] = (await call('PUT', 'me/data/' + encodeURIComponent(name), { value, version: marks[name] ?? 0 })).version; if (name === 'state') agreed = JSON.parse(JSON.stringify(value)); await keepMarks(); return; }
    catch (e) { waiting.set(name, waiting.get(name) ?? false); if (!(e instanceof Refused) || e.code !== 409) { await keepMarks(); throw e; } let t: any = null; try { t = await call('GET', 'me/data/' + encodeURIComponent(name)); } catch (x) { if (!(x instanceof Refused) || x.code !== 404) throw x; } marks[name] = t?.version ?? 0; if (t && name === 'state') { const theirs = clean(t.value), m = merge(agreed, get(), theirs); agreed = JSON.parse(JSON.stringify(theirs)); await adopt(m); } }
  } throw new Error('still newer');
}
/** Reads what the account holds. Things changed here while there was no connection are sent, not lost. */
async function pull() {
  const s = (await readKv(own('sync'))) as { marks: Mark; agreed: Any; waiting: [string, boolean][] } | undefined; marks = s?.marks ?? {}; agreed = s?.agreed ?? {}; waiting.clear(); for (const [k, v] of s?.waiting ?? []) waiting.set(k, v);
  const list = (await call('GET', 'me/data')) as { name: string; version: number }[], there = new Map(list.map((x) => [x.name, x.version]));
  for (const x of list) { if (x.version === marks[x.name] && (x.name === 'state' || (await readKv(own(x.name))))) continue; if (waiting.has(x.name) && x.name !== 'state') continue; const v = (await call('GET', 'me/data/' + encodeURIComponent(x.name))).value; if (x.name === 'state') { const theirs = clean(v), mine = (await readKv(own('state'))) as State | undefined; await writeKv(own('state'), mine && waiting.has('state') ? merge(agreed, mine, theirs) : theirs); agreed = JSON.parse(JSON.stringify(theirs)); } else { const c = cvs.unpack(v); if (c) await writeKv(own(x.name), c); } marks[x.name] = x.version; }
  for (const k of await kvKeys(own('cv:'))) { const n = k.slice(own('').length); if (!there.has(n) && !waiting.has(n)) { await dropKv([k]); delete marks[n]; } } if (!there.has('state')) delete marks.state; await keepMarks(); put({ fresh: !list.length });
}
export async function openAccount() {
  const s = await call('GET', 'auth/state'); put({ ...s, trouble: null, fresh: false }); const u = acc.user; if (!u || u.must_change) return; setSpace(`u${u.id}:`); if (!keeps(u.role)) return;
  try { await pull(); } catch (e) { failed(e); }
  follow.state = () => { waiting.set('state', false); later(700); }; follow.cv = (id, gone) => { waiting.set('cv:' + id, gone); later(700); }; if (waiting.size) later(1500);
  document.addEventListener('visibilitychange', () => { if (document.hidden && waiting.size) void flush(); });
}
/** Data kept in this browser before signing in. */
export async function before(): Promise<{ state: State; cvs: Cv[] } | null> { const s = await readKv('state'), c = (await readAll('cv:')) as Cv[]; return s || c.length ? { state: clean(s), cvs: c } : null; }
export async function bring() { const x = await before(); if (!x) return; const blank = JSON.parse(JSON.stringify(defaults())), m = clean(merge(blank, x.state, get())); await cvs.load([...cvs.out(), ...x.cvs.filter((c) => !cvs.get(c.id)).map((c) => cvs.pack(c))]); await adopt(m); follow.state?.(m); put({ fresh: false }); await flush(); }
export const notNow = () => put({ fresh: false });
const wipeHere = async () => { const u = acc.user; if (!u) return; follow.state = null; follow.cv = null; await dropKv(await kvKeys(`u${u.id}:`)); };
export async function signIn(login: string, password: string, make?: 'setup' | 'signup') { await call('POST', make ? 'auth/' + make : 'auth/login', { login, password }); window.location.reload(); }
/** Sends what is waiting first, then leaves nothing of the account in this browser. */
export async function signOut(): Promise<boolean> { if (keeps(acc.user?.role)) await flush(); if (waiting.size && acc.trouble !== 'ended') return false; await call('POST', 'auth/logout', {}); await wipeHere(); window.location.reload(); return true; }
export async function leave(password: string) { await call('POST', 'auth/leave', { password }); await wipeHere(); window.location.reload(); }
