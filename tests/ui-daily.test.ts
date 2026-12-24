/** The daily jobs on the screens: there without pressing anything, in the person's own fields first, and replaced when a newer file comes in. */
import { test, before } from 'node:test'; import assert from 'node:assert/strict'; import { gzipSync } from 'node:zlib';
import { boot, errors, until, wait } from './ui.ts'; import { JOB_COLS, SOURCE_COLS, sourceKey } from '../src/core/jobsync.ts'; import { countDaily, type DailyInfo, type DailyPack } from '../src/core/daily.ts';
let w: any, d: any, files: Record<string, Uint8Array> = {}, asks = 0, next: (() => void) | null = null;
const $ = (s: string) => d.querySelector(s) as any, $$ = (s: string) => [...d.querySelectorAll(s)] as any[], text = () => $('#main').textContent as string, h1 = () => $('#main h1')?.textContent as string, titles = () => $$('.row.job b').map((x) => x.textContent);
const click = async (el: any) => { assert.ok(el); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await wait(60); };
const id = sourceKey({ system: 'greenhouse', board: 'daily-test', region: null }), day = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const job = (n: number, title: string, focus: string | null, egypt: number | null) => {
  const v: Record<string, unknown> = { id: n, job_source_id: id, external_id: String(n), title, workplace: 'remote', egypt_ok: egypt, egypt_evidence: egypt ? 'Remote, Egypt' : null, apply_url: `https://example.com/${n}`, posted_on: day(1).slice(0, 10), first_seen_at: day(0), verified_at: day(0), company_name: 'Daily Test', field: 'other', norm: title.toLowerCase(), has_text: 1, focus, evidence: n === 2 ? JSON.stringify({ focus: { domain: 'Manage DNS records for customers.' } }) : null };
  return JOB_COLS.map((c) => (v[c] ?? null) as any);
};
const put = (at: string, jobs: any[][]) => {
  const s: Record<string, unknown> = { id, system: 'greenhouse', board: 'daily-test', name: 'Daily Test', active: 1, sort: 1, checked_at: at, last_ok_at: at, open_jobs: jobs.length, kept_jobs: jobs.length };
  const p: DailyPack = { v: 1, at, cols: [...JOB_COLS], sources: [SOURCE_COLS.map((c) => (s[c] ?? null) as any)], jobs, places: [[jobs[0]![0], 'EG', null, null]] }, info: DailyInfo = { v: 1, at, minutes: 1, boards: 1, read: 1, services: {}, ...countDaily(p, null) };
  files = { 'daily/info.json': Buffer.from(JSON.stringify(info)), 'daily/jobs.bin': gzipSync(JSON.stringify(p)) };
};
const FIRST = [job(1, 'IT Support Specialist', ',it,', 1), job(2, 'Hosting Support Engineer', ',it,domain,hosting,', null), job(3, 'Accountant', null, 1)];
before(async () => {
  put(day(0.2), FIRST);
  w = await boot({ apk: true, files: (p) => files[p] ?? null, bridge: { dailyState: () => JSON.stringify({ checked: Date.now(), error: '', tell: false }), dailyNow: () => { asks++; next?.(); setTimeout(() => w.__geDaily?.(), 20); }, dailyTell() {}, askNotify() {} } });
  d = w.document; await until(() => !!$('.hero'));
});
test('the home page opens on the jobs of the day', async () => {
  await until(() => !!$('[data-section=jobs] .navy')); assert.equal($('[data-section]').getAttribute('data-section'), 'jobs'); assert.equal($('.bignum').textContent, '2'); assert.equal($$('.tile').length, 6); assert.deepEqual(titles(), ['IT Support Specialist']);
});
test('the jobs page shows the six fields first, one at a time, and everything on request', async () => {
  w.location.hash = '#/jobs'; await until(() => h1() === 'الوظائف' && titles().length === 2); assert.ok(!titles().includes('Accountant'));
  await click($$('.tile').find((x) => x.textContent.includes('دومين'))); await until(() => titles().join() === 'Hosting Support Engineer'); assert.equal(h1(), 'دومين وDNS'); assert.ok(w.location.hash.includes('focus=domain'));
  await click($$('.seg button').find((x) => x.textContent.startsWith('كل الوظائف'))); await until(() => titles().length === 3);
  w.location.hash = '#/jobs?egypt=1'; await until(() => titles().length === 2 && titles().includes('Accountant')); w.location.hash = '#/job/2'; await until(() => h1() === 'Hosting Support Engineer'); assert.ok(text().includes('Manage DNS records'));
});
test('a newer file replaces the old jobs at once, and a broken one changes nothing', async () => {
  w.location.hash = '#/jobs'; await until(() => titles().length === 2); next = () => put(day(0), [job(4, 'Google Workspace Administrator', ',workspace,', 1)]);
  await click($('.roundbtn')); await until(() => titles().join() === 'Google Workspace Administrator'); assert.equal(asks, 1); await until(() => $('.toast').textContent.includes('وصلت وظائف جديدة'));
  next = () => { const i = JSON.parse(Buffer.from(files['daily/info.json']!).toString()); files['daily/info.json'] = Buffer.from(JSON.stringify({ ...i, at: 'other' })); files['daily/jobs.bin'] = Buffer.from('cut'); };
  const n = errors.length; await click($('.roundbtn')); await until(() => !!$('.navynote') && !$('.roundbtn').disabled); assert.deepEqual(titles(), ['Google Workspace Administrator']); errors.length = n; assert.deepEqual(errors, []);
});
