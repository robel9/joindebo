'use client';

import { PhoneInput } from './owner-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { ApiFailure, apiPost, authed, enterSubmits, loadSession, saveSession, type Session } from '@temelash/ui';
import { OwnerApp } from './owner-app';
import { OwnerLangWheel } from './owner-lang-wheel';
import { OwnerLanding } from './owner-landing';
import deboLogo from './brand/debo-logo.svg';
import s from './owner.module.css';

/**
 * Business sign-in for owners and branch managers, ported from the Owner board:
 * OwnSignIn (phone + PIN), OwnOtp (SMS code), OwnForgot (code and new PIN on
 * one page), OwnSignUp (form, code, PIN), OwnMgrFirstPin and the expired-PIN
 * page. The Today board and the rest of the owner app are Phase 3.
 * The landing page has no board (see DECISIONS.md, 2026-11-06).
 */

type View = 'landing' | 'lang' | 'signin' | 'otp' | 'forgot' | 'signup' | 'signupotp' | 'signuppin' | 'setpin' | 'in' | 'already' | 'lost';
type SetPinKind = 'expired' | 'first' | 'mgrFirst';
interface Me { actorType: string; businessId: string | null; name?: string | null; phone?: string | null; actingAdmin?: string | null }
type VerifyResult = (
  | (Session & { next?: undefined })
  | { next: 'set_pin'; reason: 'first' | 'expired'; role: string; name: string; branchName: string | null; changeTicket: string }
) & { deviceToken?: string };

/**
 * Remembered devices (DECISIONS 2026-12-10): after an SMS code is confirmed here, the API gives
 * this phone or computer a secret per account; sending it with the PIN skips the code next time.
 */
const DEVICE_KEY = 'tc_device_owner';
const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-9);
function deviceToken(phone: string): string | undefined {
  try { return (JSON.parse(localStorage.getItem(DEVICE_KEY) ?? '{}') as Record<string, string>)[phoneKey(phone)]; } catch { return undefined; }
}
function rememberDevice(phone: string, token: string | undefined) {
  if (!token) return;
  try {
    const all = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? '{}') as Record<string, string>;
    localStorage.setItem(DEVICE_KEY, JSON.stringify({ ...all, [phoneKey(phone)]: token }));
  } catch { /* private mode: the code is asked again next time */ }
}

const LANGS: Array<[Lang, string]> = [['en', 'English'], ['am', 'አማርኛ'], ['om', 'Afaan Oromoo']];
const CATS: Array<[string, MessageKey]> = [['food', 'owner.catFood'], ['salon', 'owner.catSalon'], ['spa', 'owner.catSpa'], ['bakery', 'owner.catBakery'], ['barber', 'owner.catBarber'], ['car', 'owner.catCar'], ['other', 'owner.catOther']];
const ICON = {
  building: 'M4 21V9l8-5 8 5v12M9 21v-6h6v6',
  sms: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  plus: 'M12 5v14M5 12h14',
  tick: 'M5 12.5l4.5 4.5L19 7.5',
};
const pinOk = (p: string) => /^\d{6}$/.test(p);
const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);
/** The owner app's phone box takes "+251 9X XXX XXXX" as typed; the API normalises it. */

function Svg({ d, size = 28, color = '#444', width = 1.9 }: { d: string; size?: number; color?: string; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      <path d={d} />
    </svg>
  );
}

