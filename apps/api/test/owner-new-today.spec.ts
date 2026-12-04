/**
 * OwnToday "New customers" opens OwnCustomers on a New today filter (DECISIONS 2026-11-26): cards added since
 * midnight East Africa Time, the same customers the Today figure counts.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Customers new today', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner = '';
  const api = () => request(app.getHttpServer());
  const get = (p: string) => api().get('/api/v1/owner' + p).auth(owner, { type: 'bearer' });

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: w.owner.phone.slice(4), pin: GOOD_PIN }).expect(200);
    owner = (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.owner.phone) }).expect(200)).body.accessToken;
    for (const p of ['913970001', '913970002']) await api().post('/api/v1/auth/customer/join').send({ phone: p, pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201);
    // The second customer joined two days ago (rows are not append-only for cards' join date in tests).
    await sql`update tc.card set created_at = now() - interval '2 days' where customer_id = (select id from tc.customer where phone = '+251913970002')`;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('the filter lists only cards added today, and matches the Today figure', async () => {
    const rows = (await get('/customers?filter=new').expect(200)).body as Array<{ phone: string }>;
    expect(rows.map((r) => r.phone.slice(-4))).toEqual(['0001']);
    expect((await get('/customers/counts').expect(200)).body.new).toBe(1);
    expect((await get('/today').expect(200)).body.today.newCustomers).toBe(1);
  });
});
