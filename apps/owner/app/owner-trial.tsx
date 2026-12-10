'use client';

import { useState } from 'react';
import { OROMO_WEEKDAYS } from '@temelash/ethiopian-calendar';
import type { Lang } from '@temelash/i18n';
import { ApiFailure, authed } from '@temelash/ui';
import { formatDay } from './owner-more';
import type { Claim, PayTo } from './owner-pay';
import { IC, Icon, useLoad, type Lfn } from './owner-ui';
import s from './app.module.css';
import { Choice } from './choice';

/**
 * Owner trial, invoice, lock and renew screens from the refreshed prototype (DECISIONS 2026-11-23):
 * the Today banner, the invoice, the lock screen while the shop is paused for an unpaid plan, and
 * "Ask for more time". Cash only and the 7 grace days stay (DECISIONS 2026-11-06), so the canvas's
 * Telebirr, CBE Birr and bank rows are not shown. The `-work` motion only, as in the rest of the app.
 */

const RED = '#b3261e';
const CARD = { boxSizing: 'border-box', borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' } as const;
const DASH = '1.5px dashed #e3d3c1';
const WARN = 'M12 8v5M12 16.5v.01M12 3l10 18H2z';
const SHIELD = 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z';
const LOCK = 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z';

export interface Stats { stamps: number; customers: number; rewards: number; cameBack: number; best: { weekday: number; stamps: number } | null }
export interface Bill {
  status: string; billing: string; plan: string | null; branches: number | null; fee: number; balance: number; dueOn: string | null;
  trialEndsAt: string | null; graceEndsOn: string | null; pausedUnpaid: boolean; graceDays: number; yearEnds: string;
  payTo: PayTo; claims: Claim[];
  kind: 'pilot' | 'trial' | 'renew'; invoiceNo: string | null; extended: boolean; ask: { days: number; at: string } | null; stats: Stats;
}
export interface Lock { locked: boolean; kind?: 'trial' | 'renew' | 'pilot'; endedOn?: string | null; stats?: Stats; ask?: { days: number; at: string } | null }

const birr = (L: Lfn, n: number) => L('owner.birr', { a: n.toLocaleString('en-US') });
const dayOf = (lang: Lang, iso: string) => formatDay(new Date(iso.length === 10 ? iso + 'T12:00:00+03:00' : iso), lang);
/** A weekday name, 0 = Sunday (Oromo from the calendar package, as on Opening hours). */
const weekday = (lang: Lang, dow: number) => (lang === 'om' ? OROMO_WEEKDAYS[dow] : new Date(Date.UTC(2026, 0, 4 + dow)).toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'long', timeZone: 'UTC' }));
const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000) - 1);
const waiting = (b: Bill) => b.claims.find((c) => c.status === 'waiting') ?? null;
const lastRejected = (b: Bill) => (b.claims[0]?.status === 'rejected' ? b.claims[0] : null);

