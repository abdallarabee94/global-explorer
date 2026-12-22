import type { Api } from '../../core/api.ts';
import { API_METHODS, MATCH_METHODS } from '../../core/methods.ts';
import type { Saved } from '../../core/companies.ts';
import type { Checked, CompanyInput } from '../../core/types.ts';
import { readKv } from './store.ts';
import { serverUpdates, setUpdates } from './update.ts';

export const base = import.meta.env.BASE_URL;
export const inApk = typeof window !== 'undefined' && 'GEAndroid' in window;
export let mode: 'device' | 'server' = 'device';

/** What the person can change in the directory. On a server it goes to its database, everywhere else to this device. */
export interface Writer { add(rows: Checked[]): Promise<number[]>; remove(id: number): Promise<void>; mine(): Promise<number>; update(id: number, row: Checked): Promise<void>; load(list: Saved[]): Promise<void> }
export let writer: Writer;
const post = async (method: string, path: string, body?: unknown) => { const r = await fetch(`${base}api/v1/${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); if (!r.ok) throw new Error(r.status === 403 || r.status === 401 ? 'forbidden' : String(r.status)); return r.json(); };
const serverWriter = (api: Api): Writer => ({ add: async (rows) => (await post('POST', 'companies', { rows: rows.map((r) => r.row) })).ids, remove: async (id) => { await post('DELETE', `companies/${id}`); }, mine: async () => (await api.companyStats()).mine, update: async (id, r) => { await post('POST', 'companies', { rows: [r.row], replace: id }); }, load: async () => { /* a server keeps its companies in its own database and backup */ } });
const remote = (): Api => ({ ...Object.fromEntries(API_METHODS.map((m) => [m, async (...a: unknown[]) => {
  const r = await fetch(`${base}api/v1/${m}?args=${encodeURIComponent(JSON.stringify(a))}`); if (!r.ok) throw new Error(`${m}: ${r.status}`); return r.json();
}])), ...Object.fromEntries(MATCH_METHODS.map((m) => [m, (...args: unknown[]) => post('POST', 'match/' + m, { args })])), checkCompanies: (rows: CompanyInput[]) => post('POST', 'companies/check', { rows }) }) as unknown as Api;

/** Uses the server's database when the app is opened from its own server, and the copy on the device everywhere else. */
export async function openData(onPart: (p: number) => void): Promise<Api> {
  if (!inApk) {
    try { const r = await fetch(`${base}api/v1/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok && (await r.json()).app === 'global-explorer') { mode = 'server'; const a = remote(); writer = serverWriter(a); setUpdates(serverUpdates(post, () => fetch(`${base}api/v1/updates`).then((x) => x.json()))); return a; } } catch { /* no server here */ }
  }
  const { openDevice } = await import('./device.ts'); return openDevice(onPart, (w) => { writer = w; });
}
export const savedCompanies = async () => ((await readKv('companies')) as Saved[] | undefined) ?? [];
export async function saveOffline() {
  const meta = await (await fetch(`${base}data/meta.json`)).json();
  const c = await caches.open('ge-data'); await c.addAll([`${base}data/meta.json`, `${base}data/world.json`, `${base}data/geo.bin?v=${meta.version}`, ...Array.from({ length: 128 }, (_, i) => `${base}data/about/${i}.json?v=${meta.version}`)]);
}
const shapes = new Map<string, Promise<any>>();
export const getJson = (path: string) => { let p = shapes.get(path); if (!p) { p = fetch(`${base}data/${path}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }); p.catch(() => shapes.delete(path)); shapes.set(path, p); } return p; };

export async function saveFile(name: string, mime: string, data: string | Uint8Array) {
  const bridge = (window as any).GEAndroid;
  if (bridge) { const b = typeof data === 'string' ? new TextEncoder().encode(data) : data; let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); if (!bridge.saveFile(name, mime, btoa(s))) throw new Error('save'); return; }
  const u = URL.createObjectURL(new Blob([data as BlobPart], { type: mime })); const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
}
/** Cells that a spreadsheet would run as a formula are kept as text. */
export const csv = (head: string[], rows: (string | number | null | undefined)[][]) => '\ufeff' + [head, ...rows].map((r) => r.map((v) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^\+\d[\d\s/+-]*$/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n');

export async function copyText(s: string) { const b = (window as any).GEAndroid; if (b?.copyText) { b.copyText(s); return; } await navigator.clipboard.writeText(s); }

/** Puts a page on paper or in a PDF file, through the print dialog of the browser or of Android. */
export function printHtml(title: string, html: string) {
  document.getElementById('print')?.remove(); const p = document.createElement('div'); p.id = 'print'; p.innerHTML = html; document.body.append(p); const wide = p.querySelectorAll('thead th').length > 7; p.className = wide ? 'land' : '';
  const b = (window as any).GEAndroid; if (b?.print) b.print(title, wide); else if (b) throw new Error('print'); else { const old = document.title; document.title = title; window.print(); document.title = old; }
}
