/** The file of the daily run, as this device sees it. On the web it sits beside the site; on Android a background task fetches it even when the app is closed. */
import { gunzipSync } from 'fflate';
import { useSyncExternalStore } from 'react';
import { applyDaily, type DailyInfo, type DailyPack } from '../../core/daily.ts';
import type { WritableDb } from '../../core/types.ts';

export interface DailyState { /** False on a server, which reads the boards by itself. */ on: boolean; info: DailyInfo | null; /** When this device last asked for a new file. */ checked: string | null; error: string | null; busy: boolean }
let state: DailyState = { on: false, info: null, checked: null, error: null, busy: false }, db: WritableDb | null = null, lock: <T>(f: () => Promise<T>) => Promise<T> = (f) => f(), mine: number[] = [];
const subs = new Set<() => void>(), set = (p: Partial<DailyState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useDaily = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
const url = (f: string) => `${import.meta.env.BASE_URL}daily/${f}`, bridge = () => (window as any).GEAndroid;

async function unzip(b: ArrayBuffer): Promise<DailyPack> { const u = new Uint8Array(b); return JSON.parse(new TextDecoder().decode(u[0] === 0x1f && u[1] === 0x8b ? gunzipSync(u) : u)); }
/** Reads the file that is here and puts it in the database when it is another one than before. */
async function take(): Promise<void> {
  const r = await fetch(`${url('info.json')}?t=${Date.now()}`, { cache: 'no-store' }); if (r.status === 404) return; if (!r.ok) throw new Error(String(r.status)); const info = (await r.json()) as DailyInfo; if (!info?.at || info.at === state.info?.at) return;
  const f = await fetch(`${url('jobs.bin')}?v=${encodeURIComponent(info.at)}`); if (!f.ok) throw new Error(String(f.status)); const p = await unzip(await f.arrayBuffer());
  mine = await lock(() => applyDaily(db!, p, mine)); set({ info }); window.dispatchEvent(new Event('ge-jobs'));
}
function native(): { checked: string | null; error: string | null } { try { const x = JSON.parse(bridge().dailyState()); return { checked: x.checked > 0 ? new Date(x.checked).toISOString() : null, error: x.error || null }; } catch { return { checked: null, error: null }; } }
/** Asks for a newer file now. */
export async function checkDaily(): Promise<boolean> {
  if (!db || state.busy) return false; const was = state.info?.at; set({ busy: true });
  try {
    if (typeof bridge()?.dailyNow === 'function') { await new Promise<void>((ok) => { const w = window as any, t = setTimeout(ok, 150_000); w.__geDaily = () => { clearTimeout(t); ok(); }; bridge().dailyNow(); }); await take(); set(native()); }
    else { await take(); set({ checked: new Date().toISOString(), error: null }); }
  } catch (e) { console.error(e); set({ error: navigator.onLine === false ? 'offline' : String((e as Error)?.message ?? e) }); }
  set({ busy: false }); return state.info?.at !== was;
}
/** At the start: what is already on the device first, so jobs show without waiting; then a look for a newer file when the last look is old. */
export async function openDaily(d: WritableDb, l: typeof lock): Promise<void> {
  db = d; lock = l; set({ on: true }); const app = typeof bridge()?.dailyNow === 'function';
  const first = take().then(() => set(app ? native() : { checked: new Date().toISOString(), error: null }), (e) => { console.error(e); set({ error: navigator.onLine === false ? 'offline' : String(e?.message ?? e) }); });
  await Promise.race([first, new Promise((r) => setTimeout(r, 6000))]);
  const again = () => { const age = Date.now() - Date.parse(state.checked ?? '1970-01-01'); if (age > 3 * 3600e3 || state.error) void checkDaily(); };
  if (app) void first.then(() => setTimeout(again, 1500)); setInterval(() => { if (!document.hidden) again(); }, 30 * 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(again, 1000); });
}