/** Language chips, round icon, title and help shared by every signed-out page. */
function Frame({ lang, onLang, icon, title, help, children }: { lang: Lang; onLang: (l: Lang) => void; icon: string; title: string; help: string; children: ReactNode }) {
  return (
    <div className={s.auth}>
      <header className={s.authHead}>
        <a href="/" className={s.authLogo} aria-label={t(lang, 'common.appName')}><img src={deboLogo.src} alt="" /></a>
        <label className={s.authPick}>
          <span className={s.authSr}>{t(lang, 'join.langAria')}</span>
          <select className={s.authSelect} value={lang} onChange={(e) => isLang(e.target.value) && onLang(e.target.value)}>
            {LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <svg className={s.authCaret} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </label>
      </header>
      <main className={s.screen}>
        <div className={`${s.authCard} tc-fade`} onKeyDown={enterSubmits}>
          <div className={s.icon}><Svg d={icon} color="#0f3d3a" /></div>
          <h1 className={s.title}>{title}</h1>
          {help && <p className={s.help}>{help}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

export function OwnerAuth({ fromHome = false, signIn = false, initialCat, initialKind }: { fromHome?: boolean; signIn?: boolean; initialCat?: string; initialKind?: string }) {
  const [lang, setLang] = useState<Lang>('en');
  const L = (k: MessageKey, vars?: Record<string, string | number>) => t(lang, k, vars);
  // Links from the front site skip the language wheel: its navbar already has the language dropdown.
  // From the business questions (?cat=) the owner is creating an account, so open that form.
  const [view, setView] = useState<View>(signIn ? 'signin' : initialCat && fromHome ? 'signup' : fromHome ? 'signin' : 'landing');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');
  const [np1, setNp1] = useState('');
  const [np2, setNp2] = useState('');
  const [bname, setBname] = useState('');
  const [oname, setOname] = useState('');
  const [agphone, setAgphone] = useState('');
  // The business questions on the front site pass the kind of business on as ?cat=.
  const [cat, setCat] = useState(() => (CATS.some(([v]) => v === initialCat) ? (initialCat as string) : ''));
  // Kind already answered in the business questions: the form does not ask it again.
  const catGiven = CATS.some(([v]) => v === initialCat) && (initialCat !== 'other' || (initialKind ?? '').trim().length >= 2);
  // "Other": what the owner typed for their kind of business.
  const [catOther, setCatOther] = useState(() => (initialKind ?? '').trim().slice(0, 40));
  const [agree, setAgree] = useState(false);
  const [suErr, setSuErr] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  // OwnLostPhone: business, name, new number, old number (if remembered); then the reference.
  const [lp, setLp] = useState({ biz: '', name: '', phone: '', old: '' });
  const [lpRef, setLpRef] = useState('');
  const [locked, setLocked] = useState(false);
  const [ticket, setTicket] = useState('');
  const [masked, setMasked] = useState('');
  const [fgStage, setFgStage] = useState(0);
  const [pinKind, setPinKind] = useState<SetPinKind>('first');
  const [mgr, setMgr] = useState<{ name: string; branch: string }>({ name: '', branch: '' });
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )tc_lang=(\w+)/);
    if (m && isLang(m[1])) setLang(m[1]);
    // "Manage as owner" (DECISIONS 2026-12-15): an admin's one-use hand-off arrives after #handoff=.
    // It is taken off the address at once, then spent for an owner session that names the admin.
    const handoff = window.location.hash.match(/^#handoff=(.+)$/);
    if (handoff) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      apiPost<Session>('/auth/business/admin-handoff', { ticket: decodeURIComponent(handoff[1]) })
        .then(async (sess) => { saveSession('owner', sess); const r = await authed<Me>('owner', 'GET', '/me'); setMe(r); setView('in'); })
        .catch(() => { setView('signin'); setError(L('owner.handoffFail')); });
      return;
    }
    if (loadSession('owner')) {
      // A real 401 clears the session inside authed(). A network or server blip must not sign anyone out.
      // From the front site the person may want another account: ask first instead of opening this one.
      // "I already have an account" (?signin=1) opens it at once.
      authed<Me>('owner', 'GET', '/me').then((r) => { setMe(r); setView(fromHome && !signIn ? 'already' : 'in'); }).catch(() => {});
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const go = (v: View) => {
    setView(v);
    setError('');
    setToast('');
    setSuErr([]);
    setOtp('');
  };
  const pickLang = (l: Lang) => {
    setLang(l);
    document.cookie = `tc_lang=${l}; path=/; max-age=31536000; samesite=lax`;
  };

  const pinErrText = (code: string) =>
    code === 'weak_pin' ? L('owner.spErrWeak') : code === 'same_pin' ? L('owner.spErrSame') : L('owner.spErrLen');

  const failText = (e: unknown): string => {
    if (!(e instanceof ApiFailure) || e.code === 'offline') return L('common.offline');
    switch (e.code) {
      case 'missing': case 'bad_phone': return L('owner.siMissing');
      case 'wrong_pin': {
        // No count when the phone matches no account: say "wrong" without "0 tries left".
        const left = e.body.triesLeft;
        if (typeof left !== 'number') return L('owner.siWrongPlain');
        return left === 1 ? L('owner.siWrong1') : L('owner.siWrong', { n: left });
      }
      case 'locked': return L('owner.siLocked');
      case 'bad_code': return L('owner.otpWrong');
      case 'bad_pin': case 'weak_pin': case 'same_pin': return pinErrText(e.code);
      case 'phone_in_use': return L('join.errAlreadyMember');
      case 'too_many_requests': case 'too_many_codes': return L('common.tooMany');
      case 'bad_ticket': return L('owner.otpWrong');
      default: return L('common.offline');
    }
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'locked') setLocked(true);
      if (e instanceof ApiFailure && e.code === 'invalid') setSuErr((e.body.fields as string[]) ?? []);
      else setError(failText(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = async (session: Session) => {
    saveSession('owner', session);
    setPin('');
    setNp1('');
    setNp2('');
    setMe(await authed<Me>('owner', 'GET', '/me'));
    go('in');
  };

  // ------------------------------------------------------------- actions
  const doSignin = () => {
    if (locked) return;
    if (phone.replace(/\D/g, '').length < 9 || !pinOk(pin)) return setError(L('owner.siMissing'));
    run(async () => {
      // On a remembered device the API answers like the code step; elsewhere it texts a code.
      const r = await apiPost<{ ticket: string; maskedPhone: string } | VerifyResult>('/auth/business/signin', { phone, pin, deviceToken: deviceToken(phone) });
      if ('ticket' in r) {
        setTicket(r.ticket);
        setMasked(r.maskedPhone);
        go('otp');
      } else {
        await signedIn(r);
      }
    });
  };

  const signedIn = async (r: VerifyResult) => {
    rememberDevice(phone, r.deviceToken);
    if (r.next === 'set_pin') {
      setTicket(r.changeTicket);
      setPinKind(r.reason === 'expired' ? 'expired' : r.role === 'manager' ? 'mgrFirst' : 'first');
      setMgr({ name: r.name, branch: r.branchName ?? '' });
      go('setpin');
    } else {
      await finish(r);
    }
  };

  const doOtp = () => {
    if (!pinOk(otp)) return setError(L('owner.otpWrong'));
    run(async () => {
      await signedIn(await apiPost<VerifyResult>('/auth/business/signin/verify', { ticket, code: otp }));
    });
  };

  const resendOtp = () =>
    run(async () => {
      const r = await apiPost<{ ticket: string; maskedPhone: string }>('/auth/business/signin', { phone, pin });
      setTicket(r.ticket);
      setOtp('');
      setToast(L('owner.otpSent'));
    });

  const checkNewPin = (): string => {
    if (!pinOk(np1)) return L('owner.spErrLen');
    if (np1 !== np2) return L('owner.spErrMatch');
    return '';
  };

  const doSetPin = () => {
    const e = checkNewPin();
    if (e) return setError(e);
    run(async () => finish(await apiPost<Session>('/auth/business/set-pin', { ticket, pin: np1 })));
  };

  const fgSend = () => {
    if (phone.replace(/\D/g, '').length < 9) return setError(L('owner.siMissing'));
    run(async () => {
      const r = await apiPost<{ ticket: string; maskedPhone: string }>('/auth/business/forgot', { phone });
      setTicket(r.ticket);
      setMasked(r.maskedPhone);
      setFgStage(1);
      setToast(L('owner.otpSent'));
    });
  };

  const fgSave = () => {
    if (!pinOk(otp)) return setError(L('owner.otpWrong'));
    const e = checkNewPin();
    if (e) return setError(e);
    run(async () => {
      await apiPost('/auth/business/forgot/finish', { ticket, code: otp, pin: np1 });
      setLocked(false);
      setPin('');
      setNp1('');
      setNp2('');
      setFgStage(0);
      go('signin');
      setToast(L('owner.pinSaved'));
    });
  };

  const doSignup = () =>
    run(async () => {
      setSuErr([]);
      const r = await apiPost<{ ticket: string; maskedPhone: string }>('/auth/business/signup', {
        businessName: bname, ownerName: oname, phone, agentPhone: agphone, category: cat, categoryOther: cat === 'other' ? catOther : null, agree,
      });
      setTicket(r.ticket);
      setMasked(r.maskedPhone);
      go('signupotp');
    });

  const doSignupOtp = () => {
    if (!pinOk(otp)) return setError(L('owner.otpWrong'));
    run(async () => {
      setTicket((await apiPost<{ ticket: string }>('/auth/business/signup/verify', { ticket, code: otp })).ticket);
      setPinKind('first');
      go('signuppin');
    });
  };

  const doSignupPin = () => {
    const e = checkNewPin();
    if (e) return setError(e);
    run(async () => {
      // The phone was confirmed with a code during sign-up, so this device is remembered.
      const r = await apiPost<Session & { deviceToken?: string }>('/auth/business/signup/pin', { ticket, pin: np1 });
      rememberDevice(phone, r.deviceToken);
      await finish(r);
    });
  };

  const signOut = async () => {
    const sess = loadSession('owner');
    if (sess) await apiPost('/auth/signout', {}, sess.accessToken).catch(() => {});
    saveSession('owner', null);
    // Manage as owner: the admin's tab has done its job; close it when the browser allows.
    if (me?.actingAdmin) window.close();
    setMe(null);
    go('signin');
  };

  const onEnter = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') fn();
  };

  // ------------------------------------------------------------- pieces
  const pinFields = (
    <>
      <label htmlFor="f_np1" className={s.labelFirst}>{L('owner.newPin')}</label>
      <input id="f_np1" className={s.pin} type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" placeholder="------"
        value={np1} onChange={(e) => setNp1(digits(e.target.value, 6))} />
      <label htmlFor="f_np2" className={s.label}>{L('owner.confirmPin')}</label>
      <input id="f_np2" className={s.pin} type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" placeholder="------"
        value={np2} onChange={(e) => setNp2(digits(e.target.value, 6))} />
    </>
  );

  const otpField = (onEnterFn: () => void) => (
    <>
      <label htmlFor="f_otp" className={s.labelFirst}>{L('owner.otpLbl')}</label>
      <input id="f_otp" className={s.pin} type="text" inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="------"
        value={otp} onChange={(e) => setOtp(digits(e.target.value, 6))} onKeyDown={onEnter(onEnterFn)} />
    </>
  );

  const phoneField = (id: string, value: string, set: (v: string) => void, onEnterFn?: () => void) => (
    <PhoneInput id={id} value={value} onChange={set} onEnter={onEnterFn} brand />
  );

  // ------------------------------------------------------------- views
  if (view === 'in' && me) return <OwnerApp lang={lang} me={me} onSignOut={signOut} onLang={pickLang} />;

  if (view === 'already' && me) {
    const who = me.name || me.phone || '';
    return (
      <Frame lang={lang} onLang={pickLang} icon={ICON.building} title={L('owner.alInTitle')} help={L('owner.alHelp', { a: who })}>
        <button type="button" className={s.ctaSpaced} onClick={() => go('in')}>{L('owner.alGo', { a: who })}</button>
        <button type="button" className={s.ghost} onClick={async () => { await signOut(); go(initialCat ? 'signup' : 'signin'); }}>{L('owner.alOther')}</button>
      </Frame>
    );
  }

  if (view === 'landing') return <OwnerLanding lang={lang} onLang={pickLang} onStart={() => go('lang')} onSignIn={() => go('signin')} />;
  if (view === 'lang') return <OwnerLangWheel key={lang} initial={lang} onDone={(l) => { pickLang(l); go('signin'); }} onBack={() => (fromHome ? window.location.assign('/') : go('landing'))} />;

  if (view === 'otp' || view === 'signupotp') {
    const isSignup = view === 'signupotp';
    return (
      <Frame lang={lang} onLang={pickLang} icon={ICON.sms} title={L('owner.otpTitle')} help={L('owner.otpHelp', { p: masked })}>
        {otpField(isSignup ? doSignupOtp : doOtp)}
        <p role="alert" className={s.fieldAlert}>{error}</p>
        <p role="status" className={s.status}>{toast}</p>
        <button type="button" className={s.ctaSpaced} aria-busy={busy} onClick={isSignup ? doSignupOtp : doOtp}>{L('owner.otpBtn')}</button>
        {!isSignup && <button type="button" className={s.ghost} onClick={resendOtp}>{L('owner.otpResend')}</button>}
        {!isSignup && <button type="button" className={s.ghost} style={{ marginTop: 0 }} onClick={() => { setLpRef(''); go('lost'); }}>{L('owner.lpLink')}</button>}
        <button type="button" className={s.ghost} style={{ marginTop: 0 }} onClick={() => go(isSignup ? 'signup' : 'signin')}>{L('owner.back')}</button>
      </Frame>
    );
  }

  if (view === 'setpin' || view === 'signuppin') {
    const title = pinKind === 'mgrFirst' ? L('owner.mfTitle', { name: mgr.name }) : pinKind === 'expired' ? L('owner.spExpTitle') : L('owner.spTitle');
    const help = pinKind === 'mgrFirst' ? L('owner.mfHelp', { branch: mgr.branch }) : pinKind === 'expired' ? L('owner.spExpHelp') : L('owner.spHelp');
    const action = view === 'signuppin' ? doSignupPin : doSetPin;
    return (
      <Frame lang={lang} onLang={pickLang} icon={ICON.lock} title={title} help={help}>
        {pinFields}
        <p role="alert" className={s.fieldAlert}>{error}</p>
        <button type="button" data-enter className={s.cta} style={{ marginTop: 16 }} aria-busy={busy} onClick={action}>
          {L(pinKind === 'expired' ? 'owner.spExpBtn' : 'owner.spBtn')}
        </button>
      </Frame>
    );
  }

  if (view === 'lost') {
    const set = (k: keyof typeof lp) => (v: string) => setLp((x) => ({ ...x, [k]: v }));
    const send = async () => {
      if (!lp.biz.trim() || !lp.name.trim() || lp.phone.replace(/\D/g, '').length < 9) { setError(L('owner.lpNeed')); return; }
      setBusy(true);
      try { setLpRef((await apiPost<{ ref: string }>('/auth/business/lost-phone', { business: lp.biz, name: lp.name, phone: lp.phone, old: lp.old || undefined })).ref); setError(''); }
      catch { setError(L('owner.tryAgain')); } finally { setBusy(false); }
    };
    if (lpRef) {
      return (
        <Frame lang={lang} onLang={pickLang} icon={ICON.sms} title={L('owner.lpSentTitle')} help={L('owner.lpSentText', { a: lp.phone })}>
          <div className={s.note} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>{L('owner.lpRef')}</span><b>{lpRef}</b></div>
          <button type="button" className={s.ctaSpaced} onClick={() => go('signin')}>{L('owner.lpBack')}</button>
        </Frame>
      );
    }
    const text = (id: string, label: string, k: keyof typeof lp, tel = false) => (
      <>
        <label htmlFor={id} className={s.label}>{label}</label>
        {tel ? <PhoneInput id={id} value={lp[k]} onChange={set(k)} />
          : <input id={id} className={s.input} type="text" maxLength={80} value={lp[k]} onChange={(e) => set(k)(e.target.value)} />}
      </>
    );
    return (
      <Frame lang={lang} onLang={pickLang} icon={ICON.lock} title={L('owner.lpTitle')} help={L('owner.lpHelp')}>
        {text('f_lpbiz', L('owner.lpBiz'), 'biz')}
        {text('f_lpname', L('owner.lpName'), 'name')}
        {text('f_lpphone', L('owner.lpNew'), 'phone', true)}
        {text('f_lpold', L('owner.lpOld'), 'old', true)}
        <p className={s.status}>{L('owner.lpNote')}</p>
        <p role="alert" className={s.fieldAlert}>{error}</p>
        <button type="button" data-enter className={s.ctaSpaced} aria-busy={busy} onClick={send}>{L('owner.lpSend')}</button>
        <button type="button" className={s.ghost} onClick={() => go('signin')}>{L('owner.back')}</button>
      </Frame>
    );
  }

  if (view === 'forgot') {
    return (
      <Frame lang={lang} onLang={pickLang} icon={ICON.lock} title={L('owner.fgTitle')} help={fgStage === 0 ? L('owner.fgHelp0') : L('owner.fgHelp1', { p: masked })}>
        {fgStage === 0 ? (
          <>
            <label htmlFor="f_phone" className={s.labelFirst}>{L('owner.phoneLbl')}</label>
            {phoneField('f_phone', phone, setPhone, fgSend)}
            <p role="alert" className={s.fieldAlert}>{error}</p>
            <button type="button" className={s.ctaSpaced} aria-busy={busy} onClick={fgSend}>{L('owner.fgSend')}</button>
          </>
        ) : (
          <>
            {otpField(fgSave)}
            {pinFields}
            <p role="alert" className={s.fieldAlert}>{error}</p>
            <p role="status" className={s.status}>{toast}</p>
            <button type="button" className={s.ctaSpaced} aria-busy={busy} onClick={fgSave}>{L('owner.fgSave')}</button>
          </>
        )}
        <button type="button" className={s.ghost} onClick={() => { setFgStage(0); go('signin'); }}>{L('owner.back')}</button>
      </Frame>
    );
  }

  if (view === 'signup') {
    const has = (f: string) => suErr.includes(f);
    return (
      <Frame lang={lang} onLang={pickLang} icon={ICON.plus} title={L('owner.suTitle')} help={L('owner.suHelp')}>
        <label htmlFor="f_bname" className={s.labelFirst}>{L('owner.bizName')}</label>
        <input id="f_bname" className={s.input} type="text" maxLength={40} autoComplete="organization" value={bname} onChange={(e) => setBname(e.target.value)} />
        <p role="alert" className={s.fieldAlert}>{has('businessName') ? L('owner.suNeedBiz') : ''}</p>
        <label htmlFor="f_oname" className={s.labelTight}>{L('owner.yourName')}</label>
        <input id="f_oname" className={s.input} type="text" maxLength={40} autoComplete="name" value={oname} onChange={(e) => setOname(e.target.value)} />
        <p role="alert" className={s.fieldAlert}>{has('ownerName') ? L('owner.suNeedName') : ''}</p>
        <label htmlFor="f_phone" className={s.labelTight}>{L('owner.phoneLbl')}</label>
        {phoneField('f_phone', phone, setPhone)}
        <p role="alert" className={s.fieldAlert}>{has('phone') ? L('owner.suNeedPhone') : ''}</p>
        {!catGiven && (
        <>
        <label htmlFor="f_cat" className={s.catLbl}>{L('owner.catLbl')}</label>
        <div className={s.authPick}>
          <select id="f_cat" className={`${s.input} ${s.catSelect}`} value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="" disabled>{L('owner.catChoose')}</option>
            {CATS.map(([v, k]) => <option key={v} value={v}>{L(k)}</option>)}
          </select>
          <svg className={s.authCaret} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </div>
        {cat === 'other' && (
          <>
            <label htmlFor="f_catother" className={s.labelTight}>{L('owner.catOtherLbl')}</label>
            <input id="f_catother" className={s.input} type="text" maxLength={40} autoComplete="off" placeholder={L('owner.catOtherPh')} value={catOther} onChange={(e) => setCatOther(e.target.value)} />
            <p role="alert" className={s.fieldAlert}>{has('categoryOther') ? L('owner.catOtherNeed') : ''}</p>
          </>
        )}
        </>
        )}
        <label htmlFor="f_agphone" className={s.labelFirst}>{L('owner.agLbl')}</label>
        {phoneField('f_agphone', agphone, setAgphone)}
        <p role="alert" className={s.fieldAlert}>{has('agentPhone') ? L('owner.agBad') : ''}</p>
        <p className={s.noteTight}>{L('owner.agHelp')}</p>
        <button type="button" role="checkbox" aria-checked={agree} className={s.check} onClick={() => setAgree(!agree)}>
          <span className={s.box} aria-hidden="true">{agree && <Svg d={ICON.tick} size={16} color="#fff" width={3} />}</span>
          <span>{L('owner.agreeText')}</span>
        </button>
        {/* The front site's /terms and /privacy pages, in a new tab so the form is kept. */}
        <p className={s.legalLinks}>
          <a href="/terms" target="_blank" rel="noopener noreferrer">{L('legal.terms')}</a>
          <span aria-hidden="true"> · </span>
          <a href="/privacy" target="_blank" rel="noopener noreferrer">{L('legal.privacy')}</a>
        </p>
        <p role="alert" className={s.alert} style={{ marginTop: 4 }}>{has('agree') ? L('owner.suNeedAgree') : error}</p>
        <button type="button" data-enter className={s.cta} style={{ marginTop: 6 }} aria-busy={busy} onClick={doSignup}>{L('owner.suBtn')}</button>
        <button type="button" className={s.ghost} onClick={() => go('signin')}>{L('owner.suHave')}</button>
      </Frame>
    );
  }

  return (
    <Frame lang={lang} onLang={pickLang} icon={ICON.building} title={L('owner.siTitle')} help={L('owner.siHelp')}>
      <label htmlFor="f_phone" className={s.label}>{L('owner.phoneLbl')}</label>
      {phoneField('f_phone', phone, setPhone, doSignin)}
      <label htmlFor="f_pin" className={s.label}>{L('owner.pinLbl')}</label>
      <input id="f_pin" className={s.pin} type="password" inputMode="numeric" maxLength={6} autoComplete="current-password" placeholder="------"
        value={pin} onChange={(e) => setPin(digits(e.target.value, 6))} onKeyDown={onEnter(doSignin)} />
      <p role="alert" className={s.alert}>{error}</p>
      <p role="status" className={s.status}>{toast}</p>
      <button type="button" data-enter className={s.cta} aria-busy={busy} aria-disabled={locked} onClick={doSignin}>{L('owner.siBtn')}</button>
      <button type="button" className={s.ghost} onClick={() => go('forgot')}>{L('owner.siForgot')}</button>
      <div className={s.divider} />
      <p className={s.lead}>{L('owner.siNew')}</p>
      <button type="button" className={s.outline} onClick={() => go('signup')}>{L('owner.siCreate')}</button>
      <p className={s.note}>{L('owner.siStaffNote')}</p>
      <p className={s.noteTight}>{L('owner.siMgrNote')}</p>
    </Frame>
  );
}
