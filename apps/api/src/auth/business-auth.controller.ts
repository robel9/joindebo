import { randomBytes, randomInt } from 'node:crypto';
import { Body, Controller, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { writeAudit, type Sql, type TransactionSql } from '@temelash/db';
import { SQL } from '../db/db.module';
import { badRequest, conflict, unauthorized } from '../common/api-error';
import { requestMeta } from './auth.guard';
import { OtpService } from './otp.service';
import { PeopleService, type PersonRow } from './people.service';
import { hashSecret, isPinFormat, isWeakPin, maskPhone, normalizePhone } from './pin';
import { RateLimitGuard } from './rate-limit.guard';
import { sha256, TokensService } from './tokens.service';
import { SettingsService } from '../settings/settings.service';

/**
 * The business sign-in page, for owners and branch managers (OwnSignIn: "For
 * shop owners and managers. Cashiers sign in on the staff page."): phone + PIN,
 * then a 6-digit SMS code. Also sign-up (OwnSignUp) and forgot PIN (OwnForgot).
 * The SMS code is asked only on a new device: once a code is confirmed there, the answer
 * carries a `deviceToken`; sending it back with the PIN skips the code until it expires
 * (`auth.business.trusted_device_days`; DECISIONS 2026-12-10).
 */
@Controller('auth/business')
@UseGuards(RateLimitGuard)
export class BusinessAuthController {
  constructor(
    @Inject(SQL) private readonly sql: Sql,
    private readonly tokens: TokensService,
    private readonly otp: OtpService,
    private readonly settings: SettingsService,
    private readonly people: PeopleService,
  ) {}

  /**
   * "Manage as owner" (DECISIONS 2026-12-15): the owner app spends the admin's one-use hand-off
   * for an owner session that names the admin. The admin must still be allowed, and the owner active.
   */
  @Post('admin-handoff')
  @HttpCode(200)
  async adminHandoff(@Body() b: Record<string, unknown>, @Req() req: Request) {
    return this.sql.begin(async (tx) => {
      const t = await this.tokens.spendTicket<{ sub: string; biz: string; adm: string }>(tx, b.ticket, 'admin_handoff');
      await this.tokens.actingAdminRole(tx, t.adm).catch(() => { throw unauthorized('bad_ticket'); });
      const [p] = await tx`select 1 from tc.person where id = ${t.sub} and business_id = ${t.biz} and role = 'owner' and status = 'active'`;
      if (!p) throw unauthorized('bad_ticket');
      return this.tokens.issue(tx, { type: 'owner', id: t.sub, businessId: t.biz, actingAdminId: t.adm }, requestMeta(req));
    });
  }

  @Post('signin')
  @HttpCode(200)
  async signin(@Body() b: Record<string, unknown>, @Req() req: Request) {
    const phone = normalizePhone(b.phone);
    if (!phone || !isPinFormat(b.pin)) throw badRequest('missing');
    const found = await this.people.find(phone, ['owner', 'manager']);
    const [p] = await this.people.checkPin(found, b.pin, 'auth.business.max_failed_attempts');
    // A device that confirmed a code for this person before skips the code.
    if (await this.useTrustedDevice(p.id, b.deviceToken)) {
      const [row] = await this.sql<PersonRow[]>`
        select p.id, p.business_id, b.name as business_name, p.phone, p.role, p.pin_hash, p.pin_set_at, p.pin_must_change, p.locked_until
        from tc.person p join tc.business b on b.id = p.business_id where p.id = ${p.id}`;
      return this.afterCode(row, req, null, true);
    }
    const otpId = await this.otp.issue(this.sql, phone, 'owner_signin', p.id);
    return { ticket: await this.tokens.ticket('business_signin_code', { otp: otpId }), maskedPhone: maskPhone(phone) };
  }

  @Post('signin/verify')
  @HttpCode(200)
  async signinVerify(@Body() b: Record<string, unknown>, @Req() req: Request) {
    const t = await this.tokens.readTicket<{ otp: string }>(b.ticket, 'business_signin_code');
    const { subjectId } = await this.otp.verify(t.otp, 'owner_signin', b.code);
    const [p] = await this.sql<PersonRow[]>`
      select p.id, p.business_id, b.name as business_name, p.phone, p.role, p.pin_hash, p.pin_set_at, p.pin_must_change, p.locked_until
      from tc.person p join tc.business b on b.id = p.business_id where p.id = ${subjectId}`;
    return this.afterCode(p, req, await this.trustDevice(p.id, req));
  }

  /** After the code (or on a trusted device): a PIN change first if one is due, else a session. */
  private async afterCode(p: PersonRow, req: Request, deviceToken: string | null, remembered = false) {
    const reason = await this.people.pinChangeReason(p);
    if (reason) {
      // OwnMgrFirstPin greets the manager by name and names their branch.
      const [who] = await this.sql<{ name: string; branch: string | null }[]>`
        select p.name, (select br.name from tc.person_branch pb join tc.branch br on br.id = pb.branch_id where pb.person_id = p.id limit 1) as branch
        from tc.person p where p.id = ${p.id}`;
      return { next: 'set_pin', reason, role: p.role, name: who.name, branchName: who.branch, changeTicket: await this.tokens.ticket('business_set_pin', { sub: p.id }), ...(deviceToken ? { deviceToken } : {}) };
    }
    return { ...(await this.startSession(this.sql, p, req, remembered)), ...(deviceToken ? { deviceToken } : {}) };
  }

  /** Remember this device for the person after a confirmed SMS code. Returns the secret for the app to keep. */
  private async trustDevice(personId: string, req: Request, tx: Sql | TransactionSql = this.sql): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const days = await this.settings.number('auth.business.trusted_device_days', 30);
    await tx`insert into tc.trusted_device (person_id, token_hash, user_agent, expires_at)
             values (${personId}, ${sha256(token)}, ${requestMeta(req).userAgent?.slice(0, 300) ?? null}, now() + make_interval(days => ${days}))`;
    return token;
  }

  /** True when the device secret belongs to this person and is still valid; notes the use. */
  private async useTrustedDevice(personId: string, token: unknown): Promise<boolean> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return false;
    const [d] = await this.sql<{ id: string }[]>`
      update tc.trusted_device set last_used_at = now()
      where token_hash = ${sha256(token)} and person_id = ${personId} and revoked_at is null and expires_at > now()
      returning id`;
    return Boolean(d);
  }

  /** First PIN for a new manager (OwnMgrFirstPin) or an expired PIN. */
  @Post('set-pin')
  @HttpCode(200)
  async setPin(@Body() b: Record<string, unknown>, @Req() req: Request) {
    return this.sql.begin(async (tx) => {
      const t = await this.tokens.spendTicket<{ sub: string }>(tx, b.ticket, 'business_set_pin');
      await this.people.setOwnPin(tx, t.sub, b.pin);
      const [p] = await tx<PersonRow[]>`select id, business_id, role from tc.person where id = ${t.sub}`;
      return this.startSession(tx, p, req);
    });
  }

  /** Sign-up step 1 (OwnSignUp): check the form and text a code. */
  @Post('signup')
  @HttpCode(200)
  async signup(@Body() b: Record<string, unknown>) {
    const businessName = String(b.businessName ?? '').trim();
    const ownerName = String(b.ownerName ?? '').trim();
    const phone = normalizePhone(b.phone);
    const agentRaw = String(b.agentPhone ?? '').trim();
    const agentPhone = agentRaw ? normalizePhone(agentRaw) : null;
    // Sign-up "What kind of business?": food (cafe / restaurant), salon, spa, bakery, barber, car (car wash), other.
    // Optional; "other" when not picked. All are kinds tc.business already allows (migration 0005).
    const category = ({ food: 'food', salon: 'salon', spa: 'spa', bakery: 'bakery', barber: 'barber', car: 'car_wash', other: 'other' } as Record<string, string>)[String(b.category ?? '')] ?? 'other';
    // With "Other" the owner types what the business is (2 to 40 letters).
    const categoryOther = category === 'other' && b.categoryOther != null ? String(b.categoryOther).trim() : null;
    const fields: string[] = [];
    if (businessName.length < 2) fields.push('businessName');
    if (categoryOther !== null && (categoryOther.length < 2 || categoryOther.length > 40)) fields.push('categoryOther');
    if (ownerName.length < 2) fields.push('ownerName');
    if (!phone) fields.push('phone');
    if (agentRaw && !agentPhone) fields.push('agentPhone');
    if (b.agree !== true) fields.push('agree');
    if (fields.length) throw badRequest('invalid', { fields });
    const [taken] = await this.sql`select 1 from tc.person where phone = ${phone} and role = 'owner' and status = 'active'`;
    if (taken) throw conflict('phone_in_use');
    const otpId = await this.otp.issue(this.sql, phone!, 'owner_signup', null, { businessName, ownerName, agentPhone, category, categoryOther: categoryOther || null });
    return { ticket: await this.tokens.ticket('business_signup_code', { otp: otpId }), maskedPhone: maskPhone(phone!) };
  }

  @Post('signup/verify')
  @HttpCode(200)
  async signupVerify(@Body() b: Record<string, unknown>) {
    const t = await this.tokens.readTicket<{ otp: string }>(b.ticket, 'business_signup_code');
    const { phone, payload } = await this.otp.verify(t.otp, 'owner_signup', b.code);
    return { ticket: await this.tokens.ticket('business_signup_pin', { phone, ...payload }, 30) };
  }

  /** Sign-up step 3: choose a PIN; the business is created and waits for Temelash's approval. */
  @Post('signup/pin')
  async signupPin(@Body() b: Record<string, unknown>, @Req() req: Request) {
    const t = await this.tokens.readTicket<{ phone: string; businessName: string; ownerName: string; agentPhone: string | null; category?: string; categoryOther?: string | null }>(b.ticket, 'business_signup_pin');
    if (!isPinFormat(b.pin)) throw badRequest('bad_pin');
    if (isWeakPin(b.pin, t.phone)) throw badRequest('weak_pin');
    const pinHash = await hashSecret(b.pin);
    return this.sql.begin(async (tx) => {
      await this.tokens.spendTicket(tx, b.ticket, 'business_signup_pin');
      const [taken] = await tx`select 1 from tc.person where phone = ${t.phone} and role = 'owner' and status = 'active'`;
      if (taken) throw conflict('phone_in_use');
      const [agent] = t.agentPhone ? await tx<{ id: string }[]>`select id from tc.agent where phone = ${t.agentPhone} and status = 'active'` : [];
      const [biz] = await tx<{ id: string }[]>`
        insert into tc.business (name, category, category_other, city, status, agent_id, shop_code, terms_accepted_at)
        values (${t.businessName}, ${t.category ?? 'other'}, ${t.category === 'other' ? t.categoryOther ?? null : null}, '', 'pending', ${agent?.id ?? null}, ${await this.newShopCode(tx, t.businessName)}, now())
        returning id`;
      await tx`insert into tc.branch (business_id, name) values (${biz.id}, ${t.businessName})`;
      // Who brought this business: the agent phone typed at sign-up, else an agent's lead for this phone (Phase 5).
      const [lead] = agent ? [] : await tx<{ id: string; agent_id: string }[]>`
        select l.id, l.agent_id from tc.agent_lead l join tc.agent g on g.id = l.agent_id and g.status = 'active'
        where l.owner_phone = ${t.phone} and not exists (select 1 from tc.deal d where d.lead_id = l.id) order by l.at desc limit 1`;
      if (agent) await tx`insert into tc.deal (business_id, agent_id, how) values (${biz.id}, ${agent.id}, 'signup')`;
      if (lead) {
        await tx`insert into tc.deal (business_id, agent_id, how, lead_id) values (${biz.id}, ${lead.agent_id}, 'lead', ${lead.id})`;
        await tx`update tc.business set agent_id = ${lead.agent_id} where id = ${biz.id}`;
      }
      const [owner] = await tx<{ id: string }[]>`
        insert into tc.person (business_id, phone, name, role, pin_hash, pin_set_at, pin_must_change)
        values (${biz.id}, ${t.phone}, ${t.ownerName}, 'owner', ${pinHash}, now(), false) returning id`;
      await tx`insert into tc.request (type, business_id, stage, payload)
               values ('signup', ${biz.id}, 'new', ${tx.json({ ownerName: t.ownerName, phone: t.phone, agentPhone: t.agentPhone, agentMatched: !!agent })})`;
      await writeAudit(tx, {
        actorType: 'owner', actorId: owner.id, role: 'owner', businessId: biz.id, type: 'business.signup',
        text: `Signed up ${t.businessName}; waiting for approval`, detail: { agentMatched: !!agent },
      });
      // The phone was confirmed with a code during sign-up, so this device is trusted.
      const deviceToken = await this.trustDevice(owner.id, req, tx);
      return { ...(await this.tokens.issue(tx, { type: 'owner', id: owner.id, businessId: biz.id }, requestMeta(req))), deviceToken };
    });
  }

  /** Forgot PIN (OwnForgot) step 1: text a code. Same answer for unknown phones. */
  @Post('forgot')
  @HttpCode(200)
  async forgot(@Body() b: Record<string, unknown>) {
    const phone = normalizePhone(b.phone);
    if (!phone) throw badRequest('missing');
    const [p] = await this.people.find(phone, ['owner', 'manager']);
    const otpId = p ? await this.otp.issue(this.sql, phone, 'owner_reset', p.id) : null;
    return { ticket: await this.tokens.ticket('business_forgot', { otp: otpId }), maskedPhone: maskPhone(phone) };
  }

  /** Step 2: the code and the new PIN together, as on the OwnForgot board. */
  @Post('forgot/finish')
  @HttpCode(200)
  async forgotFinish(@Body() b: Record<string, unknown>) {
    const t = await this.tokens.readTicket<{ otp: string | null }>(b.ticket, 'business_forgot');
    if (!isPinFormat(b.pin)) throw badRequest('bad_pin');
    // Refuse a weak PIN before the code is used up, so the person can try another.
    if (isWeakPin(b.pin)) throw badRequest('weak_pin');
    const { subjectId } = await this.otp.verify(t.otp, 'owner_reset', b.code);
    await this.sql.begin(async (tx) => {
      await this.people.setOwnPin(tx, subjectId!, b.pin);
      // A new PIN after a lost one: every remembered device needs a code again.
      await tx`update tc.trusted_device set revoked_at = now() where person_id = ${subjectId!} and revoked_at is null`;
    });
    return { ok: true };
  }

  private async startSession(tx: Sql | TransactionSql, p: Pick<PersonRow, 'id' | 'business_id' | 'role'>, req: Request, remembered = false): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const type = p.role === 'manager' ? 'manager' : 'owner';
    const branchId = type === 'manager' ? await this.people.managerBranch(p.id) : undefined;
    await writeAudit(tx, { actorType: type, actorId: p.id, role: p.role, businessId: p.business_id, type: 'auth.signin', text: remembered ? 'Signed in on a remembered device' : 'Signed in', detail: { remembered }, ip: req.ip });
    return this.tokens.issue(tx, { type, id: p.id, businessId: p.business_id, branchId }, requestMeta(req));
  }

  private async newShopCode(tx: TransactionSql, name: string): Promise<string> {
    const letters = name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4).padEnd(4, 'X');
    for (let i = 0; ; i++) {
      const code = letters + String(i < 50 ? randomInt(10, 100) : randomInt(1000, 10000));
      const [used] = await tx`select 1 from tc.business where shop_code = ${code}`;
      if (!used) return code;
    }
  }
}
