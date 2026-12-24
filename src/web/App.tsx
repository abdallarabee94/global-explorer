import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Api } from '../core/api.ts';
import { AppCtx, Icon, makeCtx } from './ui/ctx.tsx';
import { tr } from './lib/i18n.ts';
import { mode, openData } from './lib/data.ts';
import { parse, useHash } from './lib/router.ts';
import { loadState, useStore } from './lib/store.ts';
import { Busy, CityPage, Continents, Countries, CountryPage, Missing, RegionPage } from './pages/places.tsx';
import { CoveragePage, Favourites, Home, MapPage, More, SearchPage, Settings, SourcesPage } from './pages/main.tsx';
import { AddCompany, CompanyPage, Directory, ImportPage, ListPage, Lists, Sectors } from './pages/companies.tsx';
import { Alerts, Hiring, JobPage, JobSetup, Jobs, JobsMap, SavedJobs } from './pages/jobs.tsx';
import { useNews } from './ui/job.tsx';
import { NewsPage, WatchPage } from './pages/news.tsx';
import { ComparePage } from './pages/compare.tsx';
import { AnalyticsPage, MultiPage, RecruitersPage, ReportsPage } from './pages/world.tsx';
import { DigestPage } from './pages/digest.tsx';
import { remind } from './lib/jobs.ts';
import { ManagePage } from './pages/manage.tsx';
import { AccountPage, MustChange, SignIn } from './pages/account.tsx';
import { openAccount, useAccount } from './lib/account.ts';
import { loadCvs } from './lib/cvs.ts';
import { Duplicates, FixCompany, QualityPage, Rankings, UpdatesPage } from './pages/data.tsx';

