/** Outgoing requests of the automatic update: public web addresses only, limited size and time. */
import { lookup } from 'node:dns'; import http from 'node:http'; import https from 'node:https'; import net from 'node:net'; import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import type { Http, Reply } from '../core/collect.ts';
/** Addresses inside a home or office network never count as a company's site. */
export function isPrivate(ip: string): boolean {
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1]; if (v4) { const [a, b] = v4.split('.').map(Number) as [number, number]; return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)); }
  const s = ip.toLowerCase(); return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith('ff') || s.startsWith('::ffff:') || s.startsWith('64:ff9b:');
}
const guard = (allow: boolean) => (host: string, o: any, cb: any) => lookup(host, { ...o, all: true }, (e: any, list: any) => { if (e) return cb(e); const ok = (list as { address: string; family: number }[]).filter((x) => allow || !isPrivate(x.address)); if (!ok.length) return cb(new Error('private address')); return o?.all ? cb(null, ok) : cb(null, ok[0]!.address, ok[0]!.family); });
export function webClient({ timeout = 20000, allowPrivate = false } = {}): Http {
  const once = (url: URL, headers: Record<string, string>, max: number) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((ok, no) => {
    if (!/^https?:$/.test(url.protocol) || (!allowPrivate && url.port && !['80', '443'].includes(url.port)) || (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && !allowPrivate && isPrivate(url.hostname.replace(/^\[|\]$/g, '')))) return no(new Error('address not allowed'));
    const q = (url.protocol === 'https:' ? https : http).get(url, { headers: { accept: '*/*', 'accept-encoding': 'gzip, deflate, br', ...headers }, lookup: guard(allowPrivate) as any }, (r) => { const parts: Buffer[] = []; let n = 0; r.on('data', (d: Buffer) => { n += d.length; if (n > max) { r.destroy(); done(); } else parts.push(d); }); const done = () => { clearTimeout(t); ok({ status: r.statusCode ?? 0, headers: r.headers, body: Buffer.concat(parts) }); }; r.on('end', done); r.on('error', no); });
    const t = setTimeout(() => q.destroy(new Error('timeout')), timeout); q.on('error', (e) => { clearTimeout(t); no(e); });
  });
  return async ({ url, headers, max }): Promise<Reply> => {
    let u = new URL(url), r = await once(u, headers, max); for (let i = 0; i < 5 && [301, 302, 303, 307, 308].includes(r.status) && r.headers.location; i++) { u = new URL(r.headers.location, u); r = await once(u, headers, max); }
    const enc = r.headers['content-encoding']; let b = r.body; try { if (enc === 'gzip') b = gunzipSync(b, { maxOutputLength: max * 12 }); else if (enc === 'br') b = brotliDecompressSync(b, { maxOutputLength: max * 12 }); else if (enc === 'deflate') b = inflateSync(b, { maxOutputLength: max * 12 }); } catch { b = Buffer.alloc(0); }
    const type = String(r.headers['content-type'] ?? ''), cs = (/charset=["']?([\w-]+)/i.exec(type) ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(b.subarray(0, 2048).toString('latin1')))?.[1] ?? 'utf-8'; let text: string; try { text = new TextDecoder(cs).decode(b); } catch { text = b.toString('utf8'); }
    const after = Number(r.headers['retry-after']); return { status: r.status, url: u.href, type, text, ...(after > 0 ? { retryAfter: after } : {}) };
  };
}
