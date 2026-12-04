/**
 * Owner trial screens from the refreshed prototype (DECISIONS 2026-11-23): the invoice, the lock
 * screen with what the shop got, and "Ask for more time", which an admin answers by extending the
 * trial or saying no. Cash only and the 7 grace days stay (DECISIONS 2026-11-06).
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { createAdmin } from '../src/admin/accounts';
import { totp } from '../src/admin/totp';
import { Notifier } from '../src/notify/notifier';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, migrateFresh, resetDb, seedWorld, type World } from './harness';

const PASSWORD = 'correct horse battery 7';
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

describeDb('Trial: invoice, lock screen and more time', () => {
  let sql: Sql;
  let app: INestApplication;
  const api = () => request(app.getHttpServer());
  let admin: string;
  let w: World;

  async function signIn(email: string): Promise<string> {
    const login = await api().post('/api/v1/admin/auth/login').send({ email, password: PASSWORD }).expect(200);
    const start = await api().post('/api/v1/admin/auth/setup/start').send({ ticket: login.body.ticket }).expect(200);
    return (await api().post('/api/v1/admin/auth/setup/finish').send({ ticket: login.body.ticket, code: totp(start.body.secret) }).expect(200)).body.accessToken;
  }
  const as = (token: string) => ({
    get: (p: string) => api().get('/api/v1/admin' + p).auth(token, { type: 'bearer' }),
    post: (p: string, body: object = {}) => api().post('/api/v1/admin' + p).auth(token, { type: 'bearer' }).send(body),
  });
  const own = (token: string) => ({
    get: (p: string) => api().get('/api/v1/owner' + p).auth(token, { type: 'bearer' }),
    post: (p: string, body: object = {}) => api().post('/api/v1/owner' + p).auth(token, { type: 'bearer' }).send(body),
  });

  async function newBusiness(name: string, phone: string, start: 'trial' | 'pilot' = 'trial') {
    const st = await api().post('/api/v1/auth/business/signup').send({ businessName: name, ownerName: 'Abebe', phone, agree: true, category: 'cafe' }).expect(200);
    const v = await api().post('/api/v1/auth/business/signup/verify').send({ ticket: st.body.ticket, code: await lastSmsCode(sql, '+251' + phone) });
    const ownerToken = (await api().post('/api/v1/auth/business/signup/pin').send({ ticket: v.body.ticket, pin: '590382' }).expect(201)).body.accessToken;
    const [r] = (await as(admin).get('/requests?type=signup').expect(200)).body.filter((x: { business: string }) => x.business === name);
    await as(admin).post(`/requests/${r.id}/approve`, start === 'trial' ? { start, plan: 'starter' } : { start }).expect(201);
    const [b] = await sql<{ id: string; shop_code: string }[]>`select id, shop_code from tc.business where name = ${name}`;
    return { id: b.id, code: b.shop_code, ownerToken: ownerToken as string };
  }
  const openAsk = async (businessId: string) => (await sql`select id, stage, result, payload from tc.request where type = 'trial_ext' and business_id = ${businessId} order by created_at desc limit 1`)[0];

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
  });
  beforeEach(async () => {
    await migrateFresh(sql);
    w = await seedWorld(sql);
    await createAdmin(sql, { email: 'owner1@temelash.et', name: 'owner1', role: 'owner', password: PASSWORD });
    admin = await signIn('owner1@temelash.et');
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('the plan carries the invoice number, the kind of bill and what the shop got so far', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    const plan = (await own(b.ownerToken).get('/plan').expect(200)).body;
    expect(plan.kind).toBe('trial');
    expect(plan.invoiceNo).toBe(`INV-${plan.dueOn.replace(/-/g, '')}-${b.code}`);
    expect(plan).toMatchObject({ extended: false, ask: null, stats: { stamps: 0, customers: 0, rewards: 0, cameBack: 0, best: null } });
  });

  it('stats: stamps, customers, rewards, the share who came back on another day, and the busiest weekday', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    await sql`insert into tc.rule_set (business_id, version, stamps_needed, ladder) values (${b.id}, 1, 8, ${sql.json([{ tier: 1, at: 8, reward: 'Free coffee' }])})`;
    const join = async (phone: string) => (await api().post('/api/v1/auth/customer/join')
      .send({ phone, pin: '482915', language: 'en', consent: true, shopCode: b.code }).expect(201)).body.accessToken;
    await join('913000001');
    await join('913000002');
    const cards = await sql<{ id: string }[]>`select id from tc.card where business_id = ${b.id} order by created_at`;
    // Card 1: two visits on different days (a Monday and a Tuesday in East Africa Time); card 2: one visit.
    await sql`insert into tc.stamp (card_id, kind, method, needs_approval, at) values
      (${cards[0].id}, 'add', 'scan', false, '2026-11-16T09:00:00+03:00'),
      (${cards[0].id}, 'add', 'scan', false, '2026-11-17T09:00:00+03:00'),
      (${cards[1].id}, 'add', 'scan', false, '2026-11-17T10:00:00+03:00')`;
    const { stats } = (await own(b.ownerToken).get('/plan').expect(200)).body;
    expect(stats).toEqual({ stamps: 3, customers: 2, rewards: 0, cameBack: 50, best: { weekday: 2, stamps: 2 } });
  });

  it('owner asks for more time once; managers cannot; the ask reaches Admin', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    await own(b.ownerToken).post('/trial/ask', { days: 10 }).expect(400);
    await own(b.ownerToken).post('/trial/ask', { days: 7, why: 'x'.repeat(201) }).expect(400);
    await own(b.ownerToken).post('/trial/ask', { days: 14, why: '  Waiting for my salary  ' }).expect(201);
    await own(b.ownerToken).post('/trial/ask', { days: 7 }).expect(409);
    expect((await own(b.ownerToken).get('/plan').expect(200)).body.ask).toMatchObject({ days: 14, at: expect.any(String) });

    const list = (await as(admin).get('/requests?type=trial_ext').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ business: 'Tana Coffee' });
    expect((await openAsk(b.id)).payload).toMatchObject({ days: 14, why: 'Waiting for my salary' });
    expect((await sql`select type from tc.audit_log where type = 'trial.asked'`).length).toBe(1);

    // Only the owner asks; a manager is refused before anything else is looked at.
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: w.manager.phone.slice(4), pin: GOOD_PIN }).expect(200);
    const manager = (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.manager.phone) }).expect(200)).body.accessToken;
    await own(manager).post('/trial/ask', { days: 7 }).expect(403);
    expect((await own(manager).get('/lock').expect(200)).body).toEqual({ locked: false });
  });

  it('a pilot or a paid shop has no trial to extend', async () => {
    const pilot = await newBusiness('Free Shop', '962107744', 'pilot');
    await own(pilot.ownerToken).post('/trial/ask', { days: 7 }).expect(409);
    expect((await own(pilot.ownerToken).get('/plan').expect(200)).body.kind).toBe('pilot');
  });

  it('extending the trial answers the ask; the owner sees the trial was extended', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    await own(b.ownerToken).post('/trial/ask', { days: 7 }).expect(201);
    await as(admin).post(`/businesses/${b.id}/trial`, { until: addDays(today(), 30) }).expect(201);
    expect(await openAsk(b.id)).toMatchObject({ stage: 'done', result: expect.stringContaining('Extended') });
    expect((await own(b.ownerToken).get('/plan').expect(200)).body).toMatchObject({ extended: true, ask: null });
    // A new ask is allowed after the first was answered.
    await own(b.ownerToken).post('/trial/ask', { days: 7 }).expect(201);
  });

  it('saying no tells the owner by inbox and SMS, and closes the ask', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    await own(b.ownerToken).post('/trial/ask', { days: 30, why: 'Slow month' }).expect(201);
    const r = await openAsk(b.id);
    await as(admin).post(`/requests/${r.id}/trial-decline`, {}).expect(400);
    await as(admin).post(`/requests/${r.id}/trial-decline`, { reason: 'Please pay first' }).expect(201);
    expect(await openAsk(b.id)).toMatchObject({ stage: 'done', result: 'Declined: Please pay first' });
    const msgs = (await own(b.ownerToken).get('/inbox').expect(200)).body.messages.map((m: { title: string }) => m.title);
    expect(msgs).toContain('About more trial time');
    expect((await sql`select 1 from tc.sms_outbox where template = 'trial_declined'`).length).toBe(1);
    expect((await own(b.ownerToken).get('/plan').expect(200)).body.ask).toBeNull();
    await as(admin).post(`/requests/${r.id}/trial-decline`, { reason: 'again' }).expect(404);
  });

  it('the lock screen: shown to owner and manager only while the shop is paused for an unpaid plan', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    expect((await own(b.ownerToken).get('/lock').expect(200)).body).toEqual({ locked: false });
    await sql`update tc.business set trial_ends_at = now() - interval '8 days' where id = ${b.id}`;
    await app.get(Notifier).billingDue();
    const lock = (await own(b.ownerToken).get('/lock').expect(200)).body;
    expect(lock).toMatchObject({ locked: true, kind: 'trial', endedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), stats: { stamps: 0, customers: 0 } });
    // While locked the owner can still ask for more time.
    await own(b.ownerToken).post('/trial/ask', { days: 7 }).expect(201);
    expect((await own(b.ownerToken).get('/lock').expect(200)).body.ask).toMatchObject({ days: 7 });
  });

  it('a missed year is a renewal, not a trial: no asking for more time', async () => {
    const b = await newBusiness('Tana Coffee', '962107733');
    await sql`insert into tc.plan_fee (business_id, finance_year, plan, branches, fee_birr, base_birr, extra_birr, commission_base_birr, commission_extra_birr, gov_share_percent, due_on, reason)
      select business_id, finance_year, plan, branches, fee_birr, base_birr, extra_birr, commission_base_birr, commission_extra_birr, gov_share_percent,
        (now() at time zone 'Africa/Addis_Ababa')::date - 8, 'plan_changed'
      from tc.plan_fee where business_id = ${b.id} order by id desc limit 1`;
    await sql`update tc.business set status = 'active', trial_ends_at = null where id = ${b.id}`;
    await app.get(Notifier).billingDue();
    expect((await own(b.ownerToken).get('/lock').expect(200)).body).toMatchObject({ locked: true, kind: 'renew' });
    expect((await own(b.ownerToken).get('/plan').expect(200)).body.kind).toBe('renew');
    await own(b.ownerToken).post('/trial/ask', { days: 7 }).expect(409);
  });
});
