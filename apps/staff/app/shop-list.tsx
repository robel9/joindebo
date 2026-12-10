'use client';

import type { MessageKey } from '@temelash/i18n';
import s from './staff.module.css';

export interface PickShop { choice: string; businessName: string; branchName: string; color?: string; logoUrl?: string | null; current?: boolean }

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** StaffPickShop: the places this account works at; the one in use is marked "Working here". */
export function ShopList({ L, shops, onPick }: { L: (k: MessageKey) => string; shops: PickShop[]; onPick: (choice: string) => void }) {
  return (
    <ul className={s.shops}>
      {shops.map((sh) => (
        <li key={sh.choice}>
          <button type="button" className={s.shop} aria-pressed={!!sh.current} onClick={() => onPick(sh.choice)}>
            {sh.logoUrl
              ? <img src={sh.logoUrl} alt="" className={s.shopLogo} style={{ objectFit: 'cover', background: '#fff' }} />
              : <span className={s.shopLogo} aria-hidden="true" style={sh.color ? { background: sh.color } : undefined}>{initials(sh.businessName)}</span>}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className={s.shopBrand}>{sh.businessName}</span>
              <span className={s.shopBranch}>{sh.branchName}</span>
            </span>
            {sh.current && <span style={{ flex: 'none', fontSize: 13, fontWeight: 700, color: '#0f3d3a' }}>{L('staff.shopNow')}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
