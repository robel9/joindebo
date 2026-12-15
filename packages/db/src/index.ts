import { AsyncLocalStorage } from 'node:async_hooks';
import postgres from 'postgres';

export type Sql = postgres.Sql;
export type TransactionSql = postgres.TransactionSql;

/**
 * Connect to Postgres. The same URL format works for Supabase (session pooler)
 * today and a self-hosted Postgres on the VPS later.
 */
export function createDb(url = process.env.DATABASE_URL, options: postgres.Options<Record<string, postgres.PostgresType>> = {}): Sql {
  if (!url) throw new Error('DATABASE_URL is not set');
  return postgres(url, {
    max: 10,
    idle_timeout: 30,
    // Supabase's transaction pooler cannot use prepared statements; harmless elsewhere.
    prepare: !url.includes(':6543/'),
    connection: { search_path: 'tc', TimeZone: 'UTC' },
    ...options,
  });
}

export type ActorType = 'customer' | 'staff' | 'manager' | 'owner' | 'admin' | 'system';

export interface AuditEntry {
  actorType: ActorType;
  actorId?: string | null;
  role?: string | null;
  businessId?: string | null;
  type: string;
  text: string;
  detail?: Record<string, unknown>;
  ip?: string | null;
}

/**
 * Set for the length of a request made in an owner session that an admin opened ("Manage as
 * owner", DECISIONS 2026-12-15). Every owner or manager log row written meanwhile names the admin
 * as actor, so no admin change passes as the owner's own.
 */
export const actingAdmin = new AsyncLocalStorage<{ adminId: string; adminRole: string }>();

/**
 * Write an audit row. Call it with the transaction that performs the action,
 * so there is never an action without a log row or a log row without an action.
 */
export async function writeAudit(tx: Sql | TransactionSql, entry: AuditEntry): Promise<void> {
  const acting = actingAdmin.getStore();
  const e: AuditEntry = acting && (entry.actorType === 'owner' || entry.actorType === 'manager')
    ? { ...entry, actorType: 'admin', actorId: acting.adminId, role: acting.adminRole, detail: { ...(entry.detail ?? {}), asOwner: true, ownerId: entry.actorId ?? null } }
    : entry;
  await tx`
    insert into tc.audit_log (actor_type, actor_id, role, business_id, type, text, detail, ip)
    values (${e.actorType}, ${e.actorId ?? null}, ${e.role ?? null}, ${e.businessId ?? null},
            ${e.type}, ${e.text}, ${tx.json((e.detail ?? {}) as postgres.JSONValue)}, ${e.ip ?? null})
  `;
}
