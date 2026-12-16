'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { MENU_TAG_COLORS, apiGet, formatBirr, menuTagKey, type MenuTag } from '@temelash/ui';
import s from './role-landing.module.css';
import sp from './shop-page.module.css';
import w from './cards/wallet.module.css';
import { QrSvg } from './cards/live-qr';
import clientLogo from './clients/mcdonalds.png';
import reportsPhoto from './reports-photo.png';
import locationsMap from './locations-map.png';
import deboLogo from './brand/debo-logo.svg';
import { DEBO_WORD } from './brand/debo-word';
import { LangChips, saveLang } from './brand/site-nav';

/**
 * The public website at /: header, hero, the choice of owner, staff or customer, how it works,
 * what businesses get, pricing, questions and footer. It has no prototype board (DECISIONS.md,
 * 2026-11-06). Prices, the trial and contact details come from the settings through GET /site,
 * never from here. Links are plain anchors because /owner and /staff are separate apps behind
 * Caddy. Shop QR codes go to /j/CODE, so they never pass through this page.
 */

/** Chrome and Edge (Android, computers) offer this event; Safari on iPhone does not. */
interface InstallPrompt extends Event { prompt: () => Promise<void> }

interface Site {
  trialDays: number;
  graceDays: number;
  starter: number;
  full: number;
  extraBranch: number;
  fullBranches: number;
  support: { phone: string; telegram: string };
}

const OWNER = '/owner?signin=1', STAFF = '/staff', CUSTOMER = '/?start=1';
/** Every "Get started" button opens the page that asks: business owner or staff? "Sign in" asks the
 *  same, then opens the sign-in form of the app chosen. */
const START = '/get-started', SIGN_IN = '/get-started?signin=1';

