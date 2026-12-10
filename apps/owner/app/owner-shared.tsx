'use client';

import { type Lang } from '@temelash/i18n';
import { formatWhen } from './owner-more';

/** Types, styles and small helpers the owner screens share (split from owner-app.tsx). */

export interface Branch { id: string; name: string; address: string | null; lat?: number | null; lng?: number | null; phone?: string | null; closedForNow?: boolean; people?: string[]; hours: Record<string, string[][]>; status: string }
export interface Person { id: string; name: string; phone: string; role: string; hourlyLimit: number | null; branches: string[]; branchNames?: string[]; state?: 'active' | 'invited' | 'locked' | 'off'; lastSeen?: string | null; stampsToday?: number; locked: boolean; pinDaysLeft: number | null; pinSetAt?: string | null }
export interface Rules { version: number; stampsNeeded: number; ladder: Array<{ tier: number; at: number; reward: string }>; gapHours: number; rewardValidDays: number; hourlyLimit: number | null; handTyped: 'review' | 'allow' | 'off'; pinDays: number; cardValidDays?: number | null; rewardCostBirr?: number | null; terms?: { lines?: string[] }; peakHour?: number }

export const EAT = 'Africa/Addis_Ababa';
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const when = (iso: string | null, lang: Lang) => (iso ? formatWhen(iso, lang) : '');

export const FX = {
  minus: 'M5 12h14', plus: 'M12 5v14M5 12h14', undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3', pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  gift: 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 8.5 8.5 9.8 10.5 10 12 10zM12 10c2.5-4.5 6-3.5 4.5-1.5-1 1.3-3 1.5-4.5 1.5z',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2', hidden: 'M3 3l18 18M10.5 6.2A9 9 0 0 1 21 12a13 13 0 0 1-2.3 3.3M6.3 7.7A13 13 0 0 0 3 12s3.5 6 9 6a9 9 0 0 0 3.3-.6',
};
export const FX_STEP = { width: 44, height: 44, padding: 0, border: '1.5px solid #d9c9b5', borderRadius: 10, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' } as const;

export const BOX = { boxSizing: 'border-box', borderRadius: 20, background: '#fff', border: '1px solid #ecdfcf', boxShadow: '0 10px 30px rgba(15,61,58,0.06)' } as const;
