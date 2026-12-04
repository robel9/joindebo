/**
 * OwnNews (DECISIONS 2026-11-26): shop news can be written in any one of English, Amharic or Afaan Oromo;
 * English is no longer required. Customers get their own language, or the text that was written.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Shop news in any language', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner = '';
  const api = () => request(app.getHttpServer());
  const send = (body: object) => api().post('/api/v1/owner/news').auth(owner, { type: 'bearer' }).send(body);

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: w.owner.phone.slice(4), pin: GOOD_PIN }).expect(200);
    owner = (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.owner.phone) }).expect(200)).body.accessToken;
    await api().post('/api/v1/auth/customer/join').send({ phone: '913960001', pin: GOOD_PIN, language: 'om', consent: true, shopCode: 'MOKA01' }).expect(201);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('nothing written: refused', async () => {
    expect((await send({ audience: 'all', texts: {} }).expect(400)).body.error).toBe('text_needed');
  });

  it('Amharic only: sent, and the customer gets that text', async () => {
    const r = (await send({ audience: 'all', texts: { am: { title: 'አዲስ ምግብ', body: 'ዛሬ ይሞክሩ' } } }).expect(201)).body;
    expect(r.recipients).toBe(1);
    const [n] = await sql<{ data: { texts: Record<string, { title: string }> } }[]>`select data from tc.notification where type = 'news' order by created_at desc limit 1`;
    expect(Object.keys(n.data.texts)).toEqual(['am']);
    expect((await sql`select 1 from tc.audit_log where type = 'news.sent'`).length).toBe(1);
  });
});
