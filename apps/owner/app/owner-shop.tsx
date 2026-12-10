'use client';

import { useEffect, useState } from 'react';
import { OROMO_WEEKDAYS } from '@temelash/ethiopian-calendar';
import type { Lang } from '@temelash/i18n';
import { ApiFailure, STAMP_ICON_IDS, authed, stampIconPath, type LatLng } from '@temelash/ui';
import { PinPicker } from './owner-location';
import { fgFor } from './owner-more';
import { IC, Icon, Row, useLoad, type Lfn, PhoneInput } from './owner-ui';
import s from './app.module.css';
import { Choice } from './choice';
import type { Screen } from './owner-app';
import { BOX, type Branch, DAYS, FX, FX_STEP, type Person, type Rules } from './owner-shared';
import { BoardRow } from './owner-team';

/** OwnShop, OwnCard, OwnRules, OwnCardRules, OwnBranches, OwnBranchForm, OwnHours and OwnDetails. */

const TICK = 'M5 12.5l4.5 4.5L19 7.5';

/** OwnCard "Stamp face": numbers or one icon on the card's spaces, previewed as customers see it. */
function StampFace({ L, color, icon, onPick }: { L: Lfn; color: string; icon: string; onPick: (i: string) => void }) {
  const fg = fgFor(color);
  const face = stampIconPath(icon);
  const dot = (on: boolean, n: number) => (
    <span key={n} className={s.faceDot} data-on={on} style={on ? { background: color, color: fg } : undefined}>
      {on ? <Icon d={face ?? TICK} size={face ? 28 : 22} color="currentColor" /> : face ? <Icon d={face} size={28} color="#a6a6a6" /> : <span className={s.faceN}>{n}</span>}
    </span>
  );
  return (
    <>
      <div className={s.section}>{L('owner.sfTitle')}</div>
      <p className={s.muted} style={{ marginTop: 0 }}>{L('owner.sfHelp')}</p>
      <div className={`${s.card} ${s.pad} ${s.faceRow}`} role="img" aria-label={L('owner.sfPreview')}>{[1, 2, 3, 4, 5].map((n) => dot(n <= 2, n))}</div>
      <div role="radiogroup" aria-label={L('owner.sfTitle')} className={s.chips}>
        {STAMP_ICON_IDS.map((id) => {
          const d = stampIconPath(id);
          return (
            <button key={id} type="button" role="radio" aria-checked={icon === id} aria-pressed={icon === id} aria-label={L(`owner.sf_${id}`)}
              title={L(`owner.sf_${id}`)} className={`${s.chip} ${s.faceChip}`} onClick={() => onPick(id)}>
              {d ? <Icon d={d} size={28} color="currentColor" /> : '123'}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function CardEditor({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const r = useLoad<Rules>('/owner/rules');
  const [full, setFull] = useState<number | null>(null);
  const [main, setMain] = useState('');
  const [early, setEarly] = useState<{ at: number; reward: string } | null>(null);
  const look = useLoad<{ color: string; stampIcon: string }>('/owner/look');
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    if (!r.data) return;
    const l = r.data.ladder;
    setFull(r.data.stampsNeeded);
    setMain(l[l.length - 1]?.reward ?? '');
    setEarly(l.length > 1 ? { at: l[0].at, reward: l[0].reward } : null);
  }, [r.data]);
  useEffect(() => { if (look.data) setIcon(look.data.stampIcon); }, [look.data]);
  const [ask, setAsk] = useState(false);
  if (!r.data || full === null) return null;
  const ladderNow = [...(early ? [early] : []), { at: full, reward: main }];
  // Rules are versioned (build plan): cards already in progress keep their rules; new cards get these.
  const changed = full !== r.data.stampsNeeded || JSON.stringify(ladderNow) !== JSON.stringify(r.data.ladder.map((t) => ({ at: t.at, reward: t.reward })));
  const save = async () => {
    const ladder = [...(early ? [early] : []), { at: full, reward: main }];
    // The stamp face is look only: saving just a new face must not start a new rule version.
    if (look.data && icon && icon !== look.data.stampIcon) await authed('owner', 'POST', '/owner/look/stamp-icon', { icon });
    const was = r.data!.ladder.map((t) => ({ at: t.at, reward: t.reward }));
    if (full !== r.data!.stampsNeeded || JSON.stringify(ladder) !== JSON.stringify(was)) {
      await authed('owner', 'POST', '/owner/rules', { ...r.data!, stampsNeeded: full, ladder });
    }
    onSaved(L('owner.savedCard'));
  };
  return (
    <>
      <p className={s.help}>{L('owner.cdHelp')}</p>
      <div className={s.section}>{L('owner.cdMainName')}</div>
      <input className={s.input} aria-label={L('owner.cdMainName')} value={main} maxLength={60} onChange={(e) => setMain(e.target.value)} />
      {/* OwnCard: "Card is full at" with a − / + stepper, 3 to 20 stamps. */}
      <div className={s.stepRow}>
        <span className={s.stepLabel}>{L('owner.cdFull')}</span>
        <span className={s.stepper}>
          <button type="button" className={s.stepBtn} aria-label="-" disabled={full <= 3} onClick={() => setFull((n) => Math.max(3, (n ?? 8) - 1))}><Icon d="M5 12h14" size={20} /></button>
          <span className={s.stepVal}>{full} <span className={s.stepUnit}>{L('owner.stampsUnit')}</span></span>
          <button type="button" className={s.stepBtn} aria-label="+" disabled={full >= 20} onClick={() => setFull((n) => Math.min(20, (n ?? 8) + 1))}><Icon d="M12 5v14M5 12h14" size={20} /></button>
        </span>
      </div>
      <div className={s.section}>{L('owner.cdEarlyName')}</div>
      {early ? (
        <>
          <input className={s.input} aria-label={L('owner.cdEarlyName')} value={early.reward} maxLength={60} onChange={(e) => setEarly((x) => (x ? { ...x, reward: e.target.value } : x))} />
          <div className={s.label}>{L('owner.cdAt')}</div>
          <Choice label={L('owner.cdAt')} value={early.at} onChange={(n) => setEarly((x) => (x ? { ...x, at: n } : x))} options={Array.from({ length: Math.max(0, full - 2) }, (_, i) => [i + 2, String(i + 2)] as const)} />
          <button type="button" className={s.ghost} onClick={() => setEarly(null)}>{L('owner.cancel')}</button>
        </>
      ) : (
        <ul className={`${s.card} ${s.rows}`}><Row title={L('owner.cdEarlyT')} sub={L('owner.cdEarlyS')} onClick={() => setEarly({ at: Math.max(2, Math.floor(full / 2)), reward: '' })} /></ul>
      )}
      {look.data && icon && <StampFace L={L} color={look.data.color} icon={icon} onPick={setIcon} />}
      <div style={{ ...BOX, marginTop: 12, padding: 14 }}>
        <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#0f3d3a' }}>{changed ? L('owner.cdChangeT') : L('owner.cdSameT')}</div>
        <p style={{ margin: '3px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{changed ? L('owner.cdKeep') : L('owner.cdSame')}</p>
      </div>
      <button type="button" className={s.cta} disabled={!main || (!!early && (!early.reward || early.at >= full))} onClick={() => (changed ? setAsk(true) : save())}>{L('owner.save')}</button>
      {ask && (
        <div className={`${s.dim} tc-fade`} onClick={() => setAsk(false)}>
          <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-label={L('owner.cfCardT')} onClick={(e) => e.stopPropagation()}>
            <h2 className={s.h1} style={{ fontSize: 20 }}>{L('owner.cfCardT')}</h2>
            <p className={s.help}>{L('owner.cdKeep')} {L('owner.cfCardQ')}</p>
            <button type="button" className={s.cta} onClick={() => { setAsk(false); save(); }}>{L('owner.cfCardY')}</button>
            <button type="button" className={s.ghost} onClick={() => setAsk(false)}>{L('owner.cancel')}</button>
          </div>
        </div>
      )}
    </>
  );
}

/** Loads the newest rules and saves them back (every save is a new rule version, as before). */
function useRules() {
  const r = useLoad<Rules>('/owner/rules');
  const [v, setV] = useState<Rules | null>(null);
  useEffect(() => setV(r.data), [r.data]);
  const set = (p: Partial<Rules>) => setV((cur) => (cur ? { ...cur, ...p } : cur));
  const save = async () => { if (!v) return; const { peakHour: _p, ...body } = v; void _p; await authed('owner', 'POST', '/owner/rules', body); };
  return { v, set, save };
}

const RBOX = { boxSizing: 'border-box', borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' } as const;

function Stepper({ label, value, unit, dec, inc }: { label: string; value: string; unit?: string; dec: () => void; inc: () => void }) {
  const btn = { width: 44, height: 44, padding: 0, border: '1.5px solid #d9c9b5', borderRadius: 10, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' } as const;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 56 }}>
      <span style={{ fontSize: 14, color: '#0f3d3a', flex: 1 }}>{label}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button type="button" aria-label="-" onClick={dec} style={btn}><Icon d="M5 12h14" size={20} color="#0f3d3a" /></button>
        <span style={{ minWidth: 62, textAlign: 'center', fontSize: 17, fontWeight: 700, color: '#0f3d3a' }}>{value} {unit && <span style={{ fontSize: 13, color: '#56625f', fontWeight: 400 }}>{unit}</span>}</span>
        <button type="button" aria-label="+" onClick={inc} style={btn}><Icon d="M12 5v14M5 12h14" size={20} color="#0f3d3a" /></button>
      </span>
    </div>
  );
}

/** OwnRules: the hourly limit (with last week's busiest hour), people with their own limit, PIN expiry, hand-typed codes. */
export function TeamRules({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const { v, set, save } = useRules();
  const team = useLoad<Person[]>('/owner/team');
  if (!v) return null;
  const limit = v.hourlyLimit ?? 30;
  const peak = v.peakHour ?? 0;
  const own = (team.data ?? []).filter((p) => p.role === 'staff' && p.hourlyLimit && p.state !== 'off');
  const hand: Array<['review' | 'allow' | 'off', string, string]> = [['review', L('owner.hnReview'), L('owner.hnReviewSub')], ['allow', L('owner.hnAllow'), L('owner.hnAllowSub')], ['off', L('owner.hnOff'), L('owner.hnOffSub')]];
  return (
    <>
      <p className={s.help}>{L('owner.ruHelp')}</p>
      <div className={s.section} style={{ marginTop: 18 }}>{L('owner.ruLimitLbl')}</div>
      <div style={{ ...RBOX, padding: '8px 16px 14px' }}>
        <Stepper label={L('owner.ruPerHour')} value={String(limit)} dec={() => set({ hourlyLimit: Math.max(5, limit - 5) })} inc={() => set({ hourlyLimit: Math.min(200, limit + 5) })} />
        {peak > 0 && (
          <>
            <div style={{ marginTop: 6, borderTop: '1.5px dashed #e3d3c1' }} />
            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              <Icon d={IC.chart} size={22} color="#2f4a46" />
              <div>
                <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#0f3d3a' }}>{L('owner.ruPeakTitle', { a: peak })}</div>
                <p style={{ margin: '3px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{limit < peak ? L('owner.ruPeakLow', { a: peak }) : limit > 80 ? L('owner.ruPeakHigh') : L('owner.ruPeakOk', { a: limit })}</p>
              </div>
            </div>
          </>
        )}
      </div>
      <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.ruOver')}</p>
      {own.length > 0 && (
        <>
          <div className={s.section} style={{ marginTop: 18 }}>{L('owner.ruOwnLbl')}</div>
          <div style={{ ...RBOX, padding: '4px 16px' }}>
            {own.map((p, i) => <div key={p.id} className={s.kvLine} style={{ borderTop: i ? '1.5px dashed #ecdfcf' : 'none' }}><span style={{ color: '#2f4a46' }}>{p.name}</span><span style={{ fontWeight: 700, color: '#0f3d3a' }}>{L('owner.perHour', { a: p.hourlyLimit! })}</span></div>)}
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.ruOwnHelp')}</p>
        </>
      )}
      <div className={s.section} style={{ marginTop: 20 }}>{L('owner.ruPinLbl')}</div>
      <Choice label={L('owner.ruPinLbl')} value={v.pinDays} onChange={(n) => set({ pinDays: n })} options={[0, 60, 90, 180].map((n) => [n, n ? L('owner.pxDays', { a: n }, n) : L('owner.pxNever')] as const)} />
      <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{v.pinDays ? L('owner.ruPinHelp') : L('owner.ruPinHelpNever')}</p>
      <div className={s.section} style={{ marginTop: 20 }}>{L('owner.ruHandLbl')}</div>
      <div role="radiogroup" aria-label={L('owner.ruHandLbl')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {hand.map(([k, t, sub]) => {
          const on = v.handTyped === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => set({ handTyped: k })}
              style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 10, border: on ? '1.5px solid #0f3d3a' : '1.5px solid #ecdfcf', background: '#fff', display: 'flex', alignItems: 'flex-start', gap: 12, textAlign: 'left', color: '#0f3d3a', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
              <span style={{ flex: 'none', marginTop: 2, width: 22, height: 22, boxSizing: 'border-box', borderRadius: '50%', border: '1.5px solid #d9c9b5', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ width: 12, height: 12, borderRadius: '50%', background: on ? '#0f3d3a' : '#fff' }} />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{t}</span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{sub}</span>
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" className={s.cta} disabled={!v.ladder.length} onClick={async () => { await save(); onSaved(L('owner.savedRules')); }}>{L('owner.save')}</button>
    </>
  );
}

/** OwnCardRules: time between stamps, how long a reward lasts, card end date, terms customers see, what a reward costs. */
export function CardRules({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const { v, set, save } = useRules();
  if (!v) return null;
  const months = v.cardValidDays ? Math.round(v.cardValidDays / 30) : 12;
  const lines = [...(v.terms?.lines ?? []), '', '', ''].slice(0, 3);
  const setLine = (i: number, t: string) => { const next = [...lines]; next[i] = t; set({ terms: { lines: next } }); };
  return (
    <>
      <p className={s.help}>{L('owner.crHelp')}</p>
      <div className={s.section} style={{ marginTop: 18 }}>{L('owner.crGapLbl')}</div>
      <Choice label={L('owner.crGapLbl')} value={v.gapHours} onChange={(n) => set({ gapHours: n })} options={[1, 2, 4, 8, 24].map((n) => [n, L('owner.hoursN', { a: n }, n)] as const)} />
      <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.crGapHelp')}</p>
      <div className={s.section} style={{ marginTop: 20 }}>{L('owner.crValidLbl')}</div>
      <Choice label={L('owner.crValidLbl')} value={v.rewardValidDays} onChange={(n) => set({ rewardValidDays: n })} options={[7, 14, 30, 60, 90].map((n) => [n, L('owner.daysN', { a: n }, n)] as const)} />
      <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.crValidHelp')}</p>
      <div className={s.section} style={{ marginTop: 20 }}>{L('owner.crEndLbl')}</div>
      <div style={{ ...RBOX, marginTop: 12, padding: '0 16px' }}>
        <CardEndSwitch on={!!v.cardValidDays} title={L('owner.crEndT')} sub={L('owner.crEndS')} onToggle={() => set({ cardValidDays: v.cardValidDays ? null : 360 })} />
      </div>
      {!!v.cardValidDays && (
        <div style={{ ...RBOX, marginTop: 10, padding: '4px 16px' }}>
          <Stepper label={L('owner.crEndIn')} value={String(months)} unit={L('owner.monthsUnit')} dec={() => set({ cardValidDays: Math.max(1, months - 1) * 30 })} inc={() => set({ cardValidDays: Math.min(24, months + 1) * 30 })} />
        </div>
      )}
      <div className={s.section} style={{ marginTop: 20 }}>{L('owner.crTermsLbl')}</div>
      <div style={{ ...RBOX, marginTop: 10, padding: '4px 16px 16px' }}>
        {lines.map((t, i) => (
          <div key={i}>
            <label htmlFor={`term${i}`} className={s.label} style={{ margin: i ? '10px 0 6px' : '6px 0 6px' }}>{L('owner.crTerm')} {i + 1}</label>
            <input id={`term${i}`} className={s.input} value={t} maxLength={90} autoComplete="off" onChange={(e) => setLine(i, e.target.value)} />
          </div>
        ))}
        <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.crTermsHelp')}</p>
      </div>
      <div className={s.section} style={{ marginTop: 20 }}>{L('owner.crCostLbl')}</div>
      <div style={{ ...RBOX, marginTop: 10, padding: '4px 16px 16px' }}>
        <label htmlFor="cost" className={s.label} style={{ margin: '6px 0 6px' }}>{L('owner.crCost')}</label>
        <input id="cost" className={s.input} inputMode="numeric" maxLength={5} autoComplete="off" placeholder="45" value={v.rewardCostBirr ?? ''}
          onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); set({ rewardCostBirr: d ? Number(d) : null }); }} />
        <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.crCostHelp')}</p>
      </div>
      <button type="button" className={s.cta} disabled={!v.ladder.length} onClick={async () => { await save(); onSaved(L('owner.savedCardRules')); }}>{L('owner.save')}</button>
    </>
  );
}

/** The board's row switch (same look as Alerts and Wi-Fi). */
function CardEndSwitch({ on, title, sub, onToggle }: { on: boolean; title: string; sub: string; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle}
      style={{ width: '100%', minHeight: 60, padding: '8px 0', border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, textAlign: 'left', color: '#0f3d3a', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{title}</span>
        <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{sub}</span>
      </span>
      <span style={{ flex: 'none', width: 46, height: 28, borderRadius: 14, background: on ? '#0f3d3a' : '#e3d3c1', position: 'relative' }}>
        <span className="tc-knob" style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff' }} />
      </span>
    </button>
  );
}

/** OwnShop: how customers see the card, then the shop's settings in three groups with one-line summaries. */
export function ShopScreen({ L, isMgr, shop, branches, go }: { L: Lfn; isMgr: boolean; shop: { name: string; shopCode: string; phone?: string | null } | null; branches: Branch[]; go: (sc: Screen) => void }) {
  const rules = useLoad<Rules>('/owner/rules');
  const look = useLoad<{ color: string; logoUrl: string | null }>('/owner/look');
  const gifts = useLoad<{ follow: { on: boolean }; review: { on: boolean } }>(isMgr ? null : '/owner/gifts');
  const r = rules.data;
  const color = look.data?.color ?? '#0f3d3a';
  const fg = fgFor(color);
  const total = r?.stampsNeeded ?? 8;
  const ladder = r?.ladder ?? [];
  const last = ladder[ladder.length - 1];
  const foot = ladder.length === 2 ? L('owner.pvFoot2', { a: ladder[0].at, b: ladder[0].reward, c: ladder[1].at, d: ladder[1].reward }) : last ? L('owner.pvFoot', { a: last.at, b: last.reward }) : '';
  const giftsOn = (gifts.data?.follow.on ? 1 : 0) + (gifts.data?.review.on ? 1 : 0);
  // Opening hours: the first branch's hours today, or Closed.
  const main = branches[0];
  const dayKey = DAYS[(new Date(Date.now() + 3 * 3_600_000).getUTCDay() + 6) % 7];
  const todaySpan = main?.hours?.[dayKey]?.[0];
  const hoursSub = main ? L('owner.shHoursSub', { a: todaySpan ? `${todaySpan[0]} – ${todaySpan[1]}` : L('owner.closedTxt') }) : '';
  type R = { ico: string; t: string; sub?: string; to: Screen };
  const group = (title: string, rows: R[]) => (
    <>
      <div className={s.section} style={{ marginTop: 22 }}>{title}</div>
      <div style={{ boxSizing: 'border-box', marginTop: 12, padding: '0 16px', borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
        {rows.map((x, i) => <BoardRow key={x.t} first={i === 0} ico={x.ico} t={x.t} sub={x.sub} onClick={() => go(x.to)} />)}
      </div>
    </>
  );
  const SH = { sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4', clock: IC.clock, pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    palette: 'M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3 3h-2a2 2 0 0 0-1 3.7A1.5 1.5 0 0 1 12 21zM7.5 11h.01M10 7.5h.01M14 7.5h.01M16.5 11h.01', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z',
    wifi: 'M2 8.8a15 15 0 0 1 20 0M5.5 12.4a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.5h.01', menu: 'M4 5h16M4 10h16M4 15h10M4 20h7' };
  return (
    <>
      <h1 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700, color: '#0f3d3a' }}>{L('owner.shopTitle')}</h1>
      <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px', color: '#56625f' }}>{L('owner.shopHelp')}</p>
      <div className={s.section} style={{ margin: '14px 4px 0' }}>{L('owner.pvLbl')}</div>
      <div role="img" aria-label={L('owner.pvAria')} style={{ marginTop: 12, borderRadius: 14, overflow: 'hidden', background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
        <div style={{ background: color, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          {look.data?.logoUrl ? <img src={look.data.logoUrl} alt="" width={40} height={40} style={{ borderRadius: '50%', background: '#fff', objectFit: 'cover' }} />
            : <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: '50%', background: '#fff', color: '#0f3d3a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>{(shop?.name ?? '').slice(0, 2).toUpperCase()}</span>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: fg }}>{shop?.name ?? ''}</div>
            <div style={{ marginTop: 2, fontSize: 13, color: fg, opacity: 0.9 }}>{L('owner.pvSub')}</div>
          </div>
        </div>
        <div style={{ padding: '14px 16px 16px' }}>
          <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#56625f' }}>{L('owner.pvLoyal')}</div>
          <ul aria-hidden="true" style={{ margin: '10px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {Array.from({ length: total }, (_, k) => <li key={k} style={{ width: 26, height: 26, boxSizing: 'border-box', borderRadius: '50%', border: k < Math.min(5, total - 1) ? `1.5px solid ${color}` : '1.5px dashed #d9c9b5', background: k < Math.min(5, total - 1) ? color : '#fff' }} />)}
          </ul>
          {foot && <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1.5px dashed #e3d3c1', fontSize: 13, lineHeight: '18px', color: '#2f4a46' }}>{foot}</div>}
        </div>
      </div>
      {group(L('owner.grpCard'), [
        { ico: IC.card, t: L('owner.shCard'), sub: last ? L('owner.shCardSub', { a: total, b: last.reward }) : undefined, to: { name: 'card' } },
        ...(isMgr ? [] : [{ ico: 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 8.5 8.5 9.8 10.5 10 12 10zM12 10c2.5-4.5 6-3.5 4.5-1.5-1 1.3-3 1.5-4.5 1.5z', t: L('owner.shGifts'), sub: L('owner.shGiftsSub', { a: giftsOn }, giftsOn), to: { name: 'gifts' } as Screen }]),
        { ico: SH.sliders, t: L('owner.shRules'), sub: r ? L('owner.shRulesSub', { a: r.gapHours, b: r.rewardValidDays }) : undefined, to: { name: 'rulescard' } },
      ])}
      {group(L('owner.grpBiz'), [
        { ico: IC.store, t: L('owner.shDetails'), sub: [shop?.name, shop?.phone].filter(Boolean).join(' · '), to: { name: 'details' } },
        ...(main ? [{ ico: SH.clock, t: L('owner.shHours'), sub: hoursSub, to: { name: 'branch', id: main.id } as Screen }] : []),
        { ico: SH.pin, t: L('owner.shBranches'), sub: L('owner.shBranchesSub', { a: branches.length }, branches.length), to: { name: 'branches' } },
      ])}
      {group(L('owner.grpCust'), [
        { ico: SH.palette, t: L('owner.shLook'), sub: L('owner.shLookSub'), to: { name: 'look' } },
        { ico: SH.qr, t: L('owner.shPoster'), sub: shop ? L('owner.shPosterSub').replace('MOKA24', shop.shopCode) : undefined, to: { name: 'poster' } },
        ...(isMgr ? [] : [
          { ico: SH.wifi, t: L('owner.shWifi'), sub: L('owner.shWifiSub'), to: { name: 'wifi' } as Screen },
          { ico: SH.menu, t: L('owner.shMenu'), sub: L('owner.shMenuSub'), to: { name: 'menu' } as Screen },
        ]),
      ])}
    </>
  );
}

/** OwnBranches: each branch with its address and people, and whether it is open or closed for now. */
export function Branches({ L, list, isMgr, onOpen }: { L: Lfn; list: Branch[]; isMgr: boolean; onOpen: (id: string | null) => void }) {
  const PIN = 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z';
  return (
    <>
      <p className={s.help}>{L('owner.brHelp')}</p>
      <div style={{ boxSizing: 'border-box', marginTop: 12, padding: '0 16px', borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
        {list.map((b, i) => (
          <button key={b.id} type="button" disabled={isMgr} onClick={() => onOpen(b.id)}
            style={{ width: '100%', minHeight: 60, padding: '8px 0', border: 0, borderTop: i === 0 ? 'none' : '1.5px dashed #ecdfcf', background: 'none', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#0f3d3a', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: isMgr ? 'default' : 'pointer' }}>
            <Icon d={PIN} size={22} color="#2f4a46" />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{b.name}</span>
              <span style={{ display: 'block', marginTop: 1, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.brSub', { a: b.address ?? '—', b: b.people?.length ?? 0 }, b.people?.length ?? 0)}</span>
            </span>
            <span style={{ flex: 'none', fontSize: 13, fontWeight: 700, color: b.closedForNow ? '#b3261e' : '#0f3d3a' }}>{b.closedForNow ? L('owner.brClosedTag') : L('owner.brOpenTag')}</span>
            {!isMgr && <Icon d={IC.chev} size={18} color="#8b958f" />}
          </button>
        ))}
      </div>
      {!isMgr && <button type="button" className={s.outline} style={{ marginTop: 14, minHeight: 48 }} onClick={() => onOpen(null)}>{L('owner.brAddCta')}</button>}
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.brNote')}</p>
    </>
  );
}

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Monday = 0, in East Africa Time. */
const todayIndex = () => (new Date(Date.now() + 3 * 3_600_000).getUTCDay() + 6) % 7;

/** OwnHoursDay: opens and closes in half hours, "Closed this day", and "Use these hours every day". */
function HoursDay({ L, title, span, onSave, onAll, onClose }: { L: Lfn; title: string; span: string[] | null; onSave: (s: string[] | null) => void; onAll: (s: string[] | null) => void; onClose: () => void }) {
  const [open, setOpen] = useState(span ? toMin(span[0]) : 480);
  const [close, setClose] = useState(span ? Math.max(30, toMin(span[1]) || 1440) : 1200);
  const [closed, setClosed] = useState(!span);
  const bad = !closed && close <= open;
  const out = closed ? null : [fromMin(open), close >= 1440 ? '23:59' : fromMin(close)];
  const step = (label: string, v: number, dec: () => void, inc: () => void) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 56 }}>
      <span style={{ fontSize: 14, color: '#0f3d3a', flex: 1 }}>{label}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button type="button" aria-label="-" style={FX_STEP} onClick={dec}><Icon d={FX.minus} size={20} color="#0f3d3a" /></button>
        <span aria-live="polite" style={{ minWidth: 62, textAlign: 'center', fontSize: 17, fontWeight: 700, color: '#0f3d3a' }}>{v >= 1440 ? '24:00' : fromMin(v)}</span>
        <button type="button" aria-label="+" style={FX_STEP} onClick={inc}><Icon d={FX.plus} size={20} color="#0f3d3a" /></button>
      </span>
    </div>
  );
  return (
    <div className={`${s.dim} tc-fade`} onClick={onClose}>
      <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2 className={s.h1} style={{ fontSize: 20 }}>{title}</h2>
        <div style={{ ...BOX, marginTop: 4, padding: '4px 16px', opacity: closed ? 0.5 : 1 }}>
          {step(L('owner.hrOpen'), open, () => setOpen(Math.max(0, open - 30)), () => setOpen(Math.min(1410, open + 30)))}
          <div style={{ marginTop: 4, borderTop: '1.5px dashed #e3d3c1' }} />
          {step(L('owner.hrClose'), close, () => setClose(Math.max(30, close - 30)), () => setClose(Math.min(1440, close + 30)))}
        </div>
        <div style={{ ...BOX, marginTop: 12, padding: '0 16px' }}>
          <CardEndSwitch on={closed} title={L('owner.hrClosedT')} sub={L('owner.hrClosedS')} onToggle={() => setClosed(!closed)} />
        </div>
        <button type="button" className={s.outline} style={{ marginTop: 16, minHeight: 48 }} disabled={bad} onClick={() => onAll(out)}>{L('owner.hrApplyAll')}</button>
        {bad && <p role="alert" style={{ margin: '10px 4px 0', fontSize: 13, lineHeight: '18px', color: '#b3261e' }}>{L('owner.hrBad')}</p>}
        <button type="button" className={s.cta} disabled={bad} onClick={() => onSave(out)}>{L('owner.save')}</button>
        <button type="button" className={s.ghost} onClick={onClose}>{L('owner.cancel')}</button>
      </div>
    </div>
  );
}

export function BranchForm({ L, lang, branch, onSaved }: { L: Lfn; lang: Lang; branch: Branch | null; onSaved: (m: string) => void }) {
  const [name, setName] = useState(branch?.name ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [phone, setPhone] = useState(branch?.phone ?? '');
  const [closed, setClosed] = useState(!!branch?.closedForNow);
  const [hours, setHours] = useState<Record<string, string[][]>>(branch?.hours ?? {});
  // Its pin on the customers' map (DECISIONS 2026-12-10): required for a new branch.
  const [pin, setPin] = useState<LatLng | null>(branch?.lat != null && branch?.lng != null ? { lat: branch.lat, lng: branch.lng } : null);
  const [err, setErr] = useState('');
  const [day, setDay] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const hoursText = (spans?: string[][]) => (spans?.length ? spans.map(([o, c]) => `${o} – ${c}`).join(', ') : L('owner.closedTxt'));
  const dayName = (i: number) => (lang === 'om' ? OROMO_WEEKDAYS[(i + 1) % 7] : new Date(Date.UTC(2026, 0, 5 + i)).toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'long', timeZone: 'UTC' }));
  const save = async () => {
    if (name.trim().length < 2) return setErr(L('owner.snNeedName'));
    for (const d of DAYS) for (const [o, c] of hours[d] ?? []) if (c <= o) return setErr(L('owner.hrBad'));
    if (!pin) return setErr(L('owner.locTap'));
    try {
      if (branch) await authed('owner', 'POST', `/owner/branches/${branch.id}`, { name, address, phone, hours, closedForNow: closed, ...pin });
      else await authed('owner', 'POST', '/owner/branches', { name, address, phone, hours, ...pin });
      onSaved(branch ? L('owner.brSavedToast') : L('owner.brAddedToast'));
    } catch (e) {
      setErr(e instanceof ApiFailure && e.code === 'bad_phone' ? L('owner.dtPhoneErr') : e instanceof ApiFailure && e.code === 'outside_ethiopia' ? L('owner.locOutside') : L('common.offline'));
    }
  };
  return (
    <>
      <label htmlFor="bn" className={s.label}>{L('owner.brName')}</label>
      <input id="bn" className={s.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="ba" className={s.label}>{L('owner.dtAddr')}</label>
      <input id="ba" className={s.input} value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
      <label htmlFor="bp" className={s.label}>{L('owner.phoneLbl')}</label>
      <PhoneInput id="bp" value={phone} placeholder="11 000 0000" onChange={setPhone} />
      <div className={s.section}>{L('owner.locSection')}</div>
      <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px', color: '#56625f' }}>{L('owner.locSectionHelp')}</p>
      <PinPicker L={L} pin={pin} onPin={(p) => { setPin(p); setErr(''); }} height={220} />
      {branch ? (
        <>
          {/* OwnBranchForm "Closed for now": customers see it closed; nothing else changes. */}
          <div className={s.kvCard} style={{ marginTop: 16, padding: '0 16px' }}>
            <CardEndSwitch on={closed} title={L('owner.brClosedT')} sub={L('owner.brClosedS')} onToggle={() => setClosed(!closed)} />
          </div>
          <p className={s.muted} style={{ margin: '8px 4px 0' }}>{L('owner.brClosedHelp')}</p>
          <div className={s.section}>{L('owner.brStaffLbl')}</div>
          <p style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: '#2f4a46' }}>{branch.people?.length ? branch.people.join(', ') : L('owner.brNoStaff')}</p>
        </>
      ) : <p className={s.muted} style={{ margin: '8px 4px 0' }}>{L('owner.brAddNote')}</p>}
      <div className={s.section}>{L('owner.shHours')}</div>
      <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px', color: '#56625f' }}>{L('owner.hrHelp')}</p>
      {/* OwnHours: a row per day with its hours and the Today tag; tapping opens OwnHoursDay. */}
      <div style={{ ...BOX, marginTop: 12, padding: '0 16px' }}>
        {DAYS.map((d, i) => <BoardRow key={d} first={i === 0} ico={IC.clock} t={dayName(i)} sub={hoursText(hours[d])} v={i === todayIndex() ? L('owner.todayTag') : undefined} onClick={() => setDay(i)} />)}
      </div>
      <button type="button" className={s.outline} style={{ marginTop: 14, minHeight: 48 }} onClick={() => { setHours(Object.fromEntries(DAYS.map((d) => [d, hours.mon ?? []])).valueOf() as Record<string, string[][]>); setNote(L('owner.hrAllToast', { a: dayName(0) })); }}>{L('owner.hrAll')}</button>
      {note && <p role="status" className={s.muted} style={{ margin: '6px 4px 0' }}>{note}</p>}
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.hrNote')}</p>
      {day !== null && <HoursDay L={L} title={dayName(day)} span={hours[DAYS[day]]?.[0] ?? null}
        onSave={(span) => { const n = { ...hours }; if (span) n[DAYS[day]] = [span]; else delete n[DAYS[day]]; setHours(n); setDay(null); }}
        onAll={(span) => { setHours(Object.fromEntries(DAYS.filter(() => !!span).map((d) => [d, [span!]]))); setNote(L('owner.hrApplyToast')); setDay(null); }}
        onClose={() => setDay(null)} />}
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" className={s.cta} onClick={save}>{L('owner.save')}</button>
    </>
  );
}

export function Details({ L, shop, onSaved }: { L: Lfn; shop: { name: string; shopCode: string; city?: string; phone?: string | null } | null; onSaved: (m: string) => void }) {
  const [name, setName] = useState(shop?.name ?? '');
  const [city, setCity] = useState(shop?.city ?? '');
  const [phone, setPhone] = useState(shop?.phone ?? '');
  const [err, setErr] = useState('');
  // Customers see this on the business page (Owner board dtHelp), with Call when a phone is set.
  const save = async () => {
    try {
      await authed('owner', 'POST', '/owner/shop', { name, city, phone });
      onSaved(L('owner.savedDetails'));
    } catch (e) {
      setErr(e instanceof ApiFailure && e.code === 'bad_phone' ? L('owner.dtPhoneErr') : L('common.offline'));
    }
  };
  return (
    <>
      <p className={s.help}>{L('owner.detHelp')}</p>
      <label htmlFor="dn" className={s.label}>{L('owner.bizName')}</label>
      <input id="dn" className={s.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="dc" className={s.label}>{L('owner.dtAddr')}</label>
      <input id="dc" className={s.input} value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} />
      <label htmlFor="dp" className={s.label}>{L('owner.dtBizPhone')}</label>
      <PhoneInput id="dp" value={phone} placeholder="11 000 0000" onChange={(v) => { setPhone(v); setErr(''); }} />
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" className={s.cta} onClick={save}>{L('owner.save')}</button>
    </>
  );
}
