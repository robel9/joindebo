import { badRequest } from '../common/api-error';

/**
 * A branch's pin on the map (DECISIONS 2026-12-10). Owners in Ethiopia pin shops in Ethiopia, so a
 * point outside the country is a mistake (a phone that has not found its place yet, 0,0, a typo).
 * Ethiopia's land lies within these bounds; a little margin keeps border towns in.
 */
const ETHIOPIA = { south: 3.2, north: 15.1, west: 32.8, east: 48.2 };

export interface Pin { lat: number; lng: number }

/** Read lat/lng from a request body: undefined when both are left out; refused when half or bad. */
export function pinField(b: Record<string, unknown>): Pin | undefined {
  if (b.lat === undefined && b.lng === undefined) return undefined;
  const lat = typeof b.lat === 'number' ? b.lat : NaN;
  const lng = typeof b.lng === 'number' ? b.lng : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw badRequest('bad_location');
  if (lat < ETHIOPIA.south || lat > ETHIOPIA.north || lng < ETHIOPIA.west || lng > ETHIOPIA.east) throw badRequest('outside_ethiopia');
  // Six decimals is about 10 cm: more than enough for a shop door.
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { lat: round(lat), lng: round(lng) };
}
