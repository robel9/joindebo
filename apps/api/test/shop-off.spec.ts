/**
 * Prototype "shopOff" states (Main and Staff boards, design copy of 2026-11-23): while a business is
 * paused because its plan is unpaid, customers see "Stamps are on hold" on the card and cashiers are
 * told the shop is paused until the owner pays. A pause an admin chose keeps the old wording.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { cardCode, minuteOf } from '@temelash/codes';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, resetDb, seedWorld, type World } from './harness';

describeDb('Shop paused for an unpaid plan', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let staff: string;
  let customer: string;
  const api = () => request(app.getHttpServer());
  const card = async () => (await api().get('/api/v1/customer/cards').auth(customer, { type: 'bearer' }).expect(200)).body[0];
  const stamp = async () => {
    const c = await card();
    return api().post('/api/v1/staff/stamps').auth(staff, { type: 'bearer' })
      .send({ idempotencyKey: randomUUID(), code: (await cardCode(c.qr.secret, c.shop.shopCode, c.qr.short, minuteOf(Date.now()))).qr });
  };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    staff = (await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(200)).body.accessToken;
    customer = (await api().post('/api/v1/auth/customer/join')
      .send({ phone: '912345670', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('an open shop: the card is not on hold', async () => {
    expect((await card()).shopOff).toBe(false);
  });

  it('paused for an unpaid plan: the card is on hold and the cashier is told why', async () => {
    await sql`update tc.business set status = 'paused', paused_unpaid = true where id = ${w.bizA}`;
    expect(await card()).toMatchObject({ shopOff: true, status: 'active' });
    const r = await stamp();
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ error: 'business_paused', unpaid: true });
  });

  it('paused by an admin: not "on hold", and the cashier sees the plain pause', async () => {
    await sql`update tc.business set status = 'paused', paused_unpaid = false where id = ${w.bizA}`;
    expect((await card()).shopOff).toBe(false);
    const r = await stamp();
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('business_paused');
    expect(r.body.unpaid).toBeUndefined();
    await sql`update tc.business set status = 'active' where id = ${w.bizA}`;
  });
});
