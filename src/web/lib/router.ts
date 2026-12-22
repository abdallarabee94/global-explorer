import { useSyncExternalStore } from 'react';
/** Hash routes, so the app works from any folder, any host and inside the APK. */
const sub = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
export const useHash = () => useSyncExternalStore(sub, () => window.location.hash);
export function parse(hash: string) { const [p = '', q = ''] = hash.replace(/^#\/?/, '').split('?'); return { parts: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) }; }
export const link = (...parts: (string | number)[]) => '#/' + parts.map((x) => encodeURIComponent(String(x))).join('/');
export function setQuery(q: Record<string, string | undefined>) {
  const { parts } = parse(window.location.hash); const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
  history.replaceState(history.state, '', link(...parts) + (s ? '?' + s : ''));
}
