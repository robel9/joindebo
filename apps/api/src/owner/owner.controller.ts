import { randomInt } from 'node:crypto';
import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { writeAudit, type Sql, type TransactionSql } from '@temelash/db';
import { SQL } from '../db/db.module';
import { SafetyService } from '../settings/safety.service';
import { MoneyService, addDays, billingOf, financeYearEnd, moneyDate, todayEat } from '../money/money.service';
import { badRequest, conflict, forbidden, notFound } from '../common/api-error';
import type { Actor } from '../auth/actor';
import { AuthGuard, CurrentActor, Roles } from '../auth/auth.guard';
import { hashSecret, isWeakPin, maskPhone, normalizePhone, verifySecret } from '../auth/pin';
import { SettingsService } from '../settings/settings.service';
import { SmsSender, smsLanguage, smsText } from '../sms/sms';
import { isLang, t as tr, type Lang, type MessageKey } from '@temelash/i18n';
import { openAlerts } from '../safety/owner-alerts.controller';
import { TtlCache } from '../common/cache';
import { claimsOf } from '../money/claims.controller';
import { billKind, invoiceNo, openAsk, shopStats } from './trial';
import { pinField } from './location';

const REPORTS = new TtlCache(60_000);
import { cardProgress, lockCard, notify, rewardState, unlockRewards } from '../stamps/cards';

/** A shop or branch phone as typed (landlines allowed): undefined = leave as is, null = clear. Same check as the database. */
function phoneField(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : null;
  if (t === null) throw badRequest('bad_phone');
  if (!t) return null;
  if (!/^\+?[0-9 ]{9,18}$/.test(t)) throw badRequest('bad_phone');
  return t;
}

interface CustRow { cardId: string; phone: string | null; status: string; joined: Date; lastVisit: Date | null; share: boolean; stamps: number; round: number; total: number; reward: 'waiting' | 'expired' | null }

/** OwnCustomers filters: one stamp from the reward (and none waiting), a reward waiting, or not seen for 30 days. */
function custFilter(r: CustRow, f: string): boolean {
  if (f === 'near') return r.stamps === r.total - 1 && r.reward !== 'waiting';
  if (f === 'reward') return r.reward === 'waiting';
  if (f === 'quiet') return r.share && !!r.lastVisit && r.lastVisit.getTime() < Date.now() - 30 * 86_400_000;
  // OwnToday "New customers": the card was added today in East Africa Time (as the Today figure counts).
  if (f === 'new') return eatDay(r.joined) === eatDay(new Date());
  return true;
}
const eatDay = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Tx = Sql | TransactionSql;

/** Live, counted stamps (not voided, not waiting for or refused approval) as SQL text for reuse. */
/** The stamps on the card's current round, as the owner's screens show them. */
const progress = (p: { round: number; count: number }) => ({ stamps: p.count, round: p.round });

const COUNTED = `s.kind = 'add'
  and not exists (select 1 from tc.stamp v where v.voids_stamp_id = s.id)
  and (not s.needs_approval or exists (select 1 from tc.stamp_decision d where d.stamp_id = s.id and d.decision = 'approved'))`;

/**
 * The owner and branch-manager app (OwnToday, OwnApprovals, OwnToCheck,
 * OwnCustomers, OwnTeam, OwnRules, OwnCard, OwnDetails, OwnBranches,
 * OwnReports, OwnLog). Owners see the whole business, or one branch when they
 * pick it; managers are always held to their own branch (OwnRoles), and any
 * request about another branch is refused.
 */
@Controller('owner')
@UseGuards(AuthGuard)
@Roles('owner', 'manager')
export class OwnerController {
  constructor(
    @Inject(SQL) private readonly sql: Sql,
    private readonly safety: SafetyService,
    private readonly money: MoneyService,
    private readonly settings: SettingsService,
    private readonly sms: SmsSender,
  ) {}

  // ---------------------------------------------------------------- scope
  /** The branch this request is about: null = whole business (owners only). */
  private async branchScope(a: Actor, requested?: unknown): Promise<string | null> {
    const want = typeof requested === 'string' && requested ? requested : null;
    if (a.type === 'manager') {
      if (want && want !== a.branchId) throw forbidden();
      return a.branchId!;
    }
    if (!want) return null;
    if (!UUID.test(want)) throw notFound();
    const [b] = await this.sql`select 1 from tc.branch where id = ${want} and business_id = ${a.businessId!}`;
    if (!b) throw forbidden();
    return want;
  }

  private ownerOnly(a: Actor) {
    if (a.type !== 'owner') throw forbidden();
  }

