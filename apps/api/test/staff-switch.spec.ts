/**
 * StaffPickShop and StaffMenuMulti "Switch shop" (Open 5, DECISIONS 2026-11-25): one phone works at several
 * places (branches of one business, or other businesses). Sign-in lists the places this PIN opens, with
 * each shop's colour; the menu switches between exactly those places without the PIN again.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, resetDb, seedWorld, type World } from './harness';

describeDb('Staff at more than one place', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let tok = '';
  let refresh = '';
  let placeB = '';
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    // The cashier also works at Moka House's second branch, and at Sheba Salon with the same PIN.
    await sql`insert into tc.person_branch (person_id, branch_id) values (${w.staff.id}, ${w.branchA2})`;
    const [b] = await sql<{ id: string }[]>`
      insert into tc.person (business_id, phone, name, role, pin_hash, pin_set_at, pin_must_change)
      select ${w.bizB}, phone, 'Cashier at Sheba', 'staff', pin_hash, now(), false from tc.person where id = ${w.staff.id} returning id`;
    await sql`insert into tc.person_branch (person_id, branch_id) values (${b.id}, ${w.branchB1})`;
    placeB = `${b.id}:${w.branchB1}`;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('sign-in lists every place the PIN opens, with the shop colour; picking one signs in there', async () => {
    const s = (await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(200)).body;
    expect(s.next).toBe('pick_shop');
    expect(s.shops).toHaveLength(3);
    expect(s.shops[0]).toMatchObject({ businessName: expect.any(String), branchName: expect.any(String), color: expect.stringMatching(/^#/) });
    const first = s.shops.find((x: { choice: string }) => x.choice === `${w.staff.id}:${w.branchA1}`);
    const r = (await api().post('/api/v1/auth/staff/pick').send({ ticket: s.ticket, choice: first.choice }).expect(200)).body;
    tok = r.accessToken;
    refresh = r.refreshToken;
  });

  it('the menu lists the same places, this one marked', async () => {
    const p = (await api().get('/api/v1/staff/places').auth(tok, { type: 'bearer' }).expect(200)).body;
    expect(p).toHaveLength(3);
    expect(p.filter((x: { current: boolean }) => x.current)).toEqual([expect.objectContaining({ choice: `${w.staff.id}:${w.branchA1}` })]);
  });

  it('switching to another business needs no PIN and keeps the list; the old session ends', async () => {
    const r = (await api().post('/api/v1/staff/switch').auth(tok, { type: 'bearer' }).send({ choice: placeB }).expect(200)).body;
    const me = (await api().get('/api/v1/staff/me').auth(r.accessToken, { type: 'bearer' }).expect(200)).body;
    expect(me.businessName).toBe('Sheba Salon');
    expect((await api().get('/api/v1/staff/places').auth(r.accessToken, { type: 'bearer' }).expect(200)).body).toHaveLength(3);
    await api().post('/api/v1/auth/refresh').send({ refreshToken: refresh }).expect(401);
    // A renewed session keeps the list too.
    const again = (await api().post('/api/v1/auth/refresh').send({ refreshToken: r.refreshToken }).expect(200)).body;
    expect((await api().get('/api/v1/staff/places').auth(again.accessToken, { type: 'bearer' }).expect(200)).body).toHaveLength(3);
    tok = again.accessToken;
  });

  it('a place the PIN did not open cannot be switched to', async () => {
    const [x] = await sql<{ id: string }[]>`insert into tc.branch (business_id, name) values (${w.bizB}, 'Kazanchis') returning id`;
    await api().post('/api/v1/staff/switch').auth(tok, { type: 'bearer' }).send({ choice: `${w.staff.id}:${x.id}` }).expect(403);
  });

  it('one place only: no list, no switching', async () => {
    const [p] = await sql<{ id: string }[]>`insert into tc.person (business_id, phone, name, role, pin_hash, pin_set_at, pin_must_change)
      select ${w.bizA}, '+251911300099', 'Solo', 'staff', pin_hash, now(), false from tc.person where id = ${w.staff.id} returning id`;
    await sql`insert into tc.person_branch (person_id, branch_id) values (${p.id}, ${w.branchA1})`;
    const solo = (await api().post('/api/v1/auth/staff/signin').send({ phone: '911300099', pin: GOOD_PIN }).expect(200)).body;
    expect((await api().get('/api/v1/staff/places').auth(solo.accessToken, { type: 'bearer' }).expect(200)).body).toEqual([]);
    await api().post('/api/v1/staff/switch').auth(solo.accessToken, { type: 'bearer' }).send({ choice: placeB }).expect(403);
  });
});
