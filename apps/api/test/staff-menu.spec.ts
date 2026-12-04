/**
 * StaffMenu board: "Your owner lets you give up to N stamps an hour" comes from the cashier's own
 * limit, else the shop's rule (the same limit the stamp check uses).
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, resetDb, seedWorld, type World } from './harness';

describeDb('Staff menu', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('shows the shop rule, then the cashier own limit when set', async () => {
    const api = () => request(app.getHttpServer());
    const tok = (await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(200)).body.accessToken;
    const me = async () => (await api().get('/api/v1/staff/me').auth(tok, { type: 'bearer' }).expect(200)).body;
    const [rule] = await sql<{ n: number | null }[]>`select hourly_limit_per_staff as n from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1`;
    expect((await me()).hourlyLimit).toBe(rule.n);
    await sql`update tc.person set hourly_stamp_limit = 12 where id = ${w.staff.id}`;
    expect(await me()).toMatchObject({ name: expect.any(String), businessName: 'Moka House', branchName: 'Piassa', hourlyLimit: 12 });
  });
});
