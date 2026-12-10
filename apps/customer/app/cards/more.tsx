'use client';

import { useEffect, useState } from 'react';
import { formatEthiopianDate, ethiopianDateOf, type Lang as CalLang } from '@temelash/ethiopian-calendar';
import type { Lang } from '@temelash/i18n';
import { authed, clockText, directionsUrl, loadClockPrefs, saveClockPrefs, type ClockPrefs } from '@temelash/ui';
import s from './wallet.module.css';

/**
 * Main board, the wallet's menu panel (who is signed in, Sign out, History)
 * and the History screen (stamps and rewards by month, filtered).
 * Notifications and Settings (the NOTIFICATIONS switches) arrived with Phase 6.
 */

type Lfn = (k: string, v?: Record<string, string | number>, n?: number) => string;

const X = 'M6 6l12 12M18 6L6 18';
const OUT = 'M15 4h4v16h-4M10 16l4-4-4-4M14 12H4';
const HIST = 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2';
const CHEV = 'M9 6l6 6-6 6';
const BACK = 'M15 6l-6 6 6 6';
const USER = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6';
const EAT = 'Africa/Addis_Ababa';
export const BELL = 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0';
const COG = 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z';

function Icon({ d, size = 22, color = '#0f3d3a', width = 1.6 }: { d: string; size?: number; color?: string; width?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

export function CustomerMenu({ L, unread, onClose, onSignOut, onHistory, onNotifications, onSettings }: { L: Lfn; unread: number; onClose: () => void; onSignOut: () => void; onHistory: () => void; onNotifications: () => void; onSettings: () => void }) {
  const [phone, setPhone] = useState('');
  useEffect(() => {
    authed<{ phone: string | null }>('customer', 'GET', '/me').then((m) => setPhone(m.phone ? '0' + m.phone.slice(4) : '')).catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={`${s.menuWrap} tc-fade`}>
      <button type="button" className={s.menuDim} aria-label={L('main.closeMenu')} onClick={onClose} />
      <div className={`${s.menuPanel} tc-panel`} role="dialog" aria-modal="true" aria-label={L('main.menu')}>
        <div className={s.menuHdr}>
          <h2 className={s.menuTitle}>{L('main.menu')}</h2>
          <button type="button" className={s.iconBtn} style={{ marginRight: -10 }} aria-label={L('main.closeMenu')} onClick={onClose} autoFocus><Icon d={X} /></button>
        </div>
        <div className={s.menuMe}>
          <div style={{ minWidth: 0 }}>
            <div className={s.menuName}><Icon d={USER} color="#2f4a46" width={1.8} /><span>{phone}</span></div>
          </div>
          <button type="button" className={s.menuOut} onClick={onSignOut}><Icon d={OUT} size={16} color="#2f4a46" width={2} /><span>{L('main.signOut')}</span></button>
        </div>
        <nav aria-label={L('main.menu')} className={s.menuNav}>
          <button type="button" className={s.menuItem} onClick={onNotifications}>
            <Icon d={BELL} color="#2f4a46" width={1.7} />
            <span style={{ flex: 1, minWidth: 0 }}>{L('main.notifications')}</span>
            {unread > 0 && <span className={s.menuBadge}>{unread}</span>}
            <Icon d={CHEV} size={16} color="#56625f" width={2} />
          </button>
          <button type="button" className={s.menuItem} onClick={onHistory}>
            <Icon d={HIST} color="#2f4a46" width={1.7} />
            <span style={{ flex: 1, minWidth: 0 }}>{L('main.history')}</span>
            <Icon d={CHEV} size={16} color="#56625f" width={2} />
          </button>
          <button type="button" className={s.menuItem} onClick={onSettings}>
            <Icon d={COG} color="#2f4a46" width={1.7} />
            <span style={{ flex: 1, minWidth: 0 }}>{L('main.settings')}</span>
            <Icon d={CHEV} size={16} color="#56625f" width={2} />
          </button>
        </nav>
      </div>
    </div>
  );
}

interface HistRow { type: 'stamp' | 'reward' | 'bonus'; kind?: 'follow' | 'review' | null; at: string; reward: string | null; shop: string; shopCode: string; color: string | null; logoUrl: string | null }

/** Shop logo, or initials on the shop colour (as on the cards). */
function Logo({ r }: { r: HistRow }) {
  if (r.logoUrl) return <img src={r.logoUrl} alt="" width={40} height={40} style={{ flex: 'none', borderRadius: '50%', objectFit: 'cover' }} />;
  const ini = r.shop.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return <span aria-hidden="true" className={s.histLogo} style={{ background: r.color ?? '#0f3d3a' }}>{ini}</span>;
}

export function History({ L, lang, onBack }: { L: Lfn; lang: Lang; onBack: () => void }) {
  const [rows, setRows] = useState<HistRow[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'stamp' | 'reward' | 'bonus'>('all');
  useEffect(() => {
    authed<HistRow[]>('customer', 'GET', '/customer/history').then(setRows).catch(() => setRows([]));
  }, []);
  const cal = loadClockPrefs().cal;
  const parts = (iso: string) => {
    const [y, m, d] = new Date(iso).toLocaleDateString('en-CA', { timeZone: EAT }).split('-').map(Number);
    return { y, m, d };
  };
  const shown = (rows ?? []).filter((r) => filter === 'all' || r.type === filter);
  const items: Array<{ head: string } | { row: HistRow; date: string }> = [];
  let last = '';
  for (const r of shown) {
    const { y, m, d } = parts(r.at);
    const head = `${L(`main.m${m}`)} ${y}`;
    if (head !== last) { items.push({ head }); last = head; }
    items.push({ row: r, date: cal === 'eth' ? formatEthiopianDate(ethiopianDateOf(new Date(r.at)), lang as CalLang) : `${d} ${L(`main.m${m}`)} ${y}` });
  }
  return (
    <main className={`${s.screen} tc-fade`}>
      <div className={s.header}>
        <button type="button" className={s.iconBtn} aria-label={L('main.back')} onClick={onBack}><Icon d={BACK} size={24} /></button>
        <h1 className={s.title}>{L('main.history')}</h1>
        <div style={{ width: 44, height: 44 }} />
      </div>
      <div className={s.histBody}>
        <div className={s.histPick}>
          <select className={s.histSelect} aria-label={L('main.history')} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            {([['all', 'main.hAll'], ['stamp', 'main.hStamps'], ['reward', 'main.hRewards'], ['bonus', 'main.hBonuses']] as const).map(([v, k]) => <option key={v} value={v}>{L(k)}</option>)}
          </select>
          <svg className={s.histCaret} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </div>
        {rows && shown.length === 0 && <div className={s.histEmpty}>{L('main.noHistory')}</div>}
        <div className={s.histList}>
          {items.map((it, i) => ('head' in it ? (
            <h2 key={i} className={s.histHead}>{it.head}</h2>
          ) : (
            <div key={i} className={s.histRow}>
              <Logo r={it.row} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className={s.histTitle}>{it.row.type === 'reward' ? L('main.hRewardT', { a: it.row.reward ?? '' }) : it.row.type === 'bonus' ? L(it.row.kind === 'review' ? 'main.hBonusGoogleT' : 'main.hBonusFollowT', { a: it.row.reward ?? '' }) : L('main.hStampT')}</div>
                <div className={s.histSub}>{it.row.shop} · {it.date}</div>
              </div>
              <span className={s.histBadge}>{it.row.type === 'reward' ? L('main.badgeRedeemed') : it.row.type === 'bonus' ? L('main.badgeBonus') : '+1'}</span>
            </div>
          )))}
        </div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- Notifications (Notifications board)
interface Notice { id: string; type: string; data: Record<string, unknown>; createdAt: string; readAt: string | null; shop: string | null; count: number | null; total: number | null; reward: string | null }
const N_ICON = {
  notice: 'M12 8v5M12 16.5h.01M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  stamp: 'M5 12.5l4.5 4.5L19 7.5',
  near: 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 8.5 8.5 9.8 10.5 10 12 10zM12 10c2.5-4.5 6-3.5 4.5-1.5-1 1.3-3 1.5-4.5 1.5z',
  exp: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  offer: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
};

/** The board's wording for each notification; card notices use the shop's customer messages. */
function noticeText(L: Lfn, lang: string, n: Notice): { icon: string; title: string; body: string } {
  const shop = n.shop ?? '';
  const d = n.data;
  const reward = n.reward ?? String(d.reward ?? '');
  const c = n.count ?? 0;
  const tot = n.total ?? 0;
  switch (n.type) {
    case 'stamp_added': return { icon: N_ICON.stamp, title: L('main.nStampT', { a: shop }), body: L('main.nStampB', { a: c, b: tot }) };
    case 'reward_unlocked': return { icon: N_ICON.near, title: L('main.rewardUnlocked'), body: L('main.rewardUnlockedSub', { a: reward }) };
    case 'reward_used': return { icon: N_ICON.stamp, title: L('main.rdDoneTitle'), body: `${shop} · ${reward}` };
    case 'near_reward': return { icon: N_ICON.near, title: L('main.nNearT'), body: L('main.nNearB', { a: shop, b: reward }) };
    case 'reward_expiring': return { icon: N_ICON.exp, title: L('main.nExpT'), body: L('main.nExpB', { a: reward, b: shop, c: Number(d.days ?? 0) }) };
    case 'news': {
      const texts = (d.texts ?? {}) as Record<string, { title: string; body: string }>;
      const t = texts[lang] ?? texts.en ?? texts.am ?? texts.om ?? { title: '', body: '' };
      return { icon: N_ICON.offer, title: L('main.nOfferT', { a: shop }), body: `${t.title}. ${t.body}` };
    }
    case 'card_paused': return { icon: N_ICON.notice, title: L('owner.cmPauseT', { a: shop }), body: L('owner.cmPauseB', { a: shop }) };
    case 'card_resumed': return { icon: N_ICON.notice, title: L('owner.cmResumeT'), body: L('owner.cmResumeB', { a: shop }) };
    case 'fix_add': return { icon: N_ICON.notice, title: L('owner.cmAddT'), body: L('owner.cmAddB', { a: shop, b: Number(d.count ?? 1), c, d: tot }) };
    case 'fix_remove': return { icon: N_ICON.notice, title: L('owner.cmRmT'), body: L('owner.cmRmB', { a: shop, b: Number(d.count ?? 1), c, d: tot }) };
    case 'fix_undo': return { icon: N_ICON.notice, title: L('owner.cmUndoT'), body: L('owner.cmUndoB', { a: shop, b: reward }) };
    case 'fix_extend': return { icon: N_ICON.notice, title: L('owner.cmExtT'), body: L('owner.cmExtB', { a: shop, b: reward, c: Number(d.days ?? 0) }) };
    default: return { icon: N_ICON.notice, title: shop, body: '' };
  }
}

/** "5m ago", "3h ago", "Yesterday", "4d ago" (board `ago`). */
function ago(L: Lfn, iso: string): string {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return m < 60 ? L('main.agoM', { a: m }) : m < 1440 ? L('main.agoH', { a: Math.floor(m / 60) }) : m < 2880 ? L('main.yesterday') : L('main.agoD', { a: Math.floor(m / 1440) });
}

export function Notifications({ L, lang, onBack }: { L: Lfn; lang: string; onBack: () => void }) {
  const [list, setList] = useState<Notice[] | null>(null);
  const load = () => authed<Notice[]>('customer', 'GET', '/customer/notifications').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const unread = (list ?? []).filter((n) => !n.readAt).length;
  const markAll = async () => { await authed('customer', 'POST', '/customer/notifications/read', {}); load(); };
  const open = async (n: Notice) => { if (!n.readAt) { await authed('customer', 'POST', '/customer/notifications/read', { id: n.id }); load(); } };
  return (
    <main className={`${s.screen} tc-fade`}>
      <div className={s.header}>
        <button type="button" className={s.iconBtn} aria-label={L('main.back')} onClick={onBack}><Icon d={BACK} size={24} /></button>
        <h1 className={s.title}>{L('main.notifications')}</h1>
        <div style={{ width: 44, height: 44 }} />
      </div>
      <div className={s.histBody}>
        <div className={s.notifTop}>
          <span role="status" style={{ fontSize: 13, letterSpacing: 0.4, color: '#56625f' }}>{unread ? L('main.newCount', { a: unread }) : L('main.allCaughtUp')}</span>
          <button type="button" className={s.markAll} onClick={markAll}>{L('main.markAllRead')}</button>
        </div>
        {list && list.length === 0 && <div className={s.histEmpty}>{L('main.noNotifs')}</div>}
        <div className={s.notifList}>
          {(list ?? []).map((n) => {
            const t = noticeText(L, lang, n);
            return (
              <button key={n.id} type="button" className={s.notif} aria-label={`${t.title}. ${t.body} ${ago(L, n.createdAt)}`} onClick={() => open(n)}>
                <span className={s.notifIcon}><Icon d={t.icon} size={20} color="#2f4a46" width={1.8} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className={s.notifT}>{t.title}</span>
                  {t.body && <span className={s.notifB}>{t.body}</span>}
                  <span className={s.notifW}>{ago(L, n.createdAt)}</span>
                </span>
                {!n.readAt && <span aria-hidden="true" className={s.notifDot} />}
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- Settings: NOTIFICATIONS, PRIVACY, ACCOUNT (Settings board)
type Prefs = { stamp: boolean; near: boolean; exp: boolean; offer: boolean };
type Privacy = { share: boolean; pers: boolean };

function Switch({ on, label, sub, onFlip, disabled }: { on: boolean; label: string; sub: string; onFlip: () => void; disabled: boolean }) {
  return (
    <li className={s.setRow}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, lineHeight: '19px', color: '#0f3d3a' }}>{label}</div>
        <div style={{ marginTop: 2, fontSize: 13, lineHeight: '17px', color: '#56625f' }}>{sub}</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={s.switchBtn} onClick={onFlip} disabled={disabled}>
        <span className={s.switchTrack} style={{ background: on ? '#0f3d3a' : '#e3d3c1' }}><span className={`${s.switchKnob} tc-knob`} style={{ left: on ? 23 : 3 }} /></span>
      </button>
    </li>
  );
}

const RADIO = { width: '100%', minHeight: 52, padding: 0, border: 0, borderTop: '1.5px dashed #ecdfcf', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#0f3d3a', font: "700 15px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer', textAlign: 'left' } as const;
const GROUP = { boxSizing: 'border-box', background: '#fff', borderRadius: 10, filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))', margin: '12px 0 0', padding: '0 18px' } as const;
const SET_H = { margin: 0, fontSize: 13, fontWeight: 400, letterSpacing: 1, color: '#2f4a46' } as const;
const SET_P = { margin: '6px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' } as const;

/** A radio list as on the Settings board: label on the left, a tick on the chosen row. */
function Radios<T extends string | boolean>({ label, title, opts, value, pick }: { label: string; title?: string; opts: Array<[T, string]>; value: T; pick: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} style={GROUP}>
      {title && <div style={{ paddingTop: 12, fontSize: 13, color: '#56625f' }}>{title}</div>}
      {opts.map(([v, l], i) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => pick(v)} style={{ ...RADIO, borderTop: !title && i === 0 ? 'none' : RADIO.borderTop }}>
          <span>{l}</span>
          {value === v && <Icon d="M5 12.5l4.5 4.5L19 7.5" size={22} color="#0f3d3a" width={2.4} />}
        </button>
      ))}
    </div>
  );
}

export function Settings({ L, lang, onLang, onBack, onGone }: { L: Lfn; lang: Lang; onLang: (l: Lang) => void; onBack: () => void; onGone: () => void }) {
  const [clock, setClock] = useState<ClockPrefs>(() => loadClockPrefs());
  const setC = (p: Partial<ClockPrefs>) => { const next = { ...clock, ...p }; setClock(next); saveClockPrefs(next); };
  const [p, setP] = useState<Prefs | null>(null);
  const [pv, setPv] = useState<Privacy | null>(null);
  const [flash, setFlash] = useState('');
  const [del, setDel] = useState<null | 'form' | 'done'>(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    authed<Prefs>('customer', 'GET', '/customer/prefs').then(setP).catch(() => {});
    authed<Privacy>('customer', 'GET', '/customer/privacy').then(setPv).catch(() => {});
  }, []);
  const flip = async (k: keyof Prefs) => {
    if (!p) return;
    const next = { ...p, [k]: !p[k] };
    setP(next);
    setP(await authed<Prefs>('customer', 'POST', '/customer/prefs', { [k]: next[k] }).catch(() => p));
  };
  const flipPv = async (k: keyof Privacy) => {
    if (!pv) return;
    const next = { ...pv, [k]: !pv[k] };
    setPv(next);
    setPv(await authed<Privacy>('customer', 'POST', '/customer/privacy', { [k]: next[k] }).catch(() => pv));
  };
  /** "Download my data": the file comes straight to the phone (phase-8.md, 8d). */
  const download = async () => {
    const d = await authed<object>('customer', 'GET', '/customer/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'joindebo-my-data.json'; a.click();
    URL.revokeObjectURL(url);
    setFlash(L('main.dataSaved'));
  };
  const confirmDelete = async () => {
    if (!/^\d{6}$/.test(pin)) return setErr(L('main.delErrorPin'));
    try { await authed('customer', 'POST', '/customer/account/delete', { pin }); setDel('done'); }
    catch { setErr(L('main.delWrongPin')); setPin(''); }
  };
  const header = (title: string, back: () => void) => (
    <div className={s.header}>
      <button type="button" className={s.iconBtn} aria-label={L('main.back')} onClick={back}><Icon d={BACK} size={24} /></button>
      <h1 className={s.title}>{title}</h1>
      <div style={{ width: 44, height: 44 }} />
    </div>
  );
  if (del) {
    return (
      <main className={`${s.screen} tc-fade`}>
        {header(L('main.deleteAccount'), () => (del === 'done' ? onGone() : setDel(null)))}
        <div className={s.histBody}>
          {del === 'form' ? (
            <>
              <h2 style={{ margin: '14px 0 0', fontSize: 18, fontWeight: 700, color: '#0f3d3a' }}>{L('main.delTitle')}</h2>
              <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '20px', color: '#56625f' }}>{L('main.delIntro')}</p>
              <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', fontSize: 14, lineHeight: '20px', color: '#2f4a46' }}>
                {['main.delItem1', 'main.delItem2', 'main.delItem3'].map((k) => <li key={k} style={{ display: 'flex', gap: 8, padding: '3px 0' }}><span aria-hidden="true">•</span>{L(k)}</li>)}
              </ul>
              <p style={{ margin: '12px 0 0', fontSize: 14, fontWeight: 700, color: '#b3261e' }}>{L('main.delNoUndo')}</p>
              <label htmlFor="delpin" className={s.setH} style={{ display: 'block' }}>{L('main.delPin')}</label>
              <input id="delpin" className="pin-input" type="password" inputMode="numeric" maxLength={6} autoComplete="off" value={pin} placeholder="••••••"
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
                style={{ marginTop: 8, width: '100%', boxSizing: 'border-box', height: 52, padding: '0 14px', border: '1.5px solid #2f4a46', borderRadius: 10, fontSize: 18, letterSpacing: 6 }} />
              <p role="alert" style={{ margin: '8px 0 0', minHeight: 18, fontSize: 13, lineHeight: '18px', color: '#b3261e' }}>{err}</p>
              <button type="button" onClick={confirmDelete} style={{ marginTop: 8, width: '100%', height: 52, border: 0, borderRadius: 10, background: '#b3261e', color: '#fff', font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>{L('main.delBtn')}</button>
              <button type="button" onClick={() => setDel(null)} style={{ marginTop: 8, width: '100%', height: 52, border: '1.5px solid #2f4a46', borderRadius: 10, background: 'none', color: '#2f4a46', font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>{L('main.delCancel')}</button>
            </>
          ) : (
            <>
              <h2 style={{ margin: '16px 0 0', fontSize: 18, fontWeight: 700, color: '#0f3d3a' }}>{L('main.delDoneTitle')}</h2>
              <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '20px', color: '#56625f' }}>{L('main.delDoneText')}</p>
              <button type="button" onClick={onGone} style={{ marginTop: 22, width: '100%', height: 52, border: 0, borderRadius: 10, background: '#0f3d3a', color: '#fff', font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>{L('main.done')}</button>
            </>
          )}
        </div>
      </main>
    );
  }
  const rows: Array<[keyof Prefs, string, string]> = [['stamp', 'main.tStamp', 'main.tStampS'], ['near', 'main.tNear', 'main.tNearS'], ['exp', 'main.tExp', 'main.tExpS'], ['offer', 'main.tOffer', 'main.tOfferS']];
  return (
    <main className={`${s.screen} tc-fade`}>
      {header(L('main.settings'), onBack)}
      <div className={s.histBody}>
        <h3 style={SET_H}>{L('main.language')}</h3>
        <p style={SET_P}>{L('main.langHelp')}</p>
        <Radios<Lang> label={L('main.language')} value={lang} pick={onLang} opts={[['en', 'English'], ['am', 'አማርኛ'], ['om', 'Afaan Oromoo']]} />

        <h3 style={{ ...SET_H, marginTop: 26 }}>{L('main.dateTimeH')}</h3>
        <p style={SET_P}>{L('main.dateTimeHelp')}</p>
        <Radios<ClockPrefs['cal']> label={L('main.calLbl')} title={L('main.calLbl')} value={clock.cal} pick={(v) => setC({ cal: v })} opts={[['greg', L('main.calGreg')], ['eth', L('main.calEth')]]} />
        <Radios<ClockPrefs['clock']> label={L('main.clockLbl')} title={L('main.clockLbl')} value={clock.clock} pick={(v) => setC({ clock: v })} opts={[['h24', L('main.clk24')], ['h12', L('main.clk12')], ['eth', L('main.clkEth')]]} />
        <Radios<boolean> label={L('main.ltLbl')} title={L('main.ltLbl')} value={clock.lt} pick={(v) => setC({ lt: v })} opts={[[true, L('main.ltShow')], [false, L('main.ltHide')]]} />

        <h3 className={s.setH} style={{ marginTop: 26 }}>{L('main.notificationsH')}</h3>
        <ul className={s.setList}>
          {rows.map(([k, label, sub]) => <Switch key={k} on={!!p?.[k]} label={L(label)} sub={L(sub)} onFlip={() => flip(k)} disabled={!p} />)}
        </ul>
        <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('main.noticeNote')}</p>
        <h3 className={s.setH}>{L('main.privacy')}</h3>
        <ul className={s.setList}>
          <Switch on={!!pv?.share} label={L('main.pShare')} sub={L('main.pShareS')} onFlip={() => flipPv('share')} disabled={!pv} />
          <Switch on={!!pv?.pers} label={L('main.pPers')} sub={L('main.pPersS')} onFlip={() => flipPv('pers')} disabled={!pv} />
          <li className={s.setRow}>
            <button type="button" className={s.markAll} style={{ width: '100%', textAlign: 'left', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onClick={download}>
              <span>{L('main.dlData')}</span><Icon d={CHEV} size={16} color="#56625f" width={2} />
            </button>
          </li>
        </ul>
        {flash && <p role="status" style={{ margin: '8px 0 0', fontSize: 13, color: '#0f3d3a' }}>{flash}</p>}
        <h3 className={s.setH}>{L('main.account')}</h3>
        <ul className={s.setList}>
          <li className={s.setRow}>
            <button type="button" className={s.markAll} style={{ width: '100%', textAlign: 'left', textDecoration: 'none', color: '#b3261e', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onClick={() => { setDel('form'); setPin(''); setErr(''); }}>
              <span>{L('main.deleteAccount')}</span><Icon d={CHEV} size={16} color="#b3261e" width={2} />
            </button>
          </li>
        </ul>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- Business page (BusinessPage board)
interface Biz {
  name: string; category: string; categoryOther?: string | null; city: string; phone: string | null; color: string; logoUrl: string | null; stampsNeeded: number | null; rewardValidDays: number | null;
  rewards: Array<{ at: number; reward: string }>; terms?: string[]; branches: Array<{ name: string; address: string | null; phone: string | null; hours: Record<string, string[][]>; closedForNow?: boolean; lat?: number | null; lng?: number | null }>;
}
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const DAY_KEY = ['main.dayMon', 'main.dayTue', 'main.dayWed', 'main.dayThu', 'main.dayFri', 'main.daySat', 'main.daySun'];
/** The board's category line (Main "tabFood" and friends). */
export const CAT_KEY: Record<string, string> = { cafe: 'main.tabFood', restaurant: 'main.tabFood', food: 'main.tabFood', bakery: 'main.tabFood', salon: 'main.tabSalon', barber: 'main.tabSalon', spa: 'main.tabSpa', car_wash: 'main.tabCar' };
const BIZ_BACK = 'M15 5l-7 7 7 7';
const PHONE_ICON = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z';
const PIN_ICON = 'M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z';
const ARROW_ICON = 'M5 12l14-7-7 14-2-5z';
const BOX = { boxSizing: 'border-box', background: '#fff', borderRadius: 10, filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))' } as const;
const H3 = { margin: 0, fontSize: 13, fontWeight: 400, letterSpacing: 1, color: '#2f4a46' } as const;
const ACTION = { ...BOX, flex: 1, height: 52, textDecoration: 'none', color: '#0f3d3a', fontSize: 14, fontWeight: 700, letterSpacing: 0.4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 } as const;

/** Day of week (0 = Monday) and "HH:MM" now in East Africa Time. */
function eatNow(): { day: number; hm: string } {
  const d = new Date(Date.now() + 3 * 3_600_000);
  return { day: (d.getUTCDay() + 6) % 7, hm: d.toISOString().slice(11, 16) };
}
const openAt = (hours: Record<string, string[][]>, day: number, hm: string) => (hours[WEEK[day]] ?? []).some(([o, c]) => hm >= o && hm < c);
const maps = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
/** The person's clock (Settings, DATE AND TIME); by default as on the board, "07:00 (1:00 LT)". */
let clockFor: (hm: string) => string = (hm) => hm;
const clock = (hm: string) => clockFor(hm);

/**
 * The board's open chip: "Open now · Closes 21:00 (3:00 LT)" or "Closed now · Opens 07:00 (1:00 LT)",
 * naming the day when the next opening is not today.
 */
function openState(L: Lfn, hours: Record<string, string[][]>, day: number, hm: string): { open: boolean; text: string } {
  const today = hours[WEEK[day]] ?? [];
  const now = today.find(([o, c]) => hm >= o && hm < c);
  if (now) return { open: true, text: `${L('main.openNow')} · ${L('main.closesAt', { a: clock(now[1]) })}` };
  for (let k = 0; k < 7; k++) {
    const d = (day + k) % 7;
    const next = (hours[WEEK[d]] ?? []).find(([o]) => k > 0 || o > hm);
    if (next) return { open: false, text: `${L('main.closedNow')} · ${L('main.opensAt', { a: (k === 0 ? '' : `${L(DAY_KEY[d])} `) + clock(next[0]) })}` };
  }
  return { open: false, text: L('main.closedNow') };
}

/** "Open now · Closes 21:00" for a branch, in the person's clock; null when it has no hours (the map uses it too). */
export function openLine(L: Lfn, hours: Record<string, string[][]>, closedForNow?: boolean): { open: boolean; text: string } | null {
  const prefs = loadClockPrefs();
  clockFor = (hm) => clockText(hm, prefs, [L('common.per0'), L('common.per1'), L('common.per2'), L('common.per3')]);
  if (closedForNow) return { open: false, text: L('main.closedNow') };
  if (!Object.keys(hours).length) return null;
  const now = eatNow();
  return openState(L, hours, now.day, now.hm);
}

/** Directions to the exact pin when the owner set one (DECISIONS 2026-12-10), else a search for the address. */
const way = (br: { lat?: number | null; lng?: number | null }, q: string) => (br.lat != null && br.lng != null ? directionsUrl({ lat: br.lat, lng: br.lng }) : maps(q));

export function BusinessPage({ L, shopCode, onBack }: { L: Lfn; shopCode: string; onBack: () => void }) {
  const [b, setB] = useState<Biz | null>(null);
  const prefs = loadClockPrefs();
  clockFor = (hm) => clockText(hm, prefs, [L('common.per0'), L('common.per1'), L('common.per2'), L('common.per3')]);
  useEffect(() => { authed<Biz>('customer', 'GET', `/shops/${shopCode}/details`).then(setB).catch(() => {}); }, [shopCode]);
  const now = eatNow();
  const main = b?.branches[0];
  const hasHours = !!main && Object.keys(main.hours).length > 0;
  // A branch closed for now (repairs, holidays) shows as closed, with no next opening.
  const os = main?.closedForNow ? { open: false, text: L('main.closedNow') } : main && hasHours ? openState(L, main.hours, now.day, now.hm) : null;
  const phone = b ? b.phone ?? main?.phone ?? null : null;
  // The branch address, then the city, unless the address already says it ("1000, 1000").
  const addr = b ? [main?.address, b.city].filter((x, i, all): x is string => !!x && !(i === 1 && (all[0] ?? '').toLowerCase().includes(x.toLowerCase()))).join(', ') : '';
  const terms = b ? [
    ...(b.branches.length > 1 ? [L('main.termRedeemAll', { a: b.name, b: b.city })] : []),
    // OwnCardRules "Terms customers see".
    ...(b.terms ?? []),
    L('main.oneStamp'),
    ...(b.rewardValidDays ? [L('main.termValid', { a: b.rewardValidDays })] : []),
    L('main.termNoCash'),
  ] : [];
  return (
    <main className={`${s.screen} tc-fade`}>
      <div className={s.header}>
        <button type="button" className={s.iconBtn} aria-label={L('main.back')} onClick={onBack}><Icon d={BIZ_BACK} size={24} /></button>
        <h1 className={s.title}>{L('main.business')}</h1>
        <div style={{ width: 44, height: 44 }} />
      </div>
      {b && (
        <div className={s.histBody}>
          <div style={{ ...BOX, padding: 20, textAlign: 'center' }}>
            {/* As on the board: the logo sits in a round badge, here a light tint of the shop colour (as on the cards). */}
            {b.logoUrl ? <div style={{ width: 72, height: 72, margin: '0 auto', borderRadius: '50%', overflow: 'hidden', background: `color-mix(in srgb, ${b.color} 16%, #fff)`, boxShadow: '0 1px 4px rgba(0,0,0,0.12)' }}><img src={b.logoUrl} alt={b.name} width={72} height={72} style={{ display: 'block', width: 72, height: 72, objectFit: 'cover' }} /></div>
              : <div role="img" aria-label={b.name} style={{ width: 72, height: 72, margin: '0 auto', borderRadius: '50%', background: b.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 24 }}>{b.name.slice(0, 2).toUpperCase()}</div>}
            <h2 style={{ margin: '12px 0 0', fontSize: 18, fontWeight: 700, letterSpacing: 1.2, color: '#0f3d3a', textTransform: 'uppercase' }}>{b.name}</h2>
            {(CAT_KEY[b.category] || b.categoryOther) && <div style={{ marginTop: 4, fontSize: 13, letterSpacing: 0.8, color: '#56625f' }}>{CAT_KEY[b.category] ? L(CAT_KEY[b.category]) : b.categoryOther}</div>}
            {os && (
              <div style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', minHeight: 28, boxSizing: 'border-box', padding: '4px 14px', border: `1.5px solid ${os.open ? '#0f3d3a' : '#2f4a46'}`, borderRadius: 14, background: os.open ? '#0f3d3a' : '#fff', color: os.open ? '#fff' : '#2f4a46', fontSize: 13, fontWeight: 700, letterSpacing: 0.2 }}>{os.text}</div>
            )}
          </div>

          {(phone || main?.address || main?.lat != null) && (
            <div style={{ marginTop: 14, display: 'flex', gap: 12 }}>
              {phone && <a href={`tel:${phone.replace(/\s/g, '')}`} style={ACTION}><Icon d={PHONE_ICON} size={20} width={1.8} /><span>{L('main.call')}</span></a>}
              {(main?.address || main?.lat != null) && <a href={way(main!, `${b.name} ${main?.address ?? ''} ${b.city}`)} target="_blank" rel="noopener noreferrer" style={ACTION}><Icon d={PIN_ICON} size={20} width={1.8} /><span>{L('main.directions')}</span></a>}
            </div>
          )}

          <dl style={{ ...BOX, margin: '14px 0 0', padding: '4px 18px' }}>
            <div style={{ display: 'flex', gap: 12, padding: '14px 0' }}>
              <dt style={{ flex: 'none', width: 76, fontSize: 13, lineHeight: '20px', color: '#56625f' }}>{L('main.address')}</dt>
              <dd style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 14, lineHeight: '20px', color: '#2f4a46' }}>{addr || '—'}</dd>
            </div>
            {phone && (
              <div style={{ display: 'flex', gap: 12, padding: '14px 0', borderTop: '1.5px dashed #e3d3c1' }}>
                <dt style={{ flex: 'none', width: 76, fontSize: 13, lineHeight: '20px', color: '#56625f' }}>{L('main.phone')}</dt>
                <dd style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 14, lineHeight: '20px', color: '#2f4a46' }}>{phone}</dd>
              </div>
            )}
          </dl>

          {hasHours && main && (
            <div style={{ ...BOX, marginTop: 14, padding: 18 }}>
              <h3 style={H3}>{L('main.hours')}</h3>
              <ul style={{ margin: '10px 0 0', padding: 0, listStyle: 'none' }}>
                {WEEK.map((d, i) => {
                  const slots = main.hours[d] ?? [];
                  const today = i === now.day;
                  return (
                    <li key={d} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #ecdfcf', fontSize: 14, color: today ? '#0f3d3a' : '#56625f', fontWeight: today ? 700 : 400 }}>
                      <span>{L(DAY_KEY[i])}</span>
                      <span>{slots.length ? slots.map(([o, c]) => `${clock(o)} – ${clock(c)}`).join(', ') : L('main.closed')}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {b.branches.length > 1 && (
            <div style={{ ...BOX, marginTop: 14, padding: '18px 18px 6px' }}>
              <h3 style={H3}>{L('main.branches')}</h3>
              <ul style={{ margin: '6px 0 0', padding: 0, listStyle: 'none' }}>
                {b.branches.map((br, i) => {
                  const open = !br.closedForNow && Object.keys(br.hours).length > 0 && openAt(br.hours, now.day, now.hm);
                  return (
                    <li key={br.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #ecdfcf' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, lineHeight: '19px', color: '#0f3d3a' }}>{`${b.name} ${br.name}`}</div>
                        <div style={{ marginTop: 2, fontSize: 13, lineHeight: '17px', color: '#56625f' }}>{[br.address, b.city].filter(Boolean).join(', ')}</div>
                        {(br.closedForNow || Object.keys(br.hours).length > 0) && <div style={{ marginTop: 2, fontSize: 13, color: '#2f4a46', fontWeight: open ? 700 : 400 }}>{L(open ? 'main.openNow' : 'main.closedNow')}</div>}
                      </div>
                      {(br.address || br.lat != null) && (
                        <a href={way(br, `${b.name} ${br.name} ${br.address ?? ''} ${b.city}`)} target="_blank" rel="noopener noreferrer" aria-label={`${L('main.directions')}: ${b.name} ${br.name}`}
                          style={{ flex: 'none', width: 44, height: 44, borderRadius: 12, background: '#fbf3ea', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Icon d={ARROW_ICON} size={20} color="#2f4a46" width={1.8} />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div style={{ ...BOX, marginTop: 14, padding: 18 }}>
            <h3 style={H3}>{L('main.aboutCard')}</h3>
            <ul style={{ margin: '10px 0 0', padding: 0, listStyle: 'none', fontSize: 13, lineHeight: '19px', color: '#2f4a46', fontWeight: 700 }}>
              {b.rewards.map((r) => <li key={r.at} style={{ padding: '3px 0' }}>{`${r.reward} · ${L('main.rewardAt', { a: r.at }, r.at)}`}</li>)}
            </ul>
            <ul style={{ margin: '10px 0 0', padding: 0, listStyle: 'none', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>
              {terms.map((t) => <li key={t} style={{ display: 'flex', gap: 6 }}><span aria-hidden="true">·</span><span>{t}</span></li>)}
            </ul>
          </div>
        </div>
      )}
    </main>
  );
}
