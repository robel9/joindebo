'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { ApiFailure, apiPost, authed, loadSession, saveSession, stampIconPath, apiGet } from '@temelash/ui';
import { QrSvg, useCardCode } from './live-qr';
import s from './wallet.module.css';
import { BELL, BusinessPage, CustomerMenu, History, Notifications, Settings } from './more';
import { Nearby } from './nearby';
import { Gifts, type CardGifts } from './gifts';
import { ShopScanner, qrFromPhoto, shopCodeFrom } from './scanner';

/** The board's four category tabs; a shop's kind of business puts its card in one. */
const TABS = [['food', 'main.tabFood'], ['salon', 'main.tabSalon'], ['spa', 'main.tabSpa'], ['carwash', 'main.tabCar']] as const;
type Tab = (typeof TABS)[number][0];
const tabOf = (category?: string): Tab => (category === 'salon' || category === 'barber' ? 'salon' : category === 'spa' ? 'spa' : category === 'car_wash' ? 'carwash' : 'food');

/**
 * Main board: the wallet list, a card's ticket (stamps, rewards, live QR),
 * full-screen QR, redeem (confirm → code for staff → used), "Stamp added!",
 * adding a card by shop code, the menu and History (more.tsx).
 */

interface Reward { id: string; tier: number; reward: string; status: 'ready' | 'used' | 'expired'; expiresAt: string; code: string | null }
interface Card {
  id: string;
  status: 'active' | 'paused' | 'redeemed' | 'expired';
  shopClosed?: boolean;
  /** Paused until the shop pays its plan (Main board "shopOff"). */
  shopOff?: boolean;
  shop: { name: string; shopCode: string; category?: string; color?: string; stampIcon?: string; logoUrl?: string | null };
  gifts?: CardGifts;
  count: number;
  total: number;
  round?: number;
  ladder: Array<{ tier: number; at: number; reward: string }>;
  rewards: Reward[];
  stampedToday: boolean;
  expiresAt: string | null;
  qr: { secret: string; short: string };
}

const CACHE = 'tc_cards';
const GIFT = 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 9M12 10c2.5-4.5 6-3.5 4.5-1';
const TICK = 'M5 12.5l4.5 4.5L19 7.5';

