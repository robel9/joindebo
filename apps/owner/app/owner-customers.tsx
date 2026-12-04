'use client';

import { useEffect, useState } from 'react';
import type { Lang } from '@temelash/i18n';
import { ApiFailure, authed } from '@temelash/ui';
import { formatWhen } from './owner-more';
import { IC, Icon, useLoad, type Lfn } from './owner-ui';
import s from './app.module.css';
import { EAT, FX, FX_STEP, when } from './owner-shared';

/** OwnCustomers, OwnCustomer and the card fixes (OwnFix, OwnFixDone). */

export function Customers({ L, q, lang, isMgr, branchName, onOpen, onPoster, start = 'all' }: { L: Lfn; q: string; lang: Lang; isMgr: boolean; branchName: string; start?: 'all' | 'near' | 'reward' | 'quiet' | 'new'; onOpen: (cardId: string) => void; onPoster: () => void }) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<'all' | 'near' | 'reward' | 'quiet' | 'new'>(start);
  useEffect(() => {
    const id = setTimeout(() => setTerm(search), 300);
    return () => clearTimeout(id);
  }, [search]);
  type Row = { cardId: string; phone: string | null; status: string; stamps: number; total: number; lastVisit: string | null; share: boolean; reward: 'waiting' | 'expired' | null };
  const list = useLoad<Row[]>(`/owner/customers?q=${encodeURIComponent(term)}&filter=${filter}&${q}`);
  const counts = useLoad<{ all: number; near: number; reward: number; quiet: number; new?: number }>(`/owner/customers/counts?${q}`);
  const rows = list.data ?? [];
  const n = counts.data;
  const fresh = n?.all === 0;
  // OwnCustomers "last seen": today with the time, yesterday, or N days ago.
  const last = (r: Row) => {
    if (!r.share) return L('owner.visitsHidden');
    if (!r.lastVisit) return '';
    const days = Math.floor((Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: EAT })) - Date.parse(new Date(r.lastVisit).toLocaleDateString('en-CA', { timeZone: EAT }))) / 86_400_000);
    return days <= 0 ? L('owner.todayAt', { a: formatWhen(r.lastVisit, lang, false) }) : days === 1 ? L('owner.yesterday') : L('owner.daysAgo', { a: days });
  };
  const tag = (r: Row) => (r.status === 'paused' ? L('owner.tagPaused') : r.reward === 'waiting' ? L('owner.tagReward') : r.reward === 'expired' ? L('owner.tagExpired') : r.stamps === r.total - 1 ? L('owner.tagOne') : '');
  const chips: Array<[typeof filter, string, number]> = [['all', L('owner.cfAll'), n?.all ?? 0], ...((n?.new ?? 0) > 0 || filter === 'new' ? [['new', L('owner.cfNew'), n?.new ?? 0] as [typeof filter, string, number]] : []), ['near', L('owner.cfNear'), n?.near ?? 0], ['reward', L('owner.cfReward'), n?.reward ?? 0], ['quiet', L('owner.cfQuiet'), n?.quiet ?? 0]];
  const countLine = !list.data ? '' : fresh ? L('owner.custCountNone') : term || filter !== 'all' ? L('owner.custShowing', { a: rows.length }, rows.length) : L('owner.custCount', { a: n?.all ?? rows.length, b: rows.length }, n?.all ?? rows.length);
  return (
    <>
      <h1 className={s.h1}>{L('owner.tabCustomers')}</h1>
      <div style={{ position: 'relative', marginTop: 4 }}>
        <span style={{ position: 'absolute', left: 14, top: 14 }}><Icon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" size={22} color="#595959" /></span>
        <input className={s.search} style={{ height: 52, paddingLeft: 44 }} type="search" autoComplete="off" placeholder={L('owner.searchPh')} aria-label={L('owner.searchPh')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {isMgr && <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.mgCust', { a: branchName })}</p>}
      <div style={{ marginTop: 12, display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
        {chips.map(([v, label, count]) => {
          const on = filter === v;
          return (
            <button key={v} type="button" aria-pressed={on} onClick={() => setFilter(v)}
              style={{ flex: 'none', minHeight: 44, padding: '0 14px', borderRadius: 22, border: on ? '1.5px solid #333' : '1.5px solid #bdbdbd', background: on ? '#333' : '#fff', color: on ? '#fff' : '#333', font: "700 13px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {label} · {count}
            </button>
          );
        })}
      </div>
      <p style={{ margin: '12px 4px 0', fontSize: 13, color: '#595959' }}>{countLine}</p>
      {rows.map((r) => {
        const t = tag(r);
        return (
          <button key={r.cardId} type="button" onClick={() => onOpen(r.cardId)}
            style={{ width: '100%', marginTop: 8, boxSizing: 'border-box', padding: '12px 14px', border: 0, borderRadius: 10, background: '#fff', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#333', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
            {/* Customers have no name here, only a phone (privacy), so a person icon stands in for initials. */}
            <span style={{ flex: 'none', width: 44, height: 44, borderRadius: '50%', background: '#f3f3f3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon d={IC.users} size={20} color="#444" /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.phone ?? '—'}</span>
              <span style={{ display: 'block', fontSize: 13, lineHeight: '18px', color: '#595959' }}>{last(r)}</span>
            </span>
            <span style={{ flex: 'none', textAlign: 'right' }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>{L('owner.stampsShort', { a: r.stamps, b: r.total })}</span>
              <span style={{ display: 'block', marginTop: 5, width: 56, height: 6, borderRadius: 3, background: '#e0e0e0' }}>
                <span style={{ display: 'block', height: 6, borderRadius: 3, background: '#333', width: `${Math.min(100, Math.round((r.stamps / r.total) * 100))}%` }} />
              </span>
              {t && <span style={{ display: 'block', marginTop: 3, fontSize: 13, lineHeight: '16px', fontWeight: 700, color: '#333' }}>{t}</span>}
            </span>
          </button>
        );
      })}
      {list.data && rows.length === 0 && (
        <div style={{ marginTop: 12, boxSizing: 'border-box', padding: 16, borderRadius: 10, background: '#fff', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))' }}>
          <div style={{ textAlign: 'center', padding: '14px 0' }}>
            <Icon d={IC.users} size={34} color="#595959" />
            <div style={{ marginTop: 8, fontSize: 16, fontWeight: 700, color: '#333' }}>{fresh ? L('owner.custNoneT') : L('owner.custNotFoundT')}</div>
            <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{fresh ? L('owner.custNoneS') : L('owner.custNotFoundS')}</p>
          </div>
          {fresh && !isMgr && <button type="button" className={s.outline} style={{ marginTop: 8, minHeight: 48 }} onClick={onPoster}>{L('owner.printPoster')}</button>}
        </div>
      )}
      <p style={{ margin: '16px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.custPrivacy')}</p>
    </>
  );
}

const CARD_BOX = { boxSizing: 'border-box', borderRadius: 10, background: '#fff', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))' } as const;

type CustDetail = {
  cardId: string; status: string; phone: string; joined: string; stamps: number; round?: number; total: number; visitsHidden?: boolean;
  history: Array<{ id: string; at: string; kind: string; method: string; pending: boolean; by: string | null; branch: string | null; reason: string | null }>;
  reward: { state: 'waiting' | 'expired'; name: string; days: number } | null;
  rewards: Array<{ id: string; at: string; reward: string; by: string | null; branch: string | null; undone: boolean }>;
  lastReward: string | null;
  joinedVia?: 'qr' | 'code' | null;
};

/** OwnCustomer: who, the card with its dots and reward, what happened, and the fixes. */
export function Customer({ L, lang, isMgr, cardId, onFix }: { L: Lfn; lang: Lang; isMgr: boolean; cardId: string; onFix: (kind: FixKind) => void }) {
  const c = useLoad<CustDetail>(`/owner/customers/${cardId}`);
  const setFix = onFix;
  if (c.error) return <div className={s.empty}><div className={s.emptyT}>{L('owner.custNotFoundT')}</div></div>;
  if (!c.data) return null;
  const d = c.data;
  const paused = d.status === 'paused';
  const sub = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(' · ');

  // Timeline: stamps with their running count, rewards given (and undone), joining; newest first.
  type Ev = { at: string; ico: string; t: string; s: string };
  const evs: Ev[] = [];
  let n = 0;
  for (const h of [...d.history].reverse()) {
    if (h.kind === 'void') { n = Math.max(0, n - 1); evs.push({ at: h.at, ico: FX.undo, t: L('owner.rvTaken'), s: sub(h.by, h.branch, when(h.at, lang)) }); continue; }
    if (h.pending) { evs.push({ at: h.at, ico: IC.clock, t: L('staff.stampLine'), s: sub(h.by, h.branch, when(h.at, lang), L('staff.needsApproval')) }); continue; }
    n += 1;
    const k = ((n - 1) % d.total) + 1;
    if (h.method === 'fix') evs.push({ at: h.at, ico: FX.plus, t: L('owner.evAdded', { a: 1 }, 1), s: sub(h.reason ? L('owner.evSub', { a: h.reason }) : '', when(h.at, lang)) });
    else evs.push({ at: h.at, ico: h.method === 'typed' ? FX.pencil : IC.check, t: L(h.method === 'typed' ? 'owner.tlHand' : 'owner.tlStamp', { a: k, b: d.total }), s: sub(h.by, h.branch, when(h.at, lang)) });
  }
  for (const r of d.rewards) evs.push({ at: r.at, ico: r.undone ? FX.undo : FX.gift, t: r.undone ? L('owner.evUndo') : L('owner.tlReward', { a: r.reward }), s: sub(r.by, r.branch, when(r.at, lang)) });
  evs.push({ at: d.joined, ico: IC.userplus, t: L('owner.tlJoin'), s: when(d.joined, lang) });
  evs.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  // Fix rows, as on the board: only those that make sense for this card.
  const rows: Array<[FixKind, string, string, string]> = [];
  if (d.stamps > 0) rows.push(['remove', FX.minus, L('owner.fixRemove'), L('owner.fixRemoveSub')]);
  if (d.stamps < d.total) rows.push(['add', FX.plus, L('owner.fixAdd'), L('owner.fixAddSub')]);
  if (!isMgr && d.lastReward) rows.push(['undo', FX.undo, L('owner.fixUndo'), L('owner.fixUndoSub', { a: when(d.lastReward, lang) })]);
  if (d.reward) rows.push(['extend', IC.clock, L('owner.fixExtend'), d.reward.state === 'expired' ? L('owner.fixExtendSubExp') : L('owner.fixExtendSub')]);
  rows.push(paused ? ['resume', FX.unlock, L('owner.fixResume'), L('owner.fixResumeSub')] : ['pause', IC.lock, L('owner.fixPause'), L('owner.fixPauseSub')]);

  return (
    <>
      <div style={{ ...CARD_BOX, marginTop: 4, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ flex: 'none', width: 56, height: 56, borderRadius: '50%', background: '#f3f3f3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon d={IC.users} size={24} color="#444" /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#333' }}>{d.phone}</div>
            <div style={{ marginTop: 2, fontSize: 13, color: '#595959' }}>{[L('owner.joinedOn', { a: when(d.joined, lang) }), d.joinedVia === 'qr' ? L('owner.viaQr') : d.joinedVia === 'code' ? L('owner.viaCode') : ''].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        {paused && (
          <div role="status" style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', border: '1.5px dashed #b3261e', borderRadius: 10 }}>
            <Icon d={IC.lock} size={20} color="#b3261e" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#b3261e' }}>{L('owner.cuPausedT')}</div>
              <div style={{ marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.cuPausedS')}</div>
            </div>
          </div>
        )}
        <div style={{ marginTop: 14, borderTop: '1.5px dashed #d0d0d0' }} />
        <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, letterSpacing: 0.8, color: '#595959' }}>{L('owner.cardLbl')}</span>
          <span style={{ fontSize: 14, fontWeight: 700, color: '#333' }}>{L('owner.stampsOf', { a: d.stamps, b: d.total })}{(d.round ?? 1) > 1 ? ` · ${L('common.roundN', { a: d.round ?? 1 })}` : ''}</span>
        </div>
        <ul aria-hidden="true" style={{ margin: '12px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {Array.from({ length: d.total }, (_, i) => <li key={i} style={{ width: 24, height: 24, boxSizing: 'border-box', borderRadius: '50%', border: i < d.stamps ? '1.5px solid #333' : '1.5px dashed #bdbdbd', background: i < d.stamps ? '#333' : '#fff' }} />)}
        </ul>
        <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{d.reward?.state === 'waiting' ? L('owner.nextReady') : L('owner.nextLeft', { a: d.total - d.stamps })}</p>
        {d.reward && (
          <div style={{ marginTop: 12, padding: '10px 12px', border: '1.5px dashed #9a9a9a', borderRadius: 10, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <Icon d={FX.gift} size={22} color="#333" />
            <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#333' }}>{d.reward.state === 'waiting' ? L('owner.rwWaiting', { a: d.reward.name, b: d.reward.days }) : L('owner.rwExpired', { a: d.reward.name, b: d.reward.days })}</div>
          </div>
        )}
      </div>

      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.histLbl')}</div>
      <div style={{ ...CARD_BOX, padding: '6px 16px' }}>
        {d.visitsHidden && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '2px 0 10px' }}>
            <Icon d={FX.hidden} size={22} color="#595959" />
            <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.hiddenNote')}</p>
          </div>
        )}
        {evs.map((e, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '11px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}>
            <Icon d={e.ico} size={20} color="#444" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#333' }}>{e.t}</div>
              <div style={{ marginTop: 1, fontSize: 13, lineHeight: '18px', color: '#595959' }}>{e.s}</div>
            </div>
          </div>
        ))}
      </div>

      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.fixLbl')}</div>
      <div style={{ ...CARD_BOX, marginTop: 12, padding: '0 16px' }}>
        {rows.map(([k, ico, t, sb], i) => (
          <button key={k} type="button" onClick={() => setFix(k)} style={{ width: '100%', minHeight: 60, padding: '8px 0', border: 0, borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0', background: 'none', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#333', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
            <Icon d={ico} size={22} color="#444" />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{t}</span>
              {sb && <span style={{ display: 'block', marginTop: 1, fontSize: 13, lineHeight: '18px', color: '#555' }}>{sb}</span>}
            </span>
            <Icon d={IC.chev} size={18} color="#8a8a8a" />
          </button>
        ))}
      </div>
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.fixNote')}</p>
    </>
  );
}

export type FixKind = 'add' | 'remove' | 'undo' | 'extend' | 'pause' | 'resume';
export type FixDoneInfo = { kind: FixKind; n: number; who: string; now: number; total: number; reward: string; days: number };
const FD_IC = { bell: 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0', log: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2' };
const FX_CHIP = (on: boolean) => ({ minHeight: 44, padding: '0 16px', borderRadius: 22, border: on ? '1.5px solid #333' : '1.5px solid #bdbdbd', background: on ? '#333' : '#fff', color: on ? '#fff' : '#333', font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", letterSpacing: 0.3, cursor: 'pointer' }) as const;
const FX_LBL = { margin: '16px 4px 8px', fontSize: 13, letterSpacing: 0.8, color: '#595959' } as const;
/** OwnFix: one fix to a customer's card, with what changes, what the customer is told, a reason and the PIN. */
export function FixScreen({ L, lang, cardId, kind, shopName, onDone }: { L: Lfn; lang: Lang; cardId: string; kind: FixKind; shopName: string; onDone: (info: FixDoneInfo) => void }) {
  const c = useLoad<CustDetail>(`/owner/customers/${cardId}`);
  const [n, setN] = useState(1);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [errR, setErrR] = useState(false);
  const [errP, setErrP] = useState<'' | 'len' | 'wrong'>('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!c.data) return null;
  const d = c.data;
  const who = d.phone;
  const total = d.total;
  const csn = d.stamps;
  const maxN = Math.max(1, kind === 'remove' ? csn : total - csn);
  const given = d.rewards.find((r) => !r.undone);
  const reward = kind === 'undo' ? given?.reward ?? '' : d.reward?.name ?? '';
  const reasons: Array<[string, string]> = kind === 'pause'
    ? [['lost', L('owner.rsLost')], ['misuse', L('owner.rsMisuse')], ['asked', L('owner.rsAsked')], ['other', L('owner.rsOther')]]
    : kind === 'resume'
      ? [['resolved', L('owner.rsResolved')], ['pmistake', L('owner.rsPausedMistake')], ['other', L('owner.rsOther')]]
      : [['mistake', L('owner.rsMistake')], ['asked', L('owner.rsAsked')], ['ours', L('owner.rsOurs')], ['goodwill', L('owner.rsGoodwill')], ['other', L('owner.rsOther')]];
  const impact = {
    pause: L('owner.fxImpPause', { a: who }), resume: L('owner.fxImpResume', { a: who }),
    remove: L('owner.fxImpRemove', { a: who, b: csn - n, c: total, d: csn }), add: L('owner.fxImpAdd', { a: who, b: csn + n, c: total, d: csn }),
    undo: L('owner.fxImpUndo', { a: who, b: reward, c: total }), extend: L('owner.fxImpExtend', { a: who, b: days }),
  }[kind];
  const msg: [string, string] = {
    remove: [L('owner.cmRmT'), L('owner.cmRmB', { a: shopName, b: n, c: csn - n, d: total }, n)],
    add: [L('owner.cmAddT'), L('owner.cmAddB', { a: shopName, b: n, c: csn + n, d: total }, n)],
    undo: [L('owner.cmUndoT'), L('owner.cmUndoB', { a: shopName, b: reward })],
    extend: [L('owner.cmExtT'), L('owner.cmExtB', { a: shopName, b: reward, c: days })],
    pause: [L('owner.cmPauseT', { a: shopName }), L('owner.cmPauseB', { a: shopName })],
    resume: [L('owner.cmResumeT'), L('owner.cmResumeB', { a: shopName })],
  }[kind] as [string, string];
  const cta = { pause: L('owner.fxBtnPause'), resume: L('owner.fxBtnResume'), remove: L('owner.fxBtnRemove', { a: n }, n), add: L('owner.fxBtnAdd', { a: n }, n), undo: L('owner.fxBtnUndo'), extend: L('owner.fxBtnExtend', { a: days }) }[kind];
  const submit = async () => {
    const noReason = !reason;
    const badPin = !/^\d{6}$/.test(pin);
    setErrR(noReason);
    setErrP(badPin ? 'len' : '');
    if (noReason || badPin) return;
    setBusy(true);
    setErr('');
    try {
      await authed('owner', 'POST', `/owner/cards/${cardId}/fix`, { action: kind, count: n, days, reason, note: note.trim() || undefined, pin });
      onDone({ kind, n, who, now: kind === 'remove' ? csn - n : csn + n, total, reward, days });
    } catch (e) {
      setPin('');
      if (e instanceof ApiFailure && e.code === 'wrong_pin') setErrP('wrong');
      else setErr(L('common.offline'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700, color: '#333' }}>{L(`owner.fxTitle_${kind}`)}</h1>
      <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: '20px', color: '#555' }}>{L(`owner.fxHelp_${kind}`, { a: who })}</p>
      {(kind === 'remove' || kind === 'add') && (
        <div style={{ ...CARD_BOX, marginTop: 14, padding: '4px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 56 }}>
            <span style={{ fontSize: 14, color: '#333', flex: 1 }}>{kind === 'remove' ? L('owner.fxHowMany') : L('owner.fxHowManyAdd')}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" aria-label="-" style={FX_STEP} onClick={() => setN(Math.max(1, n - 1))}><Icon d={FX.minus} size={20} color="#333" /></button>
              <span aria-live="polite" style={{ minWidth: 62, textAlign: 'center', fontSize: 17, fontWeight: 700, color: '#333' }}>{n}</span>
              <button type="button" aria-label="+" style={FX_STEP} onClick={() => setN(Math.min(maxN, n + 1))}><Icon d={FX.plus} size={20} color="#333" /></button>
            </span>
          </div>
        </div>
      )}
      {kind === 'extend' && (
        <>
          <div style={FX_LBL}>{L('owner.fxDaysLbl')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[7, 14, 30].map((v) => <button key={v} type="button" aria-pressed={days === v} style={FX_CHIP(days === v)} onClick={() => setDays(v)}>{L('owner.plusDays', { a: v })}</button>)}
          </div>
        </>
      )}
      {(kind === 'undo' || kind === 'extend') && (
        <div style={{ ...CARD_BOX, marginTop: 14, padding: 16 }}>
          <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#595959' }}>{L('owner.fxRewardLbl')}</div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 700, color: '#333' }}>{reward}</div>
          <div style={{ marginTop: 2, fontSize: 13, color: '#595959' }}>
            {kind === 'undo' ? L('owner.fxRewardGiven', { a: d.lastReward ? when(d.lastReward, lang) : '' }) : d.reward?.state === 'expired' ? L('owner.rwExpired2', { a: d.reward.days }) : L('owner.rwLeft', { a: d.reward?.days ?? 0 })}
          </div>
        </div>
      )}
      <div style={{ ...CARD_BOX, marginTop: 14, padding: 14 }}>
        <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#595959' }}>{L('owner.fxAfter')}</div>
        <div style={{ marginTop: 6, fontSize: 15, lineHeight: '21px', fontWeight: 700, color: '#333' }}>{impact}</div>
        <div style={{ marginTop: 4, fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.fxTold')}</div>
      </div>
      <div style={{ ...CARD_BOX, marginTop: 12, padding: 14 }}>
        <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#595959' }}>{L('owner.fxMsgLbl')}</div>
        <div style={{ marginTop: 6, fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#333' }}>{msg[0]}</div>
        <div style={{ marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#444' }}>{msg[1]}</div>
        <div style={{ marginTop: 6, fontSize: 13, lineHeight: '18px', color: '#595959' }}>{L('owner.fxMsgNote')}</div>
      </div>
      <div style={{ ...FX_LBL, marginTop: 18 }}>{L('owner.fxReasonLbl')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {reasons.map(([k, l]) => <button key={k} type="button" aria-pressed={reason === k} style={FX_CHIP(reason === k)} onClick={() => { setReason(k); setErrR(false); }}>{l}</button>)}
      </div>
      <p role="alert" style={{ margin: '6px 4px 0', fontSize: 13, lineHeight: '18px', color: '#b3261e' }}>{errR ? L('owner.fxNeedReason') : ''}</p>
      <label htmlFor="f_note" style={{ display: 'block', margin: '12px 0 6px', fontSize: 13, letterSpacing: 0.7, color: '#555' }}>{L('owner.fxNoteLbl')}</label>
      <input id="f_note" className={s.input} type="text" maxLength={80} autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} />
      <label htmlFor="f_fxpin" style={{ display: 'block', margin: '14px 0 6px', fontSize: 13, letterSpacing: 0.7, color: '#555' }}>{L('owner.fxPinLbl')}</label>
      <input id="f_fxpin" className={s.input} type="password" inputMode="numeric" maxLength={6} autoComplete="off" placeholder="------" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setErrP(''); }} />
      <p role="alert" style={{ margin: '6px 0 0', fontSize: 13, lineHeight: '18px', color: '#b3261e' }}>{errP === 'len' ? L('owner.fxPinLen') : errP === 'wrong' ? L('owner.fxPinWrong') : err}</p>
      <button type="button" className={s.cta} aria-busy={busy} disabled={busy} onClick={submit}>{cta}</button>
    </>
  );
}

/** OwnFixDone: what happened, who was told, that it is logged, and what staff now see. */
export function FixDone({ L, info, onDone, onLog }: { L: Lfn; info: FixDoneInfo; onDone: () => void; onLog: () => void }) {
  const { kind, who } = info;
  const counted = kind === 'add' || kind === 'remove';
  const sub = { pause: L('owner.fdSubPause', { a: who }), resume: L('owner.fdSubResume', { a: who }), add: L('owner.fdSubStamps', { a: who, b: info.now, c: info.total }), remove: L('owner.fdSubStamps', { a: who, b: info.now, c: info.total }), undo: L('owner.fdSubUndo', { a: who, b: info.reward }), extend: L('owner.fdSubExtend', { a: who, b: info.days }) }[kind];
  const rows: Array<[string, string]> = [[FD_IC.bell, L('owner.fdTold', { a: who })], [FD_IC.log, L('owner.fdLogged')]];
  if (kind === 'pause') rows.push([FD_IC.lock, L('owner.fdStaffSeePause')]);
  if (kind === 'resume') rows.push([FD_IC.unlock, L('owner.fdStaffSeeResume')]);
  return (
    <>
      <div style={{ marginTop: 22, textAlign: 'center' }}>
        <div className="tc-slam-work" style={{ display: 'inline-flex', width: 84, height: 84, borderRadius: '50%', background: '#333', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <h1 role="status" style={{ margin: '18px 0 0', fontSize: 22, fontWeight: 700, color: '#333' }}>{counted ? L(`owner.fdTitle_${kind}`, {}, info.n) : L(`owner.fdTitle_${kind}`)}</h1>
        <p style={{ margin: '8px 0 0', fontSize: 15, lineHeight: '22px', color: '#444' }}>{sub}</p>
      </div>
      <div style={{ ...CARD_BOX, marginTop: 22, padding: '4px 16px' }}>
        {rows.map(([ico, t], i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}>
            <Icon d={ico} size={20} color="#444" />
            <span style={{ fontSize: 14, lineHeight: '20px', color: '#444' }}>{t}</span>
          </div>
        ))}
      </div>
      <button type="button" className={s.cta} style={{ marginTop: 18 }} onClick={onDone}>{L('owner.done')}</button>
      <button type="button" className={s.ghost} onClick={onLog}>{L('owner.seeLog')}</button>
    </>
  );
}
