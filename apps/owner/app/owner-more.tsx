'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import qrcode from 'qrcode-generator';
import { ethiopianDateOf, formatEthiopianDate, formatOromoDate, formatTimeWithLocal, toEat, type Lang as CalLang } from '@temelash/ethiopian-calendar';
import { t, type Lang, type MessageKey } from '@temelash/i18n';
import { ApiFailure, MENU_TAG_COLORS, MENU_TAG_IDS, authed, menuTagKey, saveSession, type MenuTag, type Session } from '@temelash/ui';
import s from './app.module.css';
import { Choice } from './choice';

/** OwnLook, OwnPoster, OwnSecurity and OwnDateTime, plus the shared date formatting they set. */

type Lfn = (k: string, v?: Record<string, string | number>, n?: number) => string;
const EAT = 'Africa/Addis_Ababa';

// ---------------------------------------------------------------- date and time preferences
export interface Prefs { calendar: 'greg' | 'eth'; clock: '24' | '12' | 'eth'; lt?: boolean }
let prefs: Prefs = { calendar: 'greg', clock: '24', lt: true };
export const setPrefs = (p: Prefs) => { prefs = p; };

/** A date and time the way this person chose (OwnDateTime), always in East Africa Time. */
export function formatWhen(iso: string | Date, lang: Lang, withDate = true): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const eat = toEat(d);
  const time = prefs.clock === 'eth'
    ? formatTimeWithLocal(eat.hour, eat.minute)
    : d.toLocaleTimeString(prefs.clock === '12' ? 'en-US' : 'en-GB', { hour: 'numeric', minute: '2-digit', hour12: prefs.clock === '12', timeZone: EAT })
      + (prefs.lt !== false ? ` (${((eat.hour + 6) % 12) || 12}:${String(eat.minute).padStart(2, '0')} LT)` : '');
  if (!withDate) return time;
  const date = prefs.calendar === 'eth'
    ? formatEthiopianDate(ethiopianDateOf(d), lang as CalLang)
    : lang === 'om' ? formatOromoDate(d) : d.toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'short', timeZone: EAT });
  return `${date}, ${time}`;
}

export function formatDay(d: Date, lang: Lang): string {
  return prefs.calendar === 'eth'
    ? formatEthiopianDate(ethiopianDateOf(d), lang as CalLang)
    : lang === 'om' ? formatOromoDate(d, true) : d.toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: EAT });
}

/** OwnDateTime radio card: a dot, the option and an example under it. */
function RadioCard({ on, t, sub, pick }: { on: boolean; t: string; sub: string; pick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={pick} style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 10, border: on ? '1.5px solid #0f3d3a' : '1.5px solid #ecdfcf', background: '#fff', display: 'flex', alignItems: 'flex-start', gap: 12, textAlign: 'left', color: '#0f3d3a', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
      <span style={{ flex: 'none', marginTop: 2, width: 22, height: 22, boxSizing: 'border-box', borderRadius: '50%', border: '1.5px solid #d9c9b5', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ width: 12, height: 12, borderRadius: '50%', background: on ? '#0f3d3a' : '#fff' }} />
      </span>
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{t}</span>
        <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{sub}</span>
      </span>
    </button>
  );
}

/** The menu's "Date and time" summary: calendar · clock. */
export function dateTimeSummary(L: Lfn): string {
  return L('owner.mnDateTimeSub', { a: prefs.calendar === 'eth' ? L('owner.calEth') : L('owner.calGreg'), b: prefs.clock === 'eth' ? L('owner.clkEth') : prefs.clock === '12' ? L('owner.clk12') : L('owner.clk24') });
}

export function DateTime({ L, lang, onSaved }: { L: Lfn; lang: Lang; onSaved: (m: string) => void }) {
  const [p, setP] = useState<Prefs>({ ...prefs, lt: prefs.lt !== false });
  const now = new Date();
  const preview = (() => { const was = prefs; prefs = p; const out = formatDay(now, lang) + ' · ' + formatWhen(now, lang, false); prefs = was; return out; })();
  const sec = { margin: '20px 4px 8px', fontSize: 13, letterSpacing: 0.8, color: '#56625f' } as const;
  const group = { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 } as const;
  return (
    <>
      <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px', color: '#56625f' }}>{L('owner.dtHelp')}</p>
      <div style={{ marginTop: 14, boxSizing: 'border-box', padding: 16, borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' }}>
        <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#56625f' }}>{L('owner.dtPreview')}</div>
        <div aria-live="polite" style={{ marginTop: 6, fontSize: 16, lineHeight: '22px', fontWeight: 700, color: '#0f3d3a' }}>{preview}</div>
      </div>
      <div style={sec}>{L('owner.calLbl')}</div>
      <div role="radiogroup" aria-label={L('owner.calLbl')} style={group}>
        <RadioCard on={p.calendar === 'greg'} t={L('owner.calGreg')} sub={L('owner.calGregS')} pick={() => setP({ ...p, calendar: 'greg' })} />
        <RadioCard on={p.calendar === 'eth'} t={L('owner.calEth')} sub={L('owner.calEthS')} pick={() => setP({ ...p, calendar: 'eth' })} />
      </div>
      <div style={sec}>{L('owner.clockLbl')}</div>
      <div role="radiogroup" aria-label={L('owner.clockLbl')} style={group}>
        <RadioCard on={p.clock === '24'} t={L('owner.clk24')} sub={L('owner.clk24S')} pick={() => setP({ ...p, clock: '24' })} />
        <RadioCard on={p.clock === '12'} t={L('owner.clk12')} sub={L('owner.clk12S')} pick={() => setP({ ...p, clock: '12' })} />
        <RadioCard on={p.clock === 'eth'} t={L('owner.clkEth')} sub={L('owner.clkEthS')} pick={() => setP({ ...p, clock: 'eth' })} />
      </div>
      <div style={sec}>{L('owner.ltLbl')}</div>
      <div role="radiogroup" aria-label={L('owner.ltLbl')} style={group}>
        <RadioCard on={p.lt !== false} t={L('owner.ltShow')} sub={L('owner.ltShowS')} pick={() => setP({ ...p, lt: true })} />
        <RadioCard on={p.lt === false} t={L('owner.ltHide')} sub={L('owner.ltHideS')} pick={() => setP({ ...p, lt: false })} />
      </div>
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.dtNote')}</p>
      <button type="button" className={s.cta} onClick={async () => { await authed('owner', 'POST', '/owner/prefs', p); setPrefs(p); onSaved(L('owner.snSavedToast')); }}>{L('owner.save')}</button>
    </>
  );
}

// ---------------------------------------------------------------- look
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
/** Text on a colour: white when it reads at 4.5:1, dark otherwise (the board's fgFor). */
export const fgFor = (hex: string) => (1.05 / (lum(hex) + 0.05) >= 4.5 ? '#ffffff' : '#0f3d3a');

/** The part of the picture the owner framed in the crop sheet, in the picture's own pixels. */
type Crop = { x: number; y: number; w: number; h: number };

/** The framed part scaled to 400 x 400; PNG unless JPEG is needed to stay small. */
function squareLogo(img: ImageBitmap, r: Crop): string {
  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 400;
  c.getContext('2d')!.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, 400, 400);
  const png = c.toDataURL('image/png');
  return png.length * 0.75 <= 280_000 ? png : c.toDataURL('image/jpeg', 0.85);
}

/** Shop page cover: the framed 2:1 part scaled to 1200 x 600, as JPEG small enough to upload. */
function wideCover(img: ImageBitmap, r: Crop): string {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 600;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1200, 600);
  g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, 1200, 600);
  for (const q of [0.82, 0.7, 0.55, 0.4]) {
    const jpg = c.toDataURL('image/jpeg', q);
    if (jpg.length * 0.75 <= 480_000) return jpg;
  }
  return c.toDataURL('image/jpeg', 0.3);
}

