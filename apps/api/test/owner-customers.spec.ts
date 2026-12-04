/**
 * OwnCustomers board: each row says whether a reward is waiting or ran out, the filters All, One to go,
 * Reward waiting and Not seen 30 days, and their counts (DECISIONS 2026-11-24, owner board check).
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner customer list filters', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  const api = () => request(app.getHttpServer());
  const get = (p: string) => api().get('/api/v1/owner' + p).auth(owner, { type: 'bearer' });
  const join = async (phone: string) => api().post('/api/v1/auth/customer/join').send({ phone, pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201);
  const cardOf = async (phone: string) => (await sql<{ id: string }[]>`select c.id from tc.card c join tc.customer u on u.id = c.customer_id where u.phone = ${'+251' + phone}`)[0].id;
  const stamps = async (cardId: string, n: number, daysAgo = 0) => {
    for (let i = 0; i < n; i++) await sql`insert into tc.stamp (card_id, kind, method, needs_approval, at) values (${cardId}, 'add', 'scan', false, now() - make_interval(days => ${daysAgo}, mins => ${i}))`;
  };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: w.owner.phone.slice(4), pin: GOOD_PIN }).expect(200);
    owner = (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.owner.phone) }).expect(200)).body.accessToken;
    // Moka House needs 8 stamps. A: one to go. B: full, reward waiting. C: last seen 40 days ago. D: new.
    for (const p of ['913500001', '913500002', '913500003', '913500004']) await join(p);
    await stamps(await cardOf('913500001'), 7);
    const b = await cardOf('913500002');
    await stamps(b, 8);
    await sql`insert into tc.reward (card_id, tier, code_hash, issued_at, expires_at, card_round) values (${b}, 1, 'x', now(), now() + interval '20 days', 1)`;
    await stamps(await cardOf('913500003'), 2, 40);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('rows carry the reward state', async () => {
    const rows = (await get('/customers').expect(200)).body as Array<{ phone: string; reward: string | null; stamps: number }>;
    expect(rows).toHaveLength(4);
    const byEnd = (end: string) => rows.find((r) => r.phone.endsWith(end))!;
    expect(byEnd('0002').reward).toBe('waiting');
    expect(byEnd('0001')).toMatchObject({ reward: null, stamps: 7 });
  });

  it('filters and counts', async () => {
    const ends = async (f: string) => ((await get(`/customers?filter=${f}`).expect(200)).body as Array<{ phone: string }>).map((r) => r.phone.slice(-4)).sort();
    expect(await ends('near')).toEqual(['0001']);
    expect(await ends('reward')).toEqual(['0002']);
    expect(await ends('quiet')).toEqual(['0003']);
    expect((await get('/customers/counts').expect(200)).body).toEqual({ all: 4, near: 1, reward: 1, quiet: 1, new: 4 });
  });

  it('Today: stamps, the same day last week, new customers and cashiers working', async () => {
    const t = (await get('/today').expect(200)).body.today;
    // The seeded stamps have no cashier; all four customers joined today.
    expect(t).toMatchObject({ newCustomers: 4, stampsWeekAgo: 0, working: { on: 0, of: 1 } });
    const card = await cardOf('913500004');
    await sql`insert into tc.stamp (card_id, person_id, branch_id, kind, method, needs_approval, at) values (${card}, ${w.staff.id}, ${w.branchA1}, 'add', 'scan', false, now())`;
    await sql`insert into tc.stamp (card_id, person_id, branch_id, kind, method, needs_approval, at) values (${card}, ${w.staff.id}, ${w.branchA1}, 'add', 'scan', false, now() - interval '7 days')`;
    expect((await get('/today').expect(200)).body.today).toMatchObject({ stampsWeekAgo: 1, working: { on: 1, of: 1 } });
  });

  it('customer detail: the reward waiting with its name and days left', async () => {
    const b = await cardOf('913500002');
    const d = (await get(`/customers/${b}`).expect(200)).body;
    expect(d.reward).toMatchObject({ state: 'waiting', name: 'Free macchiato', days: expect.any(Number) });
    expect(d.reward.days).toBeGreaterThanOrEqual(19);
    expect(d).toMatchObject({ rewards: [], lastReward: null });
    const a = await cardOf('913500001');
    expect((await get(`/customers/${a}`).expect(200)).body.reward).toBeNull();
  });

  it('To check: Take back removes a hand-typed stamp, tells the customer, and empties the list', async () => {
    // Rule sets are append-only: a new version asks for review of typed stamps; a new card follows it.
    await sql`insert into tc.rule_set (business_id, version, stamps_needed, ladder, hand_typed)
      select business_id, version + 1, stamps_needed, ladder, 'review' from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1`;
    await join('913500005');
    const card = await cardOf('913500005');
    await stamps(card, 2);
    const [typed] = await sql<{ id: string }[]>`insert into tc.stamp (card_id, person_id, branch_id, kind, method, needs_approval, at)
      values (${card}, ${w.staff.id}, ${w.branchA1}, 'add', 'typed', false, now()) returning id`;
    const before = (await get(`/customers/${card}`).expect(200)).body.stamps;
    expect((await get('/to-check').expect(200)).body.map((x: { id: string }) => x.id)).toContain(typed.id);
    await api().post('/api/v1/owner/to-check/take-back').auth(owner, { type: 'bearer' }).send({ stampIds: [typed.id] }).expect(201);
    expect((await get(`/customers/${card}`).expect(200)).body.stamps).toBe(before - 1);
    expect((await get('/to-check').expect(200)).body).toHaveLength(0);
    expect((await sql`select 1 from tc.notification where card_id = ${card} and type = 'fix_remove'`).length).toBe(1);
    // Again: nothing more is taken.
    expect((await api().post('/api/v1/owner/to-check/take-back').auth(owner, { type: 'bearer' }).send({ stampIds: [typed.id] }).expect(201)).body.taken).toBe(0);
  });

  it('how customers joined: QR from the join link, shop code from the wallet, totals for the poster', async () => {
    const d = (await get(`/customers/${await cardOf('913500001')}`).expect(200)).body;
    expect(d.joinedVia).toBe('qr');
    const tok = (await api().post('/api/v1/auth/customer/join').send({ phone: '913500009', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
    await sql`insert into tc.rule_set (business_id, version, stamps_needed, ladder) values (${w.bizB}, 1, 6, ${sql.json([{ tier: 1, at: 6, reward: 'Free trim' }])})`;
    await api().post('/api/v1/customer/cards').auth(tok, { type: 'bearer' }).send({ shopCode: 'SHEB02' }).expect(201);
    const [sheb] = await sql<{ joined_via: string }[]>`select c.joined_via from tc.card c join tc.customer u on u.id = c.customer_id where u.phone = '+251913500009' and c.business_id = ${w.bizB}`;
    expect(sheb.joined_via).toBe('code');
    const j = (await get('/joins').expect(200)).body;
    expect(j).toMatchObject({ qr: expect.any(Number), code: 0 });
    expect(j.total).toBeGreaterThanOrEqual(j.qr);
  });

  it('a customer who hides visits is never "not seen"', async () => {
    await sql`update tc.customer set privacy_prefs = '{"share": false}' where phone = '+251913500003'`;
    expect((await get('/customers/counts').expect(200)).body.quiet).toBe(0);
  });
});
