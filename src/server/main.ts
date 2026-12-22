import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { networkInterfaces } from 'node:os';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { API_METHODS, MATCH_METHODS, createApi } from '../core/api.ts';
import { USER_IDS, userRows } from '../core/companies.ts';
import { applyChanges, userChanges } from '../core/apply.ts';
import { createCollector, type Collector, type Http } from '../core/collect.ts';
import type { CompanyInput } from '../core/types.ts';
import { webClient } from './http.ts';
import { openDb, type WritableDb } from './db.ts';
import { migrate } from './migrate.ts';
import { accounts } from './accounts.ts';
import { applyRestore, backup, system, trouble } from './system.ts';
import { config, root } from './config.ts';
export { config };

export function buildServer(db: WritableDb, web = config.web, log = false, http: Http = webClient()) {
  const app = Fastify({ logger: log ? { level: process.env.LOG_LEVEL || 'info' } : false, bodyLimit: 1 << 20, trustProxy: process.env.TRUST_PROXY === '1' });
  const api = createApi(db) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  const hits = new Map<string, { n: number; at: number }>(), perMin = Number(process.env.RATE_PER_MINUTE || 600);
  app.addHook('onRequest', async (req, rep) => {
    rep.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'strict-origin-when-cross-origin').header('X-Frame-Options', 'SAMEORIGIN').header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'");
    if (!req.url.startsWith('/api/')) return;
    const now = Date.now(), h = hits.get(req.ip); if (hits.size > 5000) hits.clear();
    if (!h || now - h.at > 60000) hits.set(req.ip, { n: 1, at: now }); else if (++h.n > perMin) return rep.code(429).send({ error: 'too many requests' });
  });
  app.get('/api/v1/health', async () => ({ app: 'global-explorer', ok: true, engine: db.engine, countries: Number((await db.all('SELECT COUNT(*) AS n FROM countries'))[0]!.n) }));
  const allowed = new Set<string>(API_METHODS);
  app.get<{ Params: { method: string }; Querystring: { args?: string } }>('/api/v1/:method', async (req, rep) => {
    const { method } = req.params; if (!allowed.has(method)) return rep.code(404).send({ error: 'unknown method' });
    let args: unknown; try { args = JSON.parse(req.query.args || '[]'); } catch { return rep.code(400).send({ error: 'args must be a JSON array' }); }
    if (!Array.isArray(args) || args.length > 6 || !args.every(plain)) return rep.code(400).send({ error: 'args must be a JSON array of plain values' });
    rep.header('Cache-Control', /compan|industr|search|rank|quality|dupl|check|sources|job|hiring|boards|watched|news|compare|salar|recruit|branch|rates|history/i.test(method) ? 'no-cache' : 'public, max-age=300'); return (await api[method]!(...args.map((a) => a ?? undefined))) ?? rep.type('application/json').send('null');
  });
  app.post<{ Params: { method: string }; Body: any }>('/api/v1/match/:method', { bodyLimit: 64 << 10 }, async (req, rep) => {
    const m = req.params.method, a = (req.body as any)?.args; if (!(MATCH_METHODS as readonly string[]).includes(m)) return rep.code(404).send({ error: 'unknown method' }); if (!Array.isArray(a) || a.length > 2 || !(m === 'ask' ? typeof a[0] === 'string' && a[0].length <= 500 : plain(a[0] ?? null))) return rep.code(400).send({ error: 'args must be a filter and a profile' });
    rep.header('Cache-Control', 'no-store'); return (await api[m]!(a[0] ?? undefined, a[1] ?? null)) ?? rep.type('application/json').send('null');
  });
  // Writing: with an account that has the right; before the first account, from this computer or with ADMIN_TOKEN.
  let queue: Promise<unknown> = Promise.resolve();
  const lock = <T>(f: () => Promise<T>): Promise<T> => { const j = queue.then(f); queue = j.catch(() => {}); return j; };
  const acc = accounts(app, db, lock), { may } = acc; app.decorate('accounts', acc);
  const input = (b: any): CompanyInput[] | null => (Array.isArray(b?.rows) && b.rows.length <= 5000 && b.rows.every((r: any) => r && typeof r === 'object' && !Array.isArray(r) && Object.values(r).every((v) => v == null || typeof v === 'string' || typeof v === 'number')) ? b.rows : null);
  const core = api as unknown as ReturnType<typeof createApi>;
  app.post('/api/v1/companies/check', { bodyLimit: 8 << 20 }, async (req, rep) => { const r = input(req.body); return r ? core.checkCompanies(r) : rep.code(400).send({ error: 'rows expected' }); });
  const drop = async (id: number) => { await db.all(`DELETE FROM search_names WHERE kind = 'k' AND ref = ?`, [String(id)]); for (const t of ['company_industries', 'company_websites', 'company_contacts', 'company_facts', 'company_financials', 'company_branches', 'company_news']) await db.all(`DELETE FROM ${t} WHERE company_id = ?`, [id]); await db.all('DELETE FROM company_relationships WHERE parent_id = ? OR child_id = ?', [id, id]); await db.all('DELETE FROM companies WHERE id = ?', [id]); };
  const note = async (req: import('fastify').FastifyRequest, action: string, detail: string) => acc.audit(await acc.who(req), action, detail, req.ip);
  system(app, db, acc, lock);
  // the automatic update, and corrections made by hand
  const collector = createCollector({ db, http, lock }); app.decorate('collector', collector); app.addHook('onClose', () => collector.stop());
  app.get('/api/v1/updates', async (_req, rep) => { rep.header('Cache-Control', 'no-store'); return collector.status(); });
  app.post<{ Params: { act: string }; Body: any }>('/api/v1/updates/:act', async (req, rep) => {
    if (!(await may(req, 'admin'))) return rep.code(403).send({ error: 'not allowed' }); const a = req.params.act;
    const what = (req.body as any)?.what; if (a === 'start') await collector.start(['jobs', 'news', 'data', 'watch'].includes(what) ? what : 'all'); else if (a === 'retry') await collector.retry(); else if (a === 'pause') collector.pause(); else if (a === 'stop') await collector.stop(); else if (a === 'settings' && req.body && typeof req.body === 'object') await collector.settings(req.body); else return rep.code(404).send({ error: 'unknown action' }); await note(req, 'update_' + a, a === 'settings' ? Object.keys(req.body as object).join(' ') : String(what ?? '')); return collector.status();
  });
  app.post<{ Body: any }>('/api/v1/jobs/read', async (req, rep) => { if (!(await may(req, 'own'))) return rep.code(403).send({ error: 'not allowed' }); const id = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : undefined), p = { company: id((req.body as any)?.company), source: id((req.body as any)?.source) }; return p.company || p.source ? collector.jobsNow(p) : rep.code(400).send({ error: 'company or source expected' }); });
  app.post('/api/v1/changes', async (req, rep) => {
    const c = userChanges((req.body as any)?.changes); if (!c) return rep.code((await may(req, 'review')) ? 400 : 403).send({ error: 'these changes are not allowed' }); if (!(await may(req, c.every((x) => ['state', 'check', 'distinct', 'merge'].includes(x.t)) ? 'review' : 'edit'))) return rep.code(403).send({ error: 'not allowed' });
    const out = await lock(() => applyChanges(db, c, new Date().toISOString())); if (c.some((x) => x.t === 'place' || x.t === 'sector')) core.refresh(); await note(req, 'change', c.slice(0, 12).map((x) => (x.t === 'place' ? `${x.kind} ${x.ref}` : x.t === 'sector' ? `sector ${x.slug}` : `${x.t}${'field' in x ? ':' + x.field : ''} ${x.id}`)).join(', ')); return out;
  });
  app.post('/api/v1/companies', { bodyLimit: 8 << 20 }, async (req, rep) => {
    if (!(await may(req, 'edit'))) return rep.code(403).send({ error: 'not allowed' });
    const r = input(req.body); if (!r) return rep.code(400).send({ error: 'rows expected' });
    const old = Number((req.body as any).replace ?? 0); if (old && (!Number.isSafeInteger(old) || old <= USER_IDS || r.length !== 1 || !(await core.company(old)))) return rep.code(400).send({ error: 'only one company you added' });
    const good = (await core.checkCompanies(r)).filter((x) => !x.errors.length), at = new Date().toISOString();
    const ids = await lock(async () => { let id = Math.max(USER_IDS, Number((await db.all('SELECT MAX(id) AS n FROM companies'))[0]!.n)); const list = good.map((x) => ({ id: old || ++id, at, row: x.row, resolved: x.resolved })); await db.tx(async () => { if (old && list.length) await drop(old); for (const t of userRows(list)) if (t.rows.length) await db.insert(t.table, t.cols, t.rows); }); return list.map((x) => x.id); }); await note(req, old ? 'company_edited' : 'company_added', ids.slice(0, 20).join(' ')); return { ids };
  });
  app.delete<{ Params: { id: string } }>('/api/v1/companies/:id', async (req, rep) => {
    if (!(await may(req, 'edit'))) return rep.code(403).send({ error: 'not allowed' }); const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= USER_IDS) return rep.code(400).send({ error: 'only companies you added' });
    await lock(() => db.tx(() => drop(id))); await note(req, 'company_removed', String(id)); return { ok: true };
  });
  app.setErrorHandler((e: any, req, rep) => { req.log.error(e); const c = e.statusCode && e.statusCode < 500 ? e.statusCode : 500; if (c === 500) void trouble(db, lock, req.url.split('?')[0]!, e); rep.code(c).send({ error: c === 500 ? 'internal error' : e.message }); });
  if (existsSync(web)) app.register(fastifyStatic, { root: web, setHeaders: (r, p) => { r.header('Cache-Control', /[\\/]assets[\\/]/.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache'); } });
  return app;
}
/** Filters are flat objects of text and numbers; anything else never reaches a query. */
const flat = (v: unknown) => v === null || typeof v === 'number' || (typeof v === 'string' && v.length <= 200);
const plain = (v: unknown) => flat(v) || (typeof v === 'string' && /^[\d,]{0,16000}$/.test(v)) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).length <= 34 && Object.entries(v as object).every(([k, x]) => flat(x) || (['ids', 'watch'].includes(k) && typeof x === 'string' && /^[\d,]{0,12000}$/.test(x))));

/** Moves everything from this database into an empty PostgreSQL database, parents before children. */
async function copyTo(from: WritableDb, url: string) {
  if (from.engine !== 'sqlite' || !/^postgres(ql)?:/.test(url)) throw new Error('usage: copy-to postgres://user:password@host/database (from the local SQLite file)');
  const to = await openDb(url); await migrate(to, join(root, 'db/migrations'));
  if ((await to.all('SELECT COUNT(*) AS n FROM countries'))[0]!.n > 0) throw new Error('the target already has data, so nothing was copied');
  const names = (await from.all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations'`)).map((r) => r.name as string);
  const deps = new Map<string, string[]>(); for (const n of names) deps.set(n, (await from.all(`SELECT DISTINCT "table" AS t FROM pragma_foreign_key_list('${n}')`)).map((r) => r.t).filter((t) => t !== n));
  const order: string[] = []; const visit = (n: string) => { if (order.includes(n)) return; deps.get(n)!.forEach(visit); order.push(n); }; names.forEach(visit);
  await to.tx(async () => { for (const n of order) {
    const rows = await from.all(`SELECT * FROM ${n}`); if (!rows.length) continue; const cols = Object.keys(rows[0]!);
    await to.insert(n, cols, rows.map((r) => cols.map((c) => r[c])));
    if (cols.includes('id') && typeof rows[0]!.id === 'number' && n !== 'cities') await to.exec(`SELECT setval(pg_get_serial_sequence('${n}', 'id'), (SELECT MAX(id) FROM ${n}))`);
    console.log(`${n}: ${rows.length}`);
  } });
  await to.close();
}
/** A database from an older version gets the list of careers pages too. */
export async function loadBoards(db: WritableDb, file: string) {
  if (!existsSync(file) || (await db.all(`SELECT 1 AS x FROM job_sources WHERE sort < 50000 LIMIT 1`)).some((r) => r.x) || !(await db.all('SELECT 1 AS x FROM companies LIMIT 1')).length) return 0; const d = JSON.parse(readFileSync(file, 'utf8')) as { source: (string | number | null)[]; boards: (string | number | null)[][] }, have = new Set((await db.all('SELECT id FROM companies')).map((r) => Number(r.id))), old = new Set((await db.all('SELECT id FROM job_sources')).map((r) => Number(r.id)));
  await db.tx(async () => { if (!(await db.all(`SELECT 1 AS x FROM data_sources WHERE id = 'career_ops'`)).length) await db.insert('data_sources', ['id', 'name', 'url', 'licence', 'licence_url', 'version', 'retrieved_at', 'used_for_ar', 'used_for_en', 'obtained_via'], [d.source]); await db.insert('job_sources', ['id', 'company_id', 'system', 'board', 'region', 'name', 'match_method', 'sort', 'active'], d.boards.filter((b) => !old.has(b[0] as number)).map((b) => (b[1] != null && !have.has(b[1] as number) ? [b[0]!, null, ...b.slice(2)] : b))); }); return d.boards.length;
}
/** Sources and exchange rates that came after the person's database was made. */
export async function loadExtras(db: WritableDb, file: string) {
  if (!existsSync(file)) return; const d = JSON.parse(readFileSync(file, 'utf8')) as { sources: Record<string, string | null>[]; rates: [string, number, string, string][] }, cols = ['id', 'name', 'url', 'licence', 'licence_url', 'version', 'retrieved_at', 'used_for_ar', 'used_for_en', 'obtained_via'], have = new Set((await db.all('SELECT id FROM data_sources')).map((r) => r.id)), codes = new Set((await db.all('SELECT code FROM exchange_rates')).map((r) => r.code)), known = new Set((await db.all('SELECT code FROM currencies')).map((r) => r.code)); if (!known.size) return;
  await db.tx(async () => { const s = d.sources.filter((x) => !have.has(x.id)); if (s.length) await db.insert('data_sources', cols, s.map((x) => cols.map((c) => x[c] ?? null))); const r = d.rates.filter((x) => known.has(x[0]) && !codes.has(x[0])); if (r.length) await db.insert('exchange_rates', ['code', 'per_usd', 'on_date', 'source_id'], r); });
}
async function main() {
  const cmd = process.argv[2] ?? 'start'; if (cmd === 'start') applyRestore(); const db = await openDb(config.url);
  const ran = await migrate(db, join(root, 'db/migrations')); if (ran.length) console.log('migrations:', ran.join(', '));
  await loadBoards(db, join(root, 'data/job-boards.json')); await loadExtras(db, join(root, 'data/extras.json')); if (cmd === 'migrate') return db.close();
  if (cmd === 'backup') { await backup(db); return db.close(); }
  if (cmd === 'copy-to') { await copyTo(db, process.argv[3] ?? ''); return db.close(); }
  if (cmd === 'reset-password' || cmd === 'create-admin') { const a = (buildServer(db) as unknown as { accounts: ReturnType<typeof accounts> }).accounts, pw = await (cmd === 'create-admin' ? a.first(process.argv[3] ?? '') : a.reset(process.argv[3] ?? '')); console.log(`one-time password: ${pw}\nThe app asks for a new one at the next sign-in.`); return db.close(); }
  if (cmd !== 'start') throw new Error(`unknown command ${cmd}: use start, migrate, backup, create-admin, reset-password or copy-to`);
  const app = buildServer(db, config.web, true), collector = (app as unknown as { collector: Collector }).collector; if (process.env.AUTO_UPDATE !== '0') { if (!(await db.all(`SELECT 1 AS x FROM collect_settings WHERE name = 'settings'`)).length) await collector.settings({ auto: true }); const t = () => collector.tick().catch((e) => app.log.error(e)); setTimeout(t, 60_000).unref(); setInterval(t, 600_000).unref(); }
  const days = Number(process.env.BACKUP_DAYS ?? 7); if (db.engine === 'sqlite' && days > 0) { const b = () => backup(db, days).catch((e) => app.log.error(e)); setTimeout(b, 120_000).unref(); setInterval(b, 6 * 36e5).unref(); } await app.listen({ host: config.host, port: config.port });
  console.log(`\n  Open:  http://localhost:${config.port}`);
  if (config.host === '0.0.0.0') for (const a of Object.values(networkInterfaces()).flat()) if (a?.family === 'IPv4' && !a.internal) console.log(`  Phone: http://${a.address}:${config.port}`);
  const stop = async () => { await app.close(); await db.close(); process.exit(0); }; process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
if (process.argv[1] && import.meta.url.endsWith(readlink(process.argv[1]))) main().catch((e) => { console.error(e); process.exit(1); });
function readlink(p: string) { return p.replace(/\\/g, '/').split('/').at(-1)!; }
