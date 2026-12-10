/**
 * Shop locations (DECISIONS 2026-12-10): every branch is pinned on the map by the owner, and
 * customers see Join Debo shops (only ours) on an OpenStreetMap map with directions.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

// Bole, near Edna Mall; Piassa; and a spot in Nairobi (outside Ethiopia).
const BOLE = { lat: 8.995617, lng: 38.789012 };
const PIASSA = { lat: 9.035801, lng: 38.752112 };
const NAIROBI = { lat: -1.286389, lng: 36.817223 };

describeDb('Shop locations: owners pin branches, customers see the map', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  let manager: string;
  const api = () => request(app.getHttpServer());
  async function business(phone: string) {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: phone.slice(4), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200)).body.accessToken as string;
  }
  const own = (t: string) => ({
    get: (p: string) => api().get('/api/v1/owner' + p).auth(t, { type: 'bearer' }),
    post: (p: string, body: object) => api().post('/api/v1/owner' + p).auth(t, { type: 'bearer' }).send(body),
  });
  const map = async () => (await api().get('/api/v1/shops/map').expect(200)).body as Array<Record<string, unknown>>;

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    owner = await business(w.owner.phone);
    manager = await business(w.manager.phone);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('a new shop must be pinned: Today lists every unpinned branch, for the owner only', async () => {
    const t = (await own(owner).get('/today').expect(200)).body;
    expect(t.needsLocation.map((b: { id: string }) => b.id).sort()).toEqual([w.branchA1, w.branchA2].sort());
    expect((await own(manager).get('/today').expect(200)).body.needsLocation).toEqual([]);
  });

  it('a branch named after the business is asked for its own name, even when pinned', async () => {
    const [b] = await sql<{ name: string }[]>`select b.name from tc.business b join tc.branch br on br.business_id = b.id where br.id = ${w.branchA2}`;
    const [old] = await sql<{ name: string }[]>`select name from tc.branch where id = ${w.branchA2}`;
    // As sign-up leaves it: the first branch carries the business name.
    await sql`update tc.branch set name = ${'  ' + b.name.toUpperCase()}, lat = ${PIASSA.lat}, lng = ${PIASSA.lng} where id = ${w.branchA2}`;
    let row = (await own(owner).get('/today').expect(200)).body.needsLocation.find((x: { id: string }) => x.id === w.branchA2);
    expect(row).toMatchObject({ named: false, lat: PIASSA.lat, lng: PIASSA.lng });
    // Naming it for its place (and pinning) in one save clears it.
    await own(owner).post(`/branches/${w.branchA2}`, { name: 'Piassa', ...PIASSA }).expect(201);
    row = (await own(owner).get('/today').expect(200)).body.needsLocation.find((x: { id: string }) => x.id === w.branchA2);
    expect(row).toBeUndefined();
    await sql`update tc.branch set name = ${old.name}, lat = null, lng = null where id = ${w.branchA2}`;
  });

  it('owner pins a branch; bad numbers and places outside Ethiopia are refused; managers cannot', async () => {
    await own(owner).post(`/branches/${w.branchA1}/location`, { lat: 'here', lng: 38.7 }).expect(400);
    await own(owner).post(`/branches/${w.branchA1}/location`, { lat: 9.03 }).expect(400);
    const far = await own(owner).post(`/branches/${w.branchA1}/location`, NAIROBI).expect(400);
    expect(far.body.error).toBe('outside_ethiopia');
    await own(manager).post(`/branches/${w.branchA1}/location`, PIASSA).expect(403);
    await own(owner).post(`/branches/${w.branchB1}/location`, PIASSA).expect(403);
    await own(owner).post(`/branches/${w.branchA1}/location`, { lat: 9.0358014444, lng: 38.7521129999 }).expect(201);
    const [b] = await sql<{ lat: number; lng: number }[]>`select lat, lng from tc.branch where id = ${w.branchA1}`;
    // Stored to 6 decimals (about 10 cm).
    expect(b).toEqual({ lat: 9.035801, lng: 38.752113 });
    const [a] = await sql`select 1 from tc.audit_log where type = 'branch.located' and detail->>'branchId' = ${w.branchA1}`;
    expect(a).toBeTruthy();
    expect((await own(owner).get('/today').expect(200)).body.needsLocation.map((x: { id: string }) => x.id)).toEqual([w.branchA2]);
    expect((await own(owner).get('/branches').expect(200)).body.find((x: { id: string }) => x.id === w.branchA1)).toMatchObject({ lat: 9.035801, lng: 38.752113 });
  });

  it('a new branch needs its pin; the branch form can move it later', async () => {
    const no = await own(owner).post('/branches', { name: 'CMC', address: 'CMC, Addis Ababa' }).expect(400);
    expect(no.body.error).toBe('need_location');
    await own(owner).post('/branches', { name: 'CMC', ...NAIROBI }).expect(400);
    const id = (await own(owner).post('/branches', { name: 'CMC', address: 'CMC, Addis Ababa', lat: 9.0212, lng: 38.8455 }).expect(201)).body.id;
    await own(owner).post(`/branches/${id}`, { name: 'CMC', lat: 9.0213 }).expect(400);
    await own(owner).post(`/branches/${id}`, { name: 'CMC', lat: 9.0213, lng: 38.8456 }).expect(201);
    // Saving without a location keeps it.
    await own(owner).post(`/branches/${id}`, { name: 'CMC Square' }).expect(201);
    const [b] = await sql<{ lat: number; lng: number }[]>`select lat, lng from tc.branch where id = ${id}`;
    expect(b).toEqual({ lat: 9.0213, lng: 38.8456 });
  });

  it('the map shows only pinned branches of open Join Debo shops, with what a customer needs', async () => {
    await own(owner).post(`/branches/${w.branchA2}/location`, BOLE).expect(201);
    let pins = await map();
    expect(pins.every((p) => p.shopCode === 'MOKA01')).toBe(true);
    const piassa = pins.find((p) => p.branch === 'Piassa');
    expect(piassa).toMatchObject({ name: 'Moka House', category: 'cafe', lat: 9.035801, lng: 38.752113, stampsNeeded: 8, reward: 'Free macchiato', closedForNow: false });
    expect(piassa).toHaveProperty('hours');
    // Nothing private: no people, phones of staff, ids or plan.
    expect(Object.keys(piassa!).sort()).toEqual(['address', 'branch', 'category', 'categoryOther', 'closedForNow', 'color', 'hours', 'lat', 'lng', 'logoUrl', 'name', 'reward', 'shopCode', 'stampsNeeded'].sort());

    // Sheba Salon is open but not pinned: absent. Once pinned, it shows.
    const ownerB = await business(w.ownerB.phone);
    await own(ownerB).post(`/branches/${w.branchB1}/location`, { lat: 8.9806, lng: 38.7578 }).expect(201);
    expect((await map()).some((p) => p.shopCode === 'SHEB02')).toBe(true);
    // A shop waiting for approval, paused or closed is hidden.
    for (const status of ['pending', 'paused', 'closed']) {
      await sql`update tc.business set status = ${status} where id = ${w.bizB}`;
      expect((await map()).some((p) => p.shopCode === 'SHEB02')).toBe(false);
    }
    await sql`update tc.business set status = 'trial' where id = ${w.bizB}`;
    expect((await map()).some((p) => p.shopCode === 'SHEB02')).toBe(true);

    // "Closed for now" stays on the map, marked; a branch closed for good is gone.
    await own(owner).post(`/branches/${w.branchA2}`, { closedForNow: true }).expect(201);
    pins = await map();
    expect(pins.find((p) => p.shopCode === 'MOKA01' && p.branch === 'Bole')).toMatchObject({ closedForNow: true });
    await sql`update tc.branch set status = 'closed' where id = ${w.branchA2}`;
    expect((await map()).some((p) => p.shopCode === 'MOKA01' && p.branch === 'Bole')).toBe(false);
    await sql`update tc.branch set status = 'active', closed_for_now = false where id = ${w.branchA2}`;
  });

  it('the business page gives each branch its pin, for exact directions', async () => {
    const { branches } = (await api().get('/api/v1/shops/MOKA01/details').expect(200)).body;
    expect(branches.find((b: { name: string }) => b.name === 'Piassa')).toMatchObject({ lat: 9.035801, lng: 38.752113 });
  });

  it('the database refuses half a location', async () => {
    await expect(sql`update tc.branch set lat = 9.01, lng = null where id = ${w.branchA1}`).rejects.toThrow(/branch_location_pair/);
  });
});
