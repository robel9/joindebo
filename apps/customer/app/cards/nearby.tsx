'use client';
/**
 * "Shops near you" (DECISIONS 2026-12-10): an OpenStreetMap map with only Join Debo shops on it,
 * and the same shops as a list, closest first. The customer's location stays on the phone: the
 * app downloads every pinned shop and measures the distances itself.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { authed, directionsUrl, distanceKm, distanceText, locateMe, type LatLng } from '@temelash/ui';
import 'leaflet/dist/leaflet.css';
import { CAT_KEY, openLine } from './more';
import s from './wallet.module.css';

type Lfn = (k: string, v?: Record<string, string | number>, n?: number) => string;

interface Pin {
  name: string; shopCode: string; category: string; categoryOther: string | null; color: string; logoUrl: string | null;
  stampsNeeded: number | null; reward: string | null; branch: string; address: string | null;
  lat: number; lng: number; hours: Record<string, string[][]>; closedForNow: boolean;
}

const ShopsMap = dynamic(() => import('@temelash/ui/dist/map').then((m) => m.ShopsMap), {
  ssr: false,
  loading: () => <div style={{ height: '100%', background: '#ecdfcf' }} />,
});

const BACK = 'M15 5l-7 7 7 7';
const LOCATE = 'M12 2v3M12 19v3M2 12h3M19 12h3M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z';
const ARROW = 'M5 12l14-7-7 14-2-5z';
// The customer's place, kept while the app is open so coming back from a shop page does not ask again.
let lastPlace: LatLng | null = null;

function Icon({ d, size = 22, color = '#0f3d3a' }: { d: string; size?: number; color?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Map categories to the wallet's tabs (Food, Salon, Spa, Car wash), with typed kinds under "Other". */
const tabOf = (c: string) => (CAT_KEY[c] ?? 'other');

