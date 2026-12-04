'use client';

import { useEffect, useState } from 'react';
import { formatEthiopianDate, type Lang as CalLang } from '@temelash/ethiopian-calendar';
import type { Lang } from '@temelash/i18n';
import { ApiFailure, authed } from '@temelash/ui';
import { formatDay, formatWhen } from './owner-more';
import { IC, Icon, Row, useLoad, type Lfn } from './owner-ui';
import { ClaimsList, PayToCard, type Claim, type PayTo } from './owner-pay';
import s from './app.module.css';

/** OwnPlan, messages from Join Debo, my requests, and shop news (OwnNews, OwnCompose). */

// ---------------------------------------------------------------- OwnPlan* (owners only)
interface PlanData {
  financeYear: number; status: string; trialEndsAt: string | null; plan: string | null; branches: number | null; fee: number; paid: number; balance: number;
  dueOn: string | null; billing: string; coversUntil: string | null; payments: Array<{ receiptNo: string; amount: number; method: string; reference: string | null; at: string }>;
  payTo: PayTo; claims: Claim[]; graceEndsOn: string | null; pausedUnpaid: boolean;
}
export function PlanScreen({ L, lang, onPay, onInvoice }: { L: Lfn; lang: Lang; onPay: (amount: number) => void; onInvoice: () => void }) {
  const p = useLoad<PlanData>('/owner/plan');
  if (!p.data) return null;
  const d = p.data;
  const birr = (n: number) => L('owner.birr', { a: n.toLocaleString('en-US') });
  const day = (iso: string) => formatDay(new Date(iso.length === 10 ? iso + 'T12:00:00+03:00' : iso), lang);
  const eth = (fy: number, m: number, dd: number) => formatEthiopianDate({ year: fy, month: m, day: dd }, lang as CalLang);
  const paid = d.billing === 'paid' || d.billing === 'pilot';
  const trial = d.billing === 'btrial' && d.trialEndsAt;
  const daysLeft = trial ? Math.max(0, Math.ceil((Date.parse(d.trialEndsAt!) - Date.now()) / 86_400_000)) : 0;
  // A trial or year left unpaid: the grace days, or paused until a payment is approved (DECISIONS.md, 2026-11-06).
  const title = d.pausedUnpaid ? L('owner.plPausedT') : d.graceEndsOn ? L('owner.plGraceT') : paid ? L('owner.plPaidT') : trial ? L('owner.plTrialT', { a: daysLeft }) : L('owner.plDueT');
  const text = d.pausedUnpaid ? L('owner.plPausedText', { a: birr(d.balance) }) : d.graceEndsOn ? L('owner.plGraceText', { a: birr(d.balance), b: day(d.graceEndsOn) })
    : paid ? (d.coversUntil ? L('owner.plCovers', { a: day(d.coversUntil) }) : '') : trial ? L('owner.plTrialText', { a: day(d.trialEndsAt!), b: birr(d.fee) }) : d.dueOn ? L('owner.plDueText', { a: birr(d.balance), b: day(d.dueOn) }) : L('owner.plDueNow', { a: birr(d.balance) });
  const planName = d.plan === 'full' ? L('owner.plFull') : d.plan === 'starter' ? L('owner.plStarter') : L('owner.plPilot');
  const method = (m: string) => ({ telebirr: L('owner.soTele'), cbe_birr: L('owner.payCbe'), cash: L('owner.soCash'), bank: L('owner.payBank') }[m] ?? m);
  const rows: Array<[string, string]> = [[L('owner.plPlanK'), planName], [L('owner.plBrK'), L('owner.plBr', { a: d.branches ?? 1 }, d.branches ?? 1)], [L('owner.plPriceK'), birr(d.fee)], [L('owner.plPaidK'), birr(d.paid)], [L('owner.plBalK'), birr(d.balance)]];
  return (
    <>
      <div style={{ marginTop: 14, textAlign: 'center' }}>
        <div className={s.planIcon}><Icon d={paid ? IC.check : IC.clock} size={36} color={d.pausedUnpaid || d.graceEndsOn ? '#b3261e' : '#333'} /></div>
        <h1 className={s.planTitle}>{title}</h1>
        <p className={s.help}>{text}</p>
      </div>
      <div className={s.kvCard} style={{ marginTop: 16 }}>{rows.map(([k, v]) => <div key={k} className={s.kvLine}><span style={{ color: '#444' }}>{k}</span><span style={{ fontWeight: 700, color: '#333', textAlign: 'right' }}>{v}</span></div>)}</div>
      {paid && d.plan !== 'pilot' && (
        <>
          <div className={s.section}>{L('owner.plNextLbl')}</div>
          <div className={`${s.card} ${s.pad}`} style={{ marginTop: 0 }}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: '#333' }}>{L('owner.plNextText', { a: eth(d.financeYear, 9, 1), b: eth(d.financeYear, 11, 1), c: eth(d.financeYear + 1, 10, 30) })}</p>
          </div>
        </>
      )}
      <div className={s.section}>{L('owner.plHistLbl')}</div>
      {d.payments.length ? (
        <div className={s.kvCard}>{d.payments.map((x) => <div key={x.receiptNo} className={s.kvLine}><span style={{ color: '#444' }}>{day(x.at)} · {method(x.method)}</span><span style={{ fontWeight: 700, color: '#333', textAlign: 'right' }}>{birr(x.amount)}</span></div>)}</div>
      ) : <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.plNoPay')}</p>}
      <ClaimsList L={L} lang={lang} claims={d.claims} />
      {d.balance > 0 && d.plan !== 'pilot' && <PayToCard L={L} payTo={d.payTo} onPay={() => onPay(d.balance)} />}
      {d.balance > 0 && d.plan !== 'pilot' && <button type="button" className={s.outline} onClick={onInvoice}>{L('owner.trSeeInv')}</button>}
    </>
  );
}

