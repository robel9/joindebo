/**
 * The owner's bill screens from the refreshed prototype (DECISIONS 2026-11-23): what kind of bill is
 * open, its invoice number, and "what your shop got", shown on the invoice and the lock screen.
 */
import type { Sql, TransactionSql } from '@temelash/db';

type Tx = Sql | TransactionSql;

/** pilot: never billed; trial: the first bill, after a free trial; renew: a later year. */
export type BillKind = 'pilot' | 'trial' | 'renew';

export async function billKind(tx: Tx, businessId: string, billing: string, trialEndsAt: Date | null): Promise<BillKind> {
  if (billing === 'pilot') return 'pilot';
  if (!trialEndsAt) return 'renew';
  const [p] = await tx`select 1 from tc.payment where business_id = ${businessId} and kind = 'payment' limit 1`;
  return p ? 'renew' : 'trial';
}

/** "INV-20260708-MOKA01": the due day and the shop code, as on the prototype's invoice. */
export const invoiceNo = (dueOn: string | null, shopCode: string) => (dueOn ? `INV-${dueOn.replace(/-/g, '')}-${shopCode}` : null);

export interface ShopStats {
  stamps: number;
  customers: number;
  rewards: number;
  /** Per cent of the customers who joined that came back on another day. */
  cameBack: number;
  /** The weekday (0 = Sunday, East Africa Time) with the most stamps. */
  best: { weekday: number; stamps: number } | null;
}

const COUNTED = `s.kind = 'add'
  and not exists (select 1 from tc.stamp v where v.voids_stamp_id = s.id)
  and (not s.needs_approval or exists (select 1 from tc.stamp_decision d where d.stamp_id = s.id and d.decision = 'approved'))`;

/** What the shop got since `since` (null = ever): a trial counts everything, a renewal the last year. */
export async function shopStats(tx: Tx, businessId: string, since: Date | null): Promise<ShopStats> {
  const from = since ?? new Date(0);
  const [r] = await tx.unsafe<{ stamps: number; customers: number; rewards: number; back: number }[]>(`
    select
      (select count(*)::int from tc.stamp s join tc.card c on c.id = s.card_id where c.business_id = $1 and s.at >= $2 and ${COUNTED}) as stamps,
      (select count(*)::int from tc.card c where c.business_id = $1 and c.created_at >= $2) as customers,
      (select count(*)::int from tc.reward w join tc.card c on c.id = w.card_id where c.business_id = $1 and w.issued_at >= $2) as rewards,
      (select count(*)::int from tc.card c where c.business_id = $1 and c.created_at >= $2 and (
        select count(distinct (s.at at time zone 'Africa/Addis_Ababa')::date) from tc.stamp s where s.card_id = c.id and ${COUNTED}) >= 2) as back`, [businessId, from]);
  const [b] = await tx.unsafe<{ weekday: number; stamps: number }[]>(`
    select extract(dow from s.at at time zone 'Africa/Addis_Ababa')::int as weekday, count(*)::int as stamps
    from tc.stamp s join tc.card c on c.id = s.card_id
    where c.business_id = $1 and s.at >= $2 and ${COUNTED}
    group by 1 order by 2 desc, 1 limit 1`, [businessId, from]);
  return {
    stamps: r.stamps, customers: r.customers, rewards: r.rewards,
    cameBack: r.customers ? Math.round((r.back / r.customers) * 100) : 0,
    best: b ?? null,
  };
}

/** The owner's open "more time" ask, if any. */
export async function openAsk(tx: Tx, businessId: string): Promise<{ days: number; at: Date } | null> {
  const [r] = await tx<{ payload: { days: number }; created_at: Date }[]>`
    select payload, created_at from tc.request where type = 'trial_ext' and business_id = ${businessId} and stage <> 'done'`;
  return r ? { days: Number(r.payload.days), at: r.created_at } : null;
}
