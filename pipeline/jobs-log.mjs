// One line a day: how many jobs the daily run found. Usage: node pipeline/jobs-log.mjs <info.json> <log.csv>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const [from, to] = process.argv.slice(2), i = JSON.parse(readFileSync(from, 'utf8')), keys = ['it', 'workspace', 'domain', 'hosting', 'cloud', 'customer'];
const head = ['at', 'jobs', 'my_fields', 'my_fields_open_to_egypt', 'new_in_my_fields', ...keys, 'boards_read', 'boards', 'minutes'].join(',');
const lines = existsSync(to) ? readFileSync(to, 'utf8').trim().split('\n').slice(1) : [], line = [i.at, i.jobs, i.mine, i.egypt, i.fresh ?? '', ...keys.map((k) => i.fields[k]?.jobs ?? 0), i.read, i.boards, i.minutes].join(',');
if (!lines.some((l) => l.startsWith(i.at))) writeFileSync(to, [head, ...lines, line].join('\n') + '\n');
