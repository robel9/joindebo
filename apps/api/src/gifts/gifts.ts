/**
 * Extra free gifts (OwnGifts board, Main board "EXTRA FREE GIFTS"; DECISIONS 2026-11-24): a gift for
 * following the shop's pages and one for a Google review. Customers claim them on their own phone,
 * once each per shop, as the boards show; staff look at the phone before handing the gift over.
 */
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { writeAudit, type Sql, type TransactionSql } from '@temelash/db';
import { SQL } from '../db/db.module';
import { badRequest, conflict, forbidden, notFound } from '../common/api-error';
import type { Actor } from '../auth/actor';
import { AuthGuard, CurrentActor, Roles } from '../auth/auth.guard';

type Tx = Sql | TransactionSql;

/** The board's pages, in its order, and the hosts each link may point at. */
export const PAGES = ['instagram', 'telegram', 'facebook', 'tiktok'] as const;
type Page = (typeof PAGES)[number];
const HOSTS: Record<Page | 'google', string[]> = {
  instagram: ['instagram.com', 'instagr.am'],
  telegram: ['t.me', 'telegram.me'],
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  tiktok: ['tiktok.com'],
  google: ['g.page', 'goo.gl', 'maps.app.goo.gl', 'google.com', 'search.google.com', 'maps.google.com'],
};

/** A link the owner typed, as https, if it points at one of the allowed hosts (or a subdomain). */
export function cleanLink(raw: unknown, kind: Page | 'google'): string | null {
  const t = typeof raw === 'string' ? raw.trim() : '';
  if (!t || t.length > 200) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (!HOSTS[kind].some((h) => host === h || host.endsWith(`.${h}`))) return null;
  u.protocol = 'https:';
  return u.toString().replace(/\/$/, '');
}

interface Settings { follow_on: boolean; follow_gift: string; pages: Partial<Record<Page, string>>; review_on: boolean; review_gift: string; review_link: string }
const EMPTY: Settings = { follow_on: false, follow_gift: '', pages: {}, review_on: false, review_gift: '', review_link: '' };

async function settingsOf(tx: Tx, businessId: string): Promise<Settings> {
  const [g] = await tx<Settings[]>`select follow_on, follow_gift, pages, review_on, review_gift, review_link from tc.business_gifts where business_id = ${businessId}`;
  return g ?? EMPTY;
}

export interface CardGifts {
  follow: { gift: string; claimed: boolean; waiting: boolean; pages: Array<{ id: Page; url: string; done: boolean }> } | null;
  review: { gift: string; url: string; stage: 'todo' | 'pending' | 'claimed' } | null;
}

/** What one customer's card shows: each gift the shop has turned on, and how far they got. */
export async function cardGifts(tx: Tx, businessId: string, customerId: string): Promise<CardGifts> {
  const g = await settingsOf(tx, businessId);
  if (!g.follow_on && !g.review_on) return { follow: null, review: null };
  const claims = await tx<{ kind: string; pages: string[]; stage: string; gift: string | null }[]>`
    select kind, pages, stage, gift from tc.gift_claim where business_id = ${businessId} and customer_id = ${customerId}`;
  const f = claims.find((c) => c.kind === 'follow');
  const r = claims.find((c) => c.kind === 'review');
  return {
    follow: g.follow_on ? {
      gift: f?.stage === 'claimed' ? f.gift! : g.follow_gift, claimed: f?.stage === 'claimed', waiting: f?.stage === 'waiting',
      pages: PAGES.filter((p) => g.pages[p]).map((p) => ({ id: p, url: g.pages[p]!, done: f?.stage === 'claimed' || !!f?.pages.includes(p) })),
    } : null,
    review: g.review_on ? {
      gift: r?.stage === 'claimed' ? r.gift! : g.review_gift, url: g.review_link,
      stage: r?.stage === 'claimed' ? 'claimed' : r ? 'pending' : 'todo',
    } : null,
  };
}

/** OwnGifts: the settings (owners change them; managers may look) and the counts so far. */
@Controller('owner')
@UseGuards(AuthGuard)
@Roles('owner', 'manager')
export class OwnerGiftsController {
  constructor(@Inject(SQL) private readonly sql: Sql) {}