  /** Stamps the caller may act on: in their business and, for managers, at their branch. */
  private async stampsInScope(a: Actor, ids: unknown): Promise<string[]> {
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((x) => typeof x === 'string' && UUID.test(x))) throw badRequest('bad_ids');
    const rows = await this.sql<{ id: string; business_id: string; branch_id: string | null }[]>`
      select s.id, c.business_id, s.branch_id from tc.stamp s join tc.card c on c.id = s.card_id where s.id in ${this.sql(ids as string[])}`;
    if (rows.length !== ids.length) throw notFound();
    for (const r of rows) {
      if (r.business_id !== a.businessId) throw forbidden();
      if (a.type === 'manager' && r.branch_id !== a.branchId) throw forbidden();
    }
    return rows.map((r) => r.id);
  }

  private audit(tx: Tx, a: Actor, req: Request, type: string, text: string, detail: Record<string, unknown> = {}) {
    return writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type, text, detail: { ...detail, branchId: detail.branchId ?? a.branchId ?? null } });
  }

  // ---------------------------------------------------------------- Today
  @Get('today')
  async today(@CurrentActor() a: Actor, @Query('branchId') branchId?: string) {
    const branch = await this.branchScope(a, branchId);
    const [n] = await this.sql<{ pending: number; to_check: number; stamps_today: number; rewards_today: number; stamps_week_ago: number; new_today: number; working: number }[]>`
      select
        (select count(*)::int from tc.stamp s join tc.card c on c.id = s.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
            and s.needs_approval and not exists (select 1 from tc.stamp_decision d where d.stamp_id = s.id)) as pending,
        (select count(*)::int from tc.stamp s join tc.card c on c.id = s.card_id join tc.rule_set r on r.id = c.rule_set_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
            and s.method = 'typed' and r.hand_typed = 'review' and s.kind = 'add'
            and not exists (select 1 from tc.stamp_check k where k.stamp_id = s.id)) as to_check,
        (select count(*)::int from tc.stamp s join tc.card c on c.id = s.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch}) and s.method in ('scan', 'typed') and ${this.sql.unsafe(COUNTED)}
            and (s.at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date) as stamps_today,
        (select count(*)::int from tc.redemption d join tc.reward w on w.id = d.reward_id join tc.card c on c.id = w.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or d.branch_id = ${branch})
            and not exists (select 1 from tc.redemption_void x where x.redemption_id = d.id)
            and (d.at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date) as rewards_today,
        -- OwnToday figures: the same weekday last week, new customers today, cashiers who stamped today.
        (select count(*)::int from tc.stamp s join tc.card c on c.id = s.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch}) and s.method in ('scan', 'typed') and ${this.sql.unsafe(COUNTED)}
            and (s.at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date - 7) as stamps_week_ago,
        (select count(*)::int from tc.card c where c.business_id = ${a.businessId!}
            and (${branch}::uuid is null or exists (select 1 from tc.stamp s where s.card_id = c.id and s.branch_id = ${branch}))
            and (c.created_at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date) as new_today,
        (select count(distinct s.person_id)::int from tc.stamp s join tc.person p on p.id = s.person_id
          where p.business_id = ${a.businessId!} and p.role = 'staff' and (${branch}::uuid is null or s.branch_id = ${branch})
            and (s.at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date) as working`;
    const team = await this.teamRows(a.businessId!, branch);
    // OwnToday "Did your stand arrive?": owners only, for orders on the way with no answer yet.
    const standsWaiting = a.type !== 'owner' ? [] : await this.sql<{ id: string; code: string }[]>`
      select id, code from tc.stand_order where business_id = ${a.businessId!} and status = 'open'
        and stage in ('way', 'delivered') and received is null order by created_at`;
    return {
      attention: {
        standsWaiting: standsWaiting.map((o) => ({ id: o.id, code: o.code })),
        // OwnUnusual: open unusual-activity flags this person has not dismissed.
        unusual: await openAlerts(this.sql, a),
        closing: a.type === 'owner' ? await this.closingNotice(a.businessId!) : null,
        // The trial ended unpaid: the grace days (with their last day), or paused until a payment is approved.
        trialOver: a.type === 'owner' ? await this.trialNotice(a.businessId!) : null,
        pendingApprovals: n.pending,
        toCheck: n.to_check,
        locked: team.filter((p) => p.locked).map((p) => ({ id: p.id, name: p.name })),
        pinsExpiringSoon: team.filter((p) => p.pinDaysLeft !== null && p.pinDaysLeft <= 14).map((p) => ({ id: p.id, name: p.name, daysLeft: p.pinDaysLeft })),
      },
      // OwnFresh: the new-shop setup card, until the four steps are done.
      setup: a.type === 'owner' ? await this.setup(a.businessId!) : null,
      // Every branch must be pinned so customers find it on the map, and named for its place (sign-up names the
      // first branch after the business): the owner app asks until done (DECISIONS 2026-12-10).
      needsLocation: a.type === 'owner'
        ? await this.sql`select br.id, br.name, br.address, br.lat, br.lng,
              lower(trim(br.name)) <> lower(trim(b.name)) as named
            from tc.branch br join tc.business b on b.id = br.business_id
            where br.business_id = ${a.businessId!} and br.status = 'active'
              and (br.lat is null or lower(trim(br.name)) = lower(trim(b.name)))
            order by br.created_at`
        : [],
      today: { stamps: n.stamps_today, rewards: n.rewards_today, stampsWeekAgo: n.stamps_week_ago, newCustomers: n.new_today, working: { on: n.working, of: team.filter((p) => p.role === 'staff').length } },
      // AdminKillSwitch: owners see why stamping stopped.
      killSwitch: await this.safety.killSwitch(),
    };
  }

  /** OwnFresh: the four first steps of a new shop; null once all are done. */
  private async setup(businessId: string) {
    const [s] = await this.sql<{ card: boolean; details: boolean; staff: boolean; poster: boolean }[]>`
      select exists (select 1 from tc.audit_log where business_id = ${businessId} and type = 'rules.changed') as card,
        exists (select 1 from tc.audit_log where business_id = ${businessId} and type = 'shop.details') as details,
        exists (select 1 from tc.person where business_id = ${businessId} and role = 'staff') as staff,
        exists (select 1 from tc.audit_log where business_id = ${businessId} and type = 'shop.poster') as poster`;
    return s.card && s.details && s.staff && s.poster ? null : s;
  }

  private async trialNotice(businessId: string) {
    const [b] = await this.sql<{ status: string; paused_unpaid: boolean; grace_ends: string | null }[]>`
      select status, paused_unpaid, to_char((trial_ends_at at time zone 'Africa/Addis_Ababa') + make_interval(days => coalesce((select (value #>> '{}')::int from tc.setting where key = 'billing.grace_days'), 7)), 'YYYY-MM-DD') as grace_ends
      from tc.business where id = ${businessId} and (paused_unpaid or (status = 'trial' and trial_ends_at <= now()))`;
    if (!b) {
      // A paid month ran out: the same warning, counted from the day the money fell due.
      const [live] = await this.sql<{ status: string }[]>`select status from tc.business where id = ${businessId} and status = 'active'`;
      if (!live) return null;
      const fy = moneyDate().financeYear;
      const t = await this.money.feeFor(this.sql, businessId, fy);
      if (billingOf(live.status, t, await this.money.paid(this.sql, businessId, fy), todayEat()) !== 'overdue') return null;
      const [g] = await this.sql<{ value: unknown }[]>`select value from tc.setting where key = 'billing.grace_days'`;
      return { state: 'grace', graceEndsOn: addDays(t!.dueOn!, Number(g?.value ?? 7)) };
    }
    return b.paused_unpaid ? { state: 'paused', graceEndsOn: null } : { state: 'grace', graceEndsOn: b.grace_ends };
  }

  /** OwnTodayClosing: a closing request waiting, or approved with its date. */
  private async closingNotice(businessId: string) {
    const [b] = await this.sql<{ status: string; closing_date: string | null }[]>`
      select status, to_char(closing_date, 'YYYY-MM-DD') as closing_date from tc.business where id = ${businessId}`;
    if (b.status === 'closing') return { state: 'approved', closesOn: b.closing_date };
    const [r] = await this.sql`select 1 from tc.request where type = 'closing' and business_id = ${businessId} and stage <> 'done'`;
    return r ? { state: 'pending', closesOn: null } : null;
  }

  /** QR and posters "Download / print": counts as the setup step "Put up your poster". */
  @Post('setup/poster')
  async posterPrinted(@CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') return { ok: true };
    await this.audit(this.sql, a, req, 'shop.poster', 'Printed the join poster', {});
    return { ok: true };
  }

  // ---------------------------------------------------------------- OwnPlan* (owners only; money)
  /** The plan page: plan, fee, paid, balance, due date, covers-until, trial days and receipts, from the same ledger as Admin. */
  @Get('plan')
  async plan(@CurrentActor() a: Actor) {
    this.ownerOnly(a);
    const fy = moneyDate().financeYear;
    const [b] = await this.sql<{ status: string; trial_ends_at: Date | null; paused_unpaid: boolean; shop_code: string }[]>`select status, trial_ends_at, paused_unpaid, shop_code from tc.business where id = ${a.businessId!}`;
    const t = await this.money.feeFor(this.sql, a.businessId!, fy);
    const paid = await this.money.paid(this.sql, a.businessId!, fy);
    const payments = await this.sql`
      select p.receipt_no as "receiptNo", p.amount_birr + coalesce((select sum(x.amount_birr) from tc.payment x where x.fixes = p.id), 0)::int as amount,
        p.method, p.reference, p.at
      from tc.payment p where p.business_id = ${a.businessId!} and p.kind = 'payment' order by p.at desc`;
    const billing = billingOf(b.status, t, paid, todayEat());
    // Where to pay (Admin settings) and the grace days after a missed payment (then the shop pauses).
    const set = await this.sql<{ key: string; value: unknown }[]>`select key, value from tc.setting where key in ('pay.cash', 'billing.grace_days')`;
    const v = (k: string) => set.find((x) => x.key === k)?.value;
    const str = (k: string) => (typeof v(k) === 'string' ? (v(k) as string) : '');
    const grace = Number(v('billing.grace_days') ?? 7);
    const ended = b.status === 'trial' && b.trial_ends_at && b.trial_ends_at.getTime() <= Date.now() && billing !== 'paid';
    const missed = b.status === 'active' && billing === 'overdue' && t?.dueOn;
    const graceEndsOn = ended ? new Date(b.trial_ends_at!.getTime() + grace * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10) : missed ? addDays(t!.dueOn!, grace) : null;
    return {
      financeYear: fy, status: b.status, trialEndsAt: b.trial_ends_at, plan: t?.plan ?? null, branches: t?.branches ?? null,
      fee: t?.fee ?? 0, paid, balance: Math.max(0, (t?.fee ?? 0) - paid), dueOn: t?.dueOn ?? null,
      billing, coversUntil: t && t.fee > 0 && paid >= t.fee ? financeYearEnd(fy) : null, payments,
      payTo: { cash: str('pay.cash') },
      claims: await claimsOf(this.sql, a.businessId!), graceEndsOn, pausedUnpaid: b.paused_unpaid, graceDays: grace, yearEnds: financeYearEnd(fy),
      ...(await this.billExtras(a.businessId!, billing, b.trial_ends_at, t?.dueOn ?? null, b.shop_code)),
    };
  }

  /** Invoice, trial banner and lock screen facts (refreshed prototype, DECISIONS 2026-11-23). */
  private async billExtras(businessId: string, billing: string, trialEndsAt: Date | null, dueOn: string | null, shopCode: string) {
    const kind = await billKind(this.sql, businessId, billing, trialEndsAt);
    const [ext] = kind === 'trial' ? await this.sql`select 1 from tc.audit_log where business_id = ${businessId} and type = 'business.trial_extended' limit 1` : [];
    return {
      kind, invoiceNo: invoiceNo(dueOn, shopCode), extended: !!ext, ask: await openAsk(this.sql, businessId),
      stats: await shopStats(this.sql, businessId, kind === 'renew' ? new Date(Date.now() - 365 * 86_400_000) : null),
    };
  }

  /**
   * OwnTrialLocked / OwnRenewLocked / OwnTrialManager: while the shop is paused because its plan is
   * unpaid, owners and managers see a lock screen with what the shop got. No money for managers.
   */
  @Get('lock')
  async lock(@CurrentActor() a: Actor) {
    const [b] = await this.sql<{ status: string; paused_unpaid: boolean; trial_ends_at: Date | null; ended: string | null }[]>`
      select status, paused_unpaid, trial_ends_at,
        to_char((trial_ends_at - interval '1 second') at time zone 'Africa/Addis_Ababa', 'YYYY-MM-DD') as ended
      from tc.business where id = ${a.businessId!}`;
    if (b.status !== 'paused' || !b.paused_unpaid) return { locked: false };
    const fy = moneyDate().financeYear;
    const t = await this.money.feeFor(this.sql, a.businessId!, fy);
    const billing = billingOf(b.status, t, await this.money.paid(this.sql, a.businessId!, fy), todayEat());
    const kind = await billKind(this.sql, a.businessId!, billing, b.trial_ends_at);
    return {
      locked: true, kind, endedOn: kind === 'trial' ? b.ended : t?.dueOn ?? null,
      stats: await shopStats(this.sql, a.businessId!, kind === 'renew' ? new Date(Date.now() - 365 * 86_400_000) : null),
      ...(a.type === 'owner' ? { ask: await openAsk(this.sql, a.businessId!) } : {}),
    };
  }

  /** "Ask for more time": 7, 14 or 30 more trial days, with an optional reason. Owners only; one open ask. */
  @Post('trial/ask')
  async askForTime(@Body() body: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    this.ownerOnly(a);
    const days = Number(body.days);
    if (![7, 14, 30].includes(days)) throw badRequest('bad_days');
    const why = typeof body.why === 'string' ? body.why.replace(/\s+/g, ' ').trim() : '';
    if (why.length > 200) throw badRequest('bad_reason');
    return this.sql.begin(async (tx) => {
      const [b] = await tx<{ status: string; paused_unpaid: boolean; trial_ends_at: Date | null }[]>`
        select status, paused_unpaid, trial_ends_at from tc.business where id = ${a.businessId!} for update`;
      const fy = moneyDate().financeYear;
      const t = await this.money.feeFor(tx, a.businessId!, fy);
      const billing = billingOf(b.status, t, await this.money.paid(tx, a.businessId!, fy), todayEat());
      const live = b.status === 'trial' || (b.status === 'paused' && b.paused_unpaid);
      if (!live || billing === 'paid' || (await billKind(tx, a.businessId!, billing, b.trial_ends_at)) !== 'trial') throw conflict('no_trial');
      if (await openAsk(tx, a.businessId!)) throw conflict('ask_open');
      await tx`insert into tc.request (type, business_id, payload) values ('trial_ext', ${a.businessId!}, ${tx.json({ days, why: why || null, trialEndsAt: b.trial_ends_at?.toISOString() ?? null })})`;
      await this.audit(tx, a, req, 'trial.asked', `Asked for ${days} more trial days`, { days });
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- Approvals (over the hourly limit)
  @Get('approvals')
  async approvals(@CurrentActor() a: Actor, @Query('branchId') branchId?: string) {
    const branch = await this.branchScope(a, branchId);
    return this.sql`
      select s.id, s.at, p.name as staff, br.name as branch, u.phone,
        -- OwnApprovals "Over the hourly limit: n of N": this cashier's nth stamp in that clock hour, and their limit.
        (select count(*)::int from tc.stamp x where x.person_id = s.person_id and x.kind = 'add' and x.method in ('scan', 'typed') and x.at <= s.at
           and date_trunc('hour', x.at at time zone 'Africa/Addis_Ababa') = date_trunc('hour', s.at at time zone 'Africa/Addis_Ababa')) as "hourCount",
        coalesce(p.hourly_stamp_limit, (select r.hourly_limit_per_staff from tc.rule_set r where r.id = c.rule_set_id)) as "hourLimit"
      from tc.stamp s join tc.card c on c.id = s.card_id join tc.customer u on u.id = c.customer_id
      left join tc.person p on p.id = s.person_id left join tc.branch br on br.id = s.branch_id
      where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
        and s.needs_approval and not exists (select 1 from tc.stamp_decision d where d.stamp_id = s.id)
      order by s.at`.then((rows) => rows.map((r) => ({ ...r, phone: r.phone ? maskPhone(r.phone) : null })));
  }

  @Post('approvals/decide')
  async decide(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (b.decision !== 'approved' && b.decision !== 'rejected') throw badRequest('bad_decision');
    const ids = await this.stampsInScope(a, b.stampIds);
    return this.sql.begin(async (tx) => {
      let done = 0;
      for (const id of ids) {
        const rows = await tx`insert into tc.stamp_decision (stamp_id, decision, person_id) values (${id}, ${b.decision as string}, ${a.id})
                              on conflict (stamp_id) do nothing returning stamp_id`;
        done += rows.length;
        if (rows.length && b.decision === 'approved') {
          const [card] = await tx<{ id: string; customer_id: string; rule_set_id: string }[]>`
            select c.id, c.customer_id, c.rule_set_id from tc.card c join tc.stamp s on s.card_id = c.id where s.id = ${id}`;
          await unlockRewards(tx, card);
        }
      }
      await this.audit(tx, a, req, `stamp.${b.decision}`, `${done} stamp(s) ${b.decision}`, { stampIds: ids });
      return { decided: done };
    });
  }

  // ---------------------------------------------------------------- To check (typed by hand)
  @Get('to-check')
  async toCheck(@CurrentActor() a: Actor, @Query('branchId') branchId?: string) {
    const branch = await this.branchScope(a, branchId);
    return this.sql`
      select s.id, s.at, p.name as staff, br.name as branch
      from tc.stamp s join tc.card c on c.id = s.card_id join tc.rule_set r on r.id = c.rule_set_id
      left join tc.person p on p.id = s.person_id left join tc.branch br on br.id = s.branch_id
      where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
        and s.method = 'typed' and s.kind = 'add' and r.hand_typed = 'review'
        and not exists (select 1 from tc.stamp_check k where k.stamp_id = s.id)
      order by s.at desc limit 200`;
  }

  @Post('to-check/mark')
  async markChecked(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    const ids = await this.stampsInScope(a, b.stampIds);
    return this.sql.begin(async (tx) => {
      for (const id of ids) await tx`insert into tc.stamp_check (stamp_id, person_id) values (${id}, ${a.id}) on conflict (stamp_id) do nothing`;
      await this.audit(tx, a, req, 'stamp.checked', `${ids.length} hand-typed stamp(s) checked`, { stampIds: ids });
      return { checked: ids.length };
    });
  }

  /**
   * OwnToCheck "Take back": a hand-typed stamp that should not have been given is removed (a void row,
   * never an edit), leaves the list, and the customer is told as for a removed stamp. No PIN, as on the board.
   */
  @Post('to-check/take-back')
  async takeBack(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    const ids = await this.stampsInScope(a, b.stampIds);
    return this.sql.begin(async (tx) => {
      let taken = 0;
      for (const id of ids) {
        const [s] = await tx<{ card_id: string; customer_id: string }[]>`
          select s.card_id, c.customer_id from tc.stamp s join tc.card c on c.id = s.card_id
          where s.id = ${id} and s.kind = 'add' and s.method = 'typed' and not exists (select 1 from tc.stamp v where v.voids_stamp_id = s.id)`;
        await tx`insert into tc.stamp_check (stamp_id, person_id) values (${id}, ${a.id}) on conflict (stamp_id) do nothing`;
        if (!s) continue;
        await lockCard(tx, s.card_id);
        await tx`insert into tc.stamp (card_id, person_id, kind, method, voids_stamp_id, reason) values (${s.card_id}, ${a.id}, 'void', 'fix', ${id}, 'typed_mistake')`;
        await notify(tx, s.customer_id, s.card_id, 'fix_remove', { reason: 'typed_mistake', count: 1 });
        taken++;
      }
      await this.audit(tx, a, req, 'stamp.taken_back', `${taken} hand-typed stamp(s) taken back`, { stampIds: ids });
      return { taken };
    });
  }

  /** OwnPoster "How customers joined": cards added by scanning the QR, by typing the shop code, and in total. */
  @Get('joins')
  async joins(@CurrentActor() a: Actor) {
    const [n] = await this.sql<{ qr: number; code: number; total: number }[]>`
      select count(*) filter (where joined_via = 'qr')::int as qr, count(*) filter (where joined_via = 'code')::int as code, count(*)::int as total
      from tc.card where business_id = ${a.businessId!}`;
    return n;
  }

  // ---------------------------------------------------------------- Customers
  /** OwnCustomers chips: how many customers each filter has (search not applied, as on the board). */
  @Get('customers/counts')
  async customerCounts(@CurrentActor() a: Actor, @Query('branchId') branchId?: string) {
    const rows = await this.customerRows(a, '', branchId);
    return {
      all: rows.length,
      near: rows.filter((r) => custFilter(r, 'near')).length,
      reward: rows.filter((r) => custFilter(r, 'reward')).length,
      quiet: rows.filter((r) => custFilter(r, 'quiet')).length,
      new: rows.filter((r) => custFilter(r, 'new')).length,
    };
  }

  @Get('customers')
  async customers(@CurrentActor() a: Actor, @Query('q') q?: string, @Query('branchId') branchId?: string, @Query('filter') filter?: string) {
    const rows = await this.customerRows(a, q ?? '', branchId);
    return ['near', 'reward', 'quiet', 'new'].includes(filter ?? '') ? rows.filter((r) => custFilter(r, filter!)) : rows;
  }

  /** Each customer once, newest visit first, with the card's progress and whether a reward waits or ran out. */
  private async customerRows(a: Actor, q: string, branchId?: string) {
    const branch = await this.branchScope(a, branchId);
    const digits = (q ?? '').replace(/\D/g, '');
    const rows = await this.sql<{ card_id: string; phone: string | null; status: string; joined: Date; last_visit: Date | null; total: number; share: boolean }[]>`
      select c.id as card_id, u.phone, c.status, c.created_at as joined, coalesce((u.privacy_prefs ->> 'share')::boolean, true) as share, (select r.stamps_needed from tc.rule_set r where r.id = c.rule_set_id) as total,
        (select max(s.at) from tc.stamp s where s.card_id = c.id and s.kind = 'add') as last_visit
      from tc.card c join tc.customer u on u.id = c.customer_id
      where c.business_id = ${a.businessId!}
        and (${branch}::uuid is null or exists (select 1 from tc.stamp s where s.card_id = c.id and s.branch_id = ${branch}))
        and (${digits} = '' or u.phone like ${'%' + digits + '%'})
      order by last_visit desc nulls last limit 200`;
    const out: CustRow[] = [];
    for (const r of rows) {
      // A reward waiting beats one that ran out; only the newest reward counts as "ran out".
      const rewards = await this.sql<{ id: string }[]>`select id from tc.reward where card_id = ${r.card_id} order by issued_at desc`;
      let reward: CustRow['reward'] = null;
      for (const [i, w] of rewards.entries()) {
        const st = (await rewardState(this.sql, w.id)).status;
        if (st === 'ready') { reward = 'waiting'; break; }
        if (i === 0 && st === 'expired') reward = 'expired';
      }
      out.push({ cardId: r.card_id, phone: r.phone ? maskPhone(r.phone) : null, status: r.status, joined: r.joined, lastVisit: r.share ? r.last_visit : null, share: r.share,
        ...progress(await cardProgress(this.sql, r.card_id, r.total)), total: r.total, reward });
    }
    return out;
  }

  @Get('customers/:cardId')
  async customer(@Param('cardId') cardId: string, @CurrentActor() a: Actor) {
    if (!UUID.test(cardId)) throw notFound();
    const [c] = await this.sql<{ id: string; business_id: string; status: string; phone: string | null; total: number; created_at: Date; share: boolean; joined_via: string | null }[]>`
      select c.id, c.business_id, c.status, u.phone, r.stamps_needed as total, c.created_at, c.joined_via, coalesce((u.privacy_prefs ->> 'share')::boolean, true) as share
      from tc.card c join tc.customer u on u.id = c.customer_id join tc.rule_set r on r.id = c.rule_set_id where c.id = ${cardId}`;
    if (!c || c.business_id !== a.businessId) throw forbidden();
    if (a.type === 'manager') {
      const [seen] = await this.sql`select 1 from tc.stamp where card_id = ${c.id} and branch_id = ${a.branchId!} limit 1`;
      if (!seen) throw forbidden();
    }
    const history = !c.share ? [] : await this.sql`
      select s.id, s.at, s.kind, s.method, s.needs_approval as pending, p.name as by, br.name as branch, s.reason
      from tc.stamp s left join tc.person p on p.id = s.person_id left join tc.branch br on br.id = s.branch_id
      where s.card_id = ${c.id} order by s.at desc limit 100`;
    // OwnCustomer: the reward waiting (or the newest one that ran out) and the rewards given, for the card block and timeline.
    const ladder = (await this.sql<{ ladder: Array<{ tier: number; reward: string }> }[]>`select r.ladder from tc.card c join tc.rule_set r on r.id = c.rule_set_id where c.id = ${c.id}`)[0]?.ladder ?? [];
    const nameOf = (tier: number) => ladder.find((t) => t.tier === tier)?.reward ?? '';
    const ws = await this.sql<{ id: string; tier: number }[]>`select id, tier from tc.reward where card_id = ${c.id} order by issued_at desc`;
    let reward: { state: 'waiting' | 'expired'; name: string; days: number } | null = null;
    for (const [i, w] of ws.entries()) {
      const st = await rewardState(this.sql, w.id);
      const days = Math.max(0, Math.ceil(Math.abs(st.expiresAt.getTime() - Date.now()) / 86_400_000));
      if (st.status === 'ready') { reward = { state: 'waiting', name: nameOf(w.tier), days }; break; }
      if (i === 0 && st.status === 'expired') reward = { state: 'expired', name: nameOf(w.tier), days };
    }
    const given = await this.sql<{ id: string; at: Date; tier: number; by: string | null; branch: string | null; voided: boolean }[]>`
      select d.id, d.at, w.tier, p.name as by, br.name as branch, exists (select 1 from tc.redemption_void v where v.redemption_id = d.id) as voided
      from tc.redemption d join tc.reward w on w.id = d.reward_id left join tc.person p on p.id = d.person_id left join tc.branch br on br.id = d.branch_id
      where w.card_id = ${c.id} order by d.at desc limit 50`;
    const rewards = given.map((g) => ({ id: g.id, at: g.at, reward: nameOf(g.tier), by: g.by, branch: g.branch, undone: g.voided }));
    const lastReward = rewards.find((r) => !r.undone)?.at ?? null;
    return { cardId: c.id, status: c.status, phone: c.phone ? maskPhone(c.phone) : null, joined: c.created_at, ...progress(await cardProgress(this.sql, c.id, c.total)), total: c.total, history, visitsHidden: !c.share, reward, rewards, lastReward, joinedVia: c.joined_via };
  }

  // ---------------------------------------------------------------- Team
  /** The team; `withOff` also lists people whose access was turned off (OwnTeam shows them as "Turned off"). */
  private async teamRows(businessId: string, branch: string | null, withOff = false) {
    const rows = await this.sql<{ id: string; name: string; phone: string; role: string; status: string; hourly_stamp_limit: number | null; locked_until: Date | null; pin_set_at: Date | null; pin_days: number | null; branches: string[]; branch_names: string[]; last_seen: Date | null; stamps_today: number }[]>`
      select p.id, p.name, p.phone, p.role, p.status, p.hourly_stamp_limit, p.locked_until, p.pin_set_at,
        (select pin_days from tc.rule_set where business_id = p.business_id order by version desc limit 1) as pin_days,
        coalesce(array(select pb.branch_id::text from tc.person_branch pb where pb.person_id = p.id), '{}') as branches,
        coalesce(array(select br.name from tc.person_branch pb join tc.branch br on br.id = pb.branch_id where pb.person_id = p.id order by br.created_at), '{}') as branch_names,
        (select max(coalesce(x.last_used_at, x.created_at)) from tc.session x where x.actor_id = p.id) as last_seen,
        (select count(*)::int from tc.stamp st where st.person_id = p.id and st.kind = 'add' and st.method in ('scan', 'typed')
           and (st.at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date) as stamps_today
      from tc.person p
      where p.business_id = ${businessId} and p.role in ('staff', 'manager') and (p.status = 'active' or (${withOff} and p.status = 'disabled'))
        and (${branch}::uuid is null or exists (select 1 from tc.person_branch pb where pb.person_id = p.id and pb.branch_id = ${branch}))
      order by p.role, p.name`;
    return rows.map((p) => {
      const locked = !!p.locked_until && p.locked_until.getTime() > Date.now();
      // OwnTeam status: turned off, locked after wrong PINs, never signed in, or active.
      const state = p.status === 'disabled' ? 'off' : locked ? 'locked' : !p.last_seen ? 'invited' : 'active';
      return {
      id: p.id, name: p.name, phone: maskPhone(p.phone), role: p.role, hourlyLimit: p.hourly_stamp_limit, branches: p.branches,
      branchNames: p.branch_names, state, lastSeen: p.last_seen, stampsToday: p.stamps_today,
      locked,
      pinDaysLeft: p.pin_days && p.pin_set_at ? Math.ceil((p.pin_set_at.getTime() + p.pin_days * 86_400_000 - Date.now()) / 86_400_000) : null,
      pinSetAt: p.pin_set_at,
      };
    });
  }

  @Get('team')
  async team(@CurrentActor() a: Actor, @Query('branchId') branchId?: string) {
    return this.teamRows(a.businessId!, await this.branchScope(a, branchId), true);
  }

  /** OwnStaffDetail: stamps today and this week, how many were typed by hand, and the latest activity. */
  @Get('team/:id/activity')
  async personActivity(@Param('id') id: string, @CurrentActor() a: Actor) {
    await this.member(a, id);
    const [n] = await this.sql<{ today: number; week: number; week_typed: number }[]>`
      select
        count(*) filter (where (s.at at time zone 'Africa/Addis_Ababa')::date = (now() at time zone 'Africa/Addis_Ababa')::date)::int as today,
        count(*)::int as week,
        count(*) filter (where s.method = 'typed')::int as week_typed
      from tc.stamp s where s.person_id = ${id} and s.kind = 'add' and s.method in ('scan', 'typed') and s.at > now() - interval '7 days'`;
    const recent = await this.sql<{ at: Date; method: string; kind: string; branch: string | null; phone: string | null }[]>`
      select s.at, s.method, s.kind, br.name as branch, u.phone
      from tc.stamp s join tc.card c on c.id = s.card_id join tc.customer u on u.id = c.customer_id left join tc.branch br on br.id = s.branch_id
      where s.person_id = ${id} and s.method in ('scan', 'typed') order by s.at desc limit 5`;
    const rewards = await this.sql<{ at: Date; branch: string | null; phone: string | null }[]>`
      select d.at, br.name as branch, u.phone from tc.redemption d join tc.reward w on w.id = d.reward_id join tc.card c on c.id = w.card_id
      join tc.customer u on u.id = c.customer_id left join tc.branch br on br.id = d.branch_id
      where d.person_id = ${id} order by d.at desc limit 5`;
    const items = [
      ...recent.map((r) => ({ at: r.at, kind: r.method === 'typed' ? 'hand' : 'stamp', branch: r.branch, phone: r.phone ? maskPhone(r.phone) : null })),
      ...rewards.map((r) => ({ at: r.at, kind: 'reward', branch: r.branch, phone: r.phone ? maskPhone(r.phone) : null })),
    ].sort((x, y) => y.at.getTime() - x.at.getTime()).slice(0, 5);
    return { today: n.today, week: n.week, handPct: n.week ? Math.round((n.week_typed / n.week) * 100) : 0, recent: items };
  }

  /** A temporary 6-digit PIN the person must change at first sign-in; shown once, stored hashed. */
  private tempPin(phone: string): string {
    for (;;) {
      const p = String(randomInt(0, 1_000_000)).padStart(6, '0');
      if (!isWeakPin(p, phone)) return p;
    }
  }

  /**
   * OwnStaffNew "Works at": one or more branches of this business. A manager may only pick their own branch.
   * Accepts `branchIds` (the board's chips) or the older single `branchId`.
   */
  private async pickBranches(a: Actor, b: Record<string, unknown>): Promise<string[]> {
    const raw = Array.isArray(b.branchIds) ? b.branchIds : b.branchId ? [b.branchId] : a.type === 'manager' ? [a.branchId] : [];
    const ids = [...new Set(raw.filter((x): x is string => typeof x === 'string' && UUID.test(x)))];
    if (!ids.length || ids.length !== raw.length) throw badRequest('need_branch');
    if (a.type === 'manager' && ids.some((x) => x !== a.branchId)) throw forbidden();
    const ok = await this.sql`select id from tc.branch where business_id = ${a.businessId!} and id in ${this.sql(ids)}`;
    if (ok.length !== ids.length) throw badRequest('bad_branch');
    return ids;
  }

  /** OwnStaffNew "Stamps per hour for this person": null = the team limit; cashiers only. */
  private ownLimit(b: Record<string, unknown>, role: string): number | null {
    if (role !== 'staff' || b.limit === null || b.limit === undefined) return null;
    const n = Number(b.limit);
    if (!Number.isInteger(n) || n < 1 || n > 1000) throw badRequest('bad_limit');
    return n;
  }

  @Post('team')
  async addPerson(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    const role = b.role === 'manager' ? 'manager' : b.role === 'staff' ? 'staff' : null;
    if (!role) throw badRequest('bad_role');
    if (role === 'manager') this.ownerOnly(a);
    const branches = await this.pickBranches(a, b);
    const branch = branches[0];
    const limit = this.ownLimit(b, role);
    const name = String(b.name ?? '').trim();
    const phone = normalizePhone(b.phone);
    if (name.length < 2) throw badRequest('need_name');
    if (!phone) throw badRequest('bad_phone');
    const temp = this.tempPin(phone);
    const pinHash = await hashSecret(temp);
    return this.sql.begin(async (tx) => {
      const [p] = await tx<{ id: string }[]>`
        insert into tc.person (business_id, phone, name, role, pin_hash, pin_set_at, pin_must_change, hourly_stamp_limit)
        values (${a.businessId!}, ${phone}, ${name}, ${role}, ${pinHash}, now(), true, ${limit})
        on conflict (business_id, phone) do update set name = excluded.name, role = excluded.role, pin_hash = excluded.pin_hash,
          pin_set_at = now(), pin_must_change = true, hourly_stamp_limit = excluded.hourly_stamp_limit, status = 'active',
          failed_attempts = 0, locked_until = null
          where tc.person.status = 'deleted'
        returning id`;
      if (!p) throw conflict('phone_in_use');
      await tx`delete from tc.person_branch where person_id = ${p.id}`;
      for (const br of branches) await tx`insert into tc.person_branch (person_id, branch_id) values (${p.id}, ${br})`;
      await this.audit(tx, a, req, 'team.added', `Added ${role} ${name}`, { personId: p.id, branchId: branch, branchIds: branches, limit });
      return { id: p.id, tempPin: temp };
    });
  }

  /** A team member the caller may manage: same business; managers only staff of their branch. */
  private async member(a: Actor, id: string) {
    if (!UUID.test(id)) throw notFound();
    const [p] = await this.sql<{ id: string; phone: string; role: string; business_id: string }[]>`
      select id, phone, role, business_id from tc.person where id = ${id} and role in ('staff', 'manager') and status <> 'deleted'`;
    if (!p || p.business_id !== a.businessId) throw forbidden();
    if (a.type === 'manager') {
      if (p.role !== 'staff') throw forbidden();
      const [inBranch] = await this.sql`select 1 from tc.person_branch where person_id = ${id} and branch_id = ${a.branchId!}`;
      if (!inBranch) throw forbidden();
    }
    return p;
  }

  @Post('team/:id/reset-pin')
  async resetPin(@Param('id') id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    const p = await this.member(a, id);
    const temp = this.tempPin(p.phone);
    const pinHash = await hashSecret(temp);
    await this.sql.begin(async (tx) => {
      await tx`update tc.person set pin_hash = ${pinHash}, pin_set_at = now(), pin_must_change = true, failed_attempts = 0, locked_until = null where id = ${id}`;
      await tx`update tc.session set revoked_at = now() where actor_id = ${id} and revoked_at is null`;
      await this.audit(tx, a, req, 'team.pin_reset', 'Gave a new temporary PIN', { personId: id });
    });
    return { tempPin: temp };
  }

  /**
   * OwnStaffNew (edit) "Change role, branch or limit". Owners only make managers; a manager changes only
   * cashiers of their branch and keeps them there. Open sessions end so the new role and branches apply
   * at the next sign-in; the PIN keeps working.
   */
  @Post('team/:id/edit')
  async editPerson(@Param('id') id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    const p = await this.member(a, id);
    const role = b.role === 'manager' ? 'manager' : b.role === 'staff' ? 'staff' : null;
    if (!role) throw badRequest('bad_role');
    if (role === 'manager') this.ownerOnly(a);
    const branches = await this.pickBranches(a, b);
    const limit = this.ownLimit(b, role);
    await this.sql.begin(async (tx) => {
      await tx`update tc.person set role = ${role}, hourly_stamp_limit = ${limit} where id = ${id}`;
      await tx`delete from tc.person_branch where person_id = ${id} and branch_id not in ${tx(branches)}`;
      for (const br of branches) await tx`insert into tc.person_branch (person_id, branch_id) values (${id}, ${br}) on conflict do nothing`;
      if (role !== p.role) await tx`update tc.session set revoked_at = now() where actor_id = ${id} and revoked_at is null`;
      await this.audit(tx, a, req, 'team.changed', 'Changed role, branch or limit', { personId: id, role, was: p.role, branchIds: branches, limit });
    });
    return { ok: true };
  }

  /**
   * OwnStaffPin "Text the PIN and link": the screen sends back the temporary PIN it shows (stored only
   * hashed), and it is texted with the staff sign-in address, only while the person still has to change it.
   */
  @Post('team/:id/text-pin')
  async textPin(@Param('id') id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    const [p] = await this.sql<{ phone: string; name: string; role: string; pin_hash: string | null; pin_must_change: boolean }[]>`
      select phone, name, role, pin_hash, pin_must_change from tc.person where id = ${id}`;
    if (!p.pin_must_change) throw conflict('pin_changed');
    if (typeof b.pin !== 'string' || !/^\d{6}$/.test(b.pin) || !(await verifySecret(p.pin_hash, b.pin))) throw badRequest('bad_pin');
    const [biz] = await this.sql<{ name: string }[]>`select name from tc.business where id = ${a.businessId!}`;
    // Cashiers sign in at /staff, managers at /owner.
    const link = p.role === 'manager'
      ? await this.settings.text('links.owner_url', 'https://joindebo.com/owner')
      : await this.settings.text('links.staff_url', 'https://joindebo.com/staff');
    await this.sql.begin(async (tx) => {
      const lang = await smsLanguage(tx, p.phone, 'person');
      await this.sms.send(tx, p.phone, 'staff_pin', smsText(lang, 'staffPin', { a: biz?.name ?? '', b: link, c: b.pin as string }), { language: lang });
      await this.audit(tx, a, req, 'team.pin_texted', 'Texted the temporary PIN and link', { personId: id });
    });
    return { ok: true };
  }

  @Post('team/:id/unlock')
  async unlock(@Param('id') id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    await this.sql.begin(async (tx) => {
      await tx`update tc.person set failed_attempts = 0, locked_until = null where id = ${id}`;
      await this.audit(tx, a, req, 'team.unlocked', 'Unlocked an account', { personId: id });
    });
    return { ok: true };
  }

  @Post('team/:id/limit')
  async limit(@Param('id') id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    const limit = b.limit === null ? null : Number(b.limit);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 1000)) throw badRequest('bad_limit');
    await this.sql.begin(async (tx) => {
      await tx`update tc.person set hourly_stamp_limit = ${limit} where id = ${id}`;
      await this.audit(tx, a, req, 'team.limit', limit === null ? 'Uses the shop limit' : `Hourly limit set to ${limit}`, { personId: id, limit });
    });
    return { ok: true };
  }

/** OwnStaffDetail "Turn access back on": a turned-off person can sign in again with their PIN. */
  @Post('team/:id/enable')
  async enable(@Param('id') id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    await this.sql.begin(async (tx) => {
      await tx`update tc.person set status = 'active' where id = ${id} and status = 'disabled'`;
      await this.audit(tx, a, req, 'team.enabled', 'Turned access back on', { personId: id });
    });
    return { ok: true };
  }

  /** OwnStaffDetail "Sign out of all phones" (a lost phone): every session ends; the PIN still works. */
  @Post('team/:id/signout-all')
  async signOutAll(@Param('id') id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    await this.sql.begin(async (tx) => {
      await tx`update tc.session set revoked_at = now() where actor_id = ${id} and revoked_at is null`;
      await this.audit(tx, a, req, 'team.signed_out', 'Signed out of all phones', { personId: id });
    });
    return { ok: true };
  }

  /**
   * OwnStaffDetail "Delete": only after access is turned off. The person leaves the team for good; their
   * stamps, rewards and log stay (the row is kept, marked deleted).
   */
  @Post('team/:id/delete')
  async deletePerson(@Param('id') id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    await this.sql.begin(async (tx) => {
      const [p] = await tx<{ name: string }[]>`update tc.person set status = 'deleted' where id = ${id} and status = 'disabled' returning name`;
      if (!p) throw conflict('turn_off_first');
      await tx`delete from tc.person_branch where person_id = ${id}`;
      await tx`update tc.session set revoked_at = now() where actor_id = ${id} and revoked_at is null`;
      await this.audit(tx, a, req, 'team.deleted', `Deleted ${p.name} from the team`, { personId: id });
    });
    return { ok: true };
  }

  @Post('team/:id/remove')
  async remove(@Param('id') id: string, @CurrentActor() a: Actor, @Req() req: Request) {
    await this.member(a, id);
    await this.sql.begin(async (tx) => {
      await tx`update tc.person set status = 'disabled' where id = ${id}`;
      await tx`update tc.session set revoked_at = now() where actor_id = ${id} and revoked_at is null`;
      await this.audit(tx, a, req, 'team.removed', 'Removed from the team', { personId: id });
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- Card and rules (owner changes, everyone reads)
  @Get('rules')
  async rules(@CurrentActor() a: Actor) {
    // OwnRules hint: the most stamps one cashier gave in one clock hour over the last 7 days.
    const [pk] = await this.sql<{ peak: number }[]>`
      select coalesce(max(n), 0)::int as peak from (
        select count(*) as n from tc.stamp s join tc.person p on p.id = s.person_id
        where p.business_id = ${a.businessId!} and s.kind = 'add' and s.method in ('scan', 'typed') and s.at > now() - interval '7 days'
        group by s.person_id, date_trunc('hour', s.at)) h`;
    return { ...(await this.rulesRow(a)), peakHour: pk.peak };
  }

  private async rulesRow(a: Actor) {
    const [r] = await this.sql`
      select version, stamps_needed as "stampsNeeded", ladder, visit_window_minutes / 60 as "gapHours", reward_valid_days as "rewardValidDays",
        hourly_limit_per_staff as "hourlyLimit", hand_typed as "handTyped", pin_days as "pinDays", card_valid_days as "cardValidDays",
        welcome_stamps as "welcomeStamps", terms, reward_cost_birr as "rewardCostBirr", created_at as "createdAt"
      from tc.rule_set where business_id = ${a.businessId!} order by version desc limit 1`;
    // A newly approved business has no card yet: start the editors from the defaults saveRules
    // uses, with the prototype's 8 stamps and no reward named (version 0 = never saved).
    return r ?? {
      version: 0, stampsNeeded: 8, ladder: [], gapHours: 4, rewardValidDays: 30, hourlyLimit: null, handTyped: 'review',
      pinDays: 90, cardValidDays: null, welcomeStamps: 0, terms: {}, rewardCostBirr: null, createdAt: null,
    };
  }

  /** Every change is a new rule version; cards already in progress keep the version they started under. */
  @Post('rules')
  async saveRules(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    this.ownerOnly(a);
    const stamps = Number(b.stampsNeeded);
    if (!Number.isInteger(stamps) || stamps < 2 || stamps > 30) throw badRequest('bad_stamps');
    const ladderIn = Array.isArray(b.ladder) ? (b.ladder as Array<{ at: unknown; reward: unknown }>) : [];
    if (ladderIn.length < 1 || ladderIn.length > 2) throw badRequest('bad_ladder');
    const ladder = ladderIn
      .map((t) => ({ at: Number(t.at), reward: String(t.reward ?? '').trim().slice(0, 60) }))
      .sort((x, y) => x.at - y.at)
      .map((t, i) => ({ tier: i + 1, ...t }));
    if (ladder.some((t) => !Number.isInteger(t.at) || t.at < 1 || t.at > stamps || !t.reward) || ladder[ladder.length - 1].at !== stamps) throw badRequest('bad_ladder');
    if (ladder.length === 2 && ladder[0].at === ladder[1].at) throw badRequest('bad_ladder');
    const pick = <T>(v: unknown, allowed: T[], dflt: T): T => (v === undefined ? dflt : allowed.includes(v as T) ? (v as T) : (() => { throw badRequest('bad_rule'); })());
    const gapHours = pick(b.gapHours, [1, 2, 4, 8, 24], 4);
    const valid = pick(b.rewardValidDays, [7, 14, 30, 60, 90], 30);
    const hand = pick(b.handTyped, ['review', 'allow', 'off'], 'review');
    const pinDays = pick(b.pinDays, [0, 60, 90, 180], 90);
    const hourly = b.hourlyLimit === undefined || b.hourlyLimit === null ? null : Number(b.hourlyLimit);
    if (hourly !== null && (!Number.isInteger(hourly) || hourly < 1 || hourly > 1000)) throw badRequest('bad_rule');
    const welcome = b.welcomeStamps === undefined ? 0 : Number(b.welcomeStamps);
    if (!Number.isInteger(welcome) || welcome < 0 || welcome >= stamps) throw badRequest('bad_rule');
    // OwnCardRules: card end date 1 to 24 months (in days), reward cost 0 to 99,999 Birr, up to 3 lines of terms.
    const cardDays = b.cardValidDays === undefined || b.cardValidDays === null ? null : Number(b.cardValidDays);
    if (cardDays !== null && (!Number.isInteger(cardDays) || cardDays < 30 || cardDays > 730)) throw badRequest('bad_rule');
    const cost = b.rewardCostBirr === undefined || b.rewardCostBirr === null ? null : Number(b.rewardCostBirr);
    if (cost !== null && (!Number.isInteger(cost) || cost < 0 || cost > 99_999)) throw badRequest('bad_rule');
    const t = (b.terms ?? {}) as Record<string, unknown>;
    if (typeof t !== 'object' || Array.isArray(t) || Object.keys(t).some((k) => k !== 'lines')) throw badRequest('bad_terms');
    const rawLines = t.lines === undefined ? [] : t.lines;
    if (!Array.isArray(rawLines) || rawLines.length > 3 || !rawLines.every((l) => typeof l === 'string' && l.trim().length <= 90)) throw badRequest('bad_terms');
    const terms = { lines: (rawLines as string[]).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean) };

    return this.sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${'rules:' + a.businessId}, 0))`;
      const [{ v }] = await tx<{ v: number }[]>`select coalesce(max(version), 0)::int + 1 as v from tc.rule_set where business_id = ${a.businessId!}`;
      await tx`insert into tc.rule_set (business_id, version, stamps_needed, ladder, visit_window_minutes, reward_valid_days, hourly_limit_per_staff,
                 hand_typed, pin_days, card_valid_days, welcome_stamps, terms, reward_cost_birr, created_by)
               values (${a.businessId!}, ${v}, ${stamps}, ${tx.json(ladder)}, ${gapHours * 60}, ${valid}, ${hourly}, ${hand}, ${pinDays},
                 ${cardDays}, ${welcome}, ${tx.json(terms)}, ${cost}, ${a.id})`;
      await this.audit(tx, a, req, 'rules.changed', `Card and rules saved as version ${v}`, { version: v, stampsNeeded: stamps, ladder });
      return { version: v };
    });
  }

  // ---------------------------------------------------------------- Shop details and branches
  @Get('shop')
  async shop(@CurrentActor() a: Actor) {
    const [s] = await this.sql`select name, category, city, phone, status, plan, shop_code as "shopCode" from tc.business where id = ${a.businessId!}`;
    return s;
  }

  @Post('shop')
  async saveShop(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    this.ownerOnly(a);
    const name = String(b.name ?? '').trim();
    if (name.length < 2) throw badRequest('need_name');
    const cats = ['food', 'cafe', 'salon', 'barber', 'spa', 'restaurant', 'bakery', 'car_wash', 'other'];
    const category = cats.includes(String(b.category)) ? String(b.category) : null;
    const phone = phoneField(b.phone);
    await this.sql.begin(async (tx) => {
      await tx`update tc.business set name = ${name}, city = ${String(b.city ?? '').trim()}, category = coalesce(${category}, category) where id = ${a.businessId!}`;
      if (phone !== undefined) await tx`update tc.business set phone = ${phone} where id = ${a.businessId!}`;
      await this.audit(tx, a, req, 'shop.details', 'Shop details saved', { name });
    });
    return { ok: true };
  }

  @Get('branches')
  async branches(@CurrentActor() a: Actor) {
    const branch = await this.branchScope(a);
    return this.sql`
      select id, name, address, phone, hours, status, closed_for_now as "closedForNow", lat, lng,
        -- OwnBranches "{address} · {n} people", OwnBranchForm "People at this branch".
        array(select p.name from tc.person_branch pb join tc.person p on p.id = pb.person_id
              where pb.branch_id = tc.branch.id and p.status = 'active' and p.role in ('staff', 'manager') order by p.name) as people
      from tc.branch
      where business_id = ${a.businessId!} and status = 'active' and (${branch}::uuid is null or id = ${branch}) order by created_at`;
  }

  private hours(v: unknown): Record<string, string[][]> {
    if (v === undefined) return {};
    const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const out: Record<string, string[][]> = {};
    if (typeof v !== 'object' || v === null) throw badRequest('bad_hours');
    for (const [d, spans] of Object.entries(v as Record<string, unknown>)) {
      if (!days.includes(d) || !Array.isArray(spans) || spans.length > 3) throw badRequest('bad_hours');
      out[d] = spans.map((s) => {
        if (!Array.isArray(s) || s.length !== 2 || !s.every((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) throw badRequest('bad_hours');
        return [s[0], s[1]];
      });
    }
    return out;
  }

  @Post('branches')
  async addBranch(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    this.ownerOnly(a);
    const name = String(b.name ?? '').trim();
    if (name.length < 2) throw badRequest('need_name');
    const hours = this.hours(b.hours);
    const phone = phoneField(b.phone) ?? null;
    // A new branch is pinned on the map as it is added (DECISIONS 2026-12-10).
    const pin = pinField(b);
    if (!pin) throw badRequest('need_location');
    return this.sql.begin(async (tx) => {
      const [br] = await tx<{ id: string }[]>`insert into tc.branch (business_id, name, address, phone, hours, lat, lng)
        values (${a.businessId!}, ${name}, ${b.address ? String(b.address).slice(0, 200) : null}, ${phone}, ${tx.json(hours)}, ${pin.lat}, ${pin.lng}) returning id`;
      await this.audit(tx, a, req, 'branch.added', `Added branch ${name}`, { branchId: br.id });
      return { id: br.id };
    });
  }

  @Post('branches/:id')
  async saveBranch(@Param('id') id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    this.ownerOnly(a);
    if (!UUID.test(id)) throw notFound();
    const [br] = await this.sql`select id from tc.branch where id = ${id} and business_id = ${a.businessId!}`;
    if (!br) throw forbidden();
    const name = b.name === undefined ? null : String(b.name).trim();
    if (name !== null && name.length < 2) throw badRequest('need_name');
    const hours = b.hours === undefined ? null : this.hours(b.hours);
    const phone = phoneField(b.phone);
    if (b.closedForNow !== undefined && typeof b.closedForNow !== 'boolean') throw badRequest('bad_closed');
    const pin = pinField(b);
    await this.sql.begin(async (tx) => {
      if (phone !== undefined) await tx`update tc.branch set phone = ${phone} where id = ${id}`;
      if (pin) await tx`update tc.branch set lat = ${pin.lat}, lng = ${pin.lng} where id = ${id}`;
      if (typeof b.closedForNow === 'boolean') await tx`update tc.branch set closed_for_now = ${b.closedForNow} where id = ${id}`;
      await tx`update tc.branch set name = coalesce(${name}, name),
                 address = coalesce(${b.address === undefined ? null : String(b.address).slice(0, 200)}, address),
                 hours = coalesce(${hours ? tx.json(hours) : null}, hours) where id = ${id}`;
      await this.audit(tx, a, req, 'branch.saved', 'Branch saved', { branchId: id });
    });
    return { ok: true };
  }

  /** "Where is your shop?": the owner pins a branch on the map (DECISIONS 2026-12-10). */
  @Post('branches/:id/location')
  async locateBranch(@Param('id') id: string, @Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    this.ownerOnly(a);
    if (!UUID.test(id)) throw notFound();
    const [br] = await this.sql`select id from tc.branch where id = ${id} and business_id = ${a.businessId!}`;
    if (!br) throw forbidden();
    const pin = pinField(b);
    if (!pin) throw badRequest('bad_location');
    await this.sql.begin(async (tx) => {
      await tx`update tc.branch set lat = ${pin.lat}, lng = ${pin.lng} where id = ${id}`;
      await this.audit(tx, a, req, 'branch.located', 'Branch pinned on the map', { branchId: id });
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- Reports (from the ledger)
  @Get('reports')
  async reports(@CurrentActor() a: Actor, @Query('days') daysQ?: string, @Query('branchId') branchId?: string, @Query('period') periodQ?: string) {
    const branch = await this.branchScope(a, branchId);
    // OwnReports: Today / 7 days / 30 days. Without a period, the older days= answer (the Today week chart).
    if (periodQ) {
      const period = periodQ === 'today' || periodQ === '30' ? periodQ : '7';
      return REPORTS.get(`${a.businessId}:${branch ?? 'all'}:p${period}`, () => this.boardReport(a, period, branch));
    }
    const days = [7, 14, 30].includes(Number(daysQ)) ? Number(daysQ) : 7;
    // Phase 9: reports may be up to a minute old.
    return REPORTS.get(`${a.businessId}:${branch ?? 'all'}:${days}`, () => this.reportsFresh(a, days, branch));
  }

  private async reportsFresh(a: Actor, days: number, branch: string | null) {
    const [t] = await this.sql<{ stamps: number; customers: number; rewards: number; new_cards: number }[]>`
      select
        (select count(*)::int from tc.stamp s join tc.card c on c.id = s.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
            and s.method in ('scan', 'typed') and ${this.sql.unsafe(COUNTED)} and s.at > now() - make_interval(days => ${days})) as stamps,
        (select count(distinct c.customer_id)::int from tc.stamp s join tc.card c on c.id = s.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
            and s.method in ('scan', 'typed') and ${this.sql.unsafe(COUNTED)} and s.at > now() - make_interval(days => ${days})) as customers,
        (select count(*)::int from tc.redemption d join tc.reward w on w.id = d.reward_id join tc.card c on c.id = w.card_id
          where c.business_id = ${a.businessId!} and (${branch}::uuid is null or d.branch_id = ${branch})
            and not exists (select 1 from tc.redemption_void x where x.redemption_id = d.id) and d.at > now() - make_interval(days => ${days})) as rewards,
        (select count(*)::int from tc.card c where c.business_id = ${a.businessId!} and c.created_at > now() - make_interval(days => ${days})
            and (${branch}::uuid is null or exists (select 1 from tc.stamp s where s.card_id = c.id and s.branch_id = ${branch}))) as new_cards`;
    const byDay = await this.sql<{ day: string; stamps: number }[]>`
      select to_char((s.at at time zone 'Africa/Addis_Ababa')::date, 'YYYY-MM-DD') as day, count(*)::int as stamps
      from tc.stamp s join tc.card c on c.id = s.card_id
      where c.business_id = ${a.businessId!} and (${branch}::uuid is null or s.branch_id = ${branch})
        and s.method in ('scan', 'typed') and ${this.sql.unsafe(COUNTED)} and s.at > now() - make_interval(days => ${days})
      group by 1 order by 1`;
    return { days, branchId: branch, stamps: t.stamps, customers: t.customers, rewards: t.rewards, newCards: t.new_cards, byDay };
  }

  /**
   * OwnReports figures for a period that starts at midnight East Africa Time (today, the last 7 or 30 days).
   * "Came back": of the customers stamped in the period who share their visits, the share who had a stamp
   * here before the period began (DECISIONS 2026-11-24). Hours are counted in two-hour blocks from 08:00
   * (earlier stamps count in the first block, later ones in the last), as on the board.
   */
  private async boardReport(a: Actor, period: 'today' | '7' | '30', branch: string | null) {
    const back = period === 'today' ? 0 : period === '7' ? 6 : 29;
    const days = back + 1;
    const biz = a.businessId!;
    const [{ since }] = await this.sql<{ since: Date }[]>`
      select ((date_trunc('day', now() at time zone 'Africa/Addis_Ababa') - make_interval(days => ${back})) at time zone 'Africa/Addis_Ababa') as since`;
    const base = this.sql`
      select s.id, s.at, s.method, s.branch_id, s.person_id, c.customer_id, c.id as card_id
      from tc.stamp s join tc.card c on c.id = s.card_id
      where c.business_id = ${biz} and (${branch}::uuid is null or s.branch_id = ${branch})
        and s.method in ('scan', 'typed') and ${this.sql.unsafe(COUNTED)} and s.at >= ${since}`;
    const [t] = await this.sql<{ stamps: number; new_cards: number; rewards: number; shared: number; back: number }[]>`
      with b as (${base})
      select
        (select count(*)::int from b) as stamps,
        (select count(*)::int from tc.card c where c.business_id = ${biz} and c.created_at >= ${since}
            and (${branch}::uuid is null or exists (select 1 from tc.stamp s where s.card_id = c.id and s.branch_id = ${branch}))) as new_cards,
        (select count(*)::int from tc.redemption d join tc.reward w on w.id = d.reward_id join tc.card c on c.id = w.card_id
          where c.business_id = ${biz} and (${branch}::uuid is null or d.branch_id = ${branch})
            and not exists (select 1 from tc.redemption_void x where x.redemption_id = d.id) and d.at >= ${since}) as rewards,
        (select count(distinct b.customer_id)::int from b join tc.customer u on u.id = b.customer_id
          where coalesce((u.privacy_prefs ->> 'share')::boolean, true)) as shared,
        (select count(distinct b.customer_id)::int from b join tc.customer u on u.id = b.customer_id
          where coalesce((u.privacy_prefs ->> 'share')::boolean, true)
            and exists (select 1 from tc.stamp s2 join tc.card c2 on c2.id = s2.card_id
              where c2.customer_id = b.customer_id and c2.business_id = ${biz} and s2.kind = 'add' and s2.at < ${since})) as back`;
    const hourRows = await this.sql<{ blk: number; n: number }[]>`
      with b as (${base})
      select least(6, greatest(0, floor((extract(hour from b.at at time zone 'Africa/Addis_Ababa') - 8) / 2)))::int as blk, count(*)::int as n
      from b group by 1`;
    const dayRows = await this.sql<{ d: number; n: number }[]>`
      with b as (${base})
      select ((b.at at time zone 'Africa/Addis_Ababa')::date - (${since}::timestamptz at time zone 'Africa/Addis_Ababa')::date)::int as d, count(*)::int as n
      from b group by 1`;
    const hours = Array.from({ length: 7 }, (_, i) => ({ from: `${String(8 + i * 2).padStart(2, '0')}:00`, n: hourRows.find((r) => r.blk === i)?.n ?? 0 }));
    let bars: Array<{ label: string; n: number }>;
    if (period === 'today') bars = hours.map((h) => ({ label: h.from, n: h.n }));
    else if (period === '7') {
      bars = Array.from({ length: 7 }, (_, i) => ({ label: new Date(since.getTime() + (i * 24 + 12) * 3_600_000).toISOString().slice(0, 10), n: dayRows.find((r) => r.d === i)?.n ?? 0 }));
    } else {
      bars = [1, 2, 3, 4].map((w) => ({ label: String(w), n: 0 }));
      for (const r of dayRows) bars[Math.min(3, Math.floor((r.d * 4) / days))].n += r.n;
    }
    const staff = await this.sql<{ id: string; name: string; stamps: number; typed: number }[]>`
      with b as (${base})
      select p.id, p.name, count(b.id)::int as stamps, count(b.id) filter (where b.method = 'typed')::int as typed
      from tc.person p left join b on b.person_id = p.id
      where p.business_id = ${biz} and p.role = 'staff' and p.status = 'active'
        and (${branch}::uuid is null or exists (select 1 from tc.person_branch pb where pb.person_id = p.id and pb.branch_id = ${branch}))
      group by p.id, p.name order by count(b.id) desc, p.name`;
    const branches = branch ? [] : await this.sql<{ id: string; name: string; stamps: number }[]>`
      with b as (${base})
      select br.id, br.name, count(b.id)::int as stamps from tc.branch br left join b on b.branch_id = br.id
      where br.business_id = ${biz} group by br.id, br.name, br.created_at order by br.created_at`;
    const [rule] = await this.sql<{ cost: number | null }[]>`select reward_cost_birr as cost from tc.rule_set where business_id = ${biz} order by version desc limit 1`;
    const costEach = rule?.cost ?? 0;
    return {
      period, days, branchId: branch, stamps: t.stamps, newCustomers: t.new_cards, rewards: t.rewards,
      cameBackPct: t.shared ? Math.round((t.back / t.shared) * 100) : 0,
      bars, hours,
      staff: staff.map((p) => ({ id: p.id, name: p.name, stamps: p.stamps, handPct: p.stamps ? Math.round((p.typed / p.stamps) * 100) : 0 })),
      branches: branches.map((x) => ({ id: x.id, name: x.name, stamps: x.stamps })),
      costEach, rewardCost: t.rewards * costEach,
    };
  }

  /** OwnReports "Download as spreadsheet": the same figures as CSV, by day and by cashier; no phone numbers. */
  @Get('reports/export')
  async reportsExport(@CurrentActor() a: Actor, @Query('period') periodQ?: string, @Query('branchId') branchId?: string, @Query('lang') langQ?: string) {
    const branch = await this.branchScope(a, branchId);
    const period = periodQ === 'today' || periodQ === '30' ? periodQ : '7';
    const r = await this.boardReport(a, period, branch);
    const lang: Lang = isLang(langQ) ? (langQ as Lang) : 'en';
    const L = (k: string, v: Record<string, string | number> = {}) => tr(lang, k as MessageKey, v);
    const cell = (x: string | number) => (/[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
    const line = (...xs: Array<string | number>) => xs.map(cell).join(',');
    const rows = [
      line(L('owner.kStamps'), r.stamps), line(L('owner.kNew'), r.newCustomers), line(L('owner.kReturn'), `${r.cameBackPct}%`), line(L('owner.kRewards'), r.rewards),
      line(L('owner.rpCostT'), r.rewardCost), '',
      line(L('owner.csvPeriod'), L('owner.kStamps')), ...r.bars.map((b) => line(b.label, b.n)), '',
      line(L('owner.csvCashier'), L('owner.kStamps'), L('owner.csvHand')), ...r.staff.map((p) => line(p.name, p.stamps, p.handPct)),
      ...(r.branches.length ? ['', line(L('owner.rpBranchT'), L('owner.kStamps')), ...r.branches.map((b) => line(b.name, b.stamps))] : []),
    ];
    return { filename: `report-${period}-${new Date().toISOString().slice(0, 10)}.csv`, csv: '\ufeff' + rows.join('\r\n') + '\r\n' };
  }

  // ---------------------------------------------------------------- Activity log
  @Get('log')
  async log(@CurrentActor() a: Actor, @Query('branchId') branchId?: string, @Query('type') type?: string) {
    const branch = await this.branchScope(a, branchId);
    return this.sql`
      select l.at, l.actor_type as "actorType", p.name as actor, l.type, l.text
      from tc.audit_log l left join tc.person p on p.id = l.actor_id
      where l.business_id = ${a.businessId!}
        and (${branch}::uuid is null or l.detail ->> 'branchId' = ${branch}
             or exists (select 1 from tc.person_branch pb where pb.person_id = l.actor_id and pb.branch_id = ${branch}))
        and (${type ?? ''} = '' or l.type like ${(type ?? '') + '%'})
      order by l.id desc limit 200`;
  }
}