export function Nearby({ L, onBack, onShop }: { L: Lfn; onBack: () => void; onShop: (code: string) => void }) {
  const [pins, setPins] = useState<Pin[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [me, setMe] = useState<LatLng | null>(lastPlace);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState('');
  const [tab, setTab] = useState('all');
  const [sel, setSel] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    authed<Pin[]>('customer', 'GET', '/shops/map').then(setPins).catch(() => setFailed(true));
  }, []);

  const locate = async () => {
    setLocating(true);
    setNote('');
    try {
      const p = await locateMe();
      lastPlace = { lat: p.lat, lng: p.lng };
      setMe(lastPlace);
    } catch (e) {
      setNote(e instanceof Error && e.message === 'denied' ? L('main.mapDenied') : L('main.mapNoLoc'));
    } finally {
      setLocating(false);
    }
  };
  // Opening "Near you" is the tap that asks for the location.
  useEffect(() => { if (!lastPlace) void locate(); }, []);

  const keyOf = (p: Pin) => `${p.shopCode}|${p.branch}`;
  const tabs = useMemo(() => {
    const seen = new Set((pins ?? []).map((p) => tabOf(p.category)));
    return ['all', ...['main.tabFood', 'main.tabSalon', 'main.tabSpa', 'main.tabCar', 'other'].filter((t) => seen.has(t))];
  }, [pins]);
  const shown = useMemo(() => {
    const rows = (pins ?? []).filter((p) => tab === 'all' || tabOf(p.category) === tab)
      .map((p) => ({ p, km: me ? distanceKm(me, p) : null }));
    return rows.sort((a, b) => (a.km != null && b.km != null ? a.km - b.km : a.p.name.localeCompare(b.p.name)));
  }, [pins, tab, me]);

  const pick = (key: string) => {
    setSel(key);
    const el = list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const catText = (p: Pin) => (CAT_KEY[p.category] ? L(CAT_KEY[p.category]) : p.categoryOther ?? '');

  return (
    <main className={`${s.screen} tc-fade`} style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
      <div className={s.header}>
        <button type="button" className={s.iconBtn} aria-label={L('main.back')} onClick={onBack}><Icon d={BACK} size={24} /></button>
        <h1 className={s.title}>{L('main.mapTitle')}</h1>
        <button type="button" className={s.iconBtn} aria-label={L('main.mapLocate')} aria-busy={locating} disabled={locating} onClick={() => void locate()}>
          <Icon d={LOCATE} size={22} color={me ? '#1a73e8' : '#0f3d3a'} />
        </button>
      </div>

      {tabs.length > 2 && (
        <nav aria-label={L('main.mapCats')} style={{ display: 'flex', gap: 8, padding: '0 16px 10px', overflowX: 'auto', flex: 'none' }}>
          {tabs.map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setSel(null); }}
              style={{ flex: 'none', minHeight: 36, padding: '0 14px', borderRadius: 18, border: '1.5px solid #d9c9b5', background: tab === t ? '#0f3d3a' : '#fff', color: tab === t ? '#fff' : '#0f3d3a', font: '700 13px Lato, system-ui, sans-serif', cursor: 'pointer' }}>
              {t === 'all' ? L('main.mapAll') : t === 'other' ? L('main.mapOther') : L(t)}
            </button>
          ))}
        </nav>
      )}

      <div style={{ flex: 'none', height: '42dvh', minHeight: 240 }}>
        <ShopsMap label={L('main.mapAria')} me={me} selected={sel} onPick={pick} height="100%"
          shops={shown.map(({ p }) => ({ key: keyOf(p), lat: p.lat, lng: p.lng, color: p.color, letter: p.name.trim().charAt(0).toUpperCase(), title: `${p.name} ${p.branch}` }))} />
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px 24px' }}>
        {note && <p role="status" style={{ margin: '0 0 10px', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{note}</p>}
        {!me && !note && !locating && <p style={{ margin: '0 0 10px', fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{L('main.mapNoLoc')}</p>}
        {failed && <p role="alert" style={{ margin: 0, fontSize: 14, color: '#b3261e' }}>{L('main.errorText')}</p>}
        {pins && !shown.length && <p style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: '#2f4a46' }}>{pins.length ? L('main.mapNoneCat') : L('main.mapNone')}</p>}
        <ul ref={list} aria-label={L('main.mapTitle')} style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
          {shown.map(({ p, km }) => {
            const key = keyOf(p);
            const on = key === sel;
            const open = openLine(L, p.hours, p.closedForNow);
            const sub = [catText(p), km != null ? distanceText(km) : null].filter(Boolean).join(' · ');
            return (
              <li key={key} data-key={key} style={{ background: '#fff', borderRadius: 12, border: `1.5px solid ${on ? '#0f3d3a' : '#ecdfcf'}`, overflow: 'hidden' }}>
                <button type="button" aria-expanded={on} onClick={() => setSel(on ? null : key)}
                  style={{ width: '100%', display: 'flex', gap: 12, alignItems: 'center', padding: 12, border: 0, background: 'none', textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
                  {p.logoUrl
                    ? <img src={p.logoUrl} alt="" width={44} height={44} style={{ flex: 'none', borderRadius: '50%', objectFit: 'cover', background: '#fbf3ea' }} />
                    : <span aria-hidden="true" style={{ flex: 'none', width: 44, height: 44, borderRadius: '50%', background: p.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 18 }}>{p.name.trim().charAt(0).toUpperCase()}</span>}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 700, lineHeight: '20px', color: '#0f3d3a' }}>{p.branch && p.branch !== p.name ? `${p.name} · ${p.branch}` : p.name}</span>
                    {sub && <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#56625f' }}>{sub}</span>}
                    {open && <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#2f4a46', fontWeight: open.open ? 700 : 400 }}>{open.text}</span>}
                    {p.reward && p.stampsNeeded && <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '18px', color: '#2f4a46' }}>{L('main.mapReward', { a: p.stampsNeeded, b: p.reward })}</span>}
                  </span>
                </button>
                {on && (
                  <div style={{ display: 'flex', gap: 10, padding: '0 12px 12px' }}>
                    <a href={directionsUrl(p)} target="_blank" rel="noopener noreferrer" className={s.cta} style={{ flex: 1, marginTop: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none' }}>
                      <Icon d={ARROW} size={18} color="#fff" /><span>{L('main.directions')}</span>
                    </a>
                    <button type="button" className={s.ctaOutline} style={{ flex: 1, marginTop: 0 }} onClick={() => onShop(p.shopCode)}>{L('main.mapShop')}</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
