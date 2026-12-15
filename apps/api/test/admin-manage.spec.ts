/**
 * "Manage as owner" (DECISIONS 2026-12-15): an admin with the owner or support role opens the real
 * owner app for a business and can do what its owner does (menu, shop, card rules, team…). Every
 * change is logged with the admin as actor, and the owner's activity log shows it as Join Debo
 * support. The owner's own PIN, phone and signed-in phones stay out of reach, and signing out ends
 * only the admin's session, never the owner's.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { createAdmin } from '../src/admin/accounts';
import { totp } from '../src/admin/totp';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, migrateFresh, resetDb, seedWorld, type World } from './harness';

const PASSWORD = 'correct horse battery 7';

describeDb('Admin: manage a business as its owner', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  const api = () => request(app.getHttpServer());

  async function adminSignIn(email: string, role: 'owner' | 'finance' | 'support'): Promise<string> {
    await createAdmin(sql, { email, name: `Admin ${role}`, role, password: PASSWORD });
    const login = await api().post('/api/v1/admin/auth/login').send({ email, password: PASSWORD }).expect(200);
    const start = await api().post('/api/v1/admin/auth/setup/start').send({ ticket: login.body.ticket }).expect(200);
    return (await api().post('/api/v1/admin/auth/setup/finish').send({ ticket: login.body.ticket, code: totp(start.body.secret) }).expect(200)).body.accessToken;
  }
  async function ownerSignIn(phone: string): Promise<string> {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: phone.slice(4), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200)).body.accessToken;
  }
  /** Admin asks for a hand-off, then the owner app spends it for an owner session. */
  async function manage(adminToken: string, biz: string): Promise<{ accessToken: string; refreshToken: string }> {
    const h = await api().post(`/api/v1/admin/businesses/${biz}/manage`).auth(adminToken, { type: 'bearer' }).expect(201);
    expect(typeof h.body.ticket).toBe('string');
    return (await api().post('/api/v1/auth/business/admin-handoff').send({ ticket: h.body.ticket }).expect(200)).body;
  }
  const as = (tok: string) => ({
    get: (p: string) => api().get('/api/v1' + p).auth(tok, { type: 'bearer' }),
    post: (p: string, body: object = {}) => api().post('/api/v1' + p).auth(tok, { type: 'bearer' }).send(body),
  });
  const MENU = { enabled: true, sections: [{ name: 'Drinks', items: [{ name: 'Macchiato', price: '45', tags: [] }] }] };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
  });
  beforeEach(async () => {
    await migrateFresh(sql);
    w = await seedWorld(sql);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('acceptance: a support admin edits the menu as the owner; the log names the admin and the owner sees Join Debo support', async () => {
    const admin = await adminSignIn('help@temelash.et', 'support');
    const s = await manage(admin, w.bizA);

    const me = (await as(s.accessToken).get('/me').expect(200)).body;
    expect(me).toMatchObject({ actorType: 'owner', businessId: w.bizA, actingAdmin: 'Admin support' });

    await as(s.accessToken).post('/owner/menu', MENU).expect(201);
    expect((await api().get('/api/v1/shops/MOKA01').expect(200)).body.menu[0].items[0].name).toBe('Macchiato');

    const [admRow] = await sql<{ id: string }[]>`select id from tc.admin_user where email = 'help@temelash.et'`;
    const rows = await sql<{ actor_type: string; actor_id: string; type: string; detail: Record<string, unknown> }[]>`
      select actor_type, actor_id, type, detail from tc.audit_log where business_id = ${w.bizA} order by id`;
    expect(rows.find((r) => r.type === 'admin.managing_as_owner')).toMatchObject({ actor_type: 'admin', actor_id: admRow.id });
    const menuRow = rows.find((r) => r.type.startsWith('menu') || r.type.startsWith('shop.menu'));
    expect(menuRow).toMatchObject({ actor_type: 'admin', actor_id: admRow.id });
    expect(menuRow!.detail).toMatchObject({ asOwner: true });

    // The real owner's activity log shows the change by Join Debo support, not by themselves.
    const owner = await ownerSignIn(w.owner.phone);
    const log = (await as(owner).get('/owner/log').expect(200)).body as Array<{ actorType: string; type: string }>;
    expect(log.find((e) => e.type === menuRow!.type)).toMatchObject({ actorType: 'admin' });
  });

  it('owner-role admins may manage too; finance admins may not', async () => {
    await manage(await adminSignIn('boss@temelash.et', 'owner'), w.bizA);
    const finance = await adminSignIn('money@temelash.et', 'finance');
    await api().post(`/api/v1/admin/businesses/${w.bizA}/manage`).auth(finance, { type: 'bearer' }).expect(403);
  });

  it('a hand-off works once and only for the business it names', async () => {
    const admin = await adminSignIn('help@temelash.et', 'support');
    const h = await api().post(`/api/v1/admin/businesses/${w.bizB}/manage`).auth(admin, { type: 'bearer' }).expect(201);
    const s = (await api().post('/api/v1/auth/business/admin-handoff').send({ ticket: h.body.ticket }).expect(200)).body;
    await api().post('/api/v1/auth/business/admin-handoff').send({ ticket: h.body.ticket }).expect(401);
    expect((await as(s.accessToken).get('/me').expect(200)).body.businessId).toBe(w.bizB);
  });

  it("the owner's own PIN, phone and other phones stay blocked; the admin's session is not one of the owner's phones", async () => {
    const owner = await ownerSignIn(w.owner.phone);
    const s = await manage(await adminSignIn('help@temelash.et', 'support'), w.bizA);
    await as(s.accessToken).post('/owner/security/pin', { current: GOOD_PIN, pin: '739164' }).expect(403);
    await as(s.accessToken).post('/owner/phone/start', { phone: '911223344', pin: GOOD_PIN }).expect(403);
    await as(s.accessToken).post('/owner/security/signout-others').expect(403);
    const sec = (await as(owner).get('/owner/security').expect(200)).body;
    expect(sec.sessions).toHaveLength(1);
  });

  it("signing out ends only the admin's session; the owner stays signed in", async () => {
    const owner = await ownerSignIn(w.owner.phone);
    const s = await manage(await adminSignIn('help@temelash.et', 'support'), w.bizA);
    await as(s.accessToken).post('/auth/signout').expect(204);
    await as(s.accessToken).get('/me').expect(401);
    await as(owner).get('/me').expect(200);
  });

  it('refresh keeps the admin on the session; a disabled admin loses it', async () => {
    const s = await manage(await adminSignIn('help@temelash.et', 'support'), w.bizA);
    const next = (await api().post('/api/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200)).body;
    expect((await as(next.accessToken).get('/me').expect(200)).body.actingAdmin).toBe('Admin support');
    await sql`update tc.admin_user set status = 'disabled' where email = 'help@temelash.et'`;
    await as(next.accessToken).get('/me').expect(401);
    await api().post('/api/v1/auth/refresh').send({ refreshToken: next.refreshToken }).expect(401);
  });
});
