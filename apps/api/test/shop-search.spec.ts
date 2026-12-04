/**
 * Customer wallet "Find a shop" (DECISIONS 2026-11-25): the shop code or part of the shop's name finds open
 * shops (trial or active); each result opens that shop's page. Paused or closed shops are not listed.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { createTestApp, describeDb, resetDb, seedWorld, type World } from './harness';

describeDb('Shop search', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  const find = async (q: string) => (await request(app.getHttpServer()).get('/api/v1/shops').query({ q }).expect(200)).body as Array<{ name: string; shopCode: string }>;

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('finds a shop by its code, any case', async () => {
    expect((await find('moka01')).map((s) => s.shopCode)).toEqual(['MOKA01']);
  });

  it('finds shops by part of the name', async () => {
    const r = await find('sheba');
    expect(r).toEqual([expect.objectContaining({ name: 'Sheba Salon', shopCode: 'SHEB02' })]);
  });

  it('needs two letters, and lists no paused shop', async () => {
    expect(await find('m')).toEqual([]);
    await sql`update tc.business set status = 'paused' where id = ${w.bizB}`;
    expect(await find('sheba')).toEqual([]);
  });
});
