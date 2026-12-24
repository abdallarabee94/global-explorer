/** Prints the titles of a daily file, one line each, to read what the rules let in. */
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const p = JSON.parse(gunzipSync(readFileSync(process.argv[2])).toString()), i = (c) => p.cols.indexOf(c), src = new Map(p.sources.map((s) => [s[0], s[1]])), at = new Map(); for (const x of p.places) at.set(x[0], [...(at.get(x[0]) ?? []), x[1]]);
for (const r of p.jobs) { const l = String(r[i('location_text')] ?? ''); if ((at.get(r[0]) ?? []).includes('EG') && !/egypt|cairo|giza|alexandria/i.test(l)) console.log('EGPLACE', r[i('title')], '|', l, '|', JSON.stringify(p.places.filter((x) => x[0] === r[0] && x[1] === 'EG'))); }