function KvCard({ rows, mt = 10 }: { rows: Array<[string, string, string?]>; mt?: number }) {
  return (
    <div style={{ ...CARD, marginTop: mt, padding: '4px 16px' }}>
      {rows.map(([k, v, c], i) => (
        <div key={k} className={s.kvLine} style={{ borderTop: i ? DASH : 'none' }}>
          <span style={{ color: '#2f4a46' }}>{k}</span><span style={{ fontWeight: 700, color: c ?? '#0f3d3a', textAlign: 'right' }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

function Note({ icon, color = '#0f3d3a', border, title, text, sub }: { icon: string; color?: string; border?: string; title?: string; text: string; sub?: string }) {
  return (
    <div style={{ ...CARD, marginTop: 12, padding: 14, border }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ flex: 'none' }}><Icon d={icon} size={22} color={color} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          {title && <div style={{ fontSize: 15, lineHeight: '20px', fontWeight: 700, color }}>{title}</div>}
          <p style={{ margin: title ? '4px 0 0' : 0, fontSize: 14, lineHeight: '20px', color: '#0f3d3a', wordBreak: 'break-word' }}>{text}</p>
          {sub && <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{sub}</p>}
        </div>
      </div>
    </div>
  );
}

/** "What your shop got": a list on the invoice, tiles on the lock screen. */
function statRows(L: Lfn, st: Stats): Array<[string, string]> {
  return [[L('owner.lkStamps'), String(st.stamps)], [L('owner.lkCust'), String(st.customers)], [L('owner.lkRew'), String(st.rewards)], [L('owner.lkBack'), `${st.cameBack}%`]];
}

/** Payment sent and waiting, or the last one refused, as on the invoice and lock boards. */
function ClaimNote({ L, lang, bill }: { L: Lfn; lang: Lang; bill: Bill }) {
  const w = waiting(bill);
  if (w) return <Note icon={IC.check} border="1.5px solid #0f3d3a" title={L('owner.spCardT')} text={`${birr(L, w.amount)} · ${dayOf(lang, w.paidOn)}`} sub={L('owner.spCardWait')} />;
  const r = lastRejected(bill);
  if (r) return <Note icon={WARN} color={RED} border={`1.5px solid ${RED}`} title={L('owner.spRejT')} text={r.reason ?? ''} sub={`${birr(L, r.amount)} · ${dayOf(lang, r.paidOn)}`} />;
  return null;
}

// ---------------------------------------------------------------- Today banner
/** OwnTrialToday / OwnRenewToday: the trial's days left, or time to renew, with "See my invoice". Owners only. */
export function TrialBanner({ L, lang, onInvoice }: { L: Lfn; lang: Lang; onInvoice: () => void }) {
  const p = useLoad<Bill>('/owner/plan');
  const b = p.data;
  if (!b || b.pausedUnpaid || b.graceEndsOn) return null; // grace and pause have their own rows and screen
  const trialLive = b.kind === 'trial' && b.billing === 'btrial' && !!b.trialEndsAt;
  const renewOpen = b.kind === 'renew' && (b.billing === 'due' || b.billing === 'partial') && !!b.dueOn;
  if (!trialLive && !renewOpen) return null;
  const sent = !!waiting(b);
  const left = trialLive ? daysLeft(b.trialEndsAt!) : 0;
  const soon = (trialLive && left <= 3) || renewOpen;
  const ends = trialLive ? dayOf(lang, new Date(Date.parse(b.trialEndsAt!) - 1000).toISOString()) : '';
  const title = sent ? L('owner.spBanT') : renewOpen ? L('owner.rnBanT')
    : left === 0 ? L('owner.trBanLast') : b.extended ? L('owner.trBanTExt', { a: left }, left) : L('owner.trBanT', { a: left }, left);
  const sub = sent ? L('owner.trBanWaitS') : renewOpen ? L('owner.rnAttnSub', { a: dayOf(lang, b.dueOn!) })
    : b.extended ? L('owner.trBanSExt', { a: ends }) : L('owner.trBanS', { a: ends, b: b.graceDays });
  const color = soon && !sent ? RED : '#0f3d3a';
  return (
    <div style={{ ...CARD, marginTop: 12, padding: 16, border: soon && !sent ? `1.5px dashed ${RED}` : '1.5px dashed #9a9a9a' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span style={{ flex: 'none' }}><Icon d={IC.clock} size={24} color="#2f4a46" /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, lineHeight: '20px', fontWeight: 700, color }}>{title}</div>
          <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{sub}</p>
        </div>
      </div>
      <button type="button" className={s.outline} style={{ marginTop: 12, minHeight: 46 }} onClick={onInvoice}>{L('owner.trSeeInv')}</button>
    </div>
  );
}

// ---------------------------------------------------------------- invoice
/** OwnTrialInvoice / OwnRenewInvoice: the bill, how to pay, what the shop got, and the two actions. */
export function InvoiceScreen({ L, lang, onPay, onAsk, reloadKey }: { L: Lfn; lang: Lang; onPay: (amount: number) => void; onAsk: () => void; reloadKey: number }) {
  const p = useLoad<Bill>(`/owner/plan?r=${reloadKey}`);
  const b = p.data;
  if (!b) return null;
  return <InvoiceBody L={L} lang={lang} bill={b} onPay={onPay} onAsk={onAsk} />;
}

function InvoiceBody({ L, lang, bill: b, onPay, onAsk, big }: { L: Lfn; lang: Lang; bill: Bill; onPay: (amount: number) => void; onAsk: () => void; big?: boolean }) {
  const late = b.pausedUnpaid || !!b.graceEndsOn || (!!b.dueOn && b.dueOn < new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10));
  const sent = waiting(b);
  const planName = b.plan === 'full' ? L('owner.plFull') : b.plan === 'starter' ? L('owner.plStarter') : L('owner.plPilot');
  const trial = b.kind === 'trial';
  return (
    <>
      <ClaimNote L={L} lang={lang} bill={b} />
      <div style={{ ...CARD, marginTop: big ? 14 : 6, padding: 18, border: big ? '1.5px solid #0f3d3a' : undefined }}>
        <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#56625f' }}>{L('owner.invNoLbl')} {b.invoiceNo ?? ''}</div>
        <div style={{ marginTop: big ? 4 : 6, fontSize: big ? 36 : 34, lineHeight: big ? '42px' : '40px', fontWeight: 700, color: '#0f3d3a' }}>{birr(L, b.balance)}</div>
        {b.dueOn && <div style={{ marginTop: big ? 2 : 4, fontSize: 14, lineHeight: '20px', fontWeight: 700, color: RED }}>{late ? L('owner.invDueLate', { a: dayOf(lang, b.dueOn) }) : L('owner.invDue', { a: dayOf(lang, b.dueOn) })}</div>}
      </div>
      <KvCard rows={[
        [L('owner.plPlanK'), planName],
        [L('owner.plBrK'), L('owner.plBr', { a: b.branches ?? 1 }, b.branches ?? 1)],
        ...(b.dueOn ? [[L('owner.invYearK'), L('owner.invYear', { a: dayOf(lang, b.dueOn), b: dayOf(lang, b.yearEnds) })] as [string, string]] : []),
        [L('owner.invStatusK'), sent ? L('owner.spCardT') : L('owner.invUnpaid')],
        [L('owner.invTotalK'), birr(L, b.balance)],
      ]} />
      {b.ask && <Note icon={IC.clock} text={L('owner.lkAskWait', { a: b.ask.days })} />}
      <div className={s.section}>{L('owner.invHowT')}</div>
      <KvCard mt={0} rows={[[L('owner.soCash'), b.payTo.cash || L('owner.payToNone')]]} />
      <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.invHowNote')}</p>
      {!big && (
        <>
          <div className={s.section}>{trial ? L('owner.invGotLbl') : L('owner.rnGotLbl')}</div>
          <KvCard mt={0} rows={statRows(L, b.stats)} />
        </>
      )}
      <PayButtons L={L} bill={b} onPay={onPay} onAsk={onAsk} />
    </>
  );
}

function PayButtons({ L, bill: b, onPay, onAsk }: { L: Lfn; bill: Bill; onPay: (amount: number) => void; onAsk: () => void }) {
  const sent = !!waiting(b);
  const rejected = !sent && !!lastRejected(b);
  return (
    <>
      <button type="button" className={s.cta} style={{ marginTop: 18, background: sent ? '#d9c9b5' : '#0f3d3a' }} disabled={sent || b.balance <= 0} onClick={() => onPay(b.balance)}>
        {sent ? L('owner.spBanT') : rejected ? L('owner.spSubmitAgain') : L('owner.spSubmit')}
      </button>
      {b.kind === 'trial' && (
        <button type="button" className={s.outline} style={{ marginTop: 8, minHeight: 48 }} disabled={!!b.ask} onClick={onAsk}>{b.ask ? L('owner.lkAskAgain') : L('owner.trAskBtn')}</button>
      )}
    </>
  );
}

// ---------------------------------------------------------------- lock screen
/**
 * OwnTrialLocked / OwnRenewLocked / OwnTrialManager: covers the app while the shop is paused for an
 * unpaid plan. Owners see the bill and can pay or ask for time; managers are told to ask the owner.
 */
export function LockScreen({ L, lang, isMgr, lock, onPay, onAsk, reloadKey }: { L: Lfn; lang: Lang; isMgr: boolean; lock: Lock; onPay: (amount: number) => void; onAsk: () => void; reloadKey: number }) {
  const bill = useLoad<Bill>(isMgr ? null : `/owner/plan?r=${reloadKey}`);
  const help = useLoad<{ phone: string | null }>('/owner/help');
  const renew = lock.kind === 'renew';
  const ended = lock.endedOn ? dayOf(lang, lock.endedOn) : '';
  const title = isMgr ? L('owner.lkMgrT') : renew ? L('owner.rnLkT') : L('owner.lkT');
  const sub = isMgr ? (renew ? L('owner.rnMgrSub') : L('owner.lkMgrSub')) : renew ? L('owner.rnLkSub', { a: ended }) : L('owner.lkSub', { a: ended });
  const st = lock.stats;
  const phone = help.data?.phone;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="lkTitle" className="tc-fade" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', background: '#fbf3ea' }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', boxSizing: 'border-box', padding: '22px 23px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 'none', display: 'inline-flex', width: 48, height: 48, borderRadius: '50%', border: `2.5px solid ${RED}`, background: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Icon d={LOCK} size={24} color={RED} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 id="lkTitle" style={{ margin: 0, fontSize: 19, lineHeight: '24px', fontWeight: 700, color: '#0f3d3a' }}>{title}</h1>
          </div>
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '20px', color: '#2f4a46' }}>{sub}</p>

        {isMgr && (
          <div style={{ ...CARD, marginTop: 14, padding: 16, border: '1.5px solid #0f3d3a' }}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: '#0f3d3a' }}>{L('owner.lkMgrText')}</p>
          </div>
        )}
        {!isMgr && bill.data && <InvoiceBody L={L} lang={lang} bill={bill.data} onPay={onPay} onAsk={onAsk} big />}

        {st && (
          <>
            <div className={s.section} style={{ marginTop: 20 }}>{renew ? L('owner.rnGotLbl') : L('owner.lkGotLbl')}</div>
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {statRows(L, st).map(([l, v]) => (
                <div key={l} style={{ ...CARD, padding: '12px 14px' }}>
                  <div style={{ fontSize: 24, lineHeight: '28px', fontWeight: 700, color: '#0f3d3a' }}>{v}</div>
                  <div style={{ marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{l}</div>
                </div>
              ))}
            </div>
            {st.best && <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.lkBest', { a: weekday(lang, st.best.weekday), b: st.best.stamps })}</p>}
          </>
        )}
        <div style={{ ...CARD, marginTop: 14, padding: 14 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ flex: 'none' }}><Icon d={SHIELD} size={22} color="#2f4a46" /></span>
            <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: '#2f4a46' }}>{L('owner.lkSafe')}</p>
          </div>
        </div>
        {phone && (
          <a href={`tel:${phone.replace(/\s+/g, '')}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', minHeight: 44, marginTop: 6, padding: '6px 12px', fontSize: 14, lineHeight: '20px', color: '#2f4a46', textDecoration: 'underline' }}>
            {L('owner.trHelpCall', { a: phone })}
          </a>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- ask for more time
/** "Ask for more time": 7, 14 or 30 days and an optional reason. */
export function AskSheet({ L, onClose, onSent }: { L: Lfn; onClose: () => void; onSent: (m: string) => void }) {
  const [days, setDays] = useState(0);
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!days) return setErr(L('owner.trErrDays'));
    setBusy(true);
    try {
      await authed('owner', 'POST', '/owner/trial/ask', { days, why });
      onSent(L('owner.trAskToast'));
    } catch (e) {
      setErr(e instanceof ApiFailure && e.code === 'ask_open' ? L('owner.lkAskAgain') : L('common.offline'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`${s.dim} tc-fade`} onClick={onClose}>
      <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-labelledby="askTitle" onClick={(e) => e.stopPropagation()}>
        <h2 id="askTitle" className={s.h1} style={{ fontSize: 20 }}>{L('owner.shAskT')}</h2>
        <p className={s.help}>{L('owner.shAskSub')}</p>
        <div className={s.label}>{L('owner.shAskLbl')}</div>
        <Choice label={L('owner.shAskLbl')} value={days} onChange={(n) => { setDays(n); setErr(''); }} options={[7, 14, 30].map((n) => [n, L('owner.shDays', { a: n })] as const)} />
        <label className={s.label} htmlFor="ask-why">{L('owner.shAskWhyLbl')}</label>
        <input id="ask-why" className={s.input} value={why} maxLength={200} autoComplete="off" placeholder={L('owner.shAskWhyPh')} onChange={(e) => setWhy(e.target.value)} />
        <p role="alert" className={s.alert}>{err}</p>
        <button type="button" className={s.cta} disabled={busy} onClick={send}>{L('owner.shSend')}</button>
        <button type="button" className={s.ghost} onClick={onClose}>{L('owner.cancel')}</button>
      </div>
    </div>
  );
}
