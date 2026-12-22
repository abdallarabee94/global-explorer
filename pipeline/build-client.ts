/** Stage 3: the read-only copy of the places that ships inside the web app and the APK (offline use). */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const root = new URL('..', import.meta.url).pathname, out = root + 'src/web/public/data/';
const tmp = root + 'data/client.sqlite';
rmSync(tmp, { force: true }); rmSync(out, { recursive: true, force: true }); mkdirSync(out + 'regions', { recursive: true });
const d = new DatabaseSync(tmp);
d.exec(`PRAGMA page_size = 4096; ATTACH '${root}data/explorer.sqlite' AS s;`);
const tables = 'data_sources continents countries currencies languages country_currencies country_languages country_timezones country_borders field_sources regions cities transport_hubs search_names industries sub_industries companies company_industries company_websites company_contacts company_presence company_financials company_facts data_verification collect_tasks collect_settings collect_usage company_merges company_distinct company_relationships job_sources jobs job_places job_counts company_news company_branches exchange_rates'.split(' ');
for (const t of tables) {
  let ddl = (d.prepare(`SELECT sql FROM s.sqlite_master WHERE type = 'table' AND name = ?`).get(t) as any).sql as string;
  // the copy is read-only for these rows, so the uniqueness indexes of the big tables only cost memory on a phone
  if (/^(compan|jobs?_?)/.test(t)) ddl = ddl.replace(/,\s*UNIQUE \([^)]*\)/g, '').replace(/ UNIQUE/g, '');
  d.exec(ddl.replace(/ REFERENCES users\(id\)/g, '')); d.exec(`INSERT INTO ${t} SELECT * FROM s.${t}`);
}
// descriptions travel in small files that open with the company page
const BLOCKS = 128; let texts = 0; mkdirSync(out + 'about', { recursive: true });
{ const m: Record<string, string>[] = Array.from({ length: BLOCKS }, () => ({}));
  for (const r of d.prepare('SELECT id, description_en FROM companies WHERE description_en IS NOT NULL ORDER BY id').iterate() as any) { m[r.id % BLOCKS]![r.id] = r.description_en; texts++; }
  m.forEach((x, i) => writeFileSync(`${out}about/${i}.json`, JSON.stringify(x))); }
d.exec(`UPDATE companies SET description_en = NULL; UPDATE company_contacts SET source_url = ''; UPDATE companies SET source_url = NULL;
  UPDATE companies SET logo_url = substr(logo_url, length('https://commons.wikimedia.org/wiki/Special:FilePath/') + 1) WHERE logo_url LIKE 'https://commons.wikimedia.org/wiki/Special:FilePath/%';`);
for (const r of d.prepare(`SELECT sql FROM s.sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND name NOT IN ('ix_companies_norm', 'ix_companies_created', 'ix_companies_updated') AND tbl_name IN (${tables.map(() => '?').join(',')})`).all(...tables) as any[]) d.exec(r.sql);
d.exec('CREATE INDEX ix_sites_company ON company_websites(company_id); CREATE INDEX ix_k_wikidata ON companies(wikidata) WHERE wikidata IS NOT NULL; CREATE INDEX ix_k_lei ON companies(lei) WHERE lei IS NOT NULL; CREATE INDEX ix_fin_company ON company_financials(company_id); CREATE INDEX ix_contacts_company ON company_contacts(company_id); DETACH s; ANALYZE; VACUUM;'); d.close(); console.log('descriptions', texts);
const raw = readFileSync(tmp), gz = gzipSync(raw, { level: 9 });
writeFileSync(out + 'geo.bin', gz);
let n = 0;
for (const f of readdirSync(root + 'pipeline/out/regions')) { copyFileSync(root + 'pipeline/out/regions/' + f, out + 'regions/' + f); n += statSync(out + 'regions/' + f).size; }
copyFileSync(root + 'pipeline/out/world.json', out + 'world.json');
writeFileSync(out + 'meta.json', JSON.stringify({ version: createHash('sha256').update(gz).digest('hex').slice(0, 12), bytes: gz.length, raw: raw.length }));
const flags = root + 'src/web/public/flags/'; rmSync(flags, { recursive: true, force: true }); mkdirSync(flags, { recursive: true });
const src = root + 'node_modules/flag-icons/flags/4x3/'; const c = JSON.parse(readFileSync(root + 'pipeline/out/countries.json', 'utf8'));
const missing = c.filter((x: any) => { const f = x.id.toLowerCase() + '.svg'; if (!existsSync(src + f)) return true; copyFileSync(src + f, flags + f); return false; }).map((x: any) => x.id);
console.log(`client db ${(raw.length / 1e6).toFixed(1)} MB, compressed ${(gz.length / 1e6).toFixed(1)} MB; region shapes ${(n / 1e6).toFixed(1)} MB; flags missing: ${missing.join(' ') || 'none'}`);
