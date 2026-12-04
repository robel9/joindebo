/**
 * OwnRules and OwnCardRules (owner board check, DECISIONS 2026-11-24): the busiest cashier's hour for the
 * limit hint; card end date, terms customers see and the reward cost are checked; the terms show on the
 * business page.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner rules', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  const api = () => request(app.getHttpServer());
  const rules = async () => (await api().get('/api/v1/owner/rules').auth(owner, { type: 'bearer' }).expect(200)).body;
  const save = async (patch: object, code: number) => { const body = { ...(await rules()), ...patch }; delete (body as Record<string, unknown>).peakHour; return api().post('/api/v1/owner/rules').auth(owner, { type: 'bearer' }).send(body).expect(code); };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: w.owner.phone.slice(4), pin: GOOD_PIN }).expect(200);
    owner = (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.owner.phone) }).expect(200)).body.accessToken;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('peak hour: the most stamps one cashier gave in one clock hour in the last 7 days', async () => {
    expect((await rules()).peakHour).toBe(0);
    const [c] = await sql<{ id: string }[]>`insert into tc.customer (phone, pin_hash, language) values ('+251913300001', 'x', 'en') returning id`;
    const [card] = await sql<{ id: string }[]>`insert into tc.card (customer_id, business_id, rule_set_id) select ${c.id}, ${w.bizA}, id from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1 returning id`;
    const hour = "date_trunc('hour', now()) - interval '1 day' + interval '10 minutes'";
    for (let i = 0; i < 3; i++) await sql`insert into tc.stamp (card_id, person_id, kind, method, needs_approval, at) values (${card.id}, ${w.staff.id}, 'add', 'scan', false, ${sql.unsafe(hour)} + make_interval(mins => ${i}))`;
    await sql`insert into tc.stamp (card_id, person_id, kind, method, needs_approval, at) values (${card.id}, ${w.staff.id}, 'add', 'scan', false, now() - interval '9 days')`;
    expect((await rules()).peakHour).toBe(3);
  });

  it('card end date, terms and reward cost are checked and saved', async () => {
    await save({ cardValidDays: 7 }, 400);
    await save({ cardValidDays: 1000 }, 400);
    await save({ rewardCostBirr: -5 }, 400);
    await save({ rewardCostBirr: 1.5 }, 400);
    await save({ terms: { lines: ['a', 'b', 'c', 'd'] } }, 400);
    await save({ terms: { lines: ['x'.repeat(91)] } }, 400);
    await save({ terms: { evil: true } }, 400);
    await save({ cardValidDays: 180, rewardCostBirr: 45, terms: { lines: ['  Dine-in only.  ', '', 'Not with other offers.'] } }, 201);
    expect(await rules()).toMatchObject({ cardValidDays: 180, rewardCostBirr: 45, terms: { lines: ['Dine-in only.', 'Not with other offers.'] } });
    await save({ cardValidDays: null, rewardCostBirr: null }, 201);
    expect(await rules()).toMatchObject({ cardValidDays: null, rewardCostBirr: null });
  });

  it('the business page shows the terms customers see', async () => {
    const page = (await api().get('/api/v1/shops/MOKA01/details').expect(200)).body;
    expect(page.terms).toEqual(['Dine-in only.', 'Not with other offers.']);
  });
});
