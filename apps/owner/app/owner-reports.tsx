'use client';

import { useState } from 'react';
import { OROMO_WEEKDAYS } from '@temelash/ethiopian-calendar';
import { type Lang } from '@temelash/i18n';
import { authed } from '@temelash/ui';
import { logText } from './owner-more';
import { IC, Icon, useLoad, type Lfn } from './owner-ui';
import s from './app.module.css';
import { BOX, type Branch, when } from './owner-shared';

/** OwnReports and OwnLog. */

type BoardReport = {
  period: 'today' | '7' | '30'; days: number; stamps: number; newCustomers: number; rewards: number; cameBackPct: number;
  bars: Array<{ label: string; n: number }>; hours: Array<{ from: string; n: number }>;
  staff: Array<{ id: string; name: string; stamps: number; handPct: number }>; branches: Array<{ id: string; name: string; stamps: number }>;
  costEach: number; rewardCost: number;
};
const RP_KV = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, padding: '10px 0', fontSize: 14 } as const;

/** A bar chart as on OwnReports: the number above each bar, the label under it, one bar dark. */
function Bars({ L, bars, height, max, dark }: { L: Lfn; bars: Array<{ l: string; n: number }>; height: number; max: number; dark: (i: number, top: number) => boolean }) {
  const top = Math.max(1, ...bars.map((x) => x.n));
  return (
    <div role="img" aria-label={L('owner.chartAria')} style={{ marginTop: 12, display: 'flex', alignItems: 'flex-end', gap: 6, height }}>
      {bars.map((x, i) => {
        const on = dark(i, top) && x.n > 0;
        return (
          <div key={i} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
            <span style={{ fontSize: 13, lineHeight: '16px', color: on ? '#333' : '#595959', fontWeight: 700 }}>{x.n}</span>
            <span style={{ display: 'block', width: '100%', maxWidth: 34, height: Math.max(6, Math.round((x.n / top) * max)), borderRadius: '5px 5px 0 0', background: on ? '#333' : '#bdbdbd', marginTop: 3 }} />
            <span style={{ marginTop: 4, fontSize: 13, lineHeight: '16px', color: '#595959', whiteSpace: 'nowrap' }}>{x.l}</span>
          </div>
        );
      })}
    </div>
  );
}

