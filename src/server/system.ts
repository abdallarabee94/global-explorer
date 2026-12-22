/** What the person who runs the server needs to see and do: sizes, errors, use of outside services, backups. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { WritableDb } from './db.ts';
import type { accounts } from './accounts.ts';
import { config, root } from './config.ts';

const NAME = /^explorer-[\w.-]{10,60}\.sqlite$/, NEXT = join(root, 'data/restore-next');
export const backups = () => (existsSync(config.backups) ? readdirSync(config.backups).filter((x) => NAME.test(x)).sort().reverse().map((name) => { const s = statSync(join(config.backups, name)); return { name, bytes: s.size, at: s.mtime.toISOString() }; }) : []);
/** A whole copy of the SQLite file while the app goes on. With `days`, only when the newest copy is older than that. */
export async function backup(db: WritableDb, days = 0): Promise<string | null> {
  if (db.engine !== 'sqlite') { console.log('PostgreSQL: use pg_dump, see docs/BACKUP.md'); return null; } mkdirSync(config.backups, { recursive: true }); const have = backups(); if (days && have[0] && Date.parse(have[0].at) > Date.now() - days * 864e5) return null;
  const name = `explorer-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`, f = join(config.backups, name); await db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  for (const x of backups().filter((b) => !b.name.includes('before-restore')).slice(config.keep)) rmSync(join(config.backups, x.name)); console.log(`backup: ${f} (${(statSync(f).size / 1e6).toFixed(1)} MB)`); return name;
}
/** A restore asked for from the app takes place when the server starts again, and the database it replaces is kept beside the backups. */
export function applyRestore() {
  if (!existsSync(NEXT)) return; const name = readFileSync(NEXT, 'utf8').trim(), from = join(config.backups, name); rmSync(NEXT); if (/^postgres/.test(config.url) || !NAME.test(name) || !existsSync(from)) { console.error('restore: the chosen backup was not found, so nothing was changed'); return; }
  if (existsSync(config.url + '-wal') && statSync(config.url + '-wal').size > 0) throw new Error('restore: the database was not closed properly, so nothing was changed. Start the server once more, stop it with Ctrl+C, then ask for the restore again.');
  if (existsSync(config.url)) copyFileSync(config.url, join(config.backups, `explorer-before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`)); for (const x of ['-wal', '-shm']) if (existsSync(config.url + x)) rmSync(config.url + x);
  copyFileSync(from, config.url); console.log(`restored: ${name}`);
}
let writing = false;
export async function trouble(db: WritableDb, lock: <T>(f: () => Promise<T>) => Promise<T>, place: string, e: any) { if (writing) return; writing = true; try { await lock(async () => { const n = Number((await db.all('SELECT COALESCE(MAX(id), 0) AS n FROM error_logs'))[0]!.n) + 1; await db.insert('error_logs', ['id', 'at', 'place', 'message'], [[n, new Date().toISOString(), place.slice(0, 200), String(e?.message ?? e).slice(0, 500)]]); await db.all('DELETE FROM error_logs WHERE id <= ?', [n - 500]); }); } catch { /* the log itself has it */ } writing = false; }
const dirSize = (d: string): number => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).reduce((a, x) => a + (x.isDirectory() ? dirSize(join(d, x.name)) : statSync(join(d, x.name)).size), 0) : 0);

export function system(app: FastifyInstance, db: WritableDb, acc: ReturnType<typeof accounts>, lock: <T>(f: () => Promise<T>) => Promise<T>) {
  app.get('/api/v1/admin/system', async (req, rep) => {
    if (!(await acc.may(req, 'admin'))) return rep.code(403).send({ error: 'not allowed' }); rep.header('Cache-Control', 'no-store'); const n = async (q: string) => Number((await db.all(q))[0]!.n);
    const size = db.engine === 'sqlite' ? (existsSync(config.url) ? statSync(config.url).size : 0) : Number((await db.all('SELECT pg_database_size(current_database()) AS n'))[0]!.n), month = new Date().toISOString().slice(0, 7);
    return { engine: db.engine, version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, node: process.version, up: Math.round(process.uptime()), memory: process.memoryUsage().rss, database: size, web: dirSize(config.web), backups: backups(), restore: existsSync(NEXT) ? readFileSync(NEXT, 'utf8').trim() : null, users: await n('SELECT COUNT(*) AS n FROM users'), personal: await n('SELECT COALESCE(SUM(LENGTH(value)), 0) AS n FROM user_settings'), errors: await db.all('SELECT at, place, message FROM error_logs ORDER BY id DESC LIMIT 100'), usage: (await db.all('SELECT service, SUM(requests) AS requests, SUM(bytes) AS bytes FROM collect_usage WHERE day >= ? GROUP BY service ORDER BY service', [month + '-01'])).map((r) => ({ service: r.service, requests: Number(r.requests), bytes: Number(r.bytes) })), budget: Number((await acc.option('budget')) ?? 0), cost: 0 };
  });
  app.post('/api/v1/admin/backup', async (req, rep) => { if (!(await acc.may(req, 'admin'))) return rep.code(403).send({ error: 'not allowed' }); const name = await lock(() => backup(db)); if (!name) return rep.code(400).send({ error: 'pg_dump' }); await acc.audit(await acc.who(req), 'backup', name, req.ip); return { name }; });
  app.post('/api/v1/admin/restore', async (req, rep) => { if (!(await acc.may(req, 'super'))) return rep.code(403).send({ error: 'not allowed' }); const name = (req.body as any)?.name; if (name === null) { if (existsSync(NEXT)) rmSync(NEXT); return { ok: true }; } if (db.engine !== 'sqlite' || typeof name !== 'string' || !backups().some((b) => b.name === name)) return rep.code(400).send({ error: 'no such backup' }); writeFileSync(NEXT, name); await acc.audit(await acc.who(req), 'restore_asked', name, req.ip); return { ok: true }; });
}