  @Get('gifts')
  async get(@CurrentActor() a: Actor) {
    const g = await settingsOf(this.sql, a.businessId!);
    const [s] = await this.sql<{ followed: number; follow_given: number; reviews_shown: number; review_given: number }[]>`
      select count(*) filter (where kind = 'follow')::int as followed,
        count(*) filter (where kind = 'follow' and stage = 'claimed')::int as follow_given,
        count(*) filter (where kind = 'review')::int as reviews_shown,
        count(*) filter (where kind = 'review' and stage = 'claimed')::int as review_given
      from tc.gift_claim where business_id = ${a.businessId!}`;
    return {
      follow: { on: g.follow_on, gift: g.follow_gift, pages: g.pages },
      review: { on: g.review_on, gift: g.review_gift, link: g.review_link },
      pageIds: PAGES,
      stats: { followed: s.followed, followGiven: s.follow_given, reviewsShown: s.reviews_shown, reviewGiven: s.review_given },
    };
  }

  /** Save both gifts. On needs a gift name and its link(s); off keeps what was typed. */
  @Post('gifts')
  async save(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const f = (b.follow ?? {}) as Record<string, unknown>;
    const r = (b.review ?? {}) as Record<string, unknown>;
    const name = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const followOn = f.on === true, reviewOn = r.on === true;
    const followGift = name(f.gift), reviewGift = name(r.gift);
    if (followGift.length > 40 || reviewGift.length > 40) throw badRequest('bad_gift');
    const pages: Partial<Record<Page, string>> = {};
    const rawPages = (f.pages ?? {}) as Record<string, unknown>;
    for (const p of PAGES) {
      if (!rawPages[p]) continue;
      const link = cleanLink(rawPages[p], p);
      if (!link) throw badRequest('bad_link', { page: p });
      pages[p] = link;
    }
    const reviewLink = r.link ? cleanLink(r.link, 'google') : '';
    if (reviewLink === null) throw badRequest('bad_link', { page: 'google' });
    if (followOn && (!followGift || !Object.keys(pages).length)) throw badRequest('need_follow');
    if (reviewOn && (!reviewGift || !reviewLink)) throw badRequest('need_review');
    await this.sql.begin(async (tx) => {
      await tx`insert into tc.business_gifts (business_id, follow_on, follow_gift, pages, review_on, review_gift, review_link, updated_by)
               values (${a.businessId!}, ${followOn}, ${followGift}, ${tx.json(pages)}, ${reviewOn}, ${reviewGift}, ${reviewLink}, ${a.id})
               on conflict (business_id) do update set follow_on = excluded.follow_on, follow_gift = excluded.follow_gift, pages = excluded.pages,
                 review_on = excluded.review_on, review_gift = excluded.review_gift, review_link = excluded.review_link,
                 updated_by = excluded.updated_by, updated_at = now()`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'gift.settings', text: 'Extra free gifts saved',
        detail: { followOn, followGift, pages: Object.keys(pages), reviewOn, reviewGift } });
    });
    return { ok: true };
  }
}

/** Main board: the customer opens the pages, writes the review and shows it. */
@Controller('customer/cards')
@UseGuards(AuthGuard)
@Roles('customer')
export class CustomerGiftsController {
  constructor(@Inject(SQL) private readonly sql: Sql) {}

  /** The card, if it is this customer's and stamps can be collected on it now. */
  private async card(tx: Tx, a: Actor, id: string) {
    const [c] = await tx<{ business_id: string; status: string; biz: string }[]>`
      select c.business_id, c.status, b.status as biz from tc.card c join tc.business b on b.id = c.business_id where c.id = ${id} and c.customer_id = ${a.id}`;
    if (!c) throw notFound();
    if (c.status !== 'active' || !['trial', 'active'].includes(c.biz)) throw conflict('card_not_active');
    return c;
  }

  private claimed(tx: Tx, a: Actor, businessId: string, kind: string, gift: string) {
    return writeAudit(tx, { actorType: 'customer', actorId: a.id, businessId, type: 'gift.claimed', text: kind === 'follow' ? `Claimed the follow gift: ${gift}` : `Claimed the review gift: ${gift}`, detail: { kind, gift } });
  }

