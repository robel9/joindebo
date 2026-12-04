/**
 * OwnTeam / OwnStaffDetail (owner board check, DECISIONS 2026-11-24): each person's status (Active, Not
 * signed in yet, Locked, Turned off), stamps today, last seen; staff detail figures and latest activity;
 * turning access back on and signing out of all phones.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner team', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  const api = () => request(app.getHttpServer());
  const get = (p: string) => api().get('/api/v1/owner' + p).auth(owner, { type: 'bearer' });
  const post = (p: string) => api().post('/api/v1/owner' + p).auth(owner, { type: 'bearer' }).send({});
  const staffRow = async () => (await get('/team').expect(200)).body.find((p: { id: string }) => p.id === w.staff.id);
  const staffSignIn = () => api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN });

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: w.owner.phone.slice(4), pin: GOOD_PIN }).expect(200);
    owner = (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, w.owner.phone) }).expect(200)).body.accessToken;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('a cashier who never signed in is "invited"; after signing in, active with last seen and branch names', async () => {
    expect(await staffRow()).toMatchObject({ state: 'invited', lastSeen: null, stampsToday: 0, branchNames: ['Piassa'] });
    await staffSignIn().expect(200);
    expect(await staffRow()).toMatchObject({ state: 'active', lastSeen: expect.any(String) });
  });

  it('activity: stamps today and this week, share typed by hand, latest activity', async () => {
    const [c] = await sql<{ id: string }[]>`insert into tc.customer (phone, pin_hash, language) values ('+251913400001', 'x', 'en') returning id`;
    const [card] = await sql<{ id: string }[]>`insert into tc.card (customer_id, business_id, rule_set_id) select ${c.id}, ${w.bizA}, id from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1 returning id`;
    for (const m of ['scan', 'scan', 'typed']) {
      await sql`insert into tc.stamp (card_id, person_id, branch_id, kind, method, needs_approval, at) values (${card.id}, ${w.staff.id}, ${w.branchA1}, 'add', ${m}, false, now())`;
    }
    const act = (await get(`/team/${w.staff.id}/activity`).expect(200)).body;
    expect(act).toMatchObject({ today: 3, week: 3, handPct: 33 });
    expect(act.recent).toHaveLength(3);
    expect(act.recent[0]).toMatchObject({ branch: 'Piassa', phone: expect.stringContaining('••') });
    expect((await staffRow()).stampsToday).toBe(3);
  });

  it('locked shows as locked', async () => {
    await sql`update tc.person set locked_until = now() + interval '10 minutes' where id = ${w.staff.id}`;
    expect((await staffRow()).state).toBe('locked');
    await post(`/team/${w.staff.id}/unlock`).expect(201);
  });

  it('sign out of all phones ends every session; the PIN still works', async () => {
    const tok = (await staffSignIn().expect(200)).body.accessToken;
    await api().get('/api/v1/staff/me').auth(tok, { type: 'bearer' }).expect(200);
    await post(`/team/${w.staff.id}/signout-all`).expect(201);
    await api().get('/api/v1/staff/me').auth(tok, { type: 'bearer' }).expect(401);
    await staffSignIn().expect(200);
  });

  it('turned off stays in the list as off and cannot sign in; turning it back on lets them in', async () => {
    await post(`/team/${w.staff.id}/remove`).expect(201);
    expect((await staffRow()).state).toBe('off');
    expect((await staffSignIn()).status).not.toBe(200);
    await post(`/team/${w.staff.id}/enable`).expect(201);
    expect((await staffRow()).state).toBe('active');
    await staffSignIn().expect(200);
    const logs = (await sql<{ type: string }[]>`select type from tc.audit_log where type in ('team.enabled', 'team.signed_out')`).map((l) => l.type).sort();
    expect(logs).toEqual(['team.enabled', 'team.signed_out']);
  });
});