/**
 * Crop sheet for the logo (square, shown in the circle customers see) and the cover (2:1): drag the
 * picture to frame it, zoom with the slider, the mouse wheel or two fingers. Starts centred and
 * filling the frame, so Save at once gives what the app did before.
 */
function CropSheet({ L, img, aspect, round, title, onSave, onClose }: {
  L: Lfn; img: ImageBitmap; aspect: number; round: boolean; title: string; onSave: (r: Crop) => Promise<void>; onClose: () => void;
}) {
  const fw = 300, fh = fw / aspect;
  const cover = Math.max(fw / img.width, fh / img.height);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: (fw - img.width * cover) / 2, y: (fh - img.height * cover) / 2 });
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number }[]>([]);
  const pinch = useRef(0);
  const sc = cover * zoom;
  const clamp = (x: number, y: number, k: number) => ({
    x: Math.min(0, Math.max(fw - img.width * k, x)),
    y: Math.min(0, Math.max(fh - img.height * k, y)),
  });
  // Zoom about the frame's centre, keeping that point of the picture still.
  const zoomTo = (z: number) => {
    const nz = Math.min(4, Math.max(1, z));
    const k0 = cover * zoom, k1 = cover * nz;
    const cx = (fw / 2 - pos.x) / k0, cy = (fh / 2 - pos.y) / k0;
    setPos(clamp(fw / 2 - cx * k1, fh / 2 - cy * k1, k1));
    setZoom(nz);
  };
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')!.drawImage(img, 0, 0);
  }, [img]);
  const down = (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = [...drag.current.filter((p) => p.id !== e.pointerId), { id: e.pointerId, x: e.clientX, y: e.clientY }];
    if (drag.current.length === 2) pinch.current = Math.hypot(drag.current[0].x - drag.current[1].x, drag.current[0].y - drag.current[1].y);
  };
  const move = (e: PointerEvent) => {
    const i = drag.current.findIndex((p) => p.id === e.pointerId);
    if (i < 0) return;
    const prev = drag.current[i];
    drag.current[i] = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (drag.current.length === 2) {
      const d = Math.hypot(drag.current[0].x - drag.current[1].x, drag.current[0].y - drag.current[1].y);
      if (pinch.current) zoomTo(zoom * (d / pinch.current));
      pinch.current = d;
      return;
    }
    setPos((p) => clamp(p.x + e.clientX - prev.x, p.y + e.clientY - prev.y, sc));
  };
  const up = (e: PointerEvent) => {
    drag.current = drag.current.filter((p) => p.id !== e.pointerId);
    pinch.current = 0;
  };
  const key = (e: KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] };
    if (d[e.key]) {
      e.preventDefault();
      setPos((p) => clamp(p.x + d[e.key][0], p.y + d[e.key][1], sc));
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1);
    else if (e.key === '-') zoomTo(zoom - 0.1);
  };
  const save = async () => {
    setBusy(true);
    try {
      await onSave({ x: -pos.x / sc, y: -pos.y / sc, w: fw / sc, h: fh / sc });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`${s.dim} tc-fade`} onClick={onClose}>
      <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2 className={s.h1} style={{ fontSize: 20 }}>{title}</h2>
        <p className={s.muted} style={{ marginTop: 0 }}>{L('owner.cropHint')}</p>
        <div tabIndex={0} role="img" aria-label={L('owner.cropHint')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onWheel={(e) => zoomTo(zoom - e.deltaY * 0.002)} onKeyDown={key}
          style={{ position: 'relative', width: fw, height: fh, margin: '12px auto 0', overflow: 'hidden', borderRadius: 10, background: '#e9dccd', touchAction: 'none', cursor: 'grab', userSelect: 'none' }}>
          <canvas ref={canvas} style={{ position: 'absolute', left: 0, top: 0, width: img.width * sc, height: img.height * sc, transform: `translate(${pos.x}px, ${pos.y}px)`, pointerEvents: 'none' }} />
          {round && <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: '0 0 0 200px rgba(0,0,0,0.45)', pointerEvents: 'none' }} />}
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: round ? '50%' : 10, border: '2px solid #fff', pointerEvents: 'none' }} />
        </div>
        <label className={s.label} htmlFor="crop-zoom">{L('owner.cropZoom')}</label>
        <input id="crop-zoom" type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} style={{ width: '100%', accentColor: '#0f3d3a' }} />
        <button type="button" className={s.cta} aria-busy={busy} disabled={busy} onClick={save}>{L('owner.save')}</button>
        <button type="button" className={s.ghost} onClick={onClose}>{L('owner.cancel')}</button>
      </div>
    </div>
  );
}

const TAGLINE_MAX = 60;
type LookData = { color: string; swatches: string[]; logoUrl: string | null; tagline: string | null; coverUrl: string | null };