/** OwnReports: period and branch, four figures, stamps over time, busiest hours, cashiers, branches, cost, spreadsheet. */
export function Reports({ L, lang, isMgr, branches, start = '7' }: { L: Lfn; lang: Lang; isMgr: boolean; branches: Branch[]; start?: 'today' | '7' | '30' }) {
  const [period, setPeriod] = useState<'today' | '7' | '30'>(start);
  const [branch, setBranch] = useState('');
  const [saved, setSaved] = useState('');
  const q = `period=${period}${branch ? `&branchId=${branch}` : ''}`;
  const r = useLoad<BoardReport>(`/owner/reports?${q}`);
  const d = r.data;
  const chip = (on: boolean) => ({ minHeight: 44, padding: '0 16px', borderRadius: 22, border: on ? '1.5px solid #333' : '1.5px solid #bdbdbd', background: on ? '#333' : '#fff', color: on ? '#fff' : '#333', font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", letterSpacing: 0.3, cursor: 'pointer' }) as const;
  const sec = { margin: '20px 4px 8px', fontSize: 13, letterSpacing: 0.8, color: '#595959' } as const;
  const dayLbl = (iso: string) => {
    const dt = new Date(`${iso}T12:00:00Z`);
    if (lang === 'om') return OROMO_WEEKDAYS[dt.getUTCDay()].slice(0, 3);
    return dt.toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'short', timeZone: 'UTC' });
  };
  const exportCsv = async () => {
    setSaved('');
    try {
      const x = await authed<{ filename: string; csv: string }>('owner', 'GET', `/owner/reports/export?${q}&lang=${lang}`);
      const url = URL.createObjectURL(new Blob([x.csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = x.filename;
      link.click();
      URL.revokeObjectURL(url);
      setSaved(L('owner.rpExported'));
    } catch {
      setSaved(L('common.offline'));
    }
  };
  const peak = d ? d.hours.reduce((m, h, i) => (h.n > d.hours[m].n ? i : m), 0) : 0;
  const peakTo = d ? `${String(8 + peak * 2 + 2).padStart(2, '0')}:00` : '';
  return (
    <>
      <div style={{ marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {([['today', L('owner.pToday')], ['7', L('owner.p7')], ['30', L('owner.p30')]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={period === v} style={chip(period === v)} onClick={() => setPeriod(v)}>{l}</button>)}
      </div>
      {!isMgr && branches.length > 1 && (
        <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" aria-pressed={!branch} style={chip(!branch)} onClick={() => setBranch('')}>{L('owner.allBranches')}</button>
          {branches.map((b) => <button key={b.id} type="button" aria-pressed={branch === b.id} style={chip(branch === b.id)} onClick={() => setBranch(b.id)}>{b.name}</button>)}
        </div>
      )}
      {isMgr && (
        <div style={{ marginTop: 10, display: 'flex' }}>
          <div className={s.scope} style={{ marginTop: 0 }}><span>{L('owner.mgScope', { a: branches[0]?.name ?? '' })}</span></div>
        </div>
      )}
      <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {([[d?.stamps, L('owner.kStamps')], [d?.newCustomers, L('owner.kNew')], [d ? `${d.cameBackPct}%` : undefined, L('owner.kReturn')], [d?.rewards, L('owner.kRewards')]] as Array<[number | string | undefined, string]>).map(([v, l]) => (
          <div key={l} style={{ ...BOX, padding: 14 }}>
            <div style={{ fontSize: 24, lineHeight: '28px', fontWeight: 700, color: '#333' }}>{v ?? '–'}</div>
            <div style={{ marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#595959' }}>{l}</div>
          </div>
        ))}
      </div>
      {d && (
        <>
          <div style={{ ...BOX, marginTop: 12, padding: 16 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#333' }}>{period === 'today' ? L('owner.rpByHour') : period === '7' ? L('owner.rpByDay') : L('owner.rpByWeek')}</h2>
            <Bars L={L} height={124} max={90}
              bars={d.bars.map((x) => ({ n: x.n, l: period === 'today' ? x.label.slice(0, 2) : period === '7' ? dayLbl(x.label) : L('owner.wk', { a: x.label }) }))}
              dark={(i, top) => (period === 'today' ? d.bars[i].n === top : i === d.bars.length - 1)} />
          </div>
          <div style={sec}>{L('owner.rpHoursT')}</div>
          <div style={{ ...BOX, padding: 16 }}>
            <Bars L={L} height={104} max={70} bars={d.hours.map((h) => ({ n: h.n, l: h.from.slice(0, 2) }))} dark={(i, top) => d.hours[i].n === top} />
            {d.hours[peak].n > 0 && <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.rpPeak', { a: `${d.hours[peak].from}–${peakTo}`, b: Math.max(1, Math.round(d.hours[peak].n / d.days)) })}</p>}
          </div>
          {d.staff.length > 0 && (
            <>
              <div style={sec}>{L('owner.rpStaffT')}</div>
              <div style={{ ...BOX, padding: '4px 16px' }}>
                {d.staff.map((p, i) => <div key={p.id} style={{ ...RP_KV, borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}><span style={{ color: '#444' }}>{p.name}</span><span style={{ fontWeight: 700, color: '#333', textAlign: 'right' }}>{L('owner.rpStaffV', { a: p.stamps, b: p.handPct })}</span></div>)}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.rpHandHelp')}</p>
            </>
          )}
          {!isMgr && d.branches.length > 1 && (
            <>
              <div style={sec}>{L('owner.rpBranchT')}</div>
              <div style={{ ...BOX, padding: '4px 16px' }}>
                {d.branches.map((b, i) => <div key={b.id} style={{ ...RP_KV, borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}><span style={{ color: '#444' }}>{b.name}</span><span style={{ fontWeight: 700, color: '#333', textAlign: 'right' }}>{L('owner.rpBrV', { a: b.stamps })}</span></div>)}
              </div>
            </>
          )}
          <div style={sec}>{L('owner.rpCostT')}</div>
          <div style={{ ...BOX, padding: 16 }}>
            <div style={{ fontSize: 15, lineHeight: '21px', fontWeight: 700, color: '#333' }}>{L('owner.rpCostLine', { a: d.rewards, b: d.costEach, c: d.rewardCost })}</div>
            <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.rpCostHelp')}</p>
          </div>
        </>
      )}
      <button type="button" className={s.outline} style={{ marginTop: 16, minHeight: 48 }} onClick={exportCsv}>{L('owner.rpExport')}</button>
      {saved && <p role="status" className={s.muted} style={{ margin: '6px 4px 0' }}>{saved}</p>}
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.rpPrivacy')}</p>
    </>
  );
}

type LogKind = 'stamp' | 'reward' | 'team' | 'settings' | 'other';
/** Which OwnLog filter an audit entry falls under. */
function logKind(type: string): LogKind {
  if (/^stamp\.|^card\.fix_(add|remove)|^card\.(paused|resumed)/.test(type)) return 'stamp';
  if (/^reward\.|^card\.fix_(undo|extend)|^redemption/.test(type)) return 'reward';
  if (/^team\.|^auth\.|^person\./.test(type)) return 'team';
  if (/^shop\.|^rules\.|^gift\.|^branch\.|^look\.|^alerts?\.|^prefs/.test(type)) return 'settings';
  return 'other';
}
const LOG_IC: Record<LogKind, string> = {
  stamp: IC.check, reward: 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 8.5 8.5 9.8 10.5 10 12 10zM12 10c2.5-4.5 6-3.5 4.5-1.5-1 1.3-3 1.5-4.5 1.5z',
  team: IC.users, settings: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4', other: IC.log,
};

export function Log({ L, lang, start = 'all' }: { L: Lfn; lang: Lang; start?: 'all' | LogKind }) {
  const log = useLoad<Array<{ at: string; actor: string | null; actorType: string; type: string; text: string }>>('/owner/log');
  const [filter, setFilter] = useState<'all' | LogKind>(start);
  const rows = (log.data ?? []).filter((e) => filter === 'all' || logKind(e.type) === filter);
  const chips: Array<['all' | LogKind, string]> = [['all', L('owner.lfAll')], ['stamp', L('owner.lfStamp')], ['reward', L('owner.lfReward')], ['team', L('owner.lfTeam')], ['settings', L('owner.lfSettings')]];
  return (
    <>
      <div className={s.chips} style={{ marginTop: 4 }}>
        {chips.map(([v, l]) => <button key={v} type="button" className={s.chip} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>)}
      </div>
      {log.data && rows.length > 0 && (
        <div style={{ boxSizing: 'border-box', marginTop: 12, padding: '4px 16px', borderRadius: 10, background: '#fff', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))' }}>
          {rows.map((e, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '11px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}>
              <Icon d={LOG_IC[logKind(e.type)]} size={20} color="#444" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#333' }}>{logText(lang, e.type, e.text)}</div>
                <div style={{ fontSize: 13, lineHeight: '18px', color: '#595959' }}>{[e.actor ?? (e.actorType === 'system' ? L('owner.logSystem') : e.actorType), when(e.at, lang)].join(' · ')}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      {log.data && rows.length === 0 && <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.logNone')}</p>}
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.logKeep')}</p>
    </>
  );
}