function Icon({ d, size = 24, color = '#0f3d3a', width = 1.6 }: { d: string; size?: number; color?: string; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
/** Shop colour as CSS variables, with white or dark text chosen for contrast (OwnLook). */
function brand(color = '#0f3d3a'): React.CSSProperties {
  const lum = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
  return { '--brand': color, '--brand-fg': 1.05 / (l + 0.05) >= 4.5 ? '#fff' : '#0f3d3a' } as React.CSSProperties;
}
function ShopLogo({ shop, className }: { shop: Card['shop']; className: string }) {
  return shop.logoUrl
    ? <img src={shop.logoUrl} alt="" className={className} style={{ objectFit: 'cover', background: '#fff' }} />
    : <span className={className} aria-hidden="true">{initials(shop.name)}</span>;
}
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const readCache = (): Card[] | null => {
  try {
    const raw = localStorage.getItem(CACHE);
    return raw ? (JSON.parse(raw) as Card[]) : null;
  } catch {
    return null;
  }
};

export function Wallet() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>('en');
  const L = useCallback((k: string, v?: Record<string, string | number>, n?: number) => t(lang, k as MessageKey, v, n), [lang]);
  /** Settings "LANGUAGE": this phone (the same cookie as the language wheel) and the customer's SMS. */
  const changeLang = (l: Lang) => {
    setLang(l);
    document.cookie = `tc_lang=${l}; path=/; max-age=31536000; samesite=lax`;
    authed('customer', 'POST', '/customer/language', { language: l }).catch(() => {});
  };
  const [cards, setCards] = useState<Card[] | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  // ErrorState: the cards could not load and none are saved on this phone.
  const [failed, setFailed] = useState(false);
  const [qrFull, setQrFull] = useState(false);
  const [redeem, setRedeem] = useState<{ stage: 'confirm' | 'code' | 'done'; reward: Reward; shop: string; at?: Date } | null>(null);
  const [earned, setEarned] = useState<{ card: Card } | null>(null);
  const [codeSheet, setCodeSheet] = useState(false);
  // List: category tab (the first card's kind until one is picked), search and the scanner.
  const [tab, setTab] = useState<Tab | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  useEffect(() => {
    if (!query.trim()) { setApplied(''); return; }
    const id = setTimeout(() => setApplied(query), 260);
    return () => clearTimeout(id);
  }, [query]);
  const [shopCode, setShopCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const [history, setHistory] = useState(false);
  const [notifs, setNotifs] = useState(false);
  const [settings, setSettings] = useState(false);
  const [bizCode, setBizCode] = useState<string | null>(null);
  // "Shops near you": the map of Join Debo shops (DECISIONS 2026-12-10).
  const [nearby, setNearby] = useState(false);
  const [unread, setUnread] = useState(0);
  const prev = useRef<Map<string, Card>>(new Map());

  const sel = useMemo(() => cards?.find((c) => c.id === selId) ?? null, [cards, selId]);
  const { code, left, pct } = useCardCode(sel && sel.status === 'active' ? sel : null);

  const load = useCallback(async () => {
    try {
      const next = await authed<Card[]>('customer', 'GET', '/customer/cards');
      setOffline(false);
      // A new stamp since the last look: the "Stamp added!" moment (StampEarned).
      for (const c of next) {
        const before = prev.current.get(c.id);
        if (before && ((c.round ?? 1) > (before.round ?? 1) || ((c.round ?? 1) === (before.round ?? 1) && c.count > before.count))) setEarned({ card: c });
      }
      prev.current = new Map(next.map((c) => [c.id, c]));
      setCards(next);
      setFailed(false);
      authed<Array<{ readAt: string | null }>>('customer', 'GET', '/customer/notifications').then((n) => setUnread(n.filter((x) => !x.readAt).length)).catch(() => {});
      try {
        localStorage.setItem(CACHE, JSON.stringify(next));
      } catch {
        /* storage unavailable: codes still work while the page is open */
      }
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 401) return router.replace('/?start=1');
      // Offline: keep showing the saved cards; their QR codes still work.
      setOffline(true);
      const saved = readCache();
      setFailed(!saved || saved.length === 0);
      setCards((c) => c ?? saved ?? []);
    }
  }, [router]);

  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )tc_lang=(\w+)/);
    if (m && isLang(m[1])) setLang(m[1]);
    if (!loadSession('customer')) return router.replace('/?start=1');
    const cached = readCache();
    if (cached) {
      setCards(cached);
      prev.current = new Map(cached.map((c) => [c.id, c]));
    }
    load();
    const id = setInterval(load, 10_000);
    const goOffline = () => setOffline(true);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', load);
    return () => {
      clearInterval(id);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', load);
    };
  }, [load, router]);

  // While the reward code is on screen, the cashier's confirmation turns it into "Reward used".
  useEffect(() => {
    if (redeem?.stage !== 'code' || !cards) return;
    const r = cards.flatMap((c) => c.rewards).find((x) => x.id === redeem.reward.id);
    if (r?.status === 'used') setRedeem({ ...redeem, stage: 'done', at: new Date() });
  }, [cards, redeem]);

  // "Find a shop" (DECISIONS 2026-11-25): the shop code or name, then the shop's page, where
  // "Start earning rewards" adds the card. A scanned QR opens the shop's page too.
  const [found, setFound] = useState<Array<{ name: string; shopCode: string; tagline: string | null; logoUrl: string | null }> | null>(null);
  const [finding, setFinding] = useState(false);
  const openShop = (code: string) => router.push(`/j/${encodeURIComponent(code)}`);
  // Find a shop "Scan QR code": the camera scanner; where it cannot start, back to the sheet with a note.
  const [scanFromSheet, setScanFromSheet] = useState(false);
  // "Choose a photo of the QR": read a shop QR from a picture.
  const photoQr = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await qrFromPhoto(file);
      const code = text ? shopCodeFrom(text) : null;
      if (code) openShop(code); else setCodeErr(L('main.scanNoQr'));
    } catch {
      setCodeErr(L('main.scanNoQr'));
    }
  };
  const findShop = async () => {
    const q = shopCode.trim();
    if (q.length < 2) return setCodeErr(L('main.codeErrEmpty'));
    setFinding(true);
    setCodeErr('');
    try {
      const r = await apiGet<Array<{ name: string; shopCode: string; tagline: string | null; logoUrl: string | null }>>(`/shops?q=${encodeURIComponent(q)}`);
      if (r.length && r[0].shopCode === q.toUpperCase()) return openShop(r[0].shopCode);
      if (r.length === 1) return openShop(r[0].shopCode);
      setFound(r);
      if (!r.length) setCodeErr(L('main.findNone'));
    } catch {
      setCodeErr(L('common.offline'));
    } finally {
      setFinding(false);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const signOut = async () => {
    const sess = loadSession('customer');
    if (sess) await apiPost('/auth/signout', {}, sess.accessToken).catch(() => {});
    saveSession('customer', null);
    try {
      localStorage.removeItem(CACHE);
    } catch {
      /* nothing saved */
    }
    router.replace('/');
  };

  const nextTier = (c: Card) => c.ladder.find((t) => t.at > c.count) ?? null;
  const ready = (c: Card) => c.rewards.find((r) => r.status === 'ready') ?? null;

  // ---------------------------------------------------------------- overlays
  const overlays = (
    <>
      {qrFull && sel && code && (
        <div className={`${s.full} tc-fade`} role="dialog" aria-modal="true" aria-label={sel.shop.name}>
          <div className={s.fullHead}>
            <button type="button" className={s.iconBtn} aria-label={L('main.closeQr')} onClick={() => setQrFull(false)}><Icon d="M6 6l12 12M18 6L6 18" /></button>
            <h2 className={s.fullTitle}>{sel.shop.name}</h2>
            <div style={{ width: 44, height: 44 }} />
          </div>
          <div style={{ marginTop: 30 }}><QrSvg text={code.qr} size={264} label={L('main.qrAria')} /></div>
          <div className={s.refresh} style={{ width: 264, marginTop: 18 }}><div className={s.refreshFill} style={{ width: pct }} /></div>
          <div className={s.small}>{L('main.codeIn', { a: left })}</div>
          <div className={s.code}>{code.typed}</div>
          <p className={s.help} style={{ margin: '14px 40px 0' }}>{L('main.qrFullHelp')}</p>
          <button type="button" className={s.fullBtn} onClick={() => setQrFull(false)}>{L('main.closeQr')}</button>
        </div>
      )}

      {redeem?.stage === 'confirm' && (
        <div className={`${s.dim} tc-fade`}>
          <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-label={L('main.rdConfirmTitle', { a: redeem.reward.reward })}>
            <div className={s.sheetIcon}><Icon d={GIFT} size={30} /></div>
            <h2 className={s.sheetTitle}>{L('main.rdConfirmTitle', { a: redeem.reward.reward })}</h2>
            <p className={s.sheetText}>{L('main.rdConfirmText')}</p>
            <button type="button" className={s.cta} onClick={() => setRedeem({ ...redeem, stage: 'code' })}>{L('main.rdShowCode')}</button>
            <button type="button" className={s.ctaPlain} style={{ marginTop: 8 }} onClick={() => setRedeem(null)}>{L('main.rdNotNow')}</button>
          </div>
        </div>
      )}

      {redeem?.stage === 'code' && redeem.reward.code && (
        <div className={`${s.full} tc-fade`} role="dialog" aria-modal="true" aria-label={L('main.rdTitle')} style={{ zIndex: 24 }}>
          <div className={s.fullHead}>
            <button type="button" className={s.iconBtn} aria-label={L('main.rdCancel')} onClick={() => setRedeem(null)}><Icon d="M6 6l12 12M18 6L6 18" /></button>
            <h2 className={s.fullTitle}>{L('main.rdTitle')}</h2>
            <div style={{ width: 44, height: 44 }} />
          </div>
          <div style={{ marginTop: 4, maxWidth: 300, textAlign: 'center', fontSize: 18, lineHeight: '24px', fontWeight: 700, color: '#0f3d3a' }}>{redeem.reward.reward}</div>
          <div style={{ marginTop: 2, fontSize: 13, letterSpacing: 0.7, color: '#56625f', textTransform: 'uppercase' }}>{redeem.shop}</div>
          <div style={{ marginTop: 22 }}><QrSvg text={`TCR:${redeem.reward.code}`} size={236} label={L('main.rdTitle')} /></div>
          <div className={s.code}>{redeem.reward.code}</div>
          <p className={s.help} style={{ margin: '14px 40px 0' }}>{L('main.rdHelp')}</p>
          <button type="button" className={s.fullBtn} style={{ width: 236, marginTop: 16, height: 48 }} onClick={() => setRedeem(null)}>{L('main.rdCancel')}</button>
        </div>
      )}

      {redeem?.stage === 'done' && (
        <div className={`${s.dim} tc-fade`}>
          <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-label={L('main.rdDoneTitle')} style={{ paddingTop: 30 }}>
            <div className={`${s.tick} tc-slam`}><Icon d={TICK} size={34} color="#fff" width={2.6} /></div>
            <h2 className={s.sheetTitle} style={{ marginTop: 18, fontSize: 22 }}>{L('main.rdDoneTitle')}</h2>
            <div className={s.used}>
              <div style={{ fontSize: 16, lineHeight: '22px', fontWeight: 700, color: '#0f3d3a' }}>{redeem.reward.reward}</div>
              <div className={s.muted} style={{ marginTop: 4 }}>{redeem.shop} · {redeem.at?.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Addis_Ababa' })}</div>
            </div>
            <button type="button" className={s.cta} onClick={() => setRedeem(null)}>{L('main.done')}</button>
          </div>
        </div>
      )}

      {earned && (
        <div className={`${s.dim} tc-fade`}>
          <div className={`${s.earned} tc-sheet`} role="dialog" aria-modal="true" aria-label={L('main.stampAdded')}>
            <div className={s.earnedArt}>
              <span className={`${s.ring} tc-ripple`} />
              <span className={`${s.ring} tc-ripple`} style={{ animationDelay: '0.65s' }} />
              <div className={`${s.slamDisc} tc-slam`}><Icon d={TICK} size={56} color="#fff" width={2.4} /></div>
            </div>
            <h2 className={s.sheetTitle} style={{ marginTop: 20, fontSize: 22 }}>{L('main.stampAdded')}</h2>
            <p className={s.sheetText} style={{ marginTop: 6 }}>{L('main.progress', { a: earned.card.count, b: earned.card.total })}</p>
            <ul className={s.dots} aria-hidden="true">
              {Array.from({ length: earned.card.total }, (_, i) => <li key={i} data-on={i < earned.card.count} />)}
            </ul>
            {ready(earned.card) && <p style={{ margin: '14px 0 0', fontSize: 13, lineHeight: '18px', fontWeight: 700, color: '#2f4a46' }}>{L('main.unlockedReady', { a: ready(earned.card)!.reward })}</p>}
            <button type="button" className={s.cta} style={{ marginTop: 22 }} onClick={() => setEarned(null)}>{L('main.done')}</button>
          </div>
        </div>
      )}

      {scanOpen && (
        <ShopScanner L={L} onClose={() => { setScanOpen(false); if (scanFromSheet) setCodeSheet(true); setScanFromSheet(false); }}
          onDenied={() => { setScanOpen(false); setCodeSheet(true); if (scanFromSheet) setCodeErr(L('main.scanNoCam')); setScanFromSheet(false); }}
          onCode={(code) => { setScanOpen(false); openShop(code); }} />
      )}

      {codeSheet && (
        <div className={`${s.dim} tc-fade`} style={{ zIndex: 26 }}>
          <div className={`${s.sheetLeft} tc-sheet`} role="dialog" aria-modal="true" aria-label={L('main.findTitle')}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f3d3a' }}>{L('main.findTitle')}</h2>
            <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('main.findHelp')}</p>
            <label htmlFor="shopcode" className={s.fieldLabel}>{L('main.findLbl')}</label>
            <input id="shopcode" className={s.field} type="search" enterKeyHint="search" value={shopCode} maxLength={40} autoComplete="off" placeholder="MOKA24"
              onChange={(e) => { setShopCode(e.target.value); setFound(null); setCodeErr(''); }} onKeyDown={(e) => e.key === 'Enter' && findShop()} />
            <p role="alert" className={s.alert}>{codeErr}</p>
            {found && found.length > 0 && (
              <ul aria-label={L('main.findResults')} style={{ margin: '4px 0 0', padding: '0 14px', listStyle: 'none', borderRadius: 10, background: '#fff', border: '1.5px solid #ecdfcf', maxHeight: 260, overflowY: 'auto' }}>
                {found.map((x, i) => (
                  <li key={x.shopCode}>
                    <button type="button" onClick={() => openShop(x.shopCode)} style={{ width: '100%', minHeight: 56, padding: '8px 0', border: 0, borderTop: i ? '1.5px dashed #ecdfcf' : 'none', background: 'none', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#0f3d3a', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
                      {x.logoUrl ? <img src={x.logoUrl} alt="" width={36} height={36} style={{ flex: 'none', borderRadius: '50%', objectFit: 'cover' }} />
                        : <span aria-hidden="true" style={{ flex: 'none', width: 36, height: 36, borderRadius: '50%', background: '#fbf3ea', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#2f4a46' }}>{x.name.charAt(0).toUpperCase()}</span>}
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{x.name}</span>
                        <span style={{ display: 'block', marginTop: 1, fontSize: 13, color: '#56625f' }}>{[x.tagline, x.shopCode].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className={s.cta} style={{ marginTop: 8 }} aria-busy={finding} disabled={finding} onClick={() => findShop()}>{L('main.findBtn')}</button>
            <button type="button" onClick={() => { setCodeErr(''); setScanFromSheet(true); setCodeSheet(false); setScanOpen(true); }}
              style={{ marginTop: 8, width: '100%', minHeight: 52, padding: '6px 12px', boxSizing: 'border-box', border: '1.5px solid #2f4a46', borderRadius: 10, background: 'none', color: '#0f3d3a', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f3d3a" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9v6M11 9v6M14 9v6M17 9v6" /></svg>
              <span>{L('main.scanQr')}</span>
            </button>
            {(
              <label style={{ marginTop: 4, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2f4a46', font: "700 13px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
                <input type="file" accept="image/*" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} onChange={(e) => { void photoQr(e.target.files?.[0]); e.target.value = ''; }} />
                {L('main.scanPhoto')}
              </label>
            )}
            <button type="button" className={s.ctaPlain} onClick={() => { setCodeSheet(false); setCodeErr(''); setFound(null); }}>{L('main.closeQr')}</button>
          </div>
        </div>
      )}

      {toast && <div className={`${s.toast} tc-fade`} role="status">{toast}</div>}
    </>
  );

  const offlineBanner = offline && (
    <div role="status" className={s.banner}>
      <Icon d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.8M19 13a10 10 0 0 0-3-2.2M2 9a15 15 0 0 1 6-3M22 9a15 15 0 0 0-9-3.9" size={18} color="#2f4a46" width={1.8} />
      <span>{L('main.offlineBanner')}</span>
    </div>
  );

  // ---------------------------------------------------------------- detail
  // BusinessPage opens from a card, so it comes before the card detail.
  if (bizCode) return <BusinessPage L={L} shopCode={bizCode} onBack={() => setBizCode(null)} />;
  if (nearby) return <Nearby L={L} onBack={() => setNearby(false)} onShop={setBizCode} />;
  if (sel) {
    const r = ready(sel);
    const cols = sel.total <= 8 ? 4 : 5;
    const ats = new Set(sel.ladder.map((t) => t.at));
    const face = stampIconPath(sel.shop.stampIcon);
    const big = nextTier(sel) ?? sel.ladder[sel.ladder.length - 1];
    return (
      <main className={s.screen}>
        <div className={s.header}>
          <button type="button" className={s.iconBtn} aria-label={L('main.backToCoupons')} onClick={() => setSelId(null)}><Icon d="M15 5l-7 7 7 7" /></button>
          <h1 className={s.title}>{L('main.myCoupons')}</h1>
          <button type="button" className={s.iconBtn} aria-label={L('main.businessInfo')} onClick={() => setBizCode(sel.shop.shopCode)}><Icon d="M4 10l1-5h14l1 5M5 10v10h14V10M4 10h16M9 20v-5h6v5" /></button>
        </div>
        {offlineBanner}
        <div className={`${s.detail} tc-panel`} style={brand(sel.shop.color)}>
          <div className={s.ticket}>
            <div className={s.upper}>
              <div className={s.upperHead}>
                <ShopLogo shop={sel.shop} className={s.logoBig} />
                <div style={{ flex: 1, minWidth: 0, paddingTop: 8 }}>
                  <div className={s.detailLabel}>{sel.shop.name}</div>
                  <div className={s.bigRow} style={{ marginTop: 10 }}>
                    <span className={s.detailBig}>{sel.count}</span>
                    <span className={s.post} style={{ marginBottom: 6 }}>{L('main.stampPost', { a: sel.total })}</span>
                  </div>
                </div>
              </div>
              {big && <p className={s.headline}>{L('main.loyHeadline', { a: big.reward.toLowerCase(), b: big.at })}</p>}

              <div className={s.section}>
                <div className={s.sectionHead}>
                  <h3 className={s.sectionTitle}>{L('main.loyaltyStamps')}</h3>
                  <span className={s.muted}>{(sel.round ?? 1) > 1 ? `${L('common.roundN', { a: sel.round ?? 1 })} · ` : ''}{sel.count} / {sel.total}</span>
                </div>
                <ul className={s.stamps} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                  {Array.from({ length: sel.total }, (_, i) => {
                    const on = i < sel.count;
                    const isNew = earned?.card.id === sel.id && i === sel.count - 1;
                    return (
                      <li key={i} className={`${s.stamp} ${isNew ? 'tc-stampin' : ''}`} data-on={on}
                        aria-label={on ? L('main.stampAria', { a: i + 1 }) : L('join.stampAria', { n: i + 1 })}>
                        {/* OwnCard "Stamp face": the shop's icon instead of the numbers (and the tick), when it picked one. */}
                        {on ? <Icon d={face ?? TICK} size={face ? 30 : 24} color={face ? 'currentColor' : '#fff'} width={face ? 1.9 : 2.4} />
                          : ats.has(i + 1) ? <Icon d={GIFT} size={26} color="#56625f" />
                          : face ? <Icon d={face} size={30} color="#8b958f" width={1.7} /> : <span className={s.stampN}>{i + 1}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className={s.rewards}>
                {r && sel.status === 'active' && (
                  <div className={s.unlocked}>
                    <div role="status" className={s.unlockedRow}>
                      <span className={`${s.gift} tc-bounce`}><Icon d={GIFT} size={22} color="#fff" width={1.8} /></span>
                      <span className={s.unlockedText}>{L('main.unlockedReady', { a: r.reward })}</span>
                    </div>
                    <button type="button" className={s.redeemBtn} disabled={offline} onClick={() => setRedeem({ stage: 'confirm', reward: r, shop: sel.shop.name })}>{L('main.redeemNow')}</button>
                  </div>
                )}
                <ul className={s.tiers}>
                  {sel.ladder.map((tier) => {
                    const pctT = Math.min(100, Math.round((sel.count / tier.at) * 100));
                    const left = Math.max(0, tier.at - sel.count);
                    return (
                      <li key={tier.tier} className={s.tier}>
                        <div className={s.tierHead}>
                          <span>{L('main.rewardAt', { a: tier.at }, tier.at)}</span>
                          <span style={{ color: '#2f4a46', fontWeight: left === 0 ? 700 : 400 }}>{left > 0 ? L('main.stampsLeft', { a: left }, left) : L('main.readyPill')}</span>
                        </div>
                        <div className={s.tierName}><Icon d={GIFT} size={18} color="#2f4a46" /><span>{tier.reward}</span></div>
                        <div className={s.tierBar}><div className={s.barFill} style={{ width: `${pctT}%` }} /></div>
                        <div className={s.muted} style={{ marginTop: 6 }}>{L('main.progress', { a: Math.min(sel.count, tier.at), b: tier.at })}</div>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <Gifts L={L} cardId={sel.id} category={sel.shop.category} gifts={sel.gifts} disabled={offline || sel.status !== 'active' || !!sel.shopOff || !!sel.shopClosed} onChange={() => { void load(); }} />
            </div>

            <div className={s.stub}>
              <div className={s.stubTear} />
              {sel.status === 'active' && code && !sel.shopClosed && !sel.shopOff ? (
                <>
                  <button type="button" className={s.qrBtn} aria-label={L('main.openQrFull')} onClick={() => setQrFull(true)}>
                    <QrSvg text={code.qr} size={152} label={L('main.qrAria')} />
                  </button>
                  <div className={s.refresh}><div className={s.refreshFill} style={{ width: pct }} /></div>
                  <div className={s.small}>{L('main.codeIn', { a: left })}</div>
                  <div className={s.help}>{offline ? L('main.qrHelpOffline') : L('main.qrHelp')}</div>
                  <div className={s.code}>{code.typed}</div>
                </>
              ) : (
                <div className={s.block}>
                  <Icon d={sel.shopOff && !sel.shopClosed ? 'M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6' : sel.status === 'paused' ? 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3' : TICK} size={30} color="#2f4a46" />
                  <div className={s.blockTitle}>{sel.shopClosed ? L('main.shopClosedT') : sel.shopOff ? L('main.shopoffTitle') : sel.status === 'paused' ? L('main.pausedTitle') : sel.status === 'redeemed' ? L('main.redeemedTitle') : L('main.expiredTitle')}</div>
                  <div className={s.blockText}>{sel.shopClosed ? L('main.shopClosedB', { a: sel.shop.name }) : sel.shopOff ? L('main.shopoffText', { a: sel.shop.name }) : sel.status === 'paused' ? L('main.pausedText', { a: sel.shop.name }) : sel.status === 'redeemed' ? L('main.redeemedText') : ''}</div>
                </div>
              )}
              <div style={{ height: 14 }} />
            </div>
          </div>
        </div>
        {overlays}
      </main>
    );
  }

  // ---------------------------------------------------------------- History (from the menu)
  if (history) return <History L={L} lang={lang} onBack={() => setHistory(false)} />;
  if (notifs) return <Notifications L={L} lang={lang} onBack={() => { setNotifs(false); load(); }} />;
  if (settings) return <Settings L={L} lang={lang} onLang={changeLang} onBack={() => setSettings(false)} onGone={signOut} />;

  // ---------------------------------------------------------------- list
  const curTab: Tab = tab ?? tabOf(cards?.[0]?.shop.category);
  const loadingSearch = query.trim() !== '' && query !== applied;
  const words = applied.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (cards ?? []).filter((c) => {
    if (tabOf(c.shop.category) !== curTab) return false;
    const hay = [c.shop.name, c.shop.shopCode, ...c.ladder.map((t) => t.reward)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  return (
    <main className={s.screen}>
      <div className={s.header}>
        <button type="button" className={s.iconBtn} aria-label={L('main.notifications')} onClick={() => setNotifs(true)}>
          <Icon d={BELL} />
          {unread > 0 && <span className={s.dot} />}
        </button>
        <h1 className={s.title}>{L('main.myCoupons')}</h1>
        <button type="button" className={s.iconBtn} aria-label={L('main.openMenu')} aria-haspopup="dialog" onClick={() => setMenu(true)}><Icon d="M4 7h16M4 12h16M4 17h16" /></button>
      </div>
      {offlineBanner}
      {cards && cards.length > 0 && (
        <nav aria-label={L('main.categories')} className={s.tabs}>
          {TABS.map(([k, label], i) => {
            const on = k === curTab;
            return (
              <span key={k} style={{ display: 'contents' }}>
                {i > 0 && <span aria-hidden="true" className={s.tabSep} />}
                <button type="button" aria-pressed={on} className={s.tab} style={{ fontWeight: on ? 700 : 400, color: on ? '#0f3d3a' : '#56625f' }} onClick={() => setTab(k)}>{L(label)}</button>
              </span>
            );
          })}
        </nav>
      )}
      <div className={s.list} style={{ paddingBottom: 100 }}>
        {(loadingSearch || applied.trim()) && (
          <div role="status" className={s.searchStatus}>
            {loadingSearch && <span className={`${s.spin} tc-spin`} />}
            <span>{loadingSearch ? L('main.searching') : L('main.resultsFor', { a: shown.length, b: applied.trim() })}</span>
          </div>
        )}
        {cards && cards.length > 0 && shown.length === 0 && !loadingSearch && (
          <div className={s.noCards}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#2f4a46' }}>{L('main.noCoupons')}</div>
            <div style={{ marginTop: 6 }}>{L('main.noCouponsHint')}</div>
          </div>
        )}
        {cards === null && Array.from({ length: 3 }, (_, i) => (
          <div key={i} className={s.item} role="status" aria-label={L('main.loadingCards')}>
            <div className={s.itemBody}>
              <div className={s.itemLogoPanel}><div className="tc-skel" style={{ width: 64, height: 64, borderRadius: '50%' }} /></div>
              <div className={s.tear} />
              <div className={s.itemText} style={{ justifyContent: 'center', gap: 14 }}>
                <div className="tc-skel" style={{ width: 90, height: 12, borderRadius: 6 }} />
                <div className="tc-skel" style={{ width: 120, height: 30, borderRadius: 8 }} />
              </div>
            </div>
          </div>
        ))}

        {cards?.length === 0 && failed && (
          <div className={`${s.empty} tc-fade`} role="alert">
            <h2 className={s.emptyTitle}>{L('main.errorTitle')}</h2>
            <p className={s.emptyText}>{L('main.errorText')}</p>
            <button type="button" className={s.markAll} style={{ marginTop: 12 }} onClick={() => { void load(); }}>{L('main.retry')}</button>
          </div>
        )}
        {cards?.length === 0 && !failed && (
          <div className={`${s.empty} tc-fade`}>
            <div className={s.emptyIcon}><Icon d="M2 8V3h5M19 3h5v5M24 18v5h-5M7 23H2v-5" size={40} color="#2f4a46" /></div>
            <h2 className={s.emptyTitle}>{L('main.emptyTitle')}</h2>
            <p className={s.emptyText}>{L('main.emptyText')}</p>
            <ol className={s.steps}>
              {(['main.emptyS1', 'main.emptyS2', 'main.emptyS3'] as const).map((k, i) => (
                <li key={k}><span className={s.stepNo} aria-hidden="true">{i + 1}</span><span>{L(k)}</span></li>
              ))}
            </ol>
            <button type="button" className={s.cta} style={{ marginTop: 20 }} onClick={() => setScanOpen(true)}>{L('main.emptyScan')}</button>
            <button type="button" className={s.ctaOutline} style={{ marginTop: 10 }} onClick={() => setCodeSheet(true)}>{L('main.emptyCode')}</button>
            <button type="button" className={s.ctaOutline} style={{ marginTop: 10 }} onClick={() => setNearby(true)}>{L('main.mapEmpty')}</button>
          </div>
        )}

        {shown.map((c) => {
          const r = ready(c);
          const n = nextTier(c);
          const foot = c.shopClosed ? L('main.shopClosedT') : c.shopOff ? L('main.statusShopoff') : c.status === 'paused' ? L('main.statusPaused') : c.status === 'redeemed' ? L('main.statusRedeemed') : n ? L('main.rewardAt', { a: n.at }, n.at) : '';
          return (
            <button key={c.id} type="button" style={brand(c.shop.color)} className={`${s.item} tc-fade`} aria-label={`${c.shop.name} ${L('main.coupon')}`} onClick={() => setSelId(c.id)}>
              <div className={s.itemBody} style={{ opacity: c.status === 'active' && !c.shopOff ? 1 : 0.6 }}>
                <div className={s.itemLogoPanel}><ShopLogo shop={c.shop} className={s.logo} /></div>
                <div className={s.tear} />
                <div className={s.itemText}>
                  <div className={s.label}>{c.shop.name}</div>
                  <div className={s.bigRow}>
                    <span className={s.big}>{c.count}</span>
                    <span className={s.post}>{L('main.stampPost', { a: c.total })}</span>
                  </div>
                  <div className={s.bar} aria-hidden="true"><div className={s.barFill} style={{ width: `${Math.min(100, Math.round((c.count / c.total) * 100))}%` }} /></div>
                  {r && c.status === 'active' ? (
                    <div className={s.pill}><Icon d={GIFT} size={16} color="#fff" width={2} /><span>{L('main.readyPill')}</span></div>
                  ) : (
                    <div className={s.foot}>{foot}</div>
                  )}
                </div>
              </div>
            </button>
          );
        })}

      </div>
      {/* Main board: Scan and Search, floating at the bottom; the search bar takes their place. */}
      {cards && cards.length > 0 && !searchOpen && (
        <div className={s.pillBar}>
          <button type="button" className={s.pillScan} aria-label={L('main.scanQr')} onClick={() => setScanOpen(true)}>
            <svg width="22" height="22" viewBox="0 0 26 26" fill="none" stroke="#2f4a46" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 8V3h5M19 3h5v5M24 18v5h-5M7 23H2v-5" /><path d="M8 9v8M13 9v8M18 9v8" /></svg>
            <span>{L('main.scan')}</span>
          </button>
          <button type="button" className={s.pillMap} aria-label={L('main.mapTitle')} onClick={() => setNearby(true)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2f4a46" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          </button>
          <button type="button" className={s.pillSearch} aria-label={L('main.searchCoupons')} onClick={() => setSearchOpen(true)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2f4a46" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
          </button>
        </div>
      )}
      {searchOpen && (
        <div className={s.searchBar}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2f4a46" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" style={{ flex: 'none' }}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
          <input className={s.searchInput} type="text" value={query} autoFocus placeholder={L('main.searchCoupons')} aria-label={L('main.searchCoupons')} onChange={(e) => setQuery(e.target.value)} />
          {loadingSearch && <span className={`${s.spin} tc-spin`} style={{ width: 16, height: 16 }} />}
          <button type="button" className={s.iconBtn} aria-label={L('main.closeSearch')} onClick={() => { setSearchOpen(false); setQuery(''); }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#56625f" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </div>
      )}
      {overlays}
      {menu && <CustomerMenu L={L} unread={unread} onClose={() => setMenu(false)} onSignOut={signOut} onHistory={() => { setMenu(false); setHistory(true); }} onNotifications={() => { setMenu(false); setNotifs(true); }} onSettings={() => { setMenu(false); setSettings(true); }} />}
    </main>
  );
}
