/**
 * Owner and manager sign-in asks the SMS code only on a new device (DECISIONS 2026-12-10).
 * After a confirmed code the answer carries a deviceToken; phone + PIN + that token signs in
 * without a code until it expires. The PIN is still checked; a PIN reset forgets every device.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { createAdmin } from '../src/admin/accounts';
import { totp } from '../src/admin/totp';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Trusted devices for business sign-in', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  const api = () => request(app.getHttpServer());
  const local = (e164: string) => e164.slice(4);
  const smsCount = async (phone: string) => Number((await sql`select count(*)::int as n from tc.sms_outbox where phone = ${phone}`)[0].n);

  /** Sign in with the code; returns the device secret the API hands out. */
  async function withCode(phone: string, pin = GOOD_PIN): Promise<string> {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: local(phone), pin }).expect(200);
    const v = await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200);
    expect(v.body.accessToken).toEqual(expect.any(String));
    expect(v.body.deviceToken).toEqual(expect.any(String));
    return v.body.deviceToken as string;
  }

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('the API role may read, add and update remembered devices (tests run as the table owner)', async () => {
    const [g] = await sql`select has_table_privilege('tc_app', 'tc.trusted_device', 'select') as s,
      has_table_privilege('tc_app', 'tc.trusted_device', 'insert') as i, has_table_privilege('tc_app', 'tc.trusted_device', 'update') as u,
      has_table_privilege('tc_app', 'tc.trusted_device', 'delete') as d`;
    expect(g).toEqual({ s: true, i: true, u: true, d: false });
  });

  it('a remembered device signs in with the PIN alone, and no code is sent', async () => {
    const [{ n: before0 }] = await sql`select count(*)::int as n from tc.audit_log where type = 'auth.signin' and detail->>'remembered' = 'true'`;
    const token = await withCode(w.owner.phone);
    const before = await smsCount(w.owner.phone);
    const r = await api().post('/api/v1/auth/business/signin').send({ phone: local(w.owner.phone), pin: GOOD_PIN, deviceToken: token }).expect(200);
    expect(r.body.accessToken).toEqual(expect.any(String));
    expect(r.body.ticket).toBeUndefined();
    expect(await smsCount(w.owner.phone)).toBe(before);
    const [d] = await sql`select token_hash, last_used_at from tc.trusted_device where person_id = ${w.owner.id}`;
    expect(d.token_hash).not.toBe(token);
    expect(d.last_used_at).not.toBeNull();
    const [{ n }] = await sql`select count(*)::int as n from tc.audit_log where type = 'auth.signin' and detail->>'remembered' = 'true'`;
    expect(n).toBe(before0 + 1);
  });

  it('the PIN is still checked on a remembered device', async () => {
    const token = await withCode(w.owner.phone);
    await api().post('/api/v1/auth/business/signin').send({ phone: local(w.owner.phone), pin: '000001', deviceToken: token }).expect(401);
  });

  it("another person's device secret, an unknown one or an expired one still asks for the code", async () => {
    const ownerToken = await withCode(w.owner.phone);
    const m = await api().post('/api/v1/auth/business/signin').send({ phone: local(w.manager.phone), pin: GOOD_PIN, deviceToken: ownerToken }).expect(200);
    expect(m.body.ticket).toEqual(expect.any(String));
    const u = await api().post('/api/v1/auth/business/signin').send({ phone: local(w.owner.phone), pin: GOOD_PIN, deviceToken: 'x'.repeat(43) }).expect(200);
    expect(u.body.ticket).toEqual(expect.any(String));
    await sql`update tc.trusted_device set expires_at = now() - interval '1 minute' where person_id = ${w.owner.id}`;
    const e = await api().post('/api/v1/auth/business/signin').send({ phone: local(w.owner.phone), pin: GOOD_PIN, deviceToken: ownerToken }).expect(200);
    expect(e.body.ticket).toEqual(expect.any(String));
  });

  it('a PIN reset forgets every remembered device', async () => {
    const token = await withCode(w.ownerB.phone);
    const start = await api().post('/api/v1/auth/business/forgot').send({ phone: local(w.ownerB.phone) }).expect(200);
    await api().post('/api/v1/auth/business/forgot/finish').send({ ticket: start.body.ticket, code: await lastSmsCode(sql, w.ownerB.phone), pin: '305718' }).expect(200);
    const r = await api().post('/api/v1/auth/business/signin').send({ phone: local(w.ownerB.phone), pin: '305718', deviceToken: token }).expect(200);
    expect(r.body.ticket).toEqual(expect.any(String));
  });

  it('sign-up remembers the device it was made on', async () => {
    const s = await api().post('/api/v1/auth/business/signup').send({ businessName: 'Bole Bakery', ownerName: 'Hana', phone: '962107744', agree: true, category: 'bakery' }).expect(200);
    const v = await api().post('/api/v1/auth/business/signup/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, '+251962107744') }).expect(200);
    const done = await api().post('/api/v1/auth/business/signup/pin').send({ ticket: v.body.ticket, pin: '305718' }).expect(201);
    expect(done.body.deviceToken).toEqual(expect.any(String));
    const r = await api().post('/api/v1/auth/business/signin').send({ phone: '962107744', pin: '305718', deviceToken: done.body.deviceToken }).expect(200);
    expect(r.body.accessToken).toEqual(expect.any(String));
  });

  it("an 'Other' business keeps what the owner typed", async () => {
    await api().post('/api/v1/auth/business/signup').send({ businessName: 'Kidus Gym', ownerName: 'Abel', phone: '962107755', agree: true, category: 'other', categoryOther: 'x' }).expect(400);
    const s = await api().post('/api/v1/auth/business/signup').send({ businessName: 'Kidus Gym', ownerName: 'Abel', phone: '962107755', agree: true, category: 'other', categoryOther: ' Gym ' }).expect(200);
    const v = await api().post('/api/v1/auth/business/signup/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, '+251962107755') }).expect(200);
    await api().post('/api/v1/auth/business/signup/pin').send({ ticket: v.body.ticket, pin: '305718' }).expect(201);
    const [b] = await sql`select category, category_other from tc.business where name = 'Kidus Gym'`;
    expect(b).toMatchObject({ category: 'other', category_other: 'Gym' });
  });

  it("the typed kind reaches the shop page and the admin's lists", async () => {
    const s = await api().post('/api/v1/auth/business/signup').send({ businessName: 'Kidus Gym', ownerName: 'Abel', phone: '962107766', agree: true, category: 'other', categoryOther: 'Gym' }).expect(200);
    const v = await api().post('/api/v1/auth/business/signup/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, '+251962107766') }).expect(200);
    await api().post('/api/v1/auth/business/signup/pin').send({ ticket: v.body.ticket, pin: '305718' }).expect(201);
    const [b] = await sql<{ id: string; shop_code: string }[]>`select id, shop_code from tc.business where name = 'Kidus Gym'`;
    const [rq] = await sql<{ id: string }[]>`select id from tc.request where business_id = ${b.id} order by created_at limit 1`;

    await sql`update tc.business set status = 'trial' where id = ${b.id}`;
    const page = await api().get(`/api/v1/shops/${b.shop_code}/details`).expect(200);
    expect(page.body).toMatchObject({ category: 'other', categoryOther: 'Gym' });

    await createAdmin(sql, { email: 'kind@temelash.et', name: 'kind', role: 'owner', password: 'correct horse battery 7' });
    const login = await api().post('/api/v1/admin/auth/login').send({ email: 'kind@temelash.et', password: 'correct horse battery 7' }).expect(200);
    const start = await api().post('/api/v1/admin/auth/setup/start').send({ ticket: login.body.ticket }).expect(200);
    const done = await api().post('/api/v1/admin/auth/setup/finish').send({ ticket: login.body.ticket, code: totp(start.body.secret) }).expect(200);
    const get = (p: string) => api().get('/api/v1/admin' + p).auth(done.body.accessToken, { type: 'bearer' }).expect(200);
    const list = (await get('/businesses?q=Kidus')).body as Array<{ name: string; categoryOther: string | null }>;
    expect(list.find((r) => r.name === 'Kidus Gym')?.categoryOther).toBe('Gym');
    expect((await get(`/businesses/${b.id}`)).body).toMatchObject({ categoryOther: 'Gym' });
    expect((await get(`/requests/${rq.id}`)).body).toMatchObject({ categoryOther: 'Gym' });
  });
});
