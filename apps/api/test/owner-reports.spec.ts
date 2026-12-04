/**
 * OwnReports (owner board check, DECISIONS 2026-11-24): Today / 7 / 30 days; stamps, new customers, came back,
 * rewards; bars by hour (today), by day (7) or by week (30); busiest hours; by cashier with % typed by hand;
 * by branch (owners); the cost of rewards from Card rules; and a spreadsheet without phone numbers.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner reports', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  let manager: string;
  const api = () => request(app.getHttpServer());
  const get = (tok: string, p: string) => api().get('/api/v1/owner' + p).auth(tok, { type: 'bearer' });
  const signIn = async (phone: string) => {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: phone.slice(4), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200)).body.accessToken as string;
  };
  const cardFor = async (phone: string, daysAgo = 0) => {
    const [c] = await sql<{ id: string }[]>`insert into tc.customer (phone, pin_hash, language) values (${phone}, 'x', 'en') returning id`;
    const [card] = await sql<{ id: string }[]>`insert into tc.card (customer_id, business_id, rule_set_id, created_at) select ${c.id}, ${w.bizA}, id, now() - make_interval(days => ${daysAgo}) from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1 returning id`;
    return card.id;
  };
  const stamp = (card: string, branch: string, hoursAgo: number, method = 'scan') =>
    sql`insert into tc.stamp (card_id, person_id, branch_id, kind, method, needs_approval, at) values (${card}, ${w.staff.id}, ${branch}, 'add', ${method}, false, now() - make_interval(hours => ${hoursAgo}))`;

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    owner = await signIn(w.owner.phone);
    manager = await signIn(w.manager.phone);
    // A: a regular (first visit 20 days ago, again today). B: new today, one stamp typed by hand. C: at branch 2 three days ago.
    const a = await cardFor('+251913700001', 20);
    await stamp(a, w.branchA1, 24 * 20);
    await stamp(a, w.branchA1, 0);
    const b = await cardFor('+251913700002');
    await stamp(b, w.branchA1, 0, 'typed');
    const c = await cardFor('+251913700003', 3);
    await stamp(c, w.branchA2, 24 * 3);
    // One reward given today; rewards cost 50 Birr (a new rule version, as rules are append-only).
    await sql`insert into tc.rule_set (business_id, version, stamps_needed, ladder, reward_cost_birr)
      select business_id, version + 1, stamps_needed, ladder, 50 from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1`;
    const [rw] = await sql<{ id: string }[]>`insert into tc.reward (card_id, tier, code_hash, issued_at, expires_at, card_round) values (${a}, 1, 'x', now(), now() + interval '20 days', 1) returning id`;
    await sql`insert into tc.redemption (reward_id, person_id, branch_id) values (${rw.id}, ${w.staff.id}, ${w.branchA1})`;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('today: figures, bars by hour, cashier with % by hand, cost of rewards', async () => {
    const r = (await get(owner, '/reports?period=today').expect(200)).body;
    expect(r).toMatchObject({ period: 'today', stamps: 2, newCustomers: 1, rewards: 1, cameBackPct: 50, rewardCost: 50 });
    expect(r.bars).toHaveLength(7);
    expect(r.bars.reduce((n: number, x: { n: number }) => n + x.n, 0)).toBeLessThanOrEqual(2);
    expect(r.hours).toHaveLength(7);
    expect(r.staff).toEqual([expect.objectContaining({ id: w.staff.id, stamps: 2, handPct: 50 })]);
    expect(r.branches.map((x: { stamps: number }) => x.stamps).sort()).toEqual([0, 2]);
  });

  it('7 days: bars by day; 30 days: bars by week', async () => {
    const r7 = (await get(owner, '/reports?period=7').expect(200)).body;
    expect(r7.stamps).toBe(3);
    expect(r7.bars).toHaveLength(7);
    expect(r7.bars.reduce((n: number, x: { n: number }) => n + x.n, 0)).toBe(3);
    const r30 = (await get(owner, '/reports?period=30').expect(200)).body;
    expect(r30.stamps).toBe(4);
    expect(r30.bars).toHaveLength(4);
  });

  it('a manager sees their branch only, without the branch list', async () => {
    const r = (await get(manager, '/reports?period=7').expect(200)).body;
    expect(r.stamps).toBe(2);
    expect(r.branches).toEqual([]);
  });

  it('the spreadsheet has the days and cashiers, never phone numbers', async () => {
    const x = (await get(owner, '/reports/export?period=30').expect(200)).body;
    expect(x.filename).toMatch(/\.csv$/);
    expect(x.csv).toContain('staff 0003');
    expect(x.csv).not.toMatch(/\+251|9137/);
  });

  it('the older days= form still answers (Today week chart)', async () => {
    expect((await get(owner, '/reports?days=7').expect(200)).body.byDay).toBeDefined();
  });
});
