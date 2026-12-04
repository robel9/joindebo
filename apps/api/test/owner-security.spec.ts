/**
 * OwnSecurity (owner board check, DECISIONS 2026-11-24): the PIN age line and the phones signed in, this one
 * first; signing out of the others leaves only this one.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner security screen', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  const api = () => request(app.getHttpServer());
  const signIn = async (ua: string) => {
    const s = await api().post('/api/v1/auth/business/signin').set('User-Agent', ua).send({ phone: w.owner.phone.slice(4), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').set('User-Agent', ua).send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.owner.phone) }).expect(200)).body.accessToken as string;
  };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('PIN age and phones signed in, this one first', async () => {
    await signIn('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
    const tok = await signIn('Mozilla/5.0 (Linux; Android 14; Pixel 8)');
    await sql`update tc.person set pin_set_at = now() - interval '10 days' where id = ${w.owner.id}`;
    const r = (await api().get('/api/v1/owner/security').auth(tok, { type: 'bearer' }).expect(200)).body;
    expect(r.pinAgeDays).toBe(10);
    expect(r).toHaveProperty('pinDays');
    expect(r.sessions).toHaveLength(2);
    expect(r.sessions[0]).toMatchObject({ current: true, device: 'android' });
    expect(r.sessions[1]).toMatchObject({ current: false, device: 'iphone', lastUsed: expect.any(String) });
    await api().post('/api/v1/owner/security/signout-others').auth(tok, { type: 'bearer' }).expect(201);
    expect((await api().get('/api/v1/owner/security').auth(tok, { type: 'bearer' }).expect(200)).body.sessions).toHaveLength(1);
  });

  it('date and time: local time in brackets is kept, and saving does not drop the language', async () => {
    const tok = await signIn('Mozilla/5.0 (Linux; Android 14)');
    await sql`update tc.person set prefs = prefs || '{"lang": "am"}'::jsonb where id = ${w.owner.id}`;
    await api().post('/api/v1/owner/prefs').auth(tok, { type: 'bearer' }).send({ calendar: 'eth', clock: '12', lt: false }).expect(201);
    expect((await api().get('/api/v1/owner/prefs').auth(tok, { type: 'bearer' }).expect(200)).body).toEqual({ calendar: 'eth', clock: '12', lt: false });
    const [p] = await sql<{ lang: string }[]>`select prefs ->> 'lang' as lang from tc.person where id = ${w.owner.id}`;
    expect(p.lang).toBe('am');
  });
});