export function Look({ L, shopName, onSaved }: { L: Lfn; shopName: string; onSaved: (m: string) => void }) {
  const [look, setLook] = useState<LookData | null>(null);
  const [color, setColor] = useState('');
  const [tagline, setTagline] = useState('');
  const [err, setErr] = useState('');
  const [coverErr, setCoverErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const coverFile = useRef<HTMLInputElement>(null);
  const [crop, setCrop] = useState<{ kind: 'logo' | 'cover'; img: ImageBitmap } | null>(null);
  /** Open the crop sheet for a picked picture; a picture the phone cannot read gets the help text. */
  const pick = async (kind: 'logo' | 'cover', f: File | undefined) => {
    if (!f) return;
    try {
      setCrop({ kind, img: await createImageBitmap(f) });
      (kind === 'logo' ? setErr : setCoverErr)('');
    } catch {
      (kind === 'logo' ? setErr : setCoverErr)(L(kind === 'logo' ? 'owner.lkLogoHelp' : 'owner.lkCoverHelp'));
    }
  };
  const saveCrop = async (r: Crop) => {
    if (!crop) return;
    const logo = crop.kind === 'logo';
    const setE = logo ? setErr : setCoverErr;
    try {
      await authed('owner', 'POST', logo ? '/owner/look/logo' : '/owner/look/cover', { dataUrl: logo ? squareLogo(crop.img, r) : wideCover(crop.img, r) });
      await load(true);
      setE('');
      setCrop(null);
      onSaved(L('owner.snSavedToast'));
    } catch (x) {
      setE(x instanceof ApiFailure && x.code !== 'offline' ? L(logo ? 'owner.lkLogoHelp' : 'owner.lkCoverHelp') : L('common.offline'));
      setCrop(null);
    }
  };
  const load = (keepTagline = false) => authed<LookData>('owner', 'GET', '/owner/look').then((l) => {
    setLook(l);
    setColor(l.color);
    if (!keepTagline) setTagline(l.tagline ?? '');
  });
  useEffect(() => { load(); }, []);
  if (!look) return null;
  const fg = fgFor(color);
  const save = async () => {
    await authed('owner', 'POST', '/owner/look', { color });
    if (tagline.trim() !== (look.tagline ?? '')) await authed('owner', 'POST', '/owner/look/tagline', { tagline });
    await load();
    onSaved(L('owner.snSavedToast'));
  };
  return (
    <>
      <p className={s.help}>{L('owner.lkHelp')}</p>
      <div className={s.card} style={{ marginTop: 16, padding: 18, borderRadius: 10, background: color, color: fg, display: 'flex', alignItems: 'center', gap: 14 }} aria-label={L('owner.psPreview')}>
        {look.logoUrl ? <img src={look.logoUrl} alt="" width={56} height={56} style={{ borderRadius: '50%', background: '#fff' }} /> : <span style={{ width: 56, height: 56, borderRadius: '50%', background: fg, color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>{shopName.slice(0, 2).toUpperCase()}</span>}
        <span style={{ fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase' }}>{shopName}</span>
      </div>
      <div className={s.label}>{L('owner.lkLogo')}</div>
      <p className={s.muted} style={{ marginTop: 0 }}>{L('owner.lkLogoHelp')}</p>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        void pick('logo', f);
      }} />
      <button type="button" className={s.outline} style={{ marginTop: 8 }} onClick={() => file.current?.click()}>{L('owner.lkChange')}</button>
      <p role="alert" className={s.alert}>{err}</p>
      <div className={s.label}>{L('owner.lkColor')}</div>
      <div role="radiogroup" aria-label={L('owner.lkColor')} style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 48px)', gap: 10 }}>
        {look.swatches.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={L('owner.colorN', { a: i + 1 })} onClick={() => setColor(c)}
            style={{ width: 48, height: 48, borderRadius: '50%', background: c, cursor: 'pointer', border: color === c ? '2.5px solid #0f3d3a' : '1.5px solid rgba(0,0,0,0.25)', boxShadow: color === c ? 'inset 0 0 0 2.5px #fff' : 'none' }} />
        ))}
      </div>
      <p className={s.muted}>{fg === '#ffffff' ? L('owner.lkContrastW') : L('owner.lkContrastD')}</p>

      {/* Shop page (no board; DECISIONS 2026-11-21): what customers see after scanning the QR code. */}
      <div className={s.section}>{L('owner.lkPage')}</div>
      <p className={s.muted} style={{ marginTop: 0 }}>{L('owner.lkPageHelp')}</p>
      <div className={s.card} style={{ marginTop: 10, overflow: 'hidden', borderRadius: 10 }} aria-label={L('owner.psPreview')}>
        <div style={{ height: 120, background: look.coverUrl ? `${color} url(${look.coverUrl}) center / cover no-repeat` : color }} />
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, padding: '0 14px 14px' }}>
          {look.logoUrl
            ? <img src={look.logoUrl} alt="" width={64} height={64} style={{ marginTop: -32, borderRadius: '50%', background: '#fff', border: '3px solid #fff', flex: 'none' }} />
            : <span style={{ marginTop: -32, width: 64, height: 64, borderRadius: '50%', border: '3px solid #fff', background: fg, color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flex: 'none' }}>{shopName.slice(0, 2).toUpperCase()}</span>}
          <div style={{ minWidth: 0, paddingTop: 10 }}>
            <div className={s.rowTitle}>{shopName}</div>
            {tagline.trim() && <div className={s.muted} style={{ overflowWrap: 'anywhere' }}>{tagline.trim()}</div>}
          </div>
        </div>
      </div>
      <div className={s.label}>{L('owner.lkCover')}</div>
      <p className={s.muted} style={{ marginTop: 0 }}>{L('owner.lkCoverHelp')}</p>
      <input ref={coverFile} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        void pick('cover', f);
      }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className={s.outline} style={{ flex: 1 }} onClick={() => coverFile.current?.click()}>{look.coverUrl ? L('owner.lkCoverChange') : L('owner.lkCoverAdd')}</button>
        {look.coverUrl && (
          <button type="button" className={s.outline} style={{ flex: 1 }} onClick={async () => {
            try {
              await authed('owner', 'POST', '/owner/look/cover/remove');
              await load(true);
              setCoverErr('');
              onSaved(L('owner.snSavedToast'));
            } catch {
              setCoverErr(L('common.offline'));
            }
          }}>{L('owner.lkCoverRemove')}</button>
        )}
      </div>
      <p role="alert" className={s.alert}>{coverErr}</p>
      {crop && (
        <CropSheet key={crop.kind} L={L} img={crop.img} aspect={crop.kind === 'logo' ? 1 : 2} round={crop.kind === 'logo'}
          title={L(crop.kind === 'logo' ? 'owner.cropLogo' : 'owner.cropCover')} onSave={saveCrop} onClose={() => setCrop(null)} />
      )}
      <label className={s.label} htmlFor="shop-tagline">{L('owner.lkTagline')}</label>
      <input id="shop-tagline" className={s.input} value={tagline} maxLength={TAGLINE_MAX} placeholder={L('owner.lkTaglinePh')}
        onChange={(e) => setTagline(e.target.value)} aria-describedby="shop-tagline-count" />
      <p id="shop-tagline-count" className={s.muted} style={{ textAlign: 'right' }}>{L('owner.lkTaglineCount', { a: tagline.length, b: TAGLINE_MAX })}</p>

      <button type="button" className={s.cta} onClick={save}>{L('owner.save')}</button>
    </>
  );
}