// ---------------------------------------------------------------- OwnInbox, OwnMessage, OwnMyRequests, OwnNews* (owners only)
interface InboxMsg { id: string; title: string; body: string; at: string; action: 'plan' | 'standorder' | null; actionRef: string | null; unread?: boolean }
export function Inbox({ L, lang, onOpen }: { L: Lfn; lang: Lang; onOpen: (id: string) => void }) {
  const r = useLoad<{ unread: number; messages: InboxMsg[] }>('/owner/inbox');
  if (!r.data) return null;
  return (
    <>
      <p className={s.help}>{L('owner.ibHelp')}</p>
      {r.data.messages.length === 0 && <p className={s.muted} style={{ marginTop: 12 }}>{L('owner.ibEmpty')}</p>}
      {r.data.messages.length > 0 && (
        <ul className={`${s.card} ${s.rows}`}>
          {r.data.messages.map((m) => <Row key={m.id} icon={IC.mega} title={m.title} sub={formatWhen(new Date(m.at), lang)} onClick={() => onOpen(m.id)} right={m.unread ? <span className={s.newTag}>{L('owner.ibNew')}</span> : undefined} />)}
        </ul>
      )}
    </>
  );
}

export function MessageScreen({ L, lang, id, onPlan, onOrder, onRead }: { L: Lfn; lang: Lang; id: string; onPlan: () => void; onOrder: (id: string) => void; onRead: () => void }) {
  const r = useLoad<InboxMsg>(`/owner/inbox/${id}`);
  useEffect(() => { if (r.data) onRead(); }, [r.data, onRead]);
  if (!r.data) return null;
  return (
    <>
      <div style={{ marginTop: 6, fontSize: 13, color: '#595959' }}>{formatDay(new Date(r.data.at), lang)}</div>
      <h1 className={s.msgTitle}>{r.data.title}</h1>
      <div className={`${s.card} ${s.pad}`}><p style={{ margin: 0, fontSize: 15, lineHeight: '22px', color: '#333', whiteSpace: 'pre-wrap' }}>{r.data.body}</p></div>
      {r.data.action === 'plan' && <button type="button" className={s.cta} style={{ marginTop: 18 }} onClick={onPlan}>{L('owner.mnPlan')}</button>}
      {r.data.action === 'standorder' && r.data.actionRef && <button type="button" className={s.cta} style={{ marginTop: 18 }} onClick={() => onOrder(r.data!.actionRef!)}>{L('owner.soSeeOrder')}</button>}
    </>
  );
}