  @Post(':id/gifts/follow')
  async follow(@Param('id', ParseUUIDPipe) id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor) {
    return this.sql.begin(async (tx) => {
      const c = await this.card(tx, a, id);
      const g = await settingsOf(tx, c.business_id);
      if (!g.follow_on) throw conflict('gift_off');
      const page = String(b.page ?? '') as Page;
      if (!g.pages[page]) throw badRequest('bad_page');
      const [row] = await tx<{ pages: string[]; stage: string }[]>`
        insert into tc.gift_claim (business_id, customer_id, kind, pages) values (${c.business_id}, ${a.id}, 'follow', ${[page]})
        on conflict (business_id, customer_id, kind) do update set pages = case when tc.gift_claim.stage = 'claimed' or ${page} = any(tc.gift_claim.pages)
          then tc.gift_claim.pages else tc.gift_claim.pages || ${page}::text end
        returning pages, stage`;
      const all = PAGES.filter((p) => g.pages[p]).every((p) => row.pages.includes(p));
      // Every page followed: the gift waits for a cashier to check the follow and approve it.
      if (row.stage === 'started' && all) {
        await tx`update tc.gift_claim set stage = 'waiting' where business_id = ${c.business_id} and customer_id = ${a.id} and kind = 'follow' and stage = 'started'`;
      }
      return cardGifts(tx, c.business_id, a.id);
    });
  }

  /** step "start": opened "Write a Google review"; step "shown": "I showed the waiter". */
  @Post(':id/gifts/review')
  async review(@Param('id', ParseUUIDPipe) id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor) {
    return this.sql.begin(async (tx) => {
      const c = await this.card(tx, a, id);
      const g = await settingsOf(tx, c.business_id);
      if (!g.review_on) throw conflict('gift_off');
      if (b.step === 'start') {
        await tx`insert into tc.gift_claim (business_id, customer_id, kind) values (${c.business_id}, ${a.id}, 'review') on conflict do nothing`;
      } else if (b.step === 'shown') {
        const [done] = await tx`update tc.gift_claim set stage = 'claimed', gift = ${g.review_gift}, claimed_at = now()
          where business_id = ${c.business_id} and customer_id = ${a.id} and kind = 'review' and stage = 'started' returning 1`;
        if (!done) {
          const [already] = await tx`select 1 from tc.gift_claim where business_id = ${c.business_id} and customer_id = ${a.id} and kind = 'review' and stage = 'claimed'`;
          if (!already) throw conflict('review_not_started');
        } else {
          await this.claimed(tx, a, c.business_id, 'review', g.review_gift);
        }
      } else {
        throw badRequest('bad_step');
      }
      return cardGifts(tx, c.business_id, a.id);
    });
  }
}

/** Follow gifts waiting for a cashier at this shop, for the staff scan (StaffFound). */
export async function waitingGifts(tx: Tx, businessId: string, customerId: string) {
  const rows = await tx<{ id: string; pages: string[] }[]>`
    select id, pages from tc.gift_claim where business_id = ${businessId} and customer_id = ${customerId} and kind = 'follow' and stage = 'waiting'`;
  if (!rows.length) return [];
  const s = await settingsOf(tx, businessId);
  if (!s.follow_on) return [];
  return rows.map((r) => ({ id: r.id, kind: 'follow' as const, gift: s.follow_gift, pages: PAGES.filter((p) => r.pages.includes(p)) }));
}

/** Staff: after checking the customer follows the shop's pages, approve the follow gift and give it. */
@Controller('staff/gifts')
@UseGuards(AuthGuard)
@Roles('staff')
export class StaffGiftsController {
  constructor(@Inject(SQL) private readonly sql: Sql) {}

  @Post(':id/approve')
  async approve(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    return this.sql.begin(async (tx) => {
      const [c] = await tx<{ business_id: string; customer_id: string; stage: string }[]>`
        select business_id, customer_id, stage from tc.gift_claim where id = ${id} and kind = 'follow' for update`;
      if (!c || c.business_id !== a.businessId) throw notFound();
      if (c.stage !== 'waiting') throw conflict('not_waiting');
      const s = await settingsOf(tx, c.business_id);
      if (!s.follow_on) throw conflict('gift_off');
      await tx`update tc.gift_claim set stage = 'claimed', gift = ${s.follow_gift}, claimed_at = now(), approved_by = ${a.id} where id = ${id}`;
      await writeAudit(tx, {
        actorType: a.type, actorId: a.id, role: a.type, businessId: c.business_id, ip: req.ip,
        type: 'gift.approved', text: `Approved the follow gift: ${s.follow_gift}`,
        detail: { claimId: id, customerId: c.customer_id, gift: s.follow_gift, branchId: a.branchId ?? null },
      });
      return { gift: s.follow_gift };
    });
  }
}