// ---------------------------------------------------------------- shop page Wi-Fi
type WifiData = { enabled: boolean; ssid: string; password: string; security: 'WPA' | 'WEP' | 'nopass'; hidden: boolean };

/** A row switch, the same as on Alerts (OwnAlertSet). */
function Switch({ on, title, sub, onToggle }: { on: boolean; title: string; sub: string; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={s.rowBtn} onClick={onToggle}
      style={{ width: '100%', minHeight: 60, padding: '8px 0', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#0f3d3a' }}>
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

/** Shop page Wi-Fi (DECISIONS 2026-11-21): customers see it on the shop page only while it is on. */
export function Wifi({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const [w, setW] = useState<WifiData | null>(null);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { authed<WifiData>('owner', 'GET', '/owner/wifi').then(setW).catch(() => setErr(L('common.offline'))); }, []);
  if (!w) return <p role="alert" className={s.alert}>{err}</p>;
  const set = (p: Partial<WifiData>) => { setW({ ...w, ...p }); setErr(''); };
  const errText = (e: unknown) => {
    if (!(e instanceof ApiFailure) || e.code === 'offline') return L('common.offline');
    if (e.code === 'need_wifi_name' || e.code === 'bad_wifi_name') return L('owner.wfErrName');
    if (e.code === 'need_wifi_password' || e.code === 'bad_wifi_password') return w.security === 'WEP' ? L('owner.wfErrWep') : L('owner.wfErrWpa');
    return L('common.offline');
  };
  const save = async () => {
    setBusy(true);
    try {
      await authed('owner', 'POST', '/owner/wifi', { ...w, password: w.security === 'nopass' ? '' : w.password });
      onSaved(L('owner.snSavedToast'));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className={s.help}>{L('owner.wfHelp')}</p>
      <div className={s.kvCard} style={{ marginTop: 16, padding: '0 16px' }}>
        <Switch on={w.enabled} title={L('owner.wfShow')} sub={w.enabled ? L('owner.wfShowOn') : L('owner.wfShowOff')} onToggle={() => set({ enabled: !w.enabled })} />
      </div>

      <label className={s.label} htmlFor="wifi-ssid">{L('owner.wfName')}</label>
      <input id="wifi-ssid" className={s.input} value={w.ssid} maxLength={32} autoComplete="off" placeholder={L('owner.wfNamePh')} onChange={(e) => set({ ssid: e.target.value })} />

      <div className={s.label}>{L('owner.wfSecurity')}</div>
      <Choice label={L('owner.wfSecurity')} value={w.security} onChange={(v) => set({ security: v })} options={([['WPA', 'owner.wfWpa'], ['WEP', 'owner.wfWep'], ['nopass', 'owner.wfOpen']] as const).map(([v, k]) => [v, L(k)] as const)} />

      {w.security !== 'nopass' && (
        <>
          <label className={s.label} htmlFor="wifi-pass">{L('owner.wfPassword')}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="wifi-pass" className={s.input} style={{ flex: 1, minWidth: 0 }} type={show ? 'text' : 'password'} value={w.password} maxLength={63} autoComplete="off"
              placeholder={L('owner.wfPasswordPh')} onChange={(e) => set({ password: e.target.value })} />
            <button type="button" className={s.chip} aria-pressed={show} onClick={() => setShow(!show)}>{show ? L('owner.wfHide') : L('owner.wfReveal')}</button>
          </div>
        </>
      )}

      <div className={s.kvCard} style={{ marginTop: 16, padding: '0 16px' }}>
        <Switch on={w.hidden} title={L('owner.wfHidden')} sub={L('owner.wfHiddenSub')} onToggle={() => set({ hidden: !w.hidden })} />
      </div>

      <p className={s.muted} style={{ margin: '12px 4px 0' }}>{L('owner.wfNote')}</p>
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" className={s.cta} disabled={busy} onClick={save}>{L('owner.save')}</button>
    </>
  );
}

// ---------------------------------------------------------------- shop page menu
type EdItem = { key: number; name: string; price: string; description: string; tags: MenuTag[] };
type EdSection = { key: number; name: string; items: EdItem[] };
let edKey = 0;
const newItem = (): EdItem => ({ key: ++edKey, name: '', price: '', description: '', tags: [] });

/** Move element `i` of a list one place up (-1) or down (+1). */
function moved<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/**
 * Shop page menu (DECISIONS 2026-11-23; no prototype board). Sections of items with a price in Birr,
 * an optional short note and up to two coloured tags. Saved as a whole; customers see it while it is on.
 */
export function MenuEditor({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [sections, setSections] = useState<EdSection[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    authed<{ enabled: boolean; sections: Array<{ name: string; items: Array<{ name: string; price: number; description: string | null; tags: MenuTag[] }> }> }>('owner', 'GET', '/owner/menu')
      .then((m) => {
        setEnabled(m.enabled);
        setSections(m.sections.map((sec) => ({ key: ++edKey, name: sec.name, items: sec.items.map((it) => ({ key: ++edKey, name: it.name, price: String(it.price), description: it.description ?? '', tags: it.tags })) })));
      })
      .catch(() => setErr(L('common.offline')));
  }, []);
  if (!sections) return <p role="alert" className={s.alert}>{err}</p>;

  const put = (next: EdSection[]) => { setSections(next); setErr(''); };
  const putSection = (i: number, p: Partial<EdSection>) => put(sections.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const putItem = (i: number, j: number, p: Partial<EdItem>) => putSection(i, { items: sections[i].items.map((x, k) => (k === j ? { ...x, ...p } : x)) });
  const toggleTag = (i: number, j: number, tag: MenuTag) => {
    const tags = sections[i].items[j].tags;
    if (tags.includes(tag)) putItem(i, j, { tags: tags.filter((t) => t !== tag) });
    else if (tags.length < 2) putItem(i, j, { tags: [...tags, tag] });
    else setErr(L('owner.mnErrTags'));
  };
  const errText = (e: unknown) => {
    if (!(e instanceof ApiFailure) || e.code === 'offline') return L('common.offline');
    const map: Record<string, string> = {
      bad_menu_section: 'owner.mnErrSection', bad_menu_item: 'owner.mnErrName', bad_menu_price: 'owner.mnErrPrice',
      bad_menu_description: 'owner.mnErrDesc', bad_menu_tags: 'owner.mnErrTags', need_menu_item: 'owner.mnErrEmpty', menu_too_big: 'owner.mnErrBig',
    };
    return map[e.code] ? L(map[e.code]) : L('common.offline');
  };
  const save = async () => {
    setBusy(true);
    try {
      await authed('owner', 'POST', '/owner/menu', {
        enabled,
        sections: sections.map((sec) => ({ name: sec.name, items: sec.items.map((it) => ({ name: it.name, price: it.price.replace(',', '.').trim(), description: it.description, tags: it.tags })) })),
      });
      onSaved(L('owner.snSavedToast'));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className={s.help}>{L('owner.menuHelp')}</p>
      <div className={s.kvCard} style={{ marginTop: 16, padding: '0 16px' }}>
        <Switch on={enabled} title={L('owner.mnShow')} sub={enabled ? L('owner.mnShowOn') : L('owner.mnShowOff')} onToggle={() => { setEnabled(!enabled); setErr(''); }} />
      </div>

      {sections.length === 0 && <p className={s.muted} style={{ margin: '16px 4px 0' }}>{L('owner.mnEmpty')}</p>}

      {sections.map((sec, i) => (
        <div key={sec.key} className={s.kvCard} style={{ marginTop: 16, padding: 16 }}>
          <label className={s.label} style={{ marginTop: 0 }} htmlFor={`sec-${sec.key}`}>{L('owner.mnSection')}</label>
          <input id={`sec-${sec.key}`} className={s.input} value={sec.name} maxLength={40} autoComplete="off" placeholder={L('owner.mnSectionPh')} onChange={(e) => putSection(i, { name: e.target.value })} />
          <div className={s.chips} style={{ marginTop: 8 }}>
            <button type="button" className={s.small} disabled={i === 0} onClick={() => put(moved(sections, i, -1))}>{L('owner.mnUp')}</button>
            <button type="button" className={s.small} disabled={i === sections.length - 1} onClick={() => put(moved(sections, i, 1))}>{L('owner.mnDown')}</button>
            <button type="button" className={s.small} onClick={() => put(sections.filter((_, k) => k !== i))}>{L('owner.mnRemoveSection')}</button>
          </div>

          {sec.items.map((it, j) => (
            <div key={it.key} style={{ marginTop: 16, paddingTop: 4, borderTop: '1.5px dashed #e3d3c1' }}>
              <label className={s.label} htmlFor={`name-${it.key}`}>{L('owner.mnItemName')}</label>
              <input id={`name-${it.key}`} className={s.input} value={it.name} maxLength={60} autoComplete="off" placeholder={L('owner.mnItemNamePh')} onChange={(e) => putItem(i, j, { name: e.target.value })} />
              <label className={s.label} htmlFor={`price-${it.key}`}>{L('owner.mnPrice')}</label>
              <input id={`price-${it.key}`} className={s.input} value={it.price} inputMode="decimal" maxLength={9} autoComplete="off" placeholder="0" onChange={(e) => putItem(i, j, { price: e.target.value })} />
              <label className={s.label} htmlFor={`desc-${it.key}`}>{L('owner.mnDesc')}</label>
              <input id={`desc-${it.key}`} className={s.input} value={it.description} maxLength={120} autoComplete="off" placeholder={L('owner.mnDescPh')} onChange={(e) => putItem(i, j, { description: e.target.value })} />
              <div className={s.label}>{L('owner.mnTags')}</div>
              <div className={s.chips} style={{ marginTop: 0 }}>
                {MENU_TAG_IDS.map((tag) => {
                  const on = it.tags.includes(tag);
                  const c = MENU_TAG_COLORS[tag];
                  return (
                    <button key={tag} type="button" className={s.chip} aria-pressed={on} onClick={() => toggleTag(i, j, tag)}
                      style={on ? { background: c.bg, color: c.fg, borderColor: c.bg } : { borderColor: c.bg }}>{L(menuTagKey(tag))}</button>
                  );
                })}
              </div>
              <div className={s.chips}>
                <button type="button" className={s.small} disabled={j === 0} onClick={() => putSection(i, { items: moved(sec.items, j, -1) })}>{L('owner.mnUp')}</button>
                <button type="button" className={s.small} disabled={j === sec.items.length - 1} onClick={() => putSection(i, { items: moved(sec.items, j, 1) })}>{L('owner.mnDown')}</button>
                <button type="button" className={s.small} onClick={() => putSection(i, { items: sec.items.filter((_, k) => k !== j) })}>{L('owner.mnRemove')}</button>
              </div>
            </div>
          ))}

          <button type="button" className={s.outline} onClick={() => putSection(i, { items: [...sec.items, newItem()] })}>{L('owner.mnAddItem')}</button>
        </div>
      ))}

      <button type="button" className={s.outline} onClick={() => put([...sections, { key: ++edKey, name: '', items: [newItem()] }])}>{L('owner.mnAddSection')}</button>
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" className={s.cta} disabled={busy} onClick={save}>{L('owner.save')}</button>
    </>
  );
}

// ---------------------------------------------------------------- extra free gifts (OwnGifts)
type GiftPage = 'instagram' | 'telegram' | 'facebook' | 'tiktok';
const GIFT_PAGES: Array<[GiftPage, string, string]> = [['instagram', 'Instagram', 'instagram.com/…'], ['telegram', 'Telegram', 't.me/…'], ['facebook', 'Facebook', 'facebook.com/…'], ['tiktok', 'TikTok', 'tiktok.com/@…']];
interface GiftData {
  follow: { on: boolean; gift: string; pages: Partial<Record<GiftPage, string>> };
  review: { on: boolean; gift: string; link: string };
  stats: { followed: number; followGiven: number; reviewsShown: number; reviewGiven: number };
}

/**
 * OwnGifts (DECISIONS 2026-11-24): a gift for following the shop's pages and one for a Google review.
 * Customers claim them on their own phone, once each. Saved with a button (the links are checked).
 */
export function GiftsEditor({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const [g, setG] = useState<GiftData | null>(null);
  // Which pages are switched on, and what was typed for each (kept when a page is switched off).
  const [on, setOn] = useState<Record<GiftPage, boolean>>({ instagram: false, telegram: false, facebook: false, tiktok: false });
  const [links, setLinks] = useState<Record<GiftPage, string>>({ instagram: '', telegram: '', facebook: '', tiktok: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    authed<GiftData>('owner', 'GET', '/owner/gifts').then((d) => {
      setG(d);
      setOn({ instagram: !!d.follow.pages.instagram, telegram: !!d.follow.pages.telegram, facebook: !!d.follow.pages.facebook, tiktok: !!d.follow.pages.tiktok });
      setLinks({ instagram: d.follow.pages.instagram ?? '', telegram: d.follow.pages.telegram ?? '', facebook: d.follow.pages.facebook ?? '', tiktok: d.follow.pages.tiktok ?? '' });
    }).catch(() => setErr(L('common.offline')));
  }, []);
  if (!g) return <p role="alert" className={s.alert}>{err}</p>;
  const setF = (p: Partial<GiftData['follow']>) => { setG({ ...g, follow: { ...g.follow, ...p } }); setErr(''); };
  const setR = (p: Partial<GiftData['review']>) => { setG({ ...g, review: { ...g.review, ...p } }); setErr(''); };
  const save = async () => {
    setBusy(true);
    try {
      const pages = Object.fromEntries(GIFT_PAGES.filter(([p]) => on[p] && links[p].trim()).map(([p]) => [p, links[p].trim()]));
      if (g.follow.on && GIFT_PAGES.some(([p]) => on[p] && !links[p].trim())) { setErr(L('owner.gfErrLink')); return; }
      await authed('owner', 'POST', '/owner/gifts', { follow: { on: g.follow.on, gift: g.follow.gift, pages }, review: g.review });
      onSaved(L('owner.snSavedToast'));
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : 'offline';
      setErr(code === 'bad_link' ? L('owner.gfErrLink') : code === 'need_follow' ? L('owner.gfErrFollow') : code === 'need_review' ? L('owner.gfErrReview') : code === 'bad_gift' ? L('owner.gfErrGift') : L('common.offline'));
    } finally {
      setBusy(false);
    }
  };
  const statRows: Array<[string, number]> = [[L('owner.gfSt1'), g.stats.followed], [L('owner.gfSt2'), g.stats.followGiven], [L('owner.gfSt3'), g.stats.reviewsShown], [L('owner.gfSt4'), g.stats.reviewGiven]];
  return (
    <>
      <p className={s.help}>{L('owner.gfHelp')}</p>

      <div className={s.section} style={{ marginTop: 18 }}>{L('owner.gfFollowLbl')}</div>
      <div className={s.kvCard} style={{ marginTop: 12, padding: '0 16px' }}>
        <Switch on={g.follow.on} title={L('owner.gfFollowT')} sub={L('owner.gfFollowS')} onToggle={() => setF({ on: !g.follow.on })} />
      </div>
      {g.follow.on && (
        <div className={s.kvCard} style={{ marginTop: 10, padding: '4px 16px 16px' }}>
          <label htmlFor="f_gift1" className={s.label} style={{ margin: '6px 0 6px' }}>{L('owner.gfGiftName')}</label>
          <input id="f_gift1" className={s.input} value={g.follow.gift} maxLength={40} autoComplete="off" onChange={(e) => setF({ gift: e.target.value })} />
          <div style={{ marginTop: 14, fontSize: 13, letterSpacing: 0.7, color: '#56625f' }}>{L('owner.gfPages')}</div>
          <div style={{ marginTop: 4 }}>
            {GIFT_PAGES.map(([p, name], i) => (
              <div key={p} style={{ borderTop: i ? '1.5px dashed #ecdfcf' : 'none' }}>
                <Switch on={on[p]} title={name} sub="" onToggle={() => { setOn({ ...on, [p]: !on[p] }); setErr(''); }} />
              </div>
            ))}
          </div>
          {GIFT_PAGES.filter(([p]) => on[p]).map(([p, name, ph]) => (
            <div key={p}>
              <label htmlFor={`f_lk_${p}`} className={s.label} style={{ margin: '8px 0 6px' }}>{name}</label>
              <input id={`f_lk_${p}`} className={s.input} inputMode="url" value={links[p]} maxLength={80} autoComplete="off" placeholder={ph} onChange={(e) => { setLinks({ ...links, [p]: e.target.value }); setErr(''); }} />
            </div>
          ))}
        </div>
      )}

      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.gfReviewLbl')}</div>
      <div className={s.kvCard} style={{ marginTop: 12, padding: '0 16px' }}>
        <Switch on={g.review.on} title={L('owner.gfReviewT')} sub={L('owner.gfReviewS')} onToggle={() => setR({ on: !g.review.on })} />
      </div>
      {g.review.on && (
        <div className={s.kvCard} style={{ marginTop: 10, padding: '4px 16px 16px' }}>
          <label htmlFor="f_gift2" className={s.label} style={{ margin: '6px 0 6px' }}>{L('owner.gfGiftName')}</label>
          <input id="f_gift2" className={s.input} value={g.review.gift} maxLength={40} autoComplete="off" onChange={(e) => setR({ gift: e.target.value })} />
          <label htmlFor="f_glink" className={s.label} style={{ margin: '12px 0 6px' }}>{L('owner.gfGoogleLink')}</label>
          <input id="f_glink" className={s.input} inputMode="url" value={g.review.link} maxLength={80} autoComplete="off" placeholder="g.page/…" onChange={(e) => setR({ link: e.target.value })} />
          <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.gfReviewHelp')}</p>
        </div>
      )}

      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.gfStats')}</div>
      <div className={s.kvCard}>
        {statRows.map(([k, v], i) => (
          <div key={k} className={s.kvLine} style={{ borderTop: i ? '1.5px dashed #ecdfcf' : 'none' }}><span style={{ color: '#2f4a46' }}>{k}</span><span style={{ fontWeight: 700, color: '#0f3d3a' }}>{v}</span></div>
        ))}
      </div>
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.gfOnce')}</p>
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" className={s.cta} disabled={busy} onClick={save}>{L('owner.save')}</button>
    </>
  );
}

// ---------------------------------------------------------------- join poster
function QrSvg({ text, size }: { text: string; size: number }) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return <svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" aria-hidden="true"><rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" /><path d={d} fill="#111" /></svg>;
}

export function Poster({ L, shop }: { L: Lfn; shop: { name: string; shopCode: string } | null }) {
  const [shared, setShared] = useState(false);
  // OwnPoster "How customers joined": recorded since 2026-11-24 (DECISIONS), so older cards count only in the total.
  const [joinsData, setJoins] = useState<{ qr: number; code: number; total: number } | null>(null);
  useEffect(() => { authed<{ qr: number; code: number; total: number }>('owner', 'GET', '/owner/joins').then(setJoins).catch(() => {}); }, []);
  const joins = { data: joinsData };
  const [format, setFormat] = useState<'poster' | 'tent' | 'sticker'>('poster');
  const [plang, setPlang] = useState<Lang | 'all'>('all');
  const [look, setLook] = useState<{ color: string; logoUrl: string | null } | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => { authed<{ color: string; logoUrl: string | null }>('owner', 'GET', '/owner/look').then(setLook).catch(() => {}); }, []);
  if (!shop || !look) return null;
  const url = `${location.origin}/j/${shop.shopCode}`;
  const langs: Lang[] = plang === 'all' ? ['en', 'am', 'om'] : [plang];
  const fg = fgFor(look.color);
  const size = { poster: 220, tent: 170, sticker: 140 }[format];
  const sheet = (
    <div className="tc-poster" style={{ marginTop: 16, padding: format === 'sticker' ? 16 : 24, borderRadius: 14, background: '#fff', textAlign: 'center', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)', borderTop: `10px solid ${look.color}` }}>
      {look.logoUrl ? <img src={look.logoUrl} alt="" width={64} height={64} style={{ borderRadius: '50%' }} /> : <div style={{ margin: '0 auto', width: 64, height: 64, borderRadius: '50%', background: look.color, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 22 }}>{shop.name.slice(0, 2).toUpperCase()}</div>}
      <div style={{ marginTop: 10, fontSize: format === 'sticker' ? 16 : 22, fontWeight: 700, letterSpacing: 1, color: '#0f3d3a', textTransform: 'uppercase' }}>{shop.name}</div>
      {format !== 'sticker' && langs.map((l) => <div key={l} style={{ marginTop: 6, fontSize: 15, color: '#0f3d3a' }}>{t(l, 'main.emptyS2')}</div>)}
      <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}><QrSvg text={url} size={size} /></div>
      <div style={{ marginTop: 10, fontSize: 13, letterSpacing: 0.7, color: '#56625f' }}>{langs.map((l) => t(l, 'main.codeLbl')).join(' · ')}</div>
      <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 3, color: '#0f3d3a' }}>{shop.shopCode}</div>
    </div>
  );
  if (big) {
    return (
      <div className="tc-fade" style={{ textAlign: 'center' }}>
        <div style={{ marginTop: 20, display: 'inline-block', padding: 12, background: '#fff', borderRadius: 12 }}><QrSvg text={url} size={300} /></div>
        <div style={{ marginTop: 10, fontSize: 26, fontWeight: 700, letterSpacing: 3 }}>{shop.shopCode}</div>
        <p className={s.help} style={{ margin: '10px 24px 0' }}>{L('owner.qrBigHelp')}</p>
        <button type="button" className={s.outline} onClick={() => setBig(false)}>{L('owner.back')}</button>
      </div>
    );
  }
  return (
    <>
      <style>{'@media print { body * { visibility: hidden } .tc-poster, .tc-poster * { visibility: visible } .tc-poster { position: fixed; inset: 0; margin: 0 !important; filter: none !important; border-radius: 0 !important } }'}</style>
      <p className={s.help}>{L('owner.psHelp')}</p>
      <div className={s.label}>{L('owner.psFormat')}</div>
      <Choice label={L('owner.psFormat')} value={format} onChange={setFormat} options={(['poster', 'tent', 'sticker'] as const).map((f) => [f, L({ poster: 'owner.psPoster', tent: 'owner.psTent', sticker: 'owner.psSticker' }[f])] as const)} />
      <div className={s.label}>{L('owner.psLang')}</div>
      <Choice label={L('owner.psLang')} value={plang} onChange={setPlang} options={[['all', L('owner.psAll')], ['en', 'English'], ['am', 'አማርኛ'], ['om', 'Afaan Oromoo']] as const} />
      {sheet}
      <button type="button" className={s.cta} onClick={() => { authed('owner', 'POST', '/owner/setup/poster', {}).catch(() => {}); window.print(); }}>{L('owner.psDownload')}</button>
      {/* OwnPoster "Share": the phone's share sheet with the join link, where there is one. */}
      <button type="button" className={s.outline} style={{ marginTop: 8, minHeight: 48 }}
        onClick={() => {
          const done = () => setShared(true);
          if (typeof navigator.share === 'function') navigator.share({ title: shop.name, url }).then(done).catch(() => {});
          else navigator.clipboard?.writeText(url).then(done).catch(() => {});
        }}>{L('owner.psShare')}</button>
      {shared && <p role="status" className={s.muted} style={{ margin: '6px 4px 0' }}>{L('owner.psShared')}</p>}
      <button type="button" className={s.ghost} onClick={() => setBig(true)}>{L('owner.psShowQr')}</button>
      {joins.data && (
        <>
          <div className={s.section} style={{ marginTop: 18 }}>{L('owner.psStats')}</div>
          <div className={s.kvCard}>
            {([[L('owner.psJoinQr'), joins.data.qr], [L('owner.psJoinCode'), joins.data.code], [L('owner.psTotal'), joins.data.total]] as Array<[string, number]>).map(([k, v], i) => (
              <div key={k} className={s.kvLine} style={{ borderTop: i ? '1.5px dashed #ecdfcf' : 'none' }}><span style={{ color: '#2f4a46' }}>{k}</span><span style={{ fontWeight: 700, color: '#0f3d3a' }}>{v}</span></div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- security
type SecInfo = { pinAgeDays: number; pinDays: number | null; sessions: Array<{ current: boolean; device: 'android' | 'iphone' | 'computer' | 'other'; lastUsed: string }> };
const DEV_KEY = { android: 'owner.devAndroid', iphone: 'owner.devIphone', computer: 'owner.devComputer', other: 'owner.devOther' } as const;

/** OwnSecurity: your PIN with its age, the SMS-code note, and the phones signed in. */
export function Security({ L, onSaved }: { L: Lfn; onSaved: (m: string) => void }) {
  const [cur, setCur] = useState('');
  const [np1, setNp1] = useState('');
  const [np2, setNp2] = useState('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState<SecInfo | null>(null);
  const load = () => authed<SecInfo>('owner', 'GET', '/owner/security').then(setInfo).catch(() => {});
  useEffect(() => { load(); }, []);
  const box = { boxSizing: 'border-box', borderRadius: 10, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' } as const;
  const pinInput = (id: string, label: string, v: string, set: (x: string) => void) => (
    <>
      <label htmlFor={id} style={{ display: 'block', margin: '10px 0 6px', fontSize: 13, letterSpacing: 0.7, color: '#56625f' }}>{label}</label>
      <input id={id} className={s.input} type="password" inputMode="numeric" maxLength={6} autoComplete="off" placeholder="------" value={v} onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 6))} />
    </>
  );
  const save = async () => {
    if (!/^\d{6}$/.test(np1)) return setErr(L('owner.spErrLen'));
    if (np1 !== np2) return setErr(L('owner.spErrMatch'));
    try {
      const sess = await authed<Session>('owner', 'POST', '/owner/security/pin', { current: cur, pin: np1 });
      saveSession('owner', sess);
      setCur(''); setNp1(''); setNp2(''); setErr('');
      onSaved(L('owner.pinSaved'));
      load();
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : 'offline';
      setErr(code === 'admin_acting' ? L('owner.adminBlocked') : code === 'wrong_pin' ? L('owner.secWrongCur') : code === 'weak_pin' ? L('owner.spErrWeak') : code === 'same_pin' ? L('owner.spErrSame') : L('common.offline'));
    }
  };
  const ago = (iso: string) => { const n = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000); return n <= 0 ? L('owner.todayTag') : L('owner.daysAgo', { a: n }); };
  return (
    <>
      <div style={{ ...box, marginTop: 4, padding: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#0f3d3a' }}>{L('owner.secPinT')}</div>
        {info && <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{info.pinDays ? L('owner.secPinAge', { a: info.pinAgeDays, b: Math.max(0, info.pinDays - info.pinAgeDays) }) : L('owner.secPinAgeNever', { a: info.pinAgeDays })}</p>}
        {pinInput('f_pcur', L('owner.secCur'), cur, setCur)}
        {pinInput('f_np1', L('owner.newPin'), np1, setNp1)}
        {pinInput('f_np2', L('owner.confirmPin'), np2, setNp2)}
        <p role="alert" style={{ margin: '6px 0 0', fontSize: 13, lineHeight: '18px', color: '#b3261e' }}>{err}</p>
        <button type="button" className={s.cta} style={{ marginTop: 14 }} onClick={save}>{L('owner.secSave')}</button>
      </div>
      <div style={{ ...box, marginTop: 12, padding: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#0f3d3a' }}>{L('owner.secSmsT')}</div>
        <p style={{ margin: '3px 0 0', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('owner.secSmsText')}</p>
      </div>
      <div style={{ margin: '22px 4px 8px', fontSize: 13, letterSpacing: 0.8, color: '#56625f' }}>{L('owner.secDevices')}</div>
      {info && (
        <div style={{ ...box, padding: '4px 16px' }}>
          {info.sessions.map((x, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #ecdfcf', fontSize: 14 }}>
              <span style={{ color: '#2f4a46' }}>{x.current ? L('owner.devThis') : L(DEV_KEY[x.device])}</span>
              <span style={{ fontWeight: 700, color: '#0f3d3a', textAlign: 'right' }}>{x.current ? L('owner.devNow') : ago(x.lastUsed)}</span>
            </div>
          ))}
        </div>
      )}
      <button type="button" className={s.outline} style={{ marginTop: 14, minHeight: 48 }} onClick={async () => { await authed('owner', 'POST', '/owner/security/signout-others'); onSaved(L('owner.secOutToast')); load(); }}>{L('owner.secOutAll')}</button>
    </>
  );
}

// ---------------------------------------------------------------- activity log wording
const LOG_KEYS: Record<string, MessageKey | string> = {
  'team.added': 'owner.addPerson', 'team.deleted': 'owner.sdDelete', 'team.pin_reset': 'owner.sdReset', 'team.unlocked': 'owner.sdUnlock', 'team.removed': 'owner.sdOff',
  'team.limit': 'owner.limSecLbl', 'rules.changed': 'owner.lgCardRules', 'shop.details': 'owner.lgDetails', 'shop.look': 'owner.lgLook',
  'shop.logo': 'owner.lgLook', 'shop.stamp_icon': 'owner.lgLook', 'branch.added': 'owner.brAdd', 'branch.saved': 'owner.lgHours', 'stamp.approved': 'owner.rvApprovedToast',
  'stamp.rejected': 'owner.rvDeclinedToast', 'stamp.checked': 'owner.rvFineToast', 'stamp.added': 'staff.stampLine', 'stamp.pending': 'staff.needsApproval',
  'reward.redeemed': 'staff.rewardLine', 'card.fix_add': 'owner.fixAdd', 'card.fix_remove': 'owner.fixRemove', 'card.fix_undo': 'owner.fixUndo',
  'card.fix_extend': 'owner.fixExtend', 'card.fix_pause': 'owner.fixPause', 'card.fix_resume': 'owner.fixResume', 'auth.signin': 'owner.siBtn',
  'auth.signout_others': 'owner.secOutAll', 'auth.pin_changed': 'owner.pinSaved',
};

/** The log entry in the reader's language when we have the words for it, else the stored text. */
export function logText(lang: Lang, type: string, text: string): string {
  const k = LOG_KEYS[type];
  return k ? t(lang, k as MessageKey) : text;
}
