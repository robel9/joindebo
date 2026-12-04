/**
 * How a person wants times and dates shown (Main board Settings "DATE AND TIME", Staff board menu):
 * Gregorian or Ethiopian calendar, a 24-hour, 12-hour or Ethiopian clock, and the Ethiopian local time
 * in brackets. Kept on this phone only, like the boards (each person picks their own).
 */
export interface ClockPrefs { cal: 'greg' | 'eth'; clock: 'h24' | 'h12' | 'eth'; lt: boolean }
export const DEFAULT_CLOCK: ClockPrefs = { cal: 'greg', clock: 'h24', lt: true };
const KEY = 'tc_clock';

export function loadClockPrefs(): ClockPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ClockPrefs> | null;
    if (!v) return DEFAULT_CLOCK;
    return {
      cal: v.cal === 'eth' ? 'eth' : 'greg',
      clock: v.clock === 'h12' || v.clock === 'eth' ? v.clock : 'h24',
      lt: v.lt !== false,
    };
  } catch {
    return DEFAULT_CLOCK;
  }
}

export function saveClockPrefs(p: ClockPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: the choice lasts this visit */ }
}

/**
 * "HH:MM" as the person chose, exactly as the boards' clockText: "14:05 (8:05 LT)", "2:05 PM (8:05 LT)"
 * or the Ethiopian clock "8:05 afternoon" (no brackets). `periods` are night, morning, afternoon, evening.
 */
export function clockText(hm: string, p: ClockPrefs, periods: readonly string[]): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  if (!m) return hm;
  const h = Number(m[1]);
  const mi = m[2];
  const local = ((h + 6) % 12) || 12;
  const lt = p.lt && p.clock !== 'eth' ? ` (${local}:${mi} LT)` : '';
  if (p.clock === 'h12') return `${(h % 12) || 12}:${mi} ${h < 12 ? 'AM' : 'PM'}${lt}`;
  if (p.clock === 'eth') {
    const part = h >= 6 && h < 12 ? 1 : h >= 12 && h < 18 ? 2 : h >= 18 ? 3 : 0;
    return `${local}:${mi} ${periods[part] ?? ''}`.trim();
  }
  return `${String(h).padStart(2, '0')}:${mi}${lt}`;
}

/** "HH:MM" of an instant in East Africa Time. */
export function eatHm(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + 3 * 3_600_000);
  return d.toISOString().slice(11, 16);
}