const REQ_TITLE: Record<string, string> = { closing: 'owner.mrCloseT', lost_phone: 'owner.mrLostT', deletion: 'owner.mrDelT', privacy: 'owner.mrDelT', stand_order: 'owner.mrStandT' };
export function MyRequests({ L, lang, onOrder }: { L: Lfn; lang: Lang; onOrder: (id: string) => void }) {
  const r = useLoad<Array<{ id: string; type: string; createdAt: string; status: 'waiting' | 'progress' | 'done'; payload: Record<string, unknown> }>>('/owner/requests');
  if (!r.data) return null;
  const st = { waiting: 'owner.mrWait', progress: 'owner.mrWork', done: 'owner.mrOk' } as const;
  return (
    <>
      <p className={s.help}>{L('owner.mrHelp')}</p>
      {r.data.length === 0 && <p className={s.muted} style={{ marginTop: 12 }}>{L('owner.mrEmpty')}</p>}
      {r.data.length > 0 && (
        <ul className={`${s.card} ${s.rows}`}>
          {r.data.map((q) => <Row key={q.id} icon={IC.log} title={L(REQ_TITLE[q.type] ?? 'owner.mrCloseT', { a: String(q.payload.code ?? '') })} sub={formatWhen(new Date(q.createdAt), lang)} onClick={q.type === 'stand_order' && typeof q.payload.orderId === 'string' ? () => onOrder(q.payload.orderId as string) : undefined} right={<span className={q.status === 'done' ? s.muted : s.newTag}>{L(st[q.status])}</span>} />)}
        </ul>
      )}
    </>
  );
}

