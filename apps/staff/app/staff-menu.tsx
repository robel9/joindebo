'use client';

import { useEffect } from 'react';
import type { Lang } from '@temelash/i18n';
import type { ClockPrefs } from '@temelash/ui';

/**
 * StaffMenu board: who is signed in with Sign out, sound and vibration, time format, local time,
 * the hourly limit and the language. Slides in with the staff app's `-work` motion. Switching
 * shop (StaffMenuMulti) waits on DECISIONS Open 5 (staff in more than one business).
 */
type Lfn = (k: string, v?: Record<string, string | number>, n?: number) => string;
const H3 = { margin: '24px 0 0 4px', fontSize: 13, fontWeight: 400, letterSpacing: 0.6, color: '#2f4a46' } as const;
const LIST = { margin: '10px 0 0', padding: '0 18px', listStyle: 'none', borderRadius: 10, background: '#fff', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))' } as const;
const ROW = { width: '100%', minHeight: 56, padding: 0, border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', color: '#0f3d3a', font: "700 15px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' } as const;

/** The sound and vibration choice, kept on this phone. */
export function loadSound(): boolean {
  try { return localStorage.getItem('tc_sound') !== 'off'; } catch { return true; }
}
function saveSound(on: boolean) {
  try { localStorage.setItem('tc_sound', on ? 'on' : 'off'); } catch { /* lasts this visit */ }
}

/** A short beep and buzz after each scan (StaffMenu "Beep and vibrate after each scan"). */
export function beep(ok: boolean) {
  try { navigator.vibrate?.(ok ? 80 : [60, 60, 60]); } catch { /* no vibration */ }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ok ? 880 : 300;
    g.gain.value = 0.08;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.12 : 0.25));
    o.onended = () => { ctx.close().catch(() => {}); };
  } catch { /* no sound */ }
}

/** A dropdown, like the owner app's (DECISIONS 2026-12-10: dropdowns instead of option lists). */
function Choices<T extends string | boolean>({ items, value, pick, label }: { items: Array<[T, string]>; value: T; pick: (v: T) => void; label: string }) {
  return (
    <div style={{ ...LIST, position: 'relative', padding: 0 }}>
      <select aria-label={label} value={items.findIndex(([v]) => v === value)} onChange={(e) => pick(items[Number(e.target.value)][0])}
        style={{ ...ROW, minHeight: 56, padding: '0 44px 0 18px', appearance: 'none', WebkitAppearance: 'none', borderRadius: 10 }}>
        {items.map(([v, l], i) => <option key={String(v)} value={i}>{l}</option>)}
      </select>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f3d3a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}><path d="M6 9l6 6 6-6" /></svg>
    </div>
  );
}

export function StaffMenu({ L, lang, name, shop, hourlyLimit, sound, clock, onSound, onClock, onLang, onSignOut, onClose, onSwitch }: {
  L: Lfn; lang: Lang; name: string; shop: string; hourlyLimit: number | null; sound: boolean; clock: ClockPrefs;
  onSound: (on: boolean) => void; onClock: (p: ClockPrefs) => void; onLang: (l: Lang) => void; onSignOut: () => void; onClose: () => void;
  /** StaffMenuMulti: shown when this account works at more than one place. */
  onSwitch?: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="tc-fade" style={{ position: 'fixed', inset: 0, zIndex: 30 }}>
      <button type="button" onClick={onClose} aria-label={L('staff.closeMenu')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', padding: 0, border: 0, background: 'rgba(0,0,0,0.35)', cursor: 'pointer' }} />
      <div className="tc-panel-work" role="dialog" aria-modal="true" aria-label={L('staff.menuAria')}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(340px, 90vw)', boxSizing: 'border-box', overflowY: 'auto', padding: '0 20px 28px', background: '#fbf3ea', borderRadius: '20px 0 0 20px', boxShadow: '-6px 0 18px rgba(0,0,0,0.18)', fontFamily: "'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif" }}>
        <div style={{ height: 68, boxSizing: 'border-box', paddingTop: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: '0 0 0 4px', fontSize: 16, fontWeight: 700, letterSpacing: 0.7, color: '#2f4a46' }}>{L('staff.menuAria')}</h2>
          <button type="button" onClick={onClose} aria-label={L('staff.closeMenu')} autoFocus style={{ width: 44, height: 44, marginRight: -10, padding: 0, border: 0, background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0f3d3a" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </div>

        <div style={{ marginTop: 6, boxSizing: 'border-box', padding: 18, background: '#fff', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.13))' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0f3d3a', fontSize: 16, fontWeight: 700 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2f4a46" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" style={{ flex: 'none' }}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>
              <span>{name}</span>
            </div>
            <div style={{ marginTop: 6, fontSize: 13, color: '#56625f' }}>{L('staff.role')}</div>
            <div style={{ marginTop: 2, fontSize: 13, color: '#56625f' }}>{shop}</div>
          </div>
          <button type="button" onClick={onSignOut} style={{ flex: 'none', height: 44, padding: '0 14px', border: '1px solid #e3d3c1', borderRadius: 10, background: '#fbf3ea', color: '#2f4a46', font: "700 13px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2f4a46" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4H5v16h4M15 8l4 4-4 4M19 12H9" /></svg>
            <span>{L('staff.signOut')}</span>
          </button>
        </div>

        {onSwitch && (
          <button type="button" onClick={onSwitch} style={{ marginTop: 12, width: '100%', minHeight: 52, padding: '0 16px', border: '1.5px solid #2f4a46', borderRadius: 10, background: 'none', color: '#0f3d3a', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", letterSpacing: 0.6, cursor: 'pointer' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f3d3a" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 7h12l-3-3M17 17H5l3 3" /></svg>
            <span>{L('staff.shopSwitch')}</span>
          </button>
        )}

        <h3 style={H3}>{L('staff.soundLbl')}</h3>
        <div style={{ ...LIST, padding: '6px 18px' }}>
          <button type="button" role="switch" aria-checked={sound} onClick={() => { saveSound(!sound); onSound(!sound); }} style={{ ...ROW, fontWeight: 400, fontSize: 14 }}>
            <span style={{ lineHeight: '20px' }}>{L('staff.soundOn')}</span>
            <span style={{ flex: 'none', position: 'relative', width: 48, height: 28, borderRadius: 14, background: sound ? '#0f3d3a' : '#e3d3c1' }}>
              <span className="tc-knob" style={{ position: 'absolute', top: 3, left: sound ? 23 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff' }} />
            </span>
          </button>
        </div>

        <h3 style={H3}>{L('staff.clockLbl')}</h3>
        <Choices<ClockPrefs['clock']> label={L('staff.clockLbl')} value={clock.clock} pick={(v) => onClock({ ...clock, clock: v })} items={[['h24', L('staff.clk24')], ['h12', L('staff.clk12')], ['eth', L('staff.clkEth')]]} />
        <h3 style={H3}>{L('staff.ltLbl')}</h3>
        <Choices<boolean> label={L('staff.ltLbl')} value={clock.lt} pick={(v) => onClock({ ...clock, lt: v })} items={[[true, L('staff.ltShow')], [false, L('staff.ltHide')]]} />
        {hourlyLimit ? <p style={{ margin: '14px 4px 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('staff.limitInfo', { a: hourlyLimit })}</p> : null}

        <h3 style={H3}>{L('staff.langLbl')}</h3>
        <Choices<Lang> label={L('staff.langLbl')} value={lang} pick={onLang} items={[['en', 'English'], ['am', 'አማርኛ'], ['om', 'Afaan Oromoo']]} />
      </div>
    </div>
  );
}
