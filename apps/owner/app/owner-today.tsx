'use client';

import { useEffect, useState } from 'react';
import { authed } from '@temelash/ui';
import { formatWhen } from './owner-more';
import { IC, Icon, useLoad, type Lfn } from './owner-ui';
import s from './app.module.css';
import { Choice } from './choice';
import { EAT } from './owner-shared';

/** OwnToday pieces (figures, week chart, near-reward card) and OwnReview (approvals, typed by hand). */

/** OwnToday figures: stamps (and the change since the same day last week), new customers, rewards, cashiers working. */
export function Kpis({ L, t, onOpen }: { L: Lfn; t?: { stamps: number; rewards: number; stampsWeekAgo?: number; newCustomers?: number; working?: { on: number; of: number } }; onOpen?: (k: 'stamps' | 'new' | 'rewards' | 'working') => void }) {
  const change = t && t.stampsWeekAgo ? Math.round((t.stamps / t.stampsWeekAgo - 1) * 100) : 0;
  const items: Array<[string, string, string, 'stamps' | 'new' | 'rewards' | 'working']> = [
    [t ? String(t.stamps) : '–', L('owner.kStamps'), change > 0 ? L('owner.kMoreWeek', { a: change }) : '', 'stamps'],
    [t?.newCustomers !== undefined ? String(t.newCustomers) : '–', L('owner.kNew'), '', 'new'],
    [t ? String(t.rewards) : '–', L('owner.kRewards'), '', 'rewards'],
    [t?.working ? L('owner.ofTxt', { a: t.working.on, b: t.working.of }) : '–', L('owner.kWorking'), '', 'working'],
  ];
  return (
    <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      {items.map(([v, l, d, k]) => (
        <button key={l} type="button" onClick={onOpen ? () => onOpen(k) : undefined} disabled={!onOpen}
          style={{ boxSizing: 'border-box', padding: 14, borderRadius: 20, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)', textAlign: 'left', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", color: 'inherit', cursor: onOpen ? 'pointer' : 'default', position: 'relative' }}>
          <div style={{ fontSize: 26, lineHeight: '30px', fontWeight: 700, color: '#0f3d3a' }}>{v}</div>
          <div style={{ marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{l}</div>
          {d && <div style={{ marginTop: 4, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{d}</div>}
          {onOpen && <span style={{ position: 'absolute', top: 14, right: 12 }}><Icon d={IC.chev} size={16} color="#8b958f" /></span>}
        </button>
      ))}
    </div>
  );
}

const DAY_SHORT = ['main.daySun', 'main.dayMon', 'main.dayTue', 'main.dayWed', 'main.dayThu', 'main.dayFri', 'main.daySat'];

/** OwnToday "Stamps, last 7 days": today dark, other days grey, and how today compares with the average. */
export function Week({ path, L }: { path: string; L: Lfn }) {
  const r = useLoad<{ stamps: number; byDay: Array<{ day: string; stamps: number }> }>(path);
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86_400_000).toLocaleDateString('en-CA', { timeZone: EAT }));
  const by = new Map((r.data?.byDay ?? []).map((d) => [d.day, d.stamps]));
  const vals = days.map((d) => by.get(d) ?? 0);
  const max = Math.max(1, ...vals);
  const avg = vals.reduce((a, b) => a + b, 0) / 7;
  const pct = avg ? Math.round((vals[6] / avg - 1) * 100) : 0;
  const note = !avg ? '' : pct < 0 ? L('owner.chartNote', { a: -pct }) : pct > 0 ? L('owner.chartNoteUp', { a: pct }) : L('owner.chartNoteSame');
  return (
    <div style={{ marginTop: 12, boxSizing: 'border-box', padding: 16, borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f3d3a' }}>{L('owner.chartStamps7')}</h2>
        <span style={{ fontSize: 13, color: '#56625f' }}>{L('owner.chartTotal', { a: r.data?.stamps ?? 0 })}</span>
      </div>
      <div role="img" aria-label={L('owner.chartAria')} style={{ marginTop: 12, display: 'flex', alignItems: 'flex-end', gap: 6, height: 124 }}>
        {days.map((d, i) => (
          <div key={d} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
            <span style={{ fontSize: 13, lineHeight: '16px', color: i === 6 ? '#0f3d3a' : '#56625f', fontWeight: 700 }}>{vals[i]}</span>
            <span style={{ display: 'block', width: '100%', maxWidth: 34, height: Math.max(6, Math.round((vals[i] / max) * 90)), borderRadius: '5px 5px 0 0', background: i === 6 ? '#0f3d3a' : '#d9c9b5', marginTop: 3 }} />
            <span style={{ marginTop: 4, fontSize: 13, lineHeight: '16px', color: '#56625f' }}>{L(DAY_SHORT[new Date(d + 'T12:00:00+03:00').getUTCDay()])}</span>
          </div>
        ))}
      </div>
      {note && <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{note}</p>}
    </div>
  );
}

/** OwnToday: customers one stamp from a reward (who allow shop news), and a message for them. */
export function NearCard({ L, onWrite }: { L: Lfn; onWrite: () => void }) {
  const n = useLoad<{ audience?: { near?: number } }>('/owner/news');
  const near = n.data?.audience?.near ?? 0;
  if (!near) return null;
  return (
    <div style={{ marginTop: 12, boxSizing: 'border-box', padding: 16, borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span style={{ flex: 'none' }}><Icon d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5l-5.4 3 1.2-6-4.5-4.2 6.1-.7z" size={24} color="#2f4a46" /></span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#0f3d3a' }}>{L('owner.nearTitle', { a: near }, near)}</div>
          <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.nearHelp')}</p>
        </div>
      </div>
      <button type="button" className={s.outline} style={{ marginTop: 12, minHeight: 48 }} onClick={onWrite}>{L('owner.nearBtn')}</button>
    </div>
  );
}

export function Review({ L, q, start, onDone }: { L: Lfn; q: string; start: 'appr' | 'hand'; onDone: (msg: string) => void }) {
  type Item = { id: string; at: string; staff: string | null; branch: string | null; phone?: string | null; hourCount?: number; hourLimit?: number | null };
  const [tabSel, setTab] = useState(start);
  const appr = useLoad<Item[]>(`/owner/approvals?${q}`);
  const hand = useLoad<Item[]>(`/owner/to-check?${q}`);
  // What was done to each card on this visit, so it stays on screen with its result (as on the board).
  const [done, setDone] = useState<Record<string, 'ok' | 'no'>>({});
  const act = async (path: string, body: object, msg: string, ids: string[], res: 'ok' | 'no') => {
    await authed('owner', 'POST', path, body);
    setDone((d) => ({ ...d, ...Object.fromEntries(ids.map((i) => [i, res])) }));
    onDone(msg);
  };
  const isA = tabSel === 'appr';
  // Keep cards answered on this visit in the list until the screen is left.
  const [seen, setSeen] = useState<Record<string, Item[]>>({ appr: [], hand: [] });
  useEffect(() => { if (appr.data) setSeen((x) => ({ ...x, appr: mergeItems(x.appr, appr.data!) })); }, [appr.data]);
  useEffect(() => { if (hand.data) setSeen((x) => ({ ...x, hand: mergeItems(x.hand, hand.data!) })); }, [hand.data]);
  const list = isA ? seen.appr : seen.hand;
  const open = list.filter((x) => !done[x.id]);
  const time = (iso: string) => formatWhen(iso, 'en', false);
  return (
    <>
      <Choice style={{ marginTop: 12 }} label={L('owner.filterLbl')} value={isA ? 'appr' : 'hand'} onChange={setTab} options={[['appr', L('owner.rvApprove', { a: (appr.data ?? []).length })], ['hand', L('owner.rvHand', { a: (hand.data ?? []).length })]] as const} />
      <p className={s.help}>{isA ? L('owner.rvHelpAppr') : L('owner.rvHelpHand')}</p>
      {isA && open.length > 1 && (
        <button type="button" className={s.cta} onClick={() => act('/owner/approvals/decide', { stampIds: open.map((x) => x.id), decision: 'approved' }, L('owner.rvAllToast', { a: open.length }), open.map((x) => x.id), 'ok')}>{L('owner.approveAll')}</button>
      )}
      {list.map((x) => {
        const res = done[x.id];
        const why = isA ? (x.hourLimit ? L('owner.rvOver', { a: x.hourCount ?? 0, b: x.hourLimit }) : L('owner.rvHelpAppr')) : L('owner.rvHandWhy');
        return (
          <div key={x.id} style={{ marginTop: 10, boxSizing: 'border-box', padding: 14, borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 'none', width: 44, height: 44, borderRadius: '50%', background: '#fbf3ea', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon d={IC.users} size={20} color="#2f4a46" /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f3d3a' }}>{x.phone ?? x.staff ?? '—'}</div>
                <div style={{ marginTop: 1, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.rvSub', { a: x.staff ?? '', b: x.branch ?? '', c: time(x.at) })}</div>
              </div>
            </div>
            <div style={{ marginTop: 10, padding: '8px 12px', border: '1.5px dashed #9a9a9a', borderRadius: 10, fontSize: 13, lineHeight: '18px', fontWeight: 700, color: '#0f3d3a' }}>{why}</div>
            {!res ? (
              <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                <button type="button" className={s.outline} style={{ flex: 1, marginTop: 0, minHeight: 48 }}
                  onClick={() => (isA
                    ? act('/owner/approvals/decide', { stampIds: [x.id], decision: 'rejected' }, L('owner.rvDeclinedToast'), [x.id], 'no')
                    : act('/owner/to-check/take-back', { stampIds: [x.id] }, L('owner.rvTakenToast'), [x.id], 'no'))}>
                  {isA ? L('owner.rvDecline') : L('owner.rvTakeBack')}
                </button>
                <button type="button" className={s.cta} style={{ flex: 1, marginTop: 0, minHeight: 48 }}
                  onClick={() => (isA
                    ? act('/owner/approvals/decide', { stampIds: [x.id], decision: 'approved' }, L('owner.rvApprovedToast'), [x.id], 'ok')
                    : act('/owner/to-check/mark', { stampIds: [x.id] }, L('owner.rvFineToast'), [x.id], 'ok'))}>
                  {isA ? L('owner.rvApprove1') : L('owner.rvLooksFine')}
                </button>
              </div>
            ) : (
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: '#0f3d3a' }}>
                <Icon d={res === 'ok' ? IC.check : IC.x} size={20} color="#2f4a46" />
                <span>{res === 'ok' ? (isA ? L('owner.rvApproved') : L('owner.rvFine')) : (isA ? L('owner.rvDeclined') : L('owner.rvTaken'))}</span>
              </div>
            )}
          </div>
        );
      })}
      {(appr.data && hand.data) && open.length === 0 && (
        <div style={{ marginTop: 14, boxSizing: 'border-box', padding: 16, borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
          <div style={{ textAlign: 'center', padding: '14px 0' }}>
            <Icon d={IC.check} size={34} color="#2f4a46" />
            <div style={{ marginTop: 8, fontSize: 16, fontWeight: 700, color: '#0f3d3a' }}>{L('owner.rvNone')}</div>
            <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.rvNoneSub')}</p>
          </div>
        </div>
      )}
    </>
  );
}

/** Items still waiting plus those already answered on this visit (kept so their result shows). */
function mergeItems<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const ids = new Set(next.map((x) => x.id));
  return [...next, ...prev.filter((x) => !ids.has(x.id))].sort((a, b) => ((a as unknown as { at: string }).at < (b as unknown as { at: string }).at ? -1 : 1));
}
