/** The automatic update as the screens see it: the server does the work when there is one, the Android app does it by itself, and a plain web page cannot. */
import type { Change, CollectSettings, CollectStatus, RunWhat } from '../../core/types.ts';
import type { Kept } from '../../core/squeeze.ts';
export type { Kept };

export interface Updates { can: boolean; status(): Promise<CollectStatus>; act(a: 'start' | 'pause' | 'stop' | 'retry', what?: RunWhat): Promise<void>; /** Reads one employer's openings now. */ jobsNow(p: { company?: number; source?: number }): Promise<{ found: number; boards: number; failed: number }>; settings(p: Partial<CollectSettings>): Promise<void>; change(list: Change[]): Promise<void>; /** Changes kept on this device, for the backup file. */ saved(): Promise<Kept[]>; load(k: Kept[]): Promise<void> }
export let updates: Updates; export const setUpdates = (u: Updates) => { updates = u; };
type Post = (method: string, path: string, body?: unknown) => Promise<any>;
export const serverUpdates = (post: Post, get: () => Promise<CollectStatus>): Updates => ({ can: true, status: get, act: async (a, what) => { await post('POST', 'updates/' + a, { what }); }, jobsNow: (p) => post('POST', 'jobs/read', p), settings: async (p) => { await post('POST', 'updates/settings', p); }, change: async (l) => { await post('POST', 'changes', { changes: l }); if (l.some((x) => x.t === 'place' || x.t === 'sector')) window.dispatchEvent(new Event('ge-refs')); }, saved: async () => [], load: async () => { /* a server keeps its changes in its own database */ } });
