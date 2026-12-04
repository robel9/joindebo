/**
 * Customer Settings "LANGUAGE" (Main board): changing it also changes the language of their SMS.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, resetDb, seedWorld } from './harness';

describeDb('Customer language', () => {
  let sql: Sql;
  let app: INestApplication;
  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    await seedWorld(sql);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('saves en, am or om and refuses anything else', async () => {
    const api = () => request(app.getHttpServer());
    const tok = (await api().post('/api/v1/auth/customer/join').send({ phone: '913600001', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
    await api().post('/api/v1/customer/language').auth(tok, { type: 'bearer' }).send({ language: 'fr' }).expect(400);
    await api().post('/api/v1/customer/language').auth(tok, { type: 'bearer' }).send({ language: 'am' }).expect(201);
    expect((await sql`select language from tc.customer where phone = '+251913600001'`)[0].language).toBe('am');
    await api().post('/api/v1/customer/language').send({ language: 'om' }).expect(401);
  });
});
