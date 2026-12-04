/**
 * OwnStaffDetail "Delete" (DECISIONS 2026-11-25): a person whose access is turned off can be deleted. They
 * leave the team list for good and cannot sign in; their stamps, rewards and log stay. Adding the same
 * number again gives a fresh account on the same person, so their old history stays with them.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner deletes a team member', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  const api = () => request(app.getHttpServer());
  const post = (p: string, body: object = {}) => api().post('/api/v1/owner' + p).auth(owner, { type: 'bearer' }).send(body);
  const team = async (off = true) => (await api().get('/api/v1/owner/team' + (off ? '?off=1' : '')).auth(owner, { type: 'bearer' }).expect(200)).body as Array<{ id: string }>;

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

  it('only a turned-off person can be deleted', async () => {
    expect((await post(`/team/${w.staff.id}/delete`).expect(409)).body.error).toBe('turn_off_first');
  });

  it('deleted: gone from the team, cannot sign in, history kept and logged', async () => {
    const [c] = await sql<{ id: string }[]>`insert into tc.customer (phone, pin_hash, language) values ('+251913900001', 'x', 'en') returning id`;
    const [card] = await sql<{ id: string }[]>`insert into tc.card (customer_id, business_id, rule_set_id) select ${c.id}, ${w.bizA}, id from tc.rule_set where business_id = ${w.bizA} order by version desc limit 1 returning id`;
    await sql`insert into tc.stamp (card_id, person_id, branch_id, kind, method, needs_approval) values (${card.id}, ${w.staff.id}, ${w.branchA1}, 'add', 'scan', false)`;
    await post(`/team/${w.staff.id}/remove`).expect(201);
    expect((await team()).map((p) => p.id)).toContain(w.staff.id);
    await post(`/team/${w.staff.id}/delete`).expect(201);
    expect((await team()).map((p) => p.id)).not.toContain(w.staff.id);
    await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(401);
    expect((await sql`select 1 from tc.stamp where person_id = ${w.staff.id}`).length).toBe(1);
    expect((await sql`select 1 from tc.audit_log where type = 'team.deleted'`).length).toBe(1);
    // Again: nothing left to delete.
    await post(`/team/${w.staff.id}/delete`).expect(403); // gone: as for anyone not on this team
  });

  it('the same number can be added again; the old history stays with that person', async () => {
    const r = await post('/team', { name: 'Back Again', phone: w.staff.phone.slice(4), role: 'staff', branchIds: [w.branchA1] }).expect(201);
    expect(r.body.id).toBe(w.staff.id);
    const [p] = await sql<{ status: string; name: string; pin_must_change: boolean }[]>`select status, name, pin_must_change from tc.person where id = ${w.staff.id}`;
    expect(p).toMatchObject({ status: 'active', name: 'Back Again', pin_must_change: true });
    expect((await team(false)).map((x) => x.id)).toContain(w.staff.id);
  });
});
