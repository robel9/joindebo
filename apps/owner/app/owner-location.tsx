'use client';
/**
 * Shop location (DECISIONS 2026-12-10): every branch is pinned on the map, so customers find the
 * shop on the Join Debo map and get directions to its door. "Where is your shop?" covers the app
 * until each branch has its pin; the branch form uses the same picker.
 */
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { ApiFailure, authed, enterSubmits, locateMe, type LatLng } from '@temelash/ui';
import 'leaflet/dist/leaflet.css';
import type { Lfn } from './owner-ui';
import s from './app.module.css';

// Leaflet only loads where a map is shown, and never on the server.
const PinMap = dynamic(() => import('@temelash/ui/dist/map').then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div style={{ height: 260, borderRadius: 14, background: '#ecdfcf' }} />,
});

/** "Use my location" and the map with its pin; the owner fixes the pin by dragging or tapping. */
export function PinPicker({ L, pin, onPin, height = 260 }: { L: Lfn; pin: LatLng | null; onPin: (p: LatLng) => void; height?: number }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const here = async () => {
    setBusy(true);
    setNote('');
    try {
      const p = await locateMe();
      onPin({ lat: p.lat, lng: p.lng });
      // Indoors a phone can be tens of metres off: ask the owner to check the pin.
      setNote(p.accuracy > 60 ? L('owner.locRough', { a: Math.round(p.accuracy) }) : L('owner.locFound'));
    } catch (e) {
      setNote(e instanceof Error && e.message === 'denied' ? L('owner.locDenied') : L('owner.locNoGps'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className={s.outline} style={{ marginTop: 12 }} aria-busy={busy} disabled={busy} onClick={here}>
        {busy ? L('owner.locFinding') : L('owner.locUseMine')}
      </button>
      {note && <p role="status" className={s.muted} style={{ margin: '8px 4px 0' }}>{note}</p>}
      <div style={{ marginTop: 12 }}>
        <PinMap pin={pin} onPin={(p) => { onPin(p); setNote(''); }} label={L('owner.locMapAria')} height={height} />
      </div>
      <p className={s.muted} style={{ margin: '8px 4px 0' }}>{pin ? L('owner.locDrag') : L('owner.locTap')}</p>
    </>
  );
}

const ERR: Record<string, string> = { outside_ethiopia: 'owner.locOutside', bad_location: 'owner.locTap', need_name: 'owner.locNameNeed' };

export interface Unset { id: string; name: string; address?: string | null; lat?: number | null; lng?: number | null; named?: boolean }

/**
 * Covers the owner app until every branch is pinned and named for its place (sign-up names the
 * first branch after the business). One branch at a time.
 */
export function WhereIsShop({ L, branches, onDone, onSignOut }: { L: Lfn; branches: Unset[]; onDone: () => void; onSignOut: () => void }) {
  const b = branches[0];
  const [name, setName] = useState(b.named ? b.name : '');
  const [pin, setPin] = useState<LatLng | null>(b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null);
  const [address, setAddress] = useState(b.address ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (name.trim().length < 2) return setErr(L('owner.locNameNeed'));
    if (!pin) return setErr(L('owner.locTap'));
    setBusy(true);
    setErr('');
    try {
      await authed('owner', 'POST', `/owner/branches/${b.id}`, { name: name.trim(), ...pin, ...(address.trim() ? { address: address.trim() } : {}) });
      onDone();
    } catch (e) {
      setErr(e instanceof ApiFailure && ERR[e.code] ? L(ERR[e.code]) : L('common.offline'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`${s.body} tc-fade`} style={{ paddingTop: 28 }} onKeyDown={enterSubmits}>
      <h1 className={s.h1}>{b.named ? L('owner.locTitleBranch', { a: b.name }) : L('owner.locTitle')}</h1>
      <p className={s.help}>{L('owner.locHelp')}</p>
      <label htmlFor="loc_name" className={s.label}>{L('owner.brName')}</label>
      <input id="loc_name" className={s.input} value={name} maxLength={40} placeholder={L('owner.locNamePh')} autoComplete="off" onChange={(e) => { setName(e.target.value); setErr(''); }} />
      <p className={s.muted} style={{ margin: '6px 4px 0' }}>{L('owner.locNameHelp')}</p>
      <PinPicker key={b.id} L={L} pin={pin} onPin={(p) => { setPin(p); setErr(''); }} />
      <label htmlFor="loc_addr" className={s.label}>{L('owner.dtAddr')}</label>
      <input id="loc_addr" className={s.input} value={address} maxLength={200} placeholder={L('owner.locAddrPh')} onChange={(e) => setAddress(e.target.value)} />
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" data-enter className={s.cta} aria-busy={busy} disabled={busy || !pin} onClick={save}>{L('owner.locSave')}</button>
      {branches.length > 1 && <p className={s.muted} style={{ margin: '10px 4px 0', textAlign: 'center' }}>{L('owner.locLeft', { a: branches.length }, branches.length)}</p>}
      <button type="button" className={s.ghost} onClick={onSignOut}>{L('owner.signOut')}</button>
    </div>
  );
}