interface NewsState { perWeek: number; left: number; audience: { all: number; near: number; quiet: number }; past: Array<{ id: string; audience: string; texts: Record<string, { title: string; body: string }>; recipients: number; at: string }> }
const AUD_KEY = { all: 'owner.audAll', near: 'owner.audNear', quiet: 'owner.audQuiet' } as const;
export function News({ L, lang, onWrite }: { L: Lfn; lang: Lang; onWrite: () => void }) {
  const r = useLoad<NewsState>('/owner/news');
  const [toast, setToast] = useState('');
  if (!r.data) return null;
  const n = r.data;
  const pick = (x: NewsState['past'][number]) => x.texts[lang] ?? x.texts.en ?? x.texts.am ?? x.texts.om ?? { title: '', body: '' };
  return (
    <>
      <p className={s.help}>{L('owner.nwHelp')}</p>
      <div className={`${s.card} ${s.pad}`} style={{ marginTop: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#333' }}>{n.left > 0 ? L('owner.nwLeft', { a: n.left }) : L('owner.nwNone')}</div>
        <div style={{ marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#555' }}>{n.left > 0 ? L('owner.nwLeftS') : L('owner.nwNoneS')}</div>
        <button type="button" className={s.cta} style={{ marginTop: 12, background: n.left > 0 ? '#333' : '#c9c9c9', color: n.left > 0 ? '#fff' : '#444' }} onClick={() => (n.left > 0 ? onWrite() : setToast(L('owner.nwNoneToast')))}>{L('owner.nwWrite')}</button>
        {toast && <p className={s.muted} role="status" style={{ marginTop: 8 }}>{toast}</p>}
      </div>
      <div className={s.section}>{L('owner.nwPast')}</div>
      {n.past.length === 0 && <p className={s.muted} style={{ marginTop: 8 }}>{L('owner.nwPastEmpty')}</p>}
      {n.past.map((x) => (
        <div key={x.id} className={s.card} style={{ marginTop: 8, padding: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#333' }}>{pick(x).title}</div>
          <div style={{ marginTop: 2, fontSize: 14, lineHeight: '20px', color: '#444' }}>{pick(x).body}</div>
          <div style={{ marginTop: 6, fontSize: 13, color: '#595959' }}>{L('owner.nwSentLine', { a: formatWhen(new Date(x.at), lang), b: x.recipients })}</div>
        </div>
      ))}
      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.nwAuto')}</div>
      <div className={s.kvCard}>
        {(['am1', 'am2', 'am3'] as const).map((k) => (
          <div key={k} className={s.kvLine} style={{ display: 'block' }}>
            <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#333' }}>{L(`owner.${k}`)}</div>
            <div style={{ fontSize: 13, lineHeight: '18px', color: '#555' }}>{L(`owner.${k}s`)}</div>
          </div>
        ))}
      </div>
      <p className={s.muted} style={{ margin: '12px 0 0' }}>{L('owner.nwConsent')}</p>
    </>
  );
}

/** OwnNewsCompose, OwnNewsPreview, OwnNewsSent: write in one language or more (any; DECISIONS 2026-11-26), check, send. */
export function Compose({ L, shopName, onDone, startAud = 'all' }: { L: Lfn; shopName: string; onDone: () => void; startAud?: 'all' | 'near' | 'quiet' }) {
  const r = useLoad<NewsState>('/owner/news');
  const [aud, setAud] = useState<'all' | 'near' | 'quiet'>(startAud);
  const [wl, setWl] = useState<Lang>('en');
  const [texts, setTexts] = useState<Record<Lang, { title: string; body: string }>>({ en: { title: '', body: '' }, am: { title: '', body: '' }, om: { title: '', body: '' } });
  const [step, setStep] = useState<'write' | 'check' | 'sent'>('write');
  const [err, setErr] = useState<{ t?: boolean; b?: boolean }>({});
  const [sentN, setSentN] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState('');
  if (!r.data) return null;
  const n = r.data;
  const names: Record<Lang, string> = { en: 'English', am: 'አማርኛ', om: 'Afaan Oromoo' };
  const cur = texts[wl];
  const set = (k: 'title' | 'body', v: string) => setTexts((x) => ({ ...x, [wl]: { ...x[wl], [k]: v } }));
  const own = (l: Lang) => !!texts[l].title.trim() && !!texts[l].body.trim();
  // The text customers in an unwritten language see: the first one written (English, then Amharic, then Oromo).
  const base = (['en', 'am', 'om'] as Lang[]).find(own) ?? null;
  const shown = (l: Lang) => (own(l) ? texts[l] : base ? texts[base] : texts[l]);
  const count = n.audience[aud];
  if (step === 'sent') {
    return (
      <>
        <div style={{ marginTop: 22, textAlign: 'center' }}>
          <div className={`${s.sentIcon} tc-slam-work`}><Icon d={IC.check} size={40} color="#fff" /></div>
          <h1 className={s.sentTitle}>{L('owner.nsTitle')}</h1>
          <p style={{ margin: '8px 0 0', fontSize: 15, lineHeight: '22px', color: '#444' }}>{L('owner.nsSub', { a: sentN })}</p>
        </div>
        <button type="button" className={s.cta} style={{ marginTop: 24 }} onClick={onDone}>{L('owner.done')}</button>
      </>
    );
  }
  if (step === 'check') {
    const send = async () => {
      setBusy(true);
      setSendErr('');
      try {
        const body = Object.fromEntries((['en', 'am', 'om'] as Lang[]).filter(own).map((l) => [l, { title: texts[l].title.trim(), body: texts[l].body.trim() }]));
        const res = await authed<{ recipients: number }>('owner', 'POST', '/owner/news', { audience: aud, texts: body });
        setSentN(res.recipients);
        setStep('sent');
      } catch (e) {
        // Say why: the weekly limit, or no connection.
        setSendErr(e instanceof ApiFailure && e.code === 'news_limit' ? L('owner.nwNoneToast') : L('common.offline'));
      } finally {
        setBusy(false);
      }
    };
    const rows: Array<[string, string]> = [[L('owner.npTo'), L(AUD_KEY[aud])], [L('owner.npCount'), String(count)], [L('owner.npLeft'), L('owner.npLeftV', { a: Math.max(0, n.left - 1) })]];
    return (
      <>
        <h1 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700, color: '#333' }}>{L('owner.npTitle')}</h1>
        <p className={s.help}>{L('owner.npHelp')}</p>
        <div className={s.kvCard} style={{ marginTop: 12 }}>
          {rows.map(([k, v]) => <div key={k} className={s.kvLine}><span style={{ color: '#444' }}>{k}</span><span style={{ fontWeight: 700, color: '#333', textAlign: 'right' }}>{v}</span></div>)}
        </div>
        <div className={s.section}>{L('owner.nwPreview')}</div>
        {(['en', 'am', 'om'] as Lang[]).map((l) => (
          <div key={l} className={s.card} style={{ marginTop: 8, padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: 13, letterSpacing: 0.6, color: '#595959' }}>{names[l]}</div>
            <div style={{ marginTop: 4, fontSize: 15, fontWeight: 700, color: '#333' }}>{shown(l).title}</div>
            <div style={{ marginTop: 2, fontSize: 14, lineHeight: '20px', color: '#444' }}>{shown(l).body}</div>
            <div style={{ marginTop: 6, fontSize: 13, color: '#555' }}>{own(l) ? L('owner.npOwn') : L('owner.npFallbackAny', { a: base ? names[base] : '' })}</div>
          </div>
        ))}
        <p className={s.muted} style={{ margin: '14px 0 0' }}>{L('owner.npCannotUndo')}</p>
        <p role="alert" className={s.alert}>{sendErr}</p>
        <button type="button" className={s.cta} style={{ marginTop: 8 }} aria-busy={busy} disabled={busy} onClick={send}>{L('owner.npSend', { a: count })}</button>
      </>
    );
  }
  // Any one language written in full is enough; otherwise point at what is missing in the one shown.
  const review = () => {
    if (base) { setErr({}); setStep('check'); return; }
    setErr({ t: !cur.title.trim(), b: !cur.body.trim() });
  };
  return (
    <>
      <div className={s.section} style={{ marginTop: 6 }}>{L('owner.nwAudience')}</div>
      <div className={s.chips} style={{ marginTop: 0 }}>{(['all', 'near', 'quiet'] as const).map((a) => <button key={a} type="button" className={s.chip} aria-pressed={aud === a} onClick={() => setAud(a)}>{L(AUD_KEY[a])}</button>)}</div>
      <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '20px', color: '#444' }}>{aud === 'quiet' ? L('owner.audCountQuiet', { a: count }) : L('owner.audCount', { a: count })}</p>
      <div className={s.section} style={{ marginTop: 18 }}>{L('owner.cdLangLbl')}</div>
      <div className={s.chips} style={{ marginTop: 0 }}>{(['en', 'am', 'om'] as Lang[]).map((l) => <button key={l} type="button" className={s.chip} aria-pressed={wl === l} onClick={() => setWl(l)}>{names[l]}</button>)}</div>
      <p className={s.muted} style={{ margin: '8px 0 0' }}>{!own(wl) && base ? L('owner.fallbackNoteAny', { a: names[wl], b: names[base] }) : L('owner.fallbackOk')}</p>
      <label htmlFor="f_ntitle" className={s.fieldLbl}>{L('owner.nwTitleLbl')}</label>
      <input id="f_ntitle" type="text" className={s.input} maxLength={40} autoComplete="off" value={cur.title} onChange={(e) => set('title', e.target.value)} />
      {err.t && <p role="alert" className={s.alert}>{L('owner.ncNeedTitleAny')}</p>}
      <label htmlFor="f_nbody" className={s.fieldLbl}>{L('owner.nwBodyLbl')}</label>
      <textarea id="f_nbody" rows={4} maxLength={140} className={s.textarea} value={cur.body} onChange={(e) => set('body', e.target.value)} />
      <p style={{ margin: '4px 4px 0', textAlign: 'right', fontSize: 13, color: '#595959' }}>{cur.body.length} / 140</p>
      {err.b && <p role="alert" className={s.alert}>{L('owner.ncNeedBodyAny')}</p>}
      <div className={s.section} style={{ marginTop: 12 }}>{L('owner.nwPreview')}</div>
      <div className={s.card} style={{ marginTop: 0, padding: 14, borderRadius: 12 }}>
        <div style={{ fontSize: 13, color: '#595959' }}>{L('owner.nwFrom', { a: shopName })}</div>
        <div style={{ marginTop: 2, fontSize: 15, fontWeight: 700, color: '#333' }}>{cur.title.trim() || (base ? texts[base].title : '') || L('owner.nwNoTitle')}</div>
        <div style={{ marginTop: 2, fontSize: 14, lineHeight: '20px', color: '#444' }}>{cur.body.trim() || (base ? texts[base].body : '') || L('owner.nwNoBody')}</div>
      </div>
      <button type="button" className={s.cta} style={{ marginTop: 18 }} onClick={review}>{L('owner.nwReview')}</button>
    </>
  );
}
