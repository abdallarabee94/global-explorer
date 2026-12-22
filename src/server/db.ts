import { DatabaseSync } from 'node:sqlite';
import type { Row, WritableDb } from '../core/types.ts';

export type { WritableDb } from '../core/types.ts';

export function openSqlite(path: string): WritableDb {
  const d = new DatabaseSync(path);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const cache = new Map<string, ReturnType<typeof d.prepare>>();
  const st = (s: string) => { let x = cache.get(s); if (!x) { x = d.prepare(s); if (cache.size > 300) cache.clear(); cache.set(s, x); } return x; };
  return {
    engine: 'sqlite',
    async all(sql, params = []) { return st(sql).all(...params) as Row[]; },
    async exec(sql) { d.exec(sql); },
    async insert(table, cols, rows) { const s = d.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`); for (const r of rows) s.run(...r); },
    async tx(f) { d.exec('BEGIN'); try { const r = await f(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } },
    async close() { cache.clear(); d.close(); },
  };
}

export async function openPostgres(url: string): Promise<WritableDb> {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(20, Number); // BIGINT and COUNT(*) as numbers
  // compiling a query takes longer than running it at this size
  const pool = new pg.Pool({ connectionString: url, max: 8, options: '-c jit=off' });
  let c: import('pg').PoolClient | null = null;
  const run = (q: string, p?: unknown[]) => (c ?? pool).query(q, p as any[]);
  return {
    engine: 'postgres',
    async all(sql, params = []) { let i = 0; return (await run(sql.replace(/\?/g, () => `$${++i}`), params)).rows; },
    async exec(sql) { await run(sql); },
    async insert(table, cols, rows) {
      const step = Math.floor(60000 / cols.length);
      for (let k = 0; k < rows.length; k += step) {
        const part = rows.slice(k, k + step); let i = 0;
        await run(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${part.map((r) => `(${r.map(() => `$${++i}`).join(',')})`).join(',')}`, part.flat());
      }
    },
    async tx(f) { c = await pool.connect(); try { await c.query('BEGIN'); const r = await f(); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); c = null; } },
    async close() { await pool.end(); },
  };
}

export const openDb = (url: string): Promise<WritableDb> => (/^postgres(ql)?:/.test(url) ? openPostgres(url) : Promise.resolve(openSqlite(url.replace(/^sqlite:/, ''))));
