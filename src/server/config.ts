import { existsSync } from 'node:fs'; import { dirname, join, resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
export const root = process.env.GE_ROOT ?? [dirname(fileURLToPath(import.meta.url)), process.cwd()].flatMap((d) => [d, resolve(d, '..'), resolve(d, '../..')]).find((d) => existsSync(join(d, 'db/migrations'))) ?? process.cwd();
const env = join(root, '.env'); if (existsSync(env)) process.loadEnvFile(env);
export const config = { url: process.env.DATABASE_URL || join(root, 'data/explorer.sqlite'), host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 8080), web: join(root, 'dist/web'), backups: process.env.BACKUP_DIR || join(root, 'backups'), keep: Number(process.env.BACKUP_KEEP || 7) };
