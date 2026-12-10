'use client';

import { useState } from 'react';
import { authed } from '@temelash/ui';

/**
 * Main board "EXTRA FREE GIFTS" (DECISIONS 2026-11-24): follow the shop's pages, and leave a Google
 * review, each for a gift the owner set (OwnGifts). Tapping a page opens it and counts it; once all
 * are followed the gift waits until staff check the follow when they scan the card and approve it
 * (DECISIONS 2026-11-25). The review opens Google, then "I showed the waiter" claims it.
 */

type Lfn = (k: string, v?: Record<string, string | number>, n?: number) => string;
export interface CardGifts {
  follow: { gift: string; claimed: boolean; waiting?: boolean; pages: Array<{ id: 'instagram' | 'telegram' | 'facebook' | 'tiktok'; url: string; done: boolean }> } | null;
  review: { gift: string; url: string; stage: 'todo' | 'pending' | 'claimed' } | null;
}

const PAGE_NAME = { instagram: 'Instagram', telegram: 'Telegram', facebook: 'Facebook', tiktok: 'TikTok' } as const;
/** The board's staff word by kind of business: waiter, receptionist or attendant. */
const WHO: Record<string, string> = { salon: 'main.whoReceptionist', barber: 'main.whoReceptionist', spa: 'main.whoReceptionist', car_wash: 'main.whoAttendant' };
const STAR = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z';
const TICK = 'M5 12.5l4.5 4.5L19 7.5';
const BOX = { marginTop: 14, boxSizing: 'border-box', padding: 14, borderRadius: 10, background: '#fbf3ea' } as const;
const HEAD = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 } as const;
const BTN = { marginTop: 14, width: '100%', height: 44, padding: 0, border: 0, borderRadius: 10, background: '#fff', boxShadow: '0 2px 5px rgba(0,0,0,0.13)', color: '#2f4a46', font: "700 13px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", letterSpacing: 0.5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' } as const;

function PageIcon({ id }: { id: keyof typeof PAGE_NAME }) {
  const p = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: '#2f4a46', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (id === 'instagram') return <svg {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="0.8" fill="#2f4a46" /></svg>;
  if (id === 'tiktok') return <svg {...p}><path d="M14 4v10.5a4 4 0 1 1-4-4" /><path d="M14 4c.3 2.6 2 4.3 5 4.5" /></svg>;
  if (id === 'telegram') return <svg {...p}><path d="M21 4L3 11l6 2.5L11 20l3-4.5 5 3.5z" /><path d="M9 13.5l12-9.5" /></svg>;
  return <svg {...p}><path d="M14 8.5h3V5h-3a4 4 0 0 0-4 4v2.5H7V15h3v6h3.5v-6h3l.5-3.5h-3.5V9a.5.5 0 0 1 .5-.5z" /></svg>;
}

function Claimed({ L }: { L: Lfn }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, height: 24, padding: '0 10px', borderRadius: 12, background: '#2f4a46', color: '#fff', fontSize: 13, fontWeight: 700, letterSpacing: 0.6 }}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TICK} /></svg>{L('main.claimed')}
    </span>
  );
}

export function Gifts({ L, cardId, category, gifts, disabled, onChange }: { L: Lfn; cardId: string; category?: string; gifts?: CardGifts; disabled: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!gifts || (!gifts.follow && !gifts.review)) return null;
  const who = L(WHO[category ?? ''] ?? 'main.whoWaiter');
  const send = async (path: string, body: object) => {
    setBusy(true);
    try { await authed('customer', 'POST', `/customer/cards/${cardId}/gifts/${path}`, body); onChange(); } catch { /* the card reloads next time */ } finally { setBusy(false); }
  };
  // Open the page in a new tab first (a popup must open on the tap itself), then count it.
  const open = (url: string) => { window.open(url, '_blank', 'noopener,noreferrer'); };
  const f = gifts.follow;
  const r = gifts.review;
  const done = f ? f.pages.filter((p) => p.done).length : 0;
  return (
    <div style={{ marginTop: 26 }}>
      <h3 style={{ margin: 0, fontSize: 13, fontWeight: 400, letterSpacing: 1, color: '#2f4a46' }}>{L('main.bonusRewards')}</h3>

      {f && (
        <div style={BOX}>
          <div style={HEAD}>
            <span style={{ fontSize: 14, fontWeight: 700, color: '#2f4a46' }}>{L('main.followUs')}</span>
            {f.claimed ? <Claimed L={L} /> : f.waiting ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', height: 24, padding: '0 10px', border: '1.5px solid #2f4a46', borderRadius: 12, color: '#2f4a46', fontSize: 13, fontWeight: 700, letterSpacing: 0.6 }}>{L('main.chip', { A: who.toUpperCase(), a: who })}</span>
            ) : <span style={{ fontSize: 13, letterSpacing: 0.4, color: '#56625f' }}>{L('main.followCount', { a: done, b: f.pages.length })}</span>}
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>
            {f.claimed ? L('main.followDone', { a: f.gift.toLowerCase() }) : f.waiting ? L('main.followWait', { a: who, b: f.gift.toLowerCase() }) : L('main.followText', { a: f.pages.length, b: f.gift.toLowerCase() })}
          </p>
          <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {f.pages.map((p) => (
              <button key={p.id} type="button" aria-label={p.done ? L('main.followedAria', { a: PAGE_NAME[p.id] }) : L('main.followAria', { a: PAGE_NAME[p.id] })} aria-pressed={p.done}
                disabled={disabled || busy}
                onClick={() => { open(p.url); if (!p.done && !f.claimed && !f.waiting) void send('follow', { page: p.id }); }}
                style={{ position: 'relative', width: 44, height: 44, padding: 0, border: 0, borderRadius: 12, background: '#fff', boxShadow: '0 2px 5px rgba(0,0,0,0.13)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <PageIcon id={p.id} />
                {p.done && (
                  <span style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', background: '#2f4a46', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TICK} /></svg>
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {r && (
        <div style={{ ...BOX, marginTop: f ? 12 : 14 }}>
          <div style={HEAD}>
            <span style={{ fontSize: 14, fontWeight: 700, color: '#2f4a46' }}>{L('main.googleReview')}</span>
            {r.stage === 'claimed' && <Claimed L={L} />}
            {r.stage === 'pending' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', height: 24, padding: '0 10px', border: '1.5px solid #2f4a46', borderRadius: 12, color: '#2f4a46', fontSize: 13, fontWeight: 700, letterSpacing: 0.6 }}>{L('main.chip', { A: who.toUpperCase() })}</span>
            )}
          </div>
          <div style={{ marginTop: 8, display: 'flex', gap: 3 }} aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => <svg key={i} width="16" height="16" viewBox="0 0 24 24" fill="#2f4a46"><path d={STAR} /></svg>)}
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>
            {r.stage === 'claimed' ? L('main.googleDone', { a: r.gift.toLowerCase() }) : r.stage === 'pending' ? L('main.googlePend', { a: who, b: r.gift.toLowerCase() }) : L('main.googleTodoT', { a: who, b: r.gift.toLowerCase() })}
          </p>
          {r.stage === 'todo' && (
            <button type="button" style={BTN} disabled={disabled || busy} onClick={() => { open(r.url); void send('review', { step: 'start' }); }}>
              <span>{L('main.writeReview')}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2f4a46" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" /></svg>
            </button>
          )}
          {r.stage === 'pending' && (
            <button type="button" style={BTN} disabled={disabled || busy} onClick={() => void send('review', { step: 'shown' })}>{L('main.iShowed', { a: who })}</button>
          )}
        </div>
      )}
    </div>
  );
}
