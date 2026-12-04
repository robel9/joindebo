/**
 * Shop page menu (DECISIONS 2026-11-23): sections of items with a name, a price in Birr, an optional
 * short description and up to two tags from a fixed list. The apps give each tag its colour.
 */
import type { Sql, TransactionSql } from '@temelash/db';
import { badRequest } from '../common/api-error';

/** Same list and order as the check on tc.menu_item.tags and `MENU_TAGS` in the apps. */
export const MENU_TAGS = ['hot', 'discount', 'new', 'popular', 'special', 'fasting'] as const;

export interface MenuItem { id?: string; name: string; price: number; description: string | null; tags: string[] }
export interface MenuSection { id?: string; name: string; items: MenuItem[] }

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** Birr with at most two decimals, below one million. Accepts "120", "95.50" or a number. */
function parsePrice(v: unknown): number {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) throw badRequest('bad_menu_price');
  return Number(s);
}

/** Checks a whole menu from the owner's editor. Limits come from tc.setting. */
export function parseMenu(body: unknown, limits: { sections: number; items: number }): { enabled: boolean; sections: MenuSection[] } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(b.sections)) throw badRequest('bad_menu');
  const enabled = b.enabled === true;
  if (b.sections.length > limits.sections) throw badRequest('menu_too_big');
  let count = 0;
  const sections = b.sections.map((raw): MenuSection => {
    const s = (raw ?? {}) as Record<string, unknown>;
    const name = clean(s.name);
    if (!name || name.length > 40) throw badRequest('bad_menu_section');
    if (!Array.isArray(s.items)) throw badRequest('bad_menu');
    const items = s.items.map((rawItem): MenuItem => {
      const i = (rawItem ?? {}) as Record<string, unknown>;
      const itemName = clean(i.name);
      if (!itemName || itemName.length > 60) throw badRequest('bad_menu_item');
      const description = clean(i.description);
      if (description.length > 120) throw badRequest('bad_menu_description');
      const tags = i.tags === undefined ? [] : i.tags;
      if (!Array.isArray(tags) || tags.length > 2 || new Set(tags).size !== tags.length
        || !tags.every((t) => (MENU_TAGS as readonly unknown[]).includes(t))) throw badRequest('bad_menu_tags');
      return { name: itemName, price: parsePrice(i.price), description: description || null, tags: tags as string[] };
    });
    count += items.length;
    return { name, items };
  });
  if (count > limits.items) throw badRequest('menu_too_big');
  if (enabled && count === 0) throw badRequest('need_menu_item');
  return { enabled, sections };
}

/** Replace the business's menu with this one, in the caller's transaction. */
export async function writeMenu(tx: TransactionSql, businessId: string, sections: MenuSection[]): Promise<void> {
  await tx`delete from tc.menu_section where business_id = ${businessId}`;
  for (const [p, s] of sections.entries()) {
    const [{ id }] = await tx<{ id: string }[]>`
      insert into tc.menu_section (business_id, position, name) values (${businessId}, ${p}, ${s.name}) returning id`;
    for (const [q, i] of s.items.entries()) {
      await tx`insert into tc.menu_item (business_id, section_id, position, name, price_birr, description, tags)
               values (${businessId}, ${id}, ${q}, ${i.name}, ${i.price}, ${i.description}, ${i.tags})`;
    }
  }
}

/** The menu in order. `withIds` for the owner's editor; customers get names and prices only. */
export async function readMenu(sql: Sql, businessId: string, withIds: boolean): Promise<MenuSection[]> {
  const rows = await sql<{ sid: string; sname: string; iid: string | null; iname: string | null; price: string | null; description: string | null; tags: string[] | null }[]>`
    select s.id as sid, s.name as sname, i.id as iid, i.name as iname, i.price_birr::text as price, i.description, i.tags
    from tc.menu_section s left join tc.menu_item i on i.section_id = s.id
    where s.business_id = ${businessId}
    order by s.position, i.position`;
  const bySection = new Map<string, MenuSection>();
  for (const r of rows) {
    let s = bySection.get(r.sid);
    if (!s) bySection.set(r.sid, (s = { ...(withIds ? { id: r.sid } : {}), name: r.sname, items: [] }));
    if (r.iid) s.items.push({ ...(withIds ? { id: r.iid } : {}), name: r.iname!, price: Number(r.price), description: r.description, tags: r.tags ?? [] });
  }
  return [...bySection.values()];
}