const NAV: Array<[string, MessageKey]> = [['#how', 'land.navHow'], ['#business', 'land.navBusiness'], ['#pricing', 'land.navPricing'], ['#faq', 'land.navFaq']];
function Icon({ d, size = 26 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Business words that take turns in the hero title. */
const WORDS: MessageKey[] = ['land.wCafe', 'owner.catSalon', 'owner.catSpa', 'land.wRestaurant', 'owner.catCar'];

/**
 * Logo wall under the hero. These are the sample shops from the seed data, drawn as wordmarks.
 * Replace them with real customers' logos (an <img> in `logo`) only with each business's permission.
 */
type ShopLogo = { name: string; cls: string; icon?: string; tag?: string };
const LOGOS: ShopLogo[][] = [
  [
    { name: 'Yeshi', tag: 'COFFEE HOUSE', cls: 'lgSerif' },
    { name: 'Sheba Salon', cls: 'lgScript' },
    { name: 'MOKA', tag: 'HOUSE', cls: 'lgBlock', icon: 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 5h-2' },
    { name: 'lalibela', tag: 'SPA', cls: 'lgThin' },
    { name: 'Abay', tag: 'CAR WASH', cls: 'lgRound', icon: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2' },
    { name: 'Selam Café', cls: 'lgItalic' },
    { name: 'DIRE PIZZA', cls: 'lgHeavy' },
  ],
  [
    { name: 'Gebeta', tag: 'BARBERS', cls: 'lgSpaced' },
    { name: 'Lakeside', tag: 'BAKERY', cls: 'lgScript', icon: 'M4 14c0-4 4-7 8-7s8 3 8 7v3H4zM8 10v3M12 9v4M16 10v3' },
    { name: 'sunrise spa', cls: 'lgRound' },
    { name: 'TANA', tag: 'COFFEE CORNER', cls: 'lgBlock' },
    { name: 'Merkato Barber', cls: 'lgSerif' },
    { name: 'OLD TOWN', tag: 'WASH', cls: 'lgHeavy', icon: 'M12 3c3 4 5 7 5 10a5 5 0 0 1-10 0c0-3 2-6 5-10z' },
  ],
];

function LogoWall({ title }: { title: string }) {
  return (
    <section className={s.logos} aria-label={title}>
      <p className={s.logosTitle}>{title}</p>
      {LOGOS.map((row, r) => (
        // Each row runs on a loop, the first to the right and the second to the left. The logos are
        // listed twice so the track can slide by half its width without a gap; the copy is hidden
        // from screen readers.
        <div key={r} className={s.marquee}>
          <div className={`${s.track} ${r % 2 ? s.trackLeft : s.trackRight}`}>
            {[0, 1].map((copy) => (
              <ul key={copy} className={s.logoRow} aria-hidden={copy === 1 || undefined}>
                {row.map((l) => (
                  <li key={l.name} className={`${s.logo2} ${s[l.cls]}`}>
                    {l.icon && <Icon d={l.icon} size={26} />}
                    <span className={s.logoText}>
                      <span className={s.logoName}>{l.name}</span>
                      {l.tag && <span className={s.logoTag}>{l.tag}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

type Tr = (k: MessageKey, v?: Record<string, string | number>) => string;

/** A phone frame standing upright, for the feature rows. Its screen scrolls and can be tapped. */
function PhoneFrame({ label, flush, children }: { label: string; flush?: boolean; children: ReactNode }) {
  return (
    <div className={`${s.phoneStill} ${flush ? s.phoneFlush : ''}`} role="group" aria-label={label}>
      <div className={s.statusBar} aria-hidden="true"><span>9:41</span><span className={s.island} /><span className={s.signal} /></div>
      <div className={s.phoneBody}>{children}</div>
    </div>
  );
}

const CHECK = 'M5 12l5 5L20 7';

const TICK = 'M5 12.5l4.5 4.5L19 7.5';
const GIFT = 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 9M12 10c2.5-4.5 6-3.5 4.5-1';

/** Shop colour as the card's CSS variables, with white or dark text for contrast (as in cards/wallet.tsx). */
function brandVars(color: string): CSSProperties {
  const lum = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
  return { '--brand': color, '--brand-fg': 1.05 / (l + 0.05) >= 4.5 ? '#fff' : '#222' } as CSSProperties;
}

/**
 * The customer app's card (cards/wallet.tsx), drawn with its own stylesheet: the ticket with the
 * shop's logo, the stamp count, the stamp grid, the reward and its progress, and the QR stub.
 * Tap the next stamp to add one; at the reward, "Redeem now" starts a new round.
 */
function WalletCard({ L, name, color, logo, reward, start, onBack }: { L: Tr; name: string; color: string; logo: ReactNode; reward: string; start: number; onBack?: () => void }) {
  const total = 10;
  const [count, setCount] = useState(start);
  const [fresh, setFresh] = useState(-1);
  const [sec, setSec] = useState(42);
  useEffect(() => {
    const id = window.setInterval(() => setSec((x) => (x <= 1 ? 60 : x - 1)), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = total - count;
  const add = () => { setFresh(count); setCount(Math.min(total, count + 1)); };
  const qrText = `TC:${name}:${count}`;
  return (
    <div className={s.walletCard}>
      <div className={w.header}>
        {onBack
          ? <button type="button" className={w.iconBtn} aria-label={L('common.back')} onClick={onBack}><Icon d="M15 5l-7 7 7 7" size={24} /></button>
          : <span className={w.iconBtn} aria-hidden="true"><Icon d="M15 5l-7 7 7 7" size={24} /></span>}
        <p className={w.title}>{L('main.myCoupons')}</p>
        <span className={w.iconBtn} aria-hidden="true"><Icon d="M4 10l1-5h14l1 5M5 10v10h14V10M4 10h16M9 20v-5h6v5" size={24} /></span>
      </div>
      <div className={w.detail} style={brandVars(color)}>
        <div className={w.ticket}>
          <div className={w.upper}>
            <div className={w.upperHead}>
              {logo}
              <div style={{ flex: 1, minWidth: 0, paddingTop: 8 }}>
                <div className={w.detailLabel}>{name}</div>
                <div className={w.bigRow} style={{ marginTop: 10 }}>
                  <span className={w.detailBig}>{count}</span>
                  <span className={w.post} style={{ marginBottom: 6 }}>{L('main.stampPost', { a: total })}</span>
                </div>
              </div>
            </div>
            <p className={w.headline}>{L('main.loyHeadline', { a: reward.toLowerCase(), b: total })}</p>

            <div className={w.section}>
              <div className={w.sectionHead}>
                <p className={w.sectionTitle}>{L('main.loyaltyStamps')}</p>
                <span className={w.muted}>{count} / {total}</span>
              </div>
              <ul className={w.stamps} style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
                {Array.from({ length: total }, (_, i) => {
                  const on = i < count;
                  const next = i === count;
                  const face = on ? <Icon d={TICK} size={20} />
                    : i === total - 1 ? <Icon d={GIFT} size={20} />
                    : <span className={w.stampN}>{i + 1}</span>;
                  return (
                    <li key={i} className={`${w.stamp} ${on ? s.stampTick : ''} ${next ? s.stampNext : ''} ${i === fresh ? 'tc-stampin' : ''}`} data-on={on}>
                      {next
                        ? <button type="button" className={s.stampTap} onClick={add} aria-label={L('land.tapStamp')}>{face}</button>
                        : face}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className={w.rewards}>
              {left === 0 && (
                <div className={`${w.unlocked} tc-pop`}>
                  <div role="status" className={w.unlockedRow}>
                    <span className={`${w.gift} tc-bounce`}><Icon d={GIFT} size={22} /></span>
                    <span className={w.unlockedText}>{L('main.unlockedReady', { a: reward })}</span>
                  </div>
                  <button type="button" className={w.redeemBtn} onClick={() => { setCount(0); setFresh(-1); }}>{L('main.redeemNow')}</button>
                </div>
              )}
              <ul className={w.tiers}>
                <li className={w.tier}>
                  <div className={w.tierHead}>
                    <span>{L('main.rewardAt', { a: total })}</span>
                    <span style={{ color: '#444', fontWeight: left === 0 ? 700 : 400 }}>{left > 0 ? L('main.stampsLeft', { a: left }) : L('main.readyPill')}</span>
                  </div>
                  <div className={w.tierName}><Icon d={GIFT} size={18} /><span>{reward}</span></div>
                  <div className={w.tierBar}><div className={w.barFill} style={{ width: `${Math.round((count / total) * 100)}%` }} /></div>
                  <div className={w.muted} style={{ marginTop: 6 }}>{L('main.progress', { a: count, b: total })}</div>
                </li>
              </ul>
            </div>
          </div>

          <div className={w.stub}>
            <div className={w.stubTear} />
            <span className={w.qrBtn}><QrSvg text={qrText} size={152} label={L('main.qrAria')} /></span>
            <div className={w.refresh}><div className={w.refreshFill} style={{ width: `${Math.round((sec / 60) * 100)}%` }} /></div>
            <div className={w.small}>{L('main.codeIn', { a: sec })}</div>
            <div className={w.help}>{L('main.qrHelp')}</div>
            <div className={w.code}>4821 · 7730</div>
            <div style={{ height: 14 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function StampScreen({ L }: { L: Tr }) {
  return (
    <div className={s.shopZoom}>
      <WalletCard L={L} name="Tana Coffee" color="#6B2A12" reward={L('land.mGift1')} start={7}
        logo={<span className={w.logoBig} aria-hidden="true">TC</span>} />
    </div>
  );
}

/** The two gifts. Tapping one claims it, the way a customer would at the counter. */
function GiftScreen({ L }: { L: Tr }) {
  const [claimed, setClaimed] = useState<string[]>([]);
  const gifts: Array<[MessageKey, MessageKey, string]> = [
    ['owner.gfFollowT', 'land.mGift1', 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM16.5 7.5h.01'],
    ['owner.gfReviewT', 'land.mGift2', 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z'],
  ];
  return (
    <div className={s.screen}>
      <p className={s.screenHead}>{L('main.bonusRewards')}</p>
      {gifts.map(([title, gift, icon]) => {
        const done = claimed.includes(title);
        return (
          <button
            key={title}
            type="button"
            className={`${s.giftTile} ${s.tap} ${done ? `${s.giftDone} tc-pop` : ''}`}
            aria-pressed={done}
            onClick={() => setClaimed(done ? claimed.filter((c) => c !== title) : [...claimed, title])}
          >
            <span className={s.giftIcon}><Icon d={done ? CHECK : icon} size={22} /></span>
            <span className={s.giftText}><strong>{L(gift)}</strong><small>{L(done ? 'land.giftShow' : title)}</small></span>
            {!done && <span className={s.chip}>{L('land.giftClaim')}</span>}
          </button>
        );
      })}
      <div className={`${s.giftBox} ${claimed.length ? 'tc-bounce' : ''}`} aria-hidden="true">
        <Icon d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0" size={64} />
      </div>
    </div>
  );
}

/**
 * The real shop page (shop-page.tsx), drawn inside the phone with its own stylesheet so it looks
 * exactly the same: cover photo, logo, name, tagline and the three actions. Wi-Fi and Menu open
 * the same sheets; "Start earning rewards" opens the shop's stamp card. The shop is a client,
 * McDonald's, shown with their logo (clients/mcdonalds.png); use it only with their permission.
 */
function ShopScreen({ L }: { L: Tr }) {
  const [view, setView] = useState<'home' | 'card'>('home');
  const [sheet, setSheet] = useState<'wifi' | 'menu' | null>(null);
  const [copied, setCopied] = useState<'ssid' | 'password' | null>(null);
  const BRAND = '#DA291C', NAME = 'McDonald’s', SSID = 'McDonalds-Guest', PASS = 'fries2026';
  const menu: Array<{ name: MessageKey; items: Array<[MessageKey, number, MenuTag[]]> }> = [
    { name: 'land.mDrinks', items: [['land.mItem1', 90, []], ['land.mItem2', 80, []], ['land.mItem3', 50, []]] },
    { name: 'main.tabFood', items: [['land.mItem7', 320, ['popular']], ['land.mItem8', 150, []], ['land.mItem9', 290, ['fasting', 'new']]] },
  ];
  const copy = (what: 'ssid' | 'password', text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(what);
    window.setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
  };
  const ic = (d: string, color: string, fill = 'none') => (
    <svg width={20} height={20} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
  const chevron = ic('M9 6l6 6-6 6', '#9a9a9a');
  const head = (title: string) => (
    <div className={sp.sheetHead}>
      <p className={sp.sheetTitle}>{title}</p>
      <button type="button" className={sp.close} onClick={() => setSheet(null)} aria-label={L('shop.close')}>{ic('M6 6l12 12M18 6L6 18', '#333')}</button>
    </div>
  );
  const wifiRow = (what: 'ssid' | 'password', label: string, value: string) => (
    <div className={sp.wifiRow}>
      <div className={sp.wifiText}><span className={sp.wifiLabel}>{label}</span><span className={sp.wifiValue}>{value}</span></div>
      <button type="button" className={sp.copy} onClick={() => copy(what, value)}>{L(copied === what ? 'shop.wifiCopied' : 'shop.wifiCopy')}</button>
    </div>
  );

  if (view === 'card') {
    return (
      <div className={`${s.shopZoom} tc-fade`}>
        <WalletCard L={L} name={NAME} color={BRAND} reward={L('land.mReward')} start={4} onBack={() => setView('home')}
          logo={<img src={clientLogo.src} alt="" className={w.logoBig} style={{ objectFit: 'cover', background: '#fff' }} />} />
      </div>
    );
  }

  return (
    <div className={`${s.shopZoom} tc-fade`}>
      <div className={sp.cover} style={{ background: BRAND }}>
        <img src={clientLogo.src} alt="" className={sp.coverImg} />
        <span className={sp.back} aria-hidden="true">{ic('M15 6l-6 6 6 6', '#333')}</span>
      </div>
      <div className={sp.head}>
        <img src={clientLogo.src} alt="" className={sp.logo} />
        <div className={sp.titles}>
          <p className={sp.name}>{NAME}</p>
          <p className={sp.tagline}>{L('land.mTagline')}</p>
        </div>
      </div>
      <ul className={sp.actions}>
        <li>
          <button type="button" className={sp.action} onClick={() => setView('card')}>
            <span className={sp.actionIcon} style={{ background: '#fbe4e8' }}>{ic('M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z', '#c8344f', '#c8344f')}</span>
            <span className={sp.actionText}><span className={sp.actionTitle}>{L('shop.start')}</span><span className={sp.actionSub}>{L('shop.startSub')}</span></span>
            {chevron}
          </button>
        </li>
        <li>
          <button type="button" className={sp.action} onClick={() => setSheet('wifi')} aria-haspopup="dialog">
            <span className={sp.actionIcon} style={{ background: '#e2f3e6' }}>{ic('M2 8.8a15 15 0 0 1 20 0M5.5 12.4a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.5h.01', '#2e8b47')}</span>
            <span className={sp.actionText}><span className={sp.actionTitle}>{L('shop.wifi')}</span><span className={sp.actionSub}>{SSID}</span></span>
            {chevron}
          </button>
        </li>
        <li>
          <button type="button" className={sp.action} onClick={() => setSheet('menu')} aria-haspopup="dialog">
            <span className={sp.actionIcon} style={{ background: '#fdf0dc' }}>{ic('M4 5h16M4 10h16M4 15h10M4 20h7', '#b5651d')}</span>
            <span className={sp.actionText}><span className={sp.actionTitle}>{L('shop.menu')}</span><span className={sp.actionSub}>{L('shop.menuSub')}</span></span>
            {chevron}
          </button>
        </li>
      </ul>
      <p className={sp.by}>{L('shop.by', { a: L('common.appName') })}</p>

      {sheet && (
        <div className={`${sp.scrim} ${s.phoneScrim}`} onClick={() => setSheet(null)}>
          <div className={`${sp.sheet} ${sheet === 'menu' ? `${sp.menuSheet} ${s.phoneSheet}` : ''} tc-sheet`} role="dialog" aria-label={L(sheet === 'wifi' ? 'shop.wifi' : 'shop.menu')} onClick={(e) => e.stopPropagation()}>
            {sheet === 'wifi' ? (
              <>
                {head(L('shop.wifi'))}
                {wifiRow('ssid', L('shop.wifiName'), SSID)}
                {wifiRow('password', L('shop.wifiPassword'), PASS)}
                <p className={sp.wifiHow}>{L('shop.wifiHow', { a: SSID })}</p>
              </>
            ) : (
              <>
                {head(L('shop.menu'))}
                <div className={sp.menuBody}>
                  {menu.map((sec) => (
                    <section key={sec.name} className={sp.menuSection}>
                      <p className={sp.menuSectionName}>{L(sec.name)}</p>
                      <ul className={sp.menuItems}>
                        {sec.items.map(([k, price, tags]) => (
                          <li key={k} className={sp.menuItem}>
                            <div className={sp.menuItemText}>
                              <span className={sp.menuItemName}>{L(k)}</span>
                              {tags.length > 0 && (
                                <span className={sp.menuTags}>
                                  {tags.map((tag) => <span key={tag} className={sp.menuTag} style={{ background: MENU_TAG_COLORS[tag].bg, color: MENU_TAG_COLORS[tag].fg }}>{L(menuTagKey(tag))}</span>)}
                                </span>
                              )}
                            </div>
                            <span className={sp.menuPrice}>{L('shop.menuBirr', { a: formatBirr(price) })}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** "Ways to bring customers back": the three things a shop gets, as alternating phone and text rows. */
function TypesSection({ L }: { L: Tr }) {
  const rows: Array<{ pill: MessageKey; title: MessageKey; text: MessageKey; cta: MessageKey; screen: ReactNode; emoji: string; flush?: boolean }> = [
    { pill: 'land.t1Pill', title: 'land.t1Title', text: 'land.t1Text', cta: 'land.t1Cta', screen: <StampScreen L={L} />, emoji: '☕', flush: true },
    { pill: 'land.t2Pill', title: 'land.t2Title', text: 'land.t2Text', cta: 'land.t2Cta', screen: <GiftScreen L={L} />, emoji: '🎁' },
    { pill: 'land.t3Pill', title: 'land.t3Title', text: 'land.t3Text', cta: 'land.t3Cta', screen: <ShopScreen L={L} />, emoji: '📶', flush: true },
  ];
  return (
    <section id="how" className={s.types}>
      <div className={s.typesHead}>
        <h2 className={s.typesTitle}>{L('land.typesTitle')}</h2>
        <p className={s.typesSub}>{L('land.typesSub')} <strong>{L('land.typesSubB')}</strong></p>
      </div>
      {rows.map((r, i) => (
        <div key={r.title} className={`${s.typeRow} ${i % 2 ? s.typeRowFlip : ''}`}>
          <div className={s.typePhone}>
            <PhoneFrame label={L(r.title)} flush={r.flush}>{r.screen}</PhoneFrame>
            <p className={s.tryIt}><Icon d="M9 11V5a2 2 0 0 1 4 0v5M13 9a2 2 0 0 1 4 0v2M17 10a2 2 0 0 1 4 0v4a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-3-5a2 2 0 0 1 3-2l1 1" size={18} />{L('land.tryIt')}</p>
          </div>
          <div className={s.typeText}>
            <span className={s.badge}>{L(r.pill)} <span aria-hidden="true">{r.emoji}</span></span>
            <h3 className={s.typeTitle}>{L(r.title)}</h3>
            <p className={s.typeBody}>{L(r.text)}</p>
            <div className={s.typeBtns}>
              <a href={START} className={s.btnDark}>{L(r.cta)}</a>
              <a href="#how" className={s.btnOutline}>{L('land.heroHow')}</a>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

/** "Your brand, in their pocket.": four things every shop gets, as icons in a row. */
function PocketSection({ L }: { L: Tr }) {
  const items: Array<[MessageKey, MessageKey, string]> = [
    ['land.pk1', 'land.pk1S', 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 17.5h.01'],
    ['land.pk2', 'land.pk2S', 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z'],
    ['land.pk3', 'land.pk3S', 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0'],
    ['land.pk4', 'land.pk4S', 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6'],
  ];
  return (
    <section id="business" className={s.pocket}>
      <h2 className={s.pocketTitle}>{L('land.pkTitle')}</h2>
      <ul className={s.pocketList}>
        {items.map(([title, sub, icon]) => (
          <li key={title} className={s.pocketItem}>
            <span className={s.pocketIcon}><Icon d={icon} size={34} /></span>
            <h3 className={s.pocketName}>{L(title)}</h3>
            <p className={s.pocketText}>{L(sub)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "See how your shop is growing": a photo on the left, the pitch on the right. */
function ReportsSection({ L }: { L: Tr }) {
  return (
    <section className={s.rp}>
      <div className={s.rpInner}>
        <div className={s.rpMedia}>
          <img src={reportsPhoto.src} alt="" className={s.rpImg} />
        </div>
        <div className={s.rpText}>
          <span className={s.badge}>{L('land.rpPill')} <span aria-hidden="true">📊</span></span>
          <h2 className={s.rpTitle}>{L('land.rpTitle')}</h2>
          <p className={s.rpBody}>{L('land.rpText')}</p>
        </div>
      </div>
    </section>
  );
}

/** "Bring them back with a message": branches, then the owner's news (write, arrive). */
function NewsSection({ L }: { L: Tr }) {
  const SHOP = 'Tana Coffee';
  const reach = 38;
  const cards: Array<{ title: MessageKey; sub: MessageKey; tone: string; art: ReactNode }> = [
    {
      title: 'land.nt1', sub: 'land.nt1S', tone: s.ntMap,
      art: <img src={locationsMap.src} alt="" className={s.ntMapImg} />,
    },
    {
      title: 'land.nt2', sub: 'land.nt2S', tone: s.ntBlue,
      art: (
        <div className={s.ntPhone}>
          <small className={s.ntLabel}>{L('owner.nwTitleLbl')}</small>
          <span className={s.ntField}>{L('land.ntSampleT')}</span>
          <small className={s.ntLabel}>{L('owner.nwBodyLbl')}</small>
          <span className={`${s.ntField} ${s.ntFieldTall}`}>{L('land.ntSampleB')}</span>
          <span className={s.ntSend}>{L('owner.nwReview')}</span>
        </div>
      ),
    },
    {
      title: 'land.nt3', sub: 'land.nt3S', tone: s.ntGray,
      art: (
        <div className={`${s.ntPhone} ${s.ntLock}`}>
          <span className={s.ntTime}>9:41</span>
          <span className={s.ntNote}>
            <span className={s.ntNoteLogo}>TC</span>
            <span className={s.ntNoteText}><b>{L('owner.nwFrom', { a: SHOP })}</b>{L('land.ntSampleT')}</span>
          </span>
          <span className={s.ntSent}>{L('owner.nsSub', { a: reach })}</span>
        </div>
      ),
    },
  ];
  return (
    <section className={s.nt}>
      <h2 className={s.pocketTitle}>{L('land.ntTitle')}</h2>
      <ul className={s.ntList}>
        {cards.map((c) => (
          <li key={c.title} className={s.ntItem}>
            <div className={`${s.ntArt} ${c.tone}`} aria-hidden="true">{c.art}</div>
            <h3 className={s.ntName}>{L(c.title)}</h3>
            <p className={s.ntText}>{L(c.sub)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A made-up QR code for the phone pictures: three finder squares and a fixed pattern. */
function FakeQr({ seed }: { seed: number }) {
  const n = 25;
  const finder = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7);
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (finder(x, y)) continue;
      if (((x * 73 + y * 151 + seed * 37) ^ (x * y + seed)) % 7 < 3) d += `M${x} ${y}h1v1h-1z`;
    }
  }
  const box = (x: number, y: number) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} className={s.qrSvg} aria-hidden="true">
      <path d={d + box(0, 0) + box(n - 7, 0) + box(0, n - 7)} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Two phones showing a customer's stamp card: one collecting, one with a reward ready. Pictures only. */
function Phones({ L }: { L: (k: MessageKey, v?: Record<string, string | number>) => string }) {
  const cup = 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 5h-2';
  return (
    <div className={s.phones} aria-hidden="true">
      <div className={`${s.phone} ${s.phoneBack}`}>
        <div className={s.statusBar}><span>9:30</span><span className={s.camera} /><span>5G</span></div>
        <div className={`${s.pass} ${s.passGrey}`}>
          <div className={s.passTop}>
            <span className={s.passLogo}>Lula Salon</span>
            <span className={s.passMeta}><small>{L('main.hStamps')}</small>8/8</span>
          </div>
          <span className={s.readyPill}>{L('main.readyPill')}</span>
          <div className={s.qr}><FakeQr seed={7} /></div>
        </div>
      </div>
      <div className={`${s.phone} ${s.phoneFront}`}>
        <div className={s.statusBar}><span>9:41</span><span className={s.island} /><span className={s.signal} /></div>
        <div className={s.pass}>
          <div className={s.passTop}>
            <span className={s.passLogo}>Yeshi Coffee</span>
            <span className={s.passMeta}><small>{L('main.hStamps')}</small>6/10</span>
          </div>
          <div className={s.stamps}>
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} className={i < 6 ? s.stampOn : s.stampOff}><Icon d={cup} size={18} /></span>
            ))}
          </div>
          <div className={s.passRow}>
            <span><small>{L('main.rewardLbl')}</small>{L('main.rewardAt', { a: 10 })}</span>
            <span className={s.passRight}><small>{L('main.hRewards')}</small>1</span>
          </div>
          <div className={s.qr}><FakeQr seed={3} /></div>
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, sub, tint, children }: { id?: string; title: string; sub?: string; tint?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={`${s.section} ${tint ? s.tint : ''}`}>
      <div className={s.inner}>
        <h2 className={s.heading}>{title}</h2>
        {sub && <p className={s.sub}>{sub}</p>}
        {children}
      </div>
    </section>
  );
}

export function RoleLanding() {
  // The server renders English; a language saved earlier is applied after mount.
  const [lang, setLang] = useState<Lang>('en');
  const [menu, setMenu] = useState(false);
  const [site, setSite] = useState<Site | null>(null);
  const [word, setWord] = useState(0);
  // "Download the app" (DECISIONS 2026-12-15): the browser's own install prompt where it has one,
  // otherwise the steps for iPhone and other browsers. Hidden when already opened as the app.
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  const L = (k: MessageKey, v?: Record<string, string | number>) => t(lang, k, v);
  const birr = (n: number) => L('owner.birr', { a: n.toLocaleString('en-US') });

  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )tc_lang=(\w+)/);
    if (m && isLang(m[1])) setLang(m[1]);
    // Without it the page still works: pricing and contact details stay hidden.
    apiGet<Site>('/site').then(setSite).catch(() => {});
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    const offer = (e: Event) => { e.preventDefault(); setInstall(e as InstallPrompt); };
    const done = () => { setInstalled(true); setInstall(null); };
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', offer); window.removeEventListener('appinstalled', done); };
  }, []);
  const download = () => {
    if (install) install.prompt().then(() => setInstall(null)).catch(() => setInstallHelp(true));
    else setInstallHelp(!installHelp);
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    // The business word in the title changes every few seconds; it stays still for reduced motion.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setWord((w) => (w + 1) % WORDS.length), 2600);
    return () => window.clearInterval(id);
  }, []);

  const pickLang = (l: Lang) => {
    setLang(l);
    saveLang(l);
  };

  return (
    <div className={`${s.page} tc-fade`}>
      <header className={s.header}>
        <div className={s.headerIn}>
          <a href="#top" className={s.logo} aria-label={L('common.appName')}><img src={deboLogo.src} alt="" className={s.logoImg} /></a>
          <nav className={s.nav} aria-label={L('land.navMenu')}>
            {NAV.map(([href, k]) => <a key={href} href={href} className={s.navLink}>{L(k)}</a>)}
          </nav>
          <LangChips lang={lang} onLang={pickLang} className={s.headLangs} />
          <a href={START} className={s.headerCta}>{L('land.navStart')}</a>
          <button type="button" className={s.menuBtn} aria-label={L('land.navMenu')} aria-expanded={menu} aria-controls="site-menu" onClick={() => setMenu(!menu)}>
            <Icon d={menu ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} size={24} />
          </button>
        </div>
        {menu && (
          <div id="site-menu" className={s.menuPanel}>
            {NAV.map(([href, k]) => <a key={href} href={href} className={s.menuLink} onClick={() => setMenu(false)}>{L(k)}</a>)}
            <a href={SIGN_IN} className={s.menuLink} onClick={() => setMenu(false)}>{L('land.footSign')}</a>
            <LangChips lang={lang} onLang={pickLang} className={s.menuLangs} />
          </div>
        )}
      </header>

      <main id="top">
        <section className={s.hero}>
          <div className={s.heroIn}>
            <div className={s.heroText}>
              <span className={s.badge}><span className={s.badgeTag}>ET</span>{L('land.badge')}</span>
              <h1 className={s.title}>
                {L('land.heroTitle').split('\n').map((line, n) => {
                  const [before, after] = line.split('{w}');
                  return (
                    <span key={n} className={s.titleLine}>
                      {before}
                      {after !== undefined && <><span key={word} className={`${s.word} tc-wfade`}>{L(WORDS[word])}</span>{after}</>}{' '}
                    </span>
                  );
                })}
              </h1>
              <p className={s.help}>{L('land.heroSub')}</p>
              <div className={s.heroBtns}>
                <a href={START} className={s.btnDark}>{L('land.navStart')}</a>
                <a href="#how" className={s.btnOutline}>{L('land.heroHow')}</a>
              </div>
            </div>
            <Phones L={L} />
          </div>
        </section>

        <LogoWall title={L('land.logosTitle')} />

        <TypesSection L={L} />

        <PocketSection L={L} />

        <ReportsSection L={L} />

        <NewsSection L={L} />

        {site && (
          <section id="pricing" className={s.pr}>
            <div className={s.typesHead}>
              <h2 className={s.typesTitle}>{L('land.priceTitle')}</h2>
              <p className={s.typesSub}>{L('land.priceSub', { a: site.trialDays })}</p>
            </div>
            <div className={s.prList}>
              <div className={s.prCard}>
                <span className={s.prPill}>{L('owner.plStarter')}</span>
                <p className={s.prAmount}>{L('land.perYear', { a: birr(site.starter) })}</p>
                <p className={s.prText}>{L('land.priceStarter')}</p>
                <a href={START} className={`${s.btnOutline} ${s.prBtn}`}>{L('land.priceCta')}</a>
              </div>
              <div className={`${s.prCard} ${s.prMain}`}>
                <span className={s.prPill}>{L('owner.plFull')}</span>
                <p className={s.prAmount}>{L('land.perYear', { a: birr(site.full) })}</p>
                <p className={s.prText}>{L('land.priceFull', { a: site.fullBranches, b: birr(site.extraBranch) })}</p>
                <a href={START} className={`${s.btnLight} ${s.prBtn}`}>{L('land.priceCta')}</a>
              </div>
            </div>
            <p className={s.prNote}>{L('land.priceCash')}</p>
          </section>
        )}

        <Section id="faq" title={L('land.navFaq')} tint>
          <div className={s.faq}>
            <details className={s.q}><summary className={s.qT}>{L('land.q1')}</summary><p className={s.cardText}>{L('land.a1')}</p></details>
            <details className={s.q}><summary className={s.qT}>{L('land.q2')}</summary><p className={s.cardText}>{L('land.a2')}</p></details>
            <details className={s.q}><summary className={s.qT}>{L('land.q3')}</summary><p className={s.cardText}>{L('land.a3')}</p></details>
            <details className={s.q}><summary className={s.qT}>{L('land.q4')}</summary><p className={s.cardText}>{L('land.a4')}</p></details>
            {site && <details className={s.q}><summary className={s.qT}>{L('land.q5')}</summary><p className={s.cardText}>{L('land.a5', { a: site.graceDays })}</p></details>}
          </div>
        </Section>

        <section className={s.closing}>
          <h2 className={s.closingTitle}>{L('land.ctaTitle')}</h2>
          <a href={START} className={s.btnLight}>{L('land.priceCta')}</a>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={s.footIn}>
          <div className={s.footTop}>
            <div className={s.footBrand}>
              <img src={deboLogo.src} alt={L('common.appName')} className={s.footLogo} />
              <p className={s.footTag}>{L('land.title')}</p>
            </div>
            <div className={s.footCols}>
              <nav aria-label={L('land.footSite')}>
                <h3 className={s.footHead}>{L('land.footSite')}</h3>
                {NAV.map(([href, k]) => <a key={href} href={href} className={s.footerLink}>{L(k)}</a>)}
              </nav>
              <nav aria-label={L('land.footSign')}>
                <h3 className={s.footHead}>{L('land.footSign')}</h3>
                <a href={OWNER} className={s.footerLink}>{L('land.footOwner')}</a>
                <a href={STAFF} className={s.footerLink}>{L('land.footStaff')}</a>
                <a href={CUSTOMER} className={s.footerLink}>{L('land.footCustomer')}</a>
              </nav>
              {!installed && (
                <div className={s.footApp}>
                  <h3 className={s.footHead}>{L('land.footApp')}</h3>
                  <button type="button" className={s.footBtn} aria-expanded={install ? undefined : installHelp} aria-controls={install ? undefined : 'install-help'} onClick={download}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
                    {L('land.download')}
                  </button>
                  {installHelp && (
                    <div id="install-help" className={s.footSteps}>
                      <p>{L('land.installIphone')}</p>
                      <p>{L('land.installOther')}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className={s.footBottom}>
            <p className={s.footCopy}>{L('land.rights', { a: new Date().getFullYear() })}</p>
            {site && (site.support.phone || site.support.telegram) && (
              <div className={s.footContact}>
                {site.support.phone && <a href={`tel:${site.support.phone.replace(/\s+/g, '')}`} className={s.footPill}>{site.support.phone}</a>}
                {site.support.telegram && <span className={s.footPill}>{site.support.telegram}</span>}
              </div>
            )}
          </div>
        </div>
        <div className={s.footWordWrap} aria-hidden="true">
          <svg className={s.footWord} viewBox="113 12 196 70"><path d={DEBO_WORD} /></svg>
        </div>
      </footer>
    </div>
  );
}
