/**
 * OwnStaffNew (add and edit) and OwnStaffPin (owner board check, DECISIONS 2026-11-24): a person can work at
 * several branches with their own hourly limit; owners change role, branches and limit; managers only for
 * cashiers of their branch; "Text the PIN and link" sends the temporary PIN shown on screen to the person.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Owner staff add, edit and temporary PIN text', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  let manager: string;
  const api = () => request(app.getHttpServer());
  const as = (tok: string, p: string, body: object) => api().post('/api/v1/owner' + p).auth(tok, { type: 'bearer' }).send(body);
  const branchesOf = async (id: string) => (await sql<{ branch_id: string }[]>`select branch_id from tc.person_branch where person_id = ${id} order by branch_id`).map((r) => r.branch_id);
  const signIn = async (phone: string) => {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: phone.slice(4), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200)).body.accessToken as string;
  };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    owner = await signIn(w.owner.phone);
    manager = await signIn(w.manager.phone);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  let newId = '';
  let temp = '';

  it('adds a cashier at two branches with an own hourly limit', async () => {
    const r = await as(owner, '/team', { name: 'Selam W.', phone: '911300001', role: 'staff', branchIds: [w.branchA1, w.branchA2], limit: 30 }).expect(201);
    newId = r.body.id;
    temp = r.body.tempPin;
    expect(temp).toMatch(/^\d{6}$/);
    expect(await branchesOf(newId)).toEqual([w.branchA1, w.branchA2].sort());
    const [p] = await sql<{ hourly_stamp_limit: number | null }[]>`select hourly_stamp_limit from tc.person where id = ${newId}`;
    expect(p.hourly_stamp_limit).toBe(30);
  });

  it('refuses no branch, or a branch of another business', async () => {
    expect((await as(owner, '/team', { name: 'No Branch', phone: '911300002', role: 'staff', branchIds: [] }).expect(400)).body.error).toBe('need_branch');
    const [other] = await sql<{ id: string }[]>`select id from tc.branch where business_id = ${w.bizB} limit 1`;
    if (other) await as(owner, '/team', { name: 'Wrong Shop', phone: '911300003', role: 'staff', branchIds: [other.id] }).expect(400);
  });

  it('texts the temporary PIN and the staff link to the person, only while that PIN is the one to change', async () => {
    expect((await as(owner, `/team/${newId}/text-pin`, { pin: '000000' === temp ? '111111' : '000000' }).expect(400)).body.error).toBe('bad_pin');
    await as(owner, `/team/${newId}/text-pin`, { pin: temp }).expect(201);
    const [m] = await sql<{ body: string; template: string }[]>`select body, template from tc.sms_outbox where phone = '+251911300001' order by created_at desc limit 1`;
    expect(m.template).toBe('staff_pin');
    expect(m.body).toContain(temp);
    expect(m.body).toContain('/staff');
    await sql`update tc.person set pin_must_change = false where id = ${newId}`;
    expect((await as(owner, `/team/${newId}/text-pin`, { pin: temp }).expect(409)).body.error).toBe('pin_changed');
    // A manager's text points at the owner app.
    const m2 = await as(owner, '/team', { name: 'Abebe K.', phone: '911300004', role: 'manager', branchIds: [w.branchA2] }).expect(201);
    await as(owner, `/team/${m2.body.id}/text-pin`, { pin: m2.body.tempPin }).expect(201);
    const [mm] = await sql<{ body: string }[]>`select body from tc.sms_outbox where phone = '+251911300004' order by created_at desc limit 1`;
    expect(mm.body).toContain('/owner');
  });

  it('owner changes role, branches and limit; sessions end so the new role applies', async () => {
    const tok = (await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(200)).body.accessToken;
    await as(owner, `/team/${w.staff.id}/edit`, { role: 'manager', branchIds: [w.branchA2], limit: null }).expect(201);
    const [p] = await sql<{ role: string; hourly_stamp_limit: number | null }[]>`select role, hourly_stamp_limit from tc.person where id = ${w.staff.id}`;
    expect(p).toMatchObject({ role: 'manager', hourly_stamp_limit: null });
    expect(await branchesOf(w.staff.id)).toEqual([w.branchA2]);
    await api().get('/api/v1/staff/me').auth(tok, { type: 'bearer' }).expect(401);
    expect((await sql`select 1 from tc.audit_log where type = 'team.changed'`).length).toBe(1);
    // Back to a cashier at the first branch for the manager checks.
    await as(owner, `/team/${w.staff.id}/edit`, { role: 'staff', branchIds: [w.branchA1] }).expect(201);
  });

  it('a manager edits only cashiers of their branch, never makes a manager, never adds another branch', async () => {
    await as(manager, `/team/${w.staff.id}/edit`, { role: 'staff', branchIds: [w.branchA1], limit: 12 }).expect(201);
    await as(manager, `/team/${w.staff.id}/edit`, { role: 'manager', branchIds: [w.branchA1] }).expect(403);
    await as(manager, `/team/${w.staff.id}/edit`, { role: 'staff', branchIds: [w.branchA1, w.branchA2] }).expect(403);
    await as(manager, `/team/${w.manager.id}/edit`, { role: 'staff', branchIds: [w.branchA1] }).expect(403);
  });
});