/** Screens that are not needed to start are read when they are first opened. */
const later = <M, K extends keyof M>(f: () => Promise<M>, k: K) => lazy(async () => { try { const m = await f(); window.sessionStorage.removeItem('ge-again'); return { default: m[k] as React.ComponentType<any> }; } catch (e) { if (!window.sessionStorage.getItem('ge-again')) { window.sessionStorage.setItem('ge-again', '1'); window.location.reload(); } throw e; } });
const cv = () => import('./pages/cv.tsx'), apply = () => import('./pages/apply.tsx'), CvList = later(cv, 'CvList'), CvPage = later(cv, 'CvPage'), MessagePage = later(cv, 'MessagePage'), Messages = later(cv, 'Messages'), ProfilePage = later(cv, 'ProfilePage'), ApplicationPage = later(apply, 'ApplicationPage'), Applications = later(apply, 'Applications'), SalariesPage = later(() => import('./pages/pay.tsx'), 'SalariesPage'), AskPage = later(() => import('./pages/ask.tsx'), 'AskPage'), AdminPage = later(() => import('./pages/admin.tsx'), 'AdminPage');
class Guard extends Component<{ children: ReactNode; k: string; msg: string }, { bad: boolean; k: string }> {
  state = { bad: false, k: this.props.k };
  static getDerivedStateFromError() { return { bad: true }; }
  static getDerivedStateFromProps(p: { k: string }, s: { k: string }) { return p.k !== s.k ? { bad: false, k: p.k } : null; }
  override componentDidCatch(e: unknown) { console.error(e); }
  override render() { return this.state.bad ? <div className="empty"><p>{this.props.msg}</p><a className="btn" href="#/">⌂</a></div> : this.props.children; }
}
function NewsDot() { const n = useNews().total; return n > 0 ? <i className="dotn" aria-label={String(n)}>{n > 99 ? '99+' : n}</i> : null; }
export function App() {
  const s = useStore(), acc = useAccount(), t = tr(s.lang), hash = useHash(), { parts, query } = parse(hash);
  const [api, setApi] = useState<Api | null>(null), [err, setErr] = useState(''), [part, setPart] = useState(0), [msg, setMsg] = useState(''), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = () => { setErr(''); setPart(0); openData(setPart).then(async (a) => { if (mode === 'server') await openAccount(); await Promise.all([loadState(), loadCvs()]); setApi(() => a); }).then(undefined, (e) => { console.error(e); setErr(String(e?.message ?? e)); }); };
  useEffect(start, []);
  const toast = (m: string) => { clearTimeout(timer.current); setMsg(m); timer.current = setTimeout(() => setMsg(''), 3500); };
  const ctx = useMemo(() => (api ? makeCtx(api, s.lang, toast) : null), [api, s.lang]);
  useEffect(() => {
    const r = document.documentElement; r.lang = s.lang; r.dir = s.lang === 'ar' ? 'rtl' : 'ltr'; r.dataset.bg = s.bg; r.style.setProperty('--accent-base', s.accent); document.title = t('app');
    const mq = matchMedia('(prefers-color-scheme: dark)'), f = () => { const d = s.theme === 'dark' || (s.theme === 'auto' && mq.matches); r.dataset.theme = d ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#0e1529' : '#edf2fc'); (window as any).GEAndroid?.setBars(d); };
    f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f);
  }, [s.lang, s.theme, s.bg, s.accent]);
  useEffect(() => { if (api) remind(s.apps); }, [!!api, s.lang]);
  const path = parts.join('/');
  useEffect(() => { const at = query.get('at'); if (at) { let n = 0; const i = setInterval(() => { const e = document.getElementById(at); if (e || ++n > 40) { clearInterval(i); e?.scrollIntoView(); } }, 60); return () => clearInterval(i); } window.scrollTo(0, 0); return; }, [path]);
  const nav: [string, string, Parameters<typeof Icon>[0]['i'], string[]][] = [['#/', t('home'), 'home', ['']], ['#/jobs', t('jobsT'), 'bag', ['jobs', 'job', 'jobs-map', 'hiring', 'applications', 'application', 'alerts', 'saved-jobs', 'job-setup', 'cvs', 'cv', 'profile', 'messages', 'message', 'salaries', 'recruiters']], ['#/countries', t('countries'), 'flag', ['countries', 'country', 'region', 'city', 'continent', 'continents']], ['#/companies', t('companies'), 'building', ['companies', 'company', 'sectors', 'import', 'add-company', 'rankings', 'fix', 'compare', 'multinationals', 'watchlist']], ['#/search', t('search'), 'search', ['search', 'ask']], ['#/more', t('more'), 'more', ['more', 'map', 'lists', 'list', 'settings', 'favourites', 'coverage', 'sources', 'updates', 'quality', 'duplicates', 'news', 'reports', 'analytics', 'manage', 'admin', 'account', 'digest']]];
  if (!ctx) return <div className="boot"><img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width="84" height="84" /><h1>{t('app')}</h1>{err ? <><p>{t('loadFail')}</p><small dir="ltr">{err}</small><button type="button" className="btn" onClick={start}>{t('retry')}</button></> : <><p>{t('loading')}</p><div className="load" role="progressbar" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(4, part * 100)}%` }} /></div></>}</div>;
  if (acc.user?.must_change || (acc.members_only && !acc.user)) return <AppCtx.Provider value={ctx}><main id="main" className="alone"><img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width="64" height="64" />{acc.user ? <MustChange /> : <SignIn />}</main><div className="toast" role="status" aria-live="polite" data-on={!!msg}>{msg}</div></AppCtx.Provider>;
  const [p = '', id = ''] = parts;
  const page = ({ '': () => <Home />, map: () => <MapPage />, countries: () => <Countries key="all" />, continents: () => <Continents />, continent: () => <Countries key={id} continent={id} />, country: () => <CountryPage id={id} />, region: () => <RegionPage id={id} />, city: () => <CityPage id={Number(id)} />, search: () => <SearchPage />, ask: () => <AskPage />, news: () => <NewsPage />, watchlist: () => <WatchPage />, compare: () => <ComparePage />, salaries: () => <SalariesPage />, multinationals: () => <MultiPage />, reports: () => <ReportsPage />, recruiters: () => <RecruitersPage />, analytics: () => <AnalyticsPage />, cvs: () => <CvList />, cv: () => <CvPage key={id} id={id} />, profile: () => <ProfilePage />, messages: () => <Messages />, message: () => <MessagePage key={hash} id={id} />, jobs: () => <Jobs />, job: () => <JobPage key={id} id={Number(id)} />, 'jobs-map': () => <JobsMap />, hiring: () => <Hiring />, applications: () => <Applications />, application: () => <ApplicationPage key={id} id={id} />, alerts: () => <Alerts />, 'saved-jobs': () => <SavedJobs />, 'job-setup': () => <JobSetup />, companies: () => <Directory />, sectors: () => <Sectors />, company: () => <CompanyPage key={id} id={Number(id)} />, lists: () => <Lists />, list: () => <ListPage key={id} id={id} />, import: () => <ImportPage />, rankings: () => <Rankings />, updates: () => <UpdatesPage />, quality: () => <QualityPage />, duplicates: () => <Duplicates />, fix: () => <FixCompany key={id} id={Number(id)} />, 'add-company': () => <AddCompany key={id} id={Number(id) || 0} />, favourites: () => <Favourites />, coverage: () => <CoveragePage />, manage: () => <ManagePage />, digest: () => <DigestPage />, admin: () => <AdminPage />, account: () => <AccountPage />, sources: () => <SourcesPage />, settings: () => <Settings />, more: () => <More /> } as Record<string, () => ReactNode>)[p] ?? (() => <Missing />);
  return <AppCtx.Provider value={ctx}>
    <nav className="nav" aria-label={t('app')}>{nav.map(([h, l, i, m]) => <a key={h} href={h} aria-current={m.includes(p) ? 'page' : undefined}><Icon i={i} />{h === '#/jobs' && <NewsDot />}<span>{l}</span></a>)}</nav>
    <main id="main"><Guard k={path} msg={t('loadFail')}><Suspense fallback={<Busy />}>{page()}</Suspense></Guard></main>
    <div className="toast" role="status" aria-live="polite" data-on={!!msg}>{msg}</div></AppCtx.Provider>;
}
