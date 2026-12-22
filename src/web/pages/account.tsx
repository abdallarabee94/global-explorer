/** Signing in and out, the password, and leaving with everything deleted. Only a server that has accounts shows these. */
import { useState } from 'react';
import type { Key } from '../lib/i18n.ts';
import { Refused, before, bring, call, keeps, leave, notNow, signIn, signOut, useAccount } from '../lib/account.ts';
import { mode } from '../lib/data.ts';
import { Icon, Sec, Seg, useApp, useQuery } from '../ui/ctx.tsx';
import { PageHead } from '../ui/parts.tsx';

const WHY: Record<string, Key> = { wrong: 'accWrong', later: 'accLater', short: 'accShort', long: 'accShort', weak: 'accWeak', login: 'accLogin', taken: 'accTaken', closed: 'accClosed', 'last admin': 'accLast', 'not allowed': 'forbidden', 'sign in': 'accEnded' };
export const whyText = (e: unknown): Key => (e instanceof Refused ? WHY[e.why] ?? 'loadFail' : 'loadFail');
export const ROLE: Record<string, [Key, Key]> = { super_admin: ['rSuper', 'rSuperN'], admin: ['rAdmin', 'rAdminN'], data_editor: ['rEditor', 'rEditorN'], data_reviewer: ['rReviewer', 'rReviewerN'], user: ['rUser', 'rUserN'], read_only: ['rRead', 'rReadN'] };

function Box({ first, go, button, login = true, again }: { first?: boolean; go: (l: string, p: string, old: string) => Promise<unknown>; button: Key; login?: boolean; again?: boolean }) {
  const { t } = useApp(), [l, setL] = useState(''), [p, setP] = useState(''), [p2, setP2] = useState(''), [old, setOld] = useState(''), [bad, setBad] = useState<Key | null>(null), [busy, setBusy] = useState(false), fresh = first || again;
  const send = async () => { if (fresh && p !== p2) { setBad('accSame'); return; } setBusy(true); setBad(null); try { await go(l.trim(), p, old); setP(''); setP2(''); setOld(''); } catch (e) { setBad(whyText(e)); } setBusy(false); };
  return <form className="filters one" onSubmit={(e) => { e.preventDefault(); void send(); }}>{login && <label>{t('accName')}<input value={l} dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={60} onChange={(e) => setL(e.target.value)} /></label>}{again && <label>{t('accOld')}<input type="password" dir="ltr" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></label>}<label>{t(again ? 'accNew' : 'accPass')}<input type="password" dir="ltr" autoComplete={fresh ? 'new-password' : 'current-password'} value={p} onChange={(e) => setP(e.target.value)} /></label>{fresh && <label>{t('accTwice')}<input type="password" dir="ltr" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>}
    {fresh && <p className="note full">{t('accRule')}</p>}{bad && <p className="warn full" role="alert">{t(bad)}</p>}<button className="btn main" disabled={busy || !p || (login && !l.trim())}>{t(busy ? 'working' : button)}</button></form>;
}
export function SignIn() {
  const { t } = useApp(), a = useAccount(), [make, setMake] = useState(false);
  return <><PageHead title={t(make ? 'accMake' : 'accIn')} />{a.open && <div className="bar"><Seg label={t('accT')} value={make ? 'new' : 'in'} options={[['in', t('accIn')], ['new', t('accMake')]]} onChange={(v) => setMake(v === 'new')} /></div>}<Box key={String(make)} first={make} button={make ? 'accMake' : 'accIn'} go={(l, p) => signIn(l, p, make ? 'signup' : undefined)} /><p className="note">{t('accForgot')}</p></>;
}
export function MustChange() { const { t } = useApp(); return <><PageHead title={t('accChange')} /><p>{t('accMust')}</p><Box again login={false} button="saveT" go={async (_, p, old) => { await call('POST', 'auth/password', { old, password: p }); window.location.reload(); }} /></>; }
export function AccountPage() {
  const { t, toast } = useApp(), a = useAccount(), u = a.user, [pw, setPw] = useState(false), [go, setGo] = useState(false), [p, setP] = useState(''), [bad, setBad] = useState<Key | null>(null), was = useQuery(() => (u && keeps(u.role) ? before() : Promise.resolve(null)), [u?.id]).data;
  if (mode !== 'server') return <><PageHead title={t('accT')} /><p>{t('accPhone')}</p><a className="btn" href="#/settings">{t('settings')}</a></>;
  if (!a.accounts) return <><PageHead title={t('accT')} /><p>{t('accNone')}</p>{a.setup ? <Sec title={t('accFirst')}><p className="muted">{t('accFirstNote')}</p><Box first button="accMake" go={(l, x) => signIn(l, x, 'setup')} /></Sec> : <p className="note">{t('accFromPc')}</p>}</>;
  if (!u) return <SignIn />;
  return <><PageHead title={u.login} sub={t(ROLE[u.role]![0])} /><p className="muted">{t(ROLE[u.role]![1])}</p>{a.trouble && <p className="warn" role="status">{t(a.trouble === 'offline' ? 'accOff' : a.trouble === 'full' ? 'accFull' : 'accEnded')}</p>}
    {keeps(u.role) ? <p className="note">{t('accSync')}</p> : <p className="note">{t('accReadOnly')}</p>}{was && <div className="card"><p>{t('accBring')}</p><div className="acts2"><button type="button" className="btn main" onClick={async () => { try { await bring(); toast(t('savedT')); } catch (e) { console.warn(e); toast(t('loadFail')); } }}>{t('accBringGo')}</button>{a.fresh && <button type="button" className="btn" onClick={notNow}>{t('notNow')}</button>}</div></div>}
    <div className="acts2 gap"><button type="button" className="btn" onClick={async () => { try { if (!(await signOut())) toast(t('accOff')); } catch (e) { console.warn(e); toast(t('loadFail')); } }}>{t('accOut')}</button><button type="button" className="btn" aria-expanded={pw} onClick={() => setPw(!pw)}><Icon i="gear" />{t('accChange')}</button><a className="btn" href="#/settings">{t('settings')}</a></div>
    {pw && <Box again login={false} button="saveT" go={async (_, x, old) => { await call('POST', 'auth/password', { old, password: x }); setPw(false); toast(t('savedT')); }} />}
    <Sec title={t('accLeave')}><p className="muted">{t('accLeaveNote')}</p>{!go ? <button type="button" className="btn danger" onClick={() => setGo(true)}>{t('accLeave')}</button> : <form className="filters one" onSubmit={async (e) => { e.preventDefault(); setBad(null); try { await leave(p); } catch (x) { setBad(whyText(x)); } }}><label>{t('accPass')}<input type="password" dir="ltr" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>{bad && <p className="warn full" role="alert">{t(bad)}</p>}<button className="btn danger" disabled={!p}>{t('accLeaveGo')}</button><button type="button" className="btn ghost" onClick={() => setGo(false)}>{t('cancelT')}</button></form>}</Sec></>;
}
