/** Runs the real app (real data file, real queries) in jsdom: opens every kind of page, presses the controls, checks what is shown and saved. */
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import 'fake-indexeddb/auto';
const root = new URL('..', import.meta.url).pathname, web = root + 'dist/web/';
export const errors: string[] = [];
export const saved: { name: string; text: string; bytes?: Uint8Array }[] = [];
export const prints: string[] = [];
export async function boot(o: { dark?: boolean; apk?: boolean; net?: (url: string, headers: Record<string, string>) => Promise<object>; api?: (path: string, init?: RequestInit) => Promise<Response>; /** Files that are not part of the build, such as the daily jobs. */ files?: (path: string) => Uint8Array | null; bridge?: Record<string, unknown> } = {}) {
  const dom = new JSDOM('<!doctype html><html><head><meta name="theme-color"></head><body><div id="app"></div></body></html>', { url: 'http://app.test/', pretendToBeVisual: true });
  const w = dom.window as any, g = globalThis as any;
  w.matchMedia = () => ({ matches: !!o.dark, addEventListener() {}, removeEventListener() {} }); w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  w.SVGSVGElement.prototype.createSVGRect = () => ({}); Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 360 }); Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get: () => 300 });
  if (o.apk) w.GEAndroid = { saveFile: (name: string, _m: string, b: string) => { saved.push({ name, text: Buffer.from(b, 'base64').toString('utf8'), bytes: new Uint8Array(Buffer.from(b, 'base64')) }); return true; }, copyText: (t: string) => { saved.push({ name: 'copy', text: t }); }, print: (t: string) => { prints.push(t + '\n' + w.document.getElementById('print').textContent); }, shareText: (t: string) => { saved.push({ name: 'share', text: t }); }, setBars() {}, keepOn() {}, ...o.bridge, ...(o.net ? { http: (id: number, url: string, h: string) => { void o.net!(url, JSON.parse(h)).then((r) => w.__geHttp(id, r), (e) => w.__geHttp(id, { error: e.message })); } } : {}) };
  for (const k of ['window', 'document', 'location', 'history', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'HashChangeEvent', 'Event', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia', 'HTMLIFrameElement', 'MutationObserver', 'DOMParser']) Object.defineProperty(g, k, { value: k === 'window' ? w : typeof w[k] === 'function' && !/^[A-Z]/.test(k) ? w[k].bind(w) : w[k], configurable: true, writable: true });
  Object.defineProperty(g, 'navigator', { value: w.navigator, configurable: true });
  w.indexedDB = g.indexedDB; Object.defineProperty(g, 'L', { get: () => w.L, configurable: true });
  const fetchFile = async (u: string, init?: RequestInit) => { if (o.api && String(u).startsWith('/api/')) return o.api(String(u), init); const p = String(u).replace(/^\.?\//, '').split('?')[0]!; const own = o.files?.(p); if (own) return new Response(own as BodyInit); const f = p.endsWith('.wasm') ? root + 'node_modules/sql.js/dist/sql-wasm.wasm' : web + p; if (p.startsWith('api/') || !existsSync(f)) return new Response('', { status: 404 }); return new Response(readFileSync(f), { headers: { 'content-type': p.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } }); };
  g.fetch = w.fetch = fetchFile;
  const ce = console.error; console.error = (...a) => { errors.push(a.map((x) => x?.stack ?? String(x)).join(' ')); if (process.env.VERBOSE) ce(...a); };
  const out = `${root}node_modules/.cache/ui-${process.pid}.mjs`; mkdirSync(root + 'node_modules/.cache', { recursive: true });
  await build({ entryPoints: [root + 'src/web/main.tsx'], bundle: true, format: 'esm', platform: 'browser', outfile: out, jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.PROD': 'false' }, logLevel: 'error', plugins: [{ name: 'w', setup(b) { b.onResolve({ filter: /pdf\.worker\.min\.mjs\?url$/ }, () => ({ path: 'p', namespace: 'p' })); b.onLoad({ filter: /.*/, namespace: 'p' }, () => ({ contents: `export default ${JSON.stringify('file://' + root + 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs')}` })); b.onResolve({ filter: /\.wasm\?url$/ }, () => ({ path: 'w', namespace: 'w' })); b.onLoad({ filter: /.*/, namespace: 'w' }, () => ({ contents: 'export default "sql.wasm"' })); b.onResolve({ filter: /^(fs|path|crypto)$/ }, () => ({ path: 'e', namespace: 'e' })); b.onLoad({ filter: /.*/, namespace: 'e' }, () => ({ contents: 'module.exports={}' })); } }] });
  // sql.js looks for Node; here it must behave as in a browser
  const src = readFileSync(out, 'utf8').replaceAll('globalThis.process?.versions?.node', 'undefined'); writeFileSync(out, src);
  const ty = (process as any).type; (process as any).type = 'renderer';
  await import(out + '?' + Date.now());
  await until(() => { if (w.document.querySelector('.boot .btn')) throw new Error('boot failed: ' + errors.join('\n')); return !!w.document.querySelector('.nav, .alone'); }, 40000); (process as any).type = ty;
  return w;
}
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(f: () => boolean, ms = 8000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout: ' + f + '\n' + (globalThis as any).document.body.textContent.slice(0, 600) + '\n' + errors.slice(-3).join('\n')); await wait(15); } await wait(25); }
