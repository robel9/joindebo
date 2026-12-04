/**
 * A shop that has not made its stamp card yet (no rule set) cannot give cards. Adding it from the wallet
 * used to answer "That card is already in your wallet" (have_card); joining from its QR said the same.
 * Now both say the shop is not ready (DECISIONS 2026-11-25).
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, resetDb, seedWorld, type World } from './harness';

describeDb('Shop without a stamp card yet', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let tok = '';
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    // Joins at Moka House (has a card); Sheba Salon (SHEB02) has no rule set yet.
    tok = (await api().post('/api/v1/auth/customer/join').send({ phone: '913800001', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('the wallet says the shop is not ready, not that the card is already there', async () => {
    const r = await api().post('/api/v1/customer/cards').auth(tok, { type: 'bearer' }).send({ shopCode: 'SHEB02', via: 'qr' }).expect(409);
    expect(r.body.error).toBe('shop_not_ready');
    // A card held already still says have_card.
    expect((await api().post('/api/v1/customer/cards').auth(tok, { type: 'bearer' }).send({ shopCode: 'MOKA01' }).expect(409)).body.error).toBe('have_card');
  });

  it('joining from that shop QR says it is not ready', async () => {
    const r = await api().post('/api/v1/auth/customer/join').send({ phone: '913800002', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'SHEB02' }).expect(201);
    expect(r.body).toMatchObject({ cardAdded: false, shopNotReady: true });
  });

  it('once the shop makes its card, adding works', async () => {
    await sql`insert into tc.rule_set (business_id, version, stamps_needed, ladder) values (${w.bizB}, 1, 6, ${sql.json([{ tier: 1, at: 6, reward: 'Free trim' }])})`;
    await api().post('/api/v1/customer/cards').auth(tok, { type: 'bearer' }).send({ shopCode: 'SHEB02' }).expect(201);
  });
});
