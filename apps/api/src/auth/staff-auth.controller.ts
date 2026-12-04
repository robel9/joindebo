import { Body, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { writeAudit, type Sql } from '@temelash/db';
import { SQL } from '../db/db.module';
import { badRequest, forbidden, unauthorized } from '../common/api-error';
import type { Actor } from './actor';
import { AuthGuard, CurrentActor, Roles, requestMeta } from './auth.guard';
import { PeopleService, type PersonRow } from './people.service';
import { isPinFormat, normalizePhone } from './pin';
import { RateLimitGuard } from './rate-limit.guard';
import { AlertsService } from '../safety/alerts.service';
import { TokensService } from './tokens.service';

interface Choice {
  personId: string;
  branchId: string;
}

/**
 * The shared /staff page (StaffSignIn): one link for cashiers of every
 * business, no business name on the page. Phone + PIN; then a shop picker when
 * the PIN opens more than one shop or branch (StaffPickShop), and a forced PIN
 * change for the owner-issued first PIN or an expired one (StaffSetPin).
 */
@Controller('auth/staff')
@UseGuards(RateLimitGuard)
export class StaffAuthController {
  constructor(
    @Inject(SQL) private readonly sql: Sql,
    private readonly tokens: TokensService,
    private readonly people: PeopleService,
    private readonly alerts: AlertsService,
  ) {}

  @Post('signin')
  @HttpCode(200)
  async signin(@Body() b: Record<string, unknown>, @Req() req: Request) {
    const phone = normalizePhone(b.phone);
    if (!phone) throw badRequest('bad_phone');
    if (!isPinFormat(b.pin)) throw badRequest('bad_pin');
    const matches = await this.people.checkPin(await this.people.find(phone, ['staff']), b.pin, 'auth.staff.max_failed_attempts');

    const choices = await placesOf(this.sql, matches.map((m) => m.id));
    if (!choices.length) throw unauthorized('no_branch');
    if (choices.length === 1) return this.continue(matches, choices[0], req);

    return {
      next: 'pick_shop',
      ticket: await this.tokens.ticket('staff_pick', { choices: choices.map((c) => c.choice) }),
      shops: choices.map((c) => ({ choice: c.choice, businessName: c.businessName, branchName: c.branchName, color: c.color, logoUrl: c.logoUrl })),
    };
  }

  @Post('pick')
  @HttpCode(200)
  async pick(@Body() b: Record<string, unknown>, @Req() req: Request) {
    const t = await this.tokens.readTicket<{ choices: string[] }>(b.ticket, 'staff_pick');
    if (typeof b.choice !== 'string' || !t.choices.includes(b.choice)) throw badRequest('bad_choice');
    await this.sql.begin((tx) => this.tokens.spendTicket(tx, b.ticket, 'staff_pick'));
    const [personId, branchId] = b.choice.split(':');
    const places = t.choices;
    const people = await this.sql<PersonRow[]>`
      select p.id, p.business_id, p.phone, p.role, p.pin_hash, p.pin_set_at, p.pin_must_change, p.locked_until
      from tc.person p where p.id = ${personId} and p.status = 'active'`;
    if (!people.length) throw unauthorized('bad_ticket');
    return this.continue(people, { personId, branchId }, req, places);
  }

  @Post('set-pin')
  @HttpCode(200)
  async setPin(@Body() b: Record<string, unknown>, @Req() req: Request) {
    return this.sql.begin(async (tx) => {
      const t = await this.tokens.spendTicket<Choice & { places?: string[] | null }>(tx, b.ticket, 'staff_set_pin');
      await this.people.setOwnPin(tx, t.personId, b.pin);
      const [p] = await tx<{ business_id: string }[]>`select business_id from tc.person where id = ${t.personId}`;
      await writeAudit(tx, { actorType: 'staff', actorId: t.personId, role: 'staff', businessId: p.business_id, type: 'auth.signin', text: 'Signed in', ip: req.ip });
      return this.tokens.issue(tx, { type: 'staff', id: t.personId, businessId: p.business_id, branchId: t.branchId }, requestMeta(req), undefined, t.places ?? null);
    });
  }

  private async continue(people: PersonRow[], c: Choice, req: Request, places: string[] | null = null) {
    const p = people.find((x) => x.id === c.personId)!;
    const reason = await this.people.pinChangeReason(p);
    if (reason) {
      return { next: 'set_pin', reason, changeTicket: await this.tokens.ticket('staff_set_pin', { personId: c.personId, branchId: c.branchId, places }) };
    }
    return this.sql.begin(async (tx) => {
      await writeAudit(tx, { actorType: 'staff', actorId: p.id, role: 'staff', businessId: p.business_id, type: 'auth.signin', text: 'Signed in', ip: req.ip });
      // OwnAlertSet "A cashier signs in on a new phone": a browser this cashier has not signed in from before.
      const ua = req.header('user-agent') ?? '';
      const [seen] = await tx<{ before: number; same: number }[]>`
        select count(*)::int as before, count(*) filter (where user_agent = ${ua})::int as same from tc.session where actor_type = 'staff' and actor_id = ${p.id}`;
      if (seen.before > 0 && seen.same === 0) await this.alerts.tell(tx, p.business_id, 'phone', 'inbox.phoneT', 'inbox.phoneB', { a: p.name }, c.branchId);
      return this.tokens.issue(tx, { type: 'staff', id: p.id, businessId: p.business_id, branchId: c.branchId }, requestMeta(req), undefined, places);
    });
  }
}

/** The places ("person:branch") of these people that are open now, with the shop's name, colour and logo. */
async function placesOf(sql: Sql, personIds: string[]) {
  if (!personIds.length) return [];
  const rows = await sql<{ person_id: string; branch_id: string; business_name: string; branch_name: string; color: string; shop_code: string; logo_version: number | null }[]>`
    select pb.person_id, pb.branch_id, b.name as business_name, br.name as branch_name, b.brand_color as color, b.shop_code, l.version as logo_version
    from tc.person_branch pb
    join tc.person p on p.id = pb.person_id and p.status = 'active'
    join tc.branch br on br.id = pb.branch_id and br.status = 'active'
    join tc.business b on b.id = br.business_id
    left join tc.business_logo l on l.business_id = b.id
    where pb.person_id in ${sql(personIds)}
    order by b.name, br.name`;
  return rows.map((r) => ({
    choice: `${r.person_id}:${r.branch_id}`, personId: r.person_id, branchId: r.branch_id, businessName: r.business_name, branchName: r.branch_name,
    color: r.color, logoUrl: r.logo_version ? `/api/v1/shops/${r.shop_code}/logo?v=${r.logo_version}` : null,
  }));
}

/**
 * StaffMenuMulti "Switch shop": the places the PIN opened at sign-in (kept with the session), and moving to
 * one of them without the PIN again. The session moves: the old one ends, the new one keeps the list.
 */
@Controller('staff')
@UseGuards(AuthGuard)
@Roles('staff')
export class StaffPlacesController {
  constructor(
    @Inject(SQL) private readonly sql: Sql,
    private readonly tokens: TokensService,
  ) {}

  private async allowed(a: Actor): Promise<string[]> {
    const [s] = await this.sql<{ places: string[] | null }[]>`select places from tc.session where id = ${a.sessionId}`;
    return s?.places ?? [];
  }

  @Get('places')
  async places(@CurrentActor() a: Actor) {
    const allowed = await this.allowed(a);
    if (allowed.length < 2) return [];
    const ids = [...new Set(allowed.map((c) => c.split(':')[0]))];
    return (await placesOf(this.sql, ids))
      .filter((p) => allowed.includes(p.choice))
      .map((p) => ({ choice: p.choice, businessName: p.businessName, branchName: p.branchName, color: p.color, logoUrl: p.logoUrl, current: p.personId === a.id && p.branchId === a.branchId }));
  }

  @Post('switch')
  @HttpCode(200)
  async switchPlace(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    const allowed = await this.allowed(a);
    if (typeof b.choice !== 'string' || allowed.length < 2 || !allowed.includes(b.choice)) throw forbidden();
    const [personId, branchId] = b.choice.split(':');
    const [open] = (await placesOf(this.sql, [personId])).filter((p) => p.branchId === branchId);
    if (!open) throw forbidden();
    const [p] = await this.sql<{ business_id: string; name: string }[]>`select business_id, name from tc.person where id = ${personId}`;
    return this.sql.begin(async (tx) => {
      await tx`update tc.session set revoked_at = now() where id = ${a.sessionId} and revoked_at is null`;
      await writeAudit(tx, { actorType: 'staff', actorId: personId, role: 'staff', businessId: p.business_id, type: 'auth.switch', text: 'Switched shop', ip: req.ip, detail: { branchId } });
      return this.tokens.issue(tx, { type: 'staff', id: personId, businessId: p.business_id, branchId }, requestMeta(req), undefined, allowed);
    });
  }
}
