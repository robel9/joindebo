/**
 * BusinessPage board (Main) with the owner's Details and Branch form (Owner board): the shop phone
 * and each branch's phone, so customers can tap Call. DECISIONS 2026-11-24.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Business page: shop and branch phones', () => {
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
  const page = async () => (await api().get('/api/v1/shops/MOKA01/details').expect(200)).body;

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

  it('no phone yet: the page has none and Details shows the saved city', async () => {
    expect((await page()).phone).toBeNull();
    expect((await own(owner).get('/shop').expect(200)).body).toMatchObject({ phone: null, city: 'Addis Ababa' });
  });

  it('owner saves the shop phone; a bad one is refused; empty clears it', async () => {
    await own(owner).post('/shop', { name: 'Moka House', city: 'Bole, Addis Ababa', phone: 'call me' }).expect(400);
    await own(owner).post('/shop', { name: 'Moka House', city: 'Bole, Addis Ababa', phone: '123' }).expect(400);
    await own(owner).post('/shop', { name: 'Moka House', city: 'Bole, Addis Ababa', phone: ' +251 11 123 4501 ' }).expect(201);
    expect(await page()).toMatchObject({ phone: '+251 11 123 4501', city: 'Bole, Addis Ababa' });
    // Leaving the phone out keeps it; an empty one clears it.
    await own(owner).post('/shop', { name: 'Moka House', city: 'Bole, Addis Ababa' }).expect(201);
    expect((await page()).phone).toBe('+251 11 123 4501');
    await own(owner).post('/shop', { name: 'Moka House', city: 'Bole, Addis Ababa', phone: '' }).expect(201);
    expect((await page()).phone).toBeNull();
    await own(owner).post('/shop', { name: 'Moka House', city: 'Bole, Addis Ababa', phone: '0911234501' }).expect(201);
  });

  it('branches carry their own phone, shown on the page', async () => {
    await own(owner).post(`/branches/${w.branchA1}`, { phone: 'nope' }).expect(400);
    await own(owner).post(`/branches/${w.branchA1}`, { phone: '+251 91 200 5566' }).expect(201);
    const created = (await own(owner).post('/branches', { name: 'CMC', address: 'CMC, Addis Ababa', phone: '0912005577', lat: 9.0212, lng: 38.8455 }).expect(201)).body.id;
    const { branches } = await page();
    expect(branches.find((b: { name: string }) => b.name === 'Piassa')).toMatchObject({ phone: '+251 91 200 5566' });
    expect(branches.find((b: { name: string }) => b.name === 'CMC')).toMatchObject({ phone: '0912005577', address: 'CMC, Addis Ababa' });
    expect((await own(owner).get('/branches').expect(200)).body.find((b: { id: string }) => b.id === created)).toMatchObject({ phone: '0912005577' });
    // Saving a branch without a phone keeps it; an empty one clears it.
    await own(owner).post(`/branches/${created}`, { name: 'CMC' }).expect(201);
    expect((await page()).branches.find((b: { name: string }) => b.name === 'CMC').phone).toBe('0912005577');
    await own(owner).post(`/branches/${created}`, { phone: '' }).expect(201);
    expect((await page()).branches.find((b: { name: string }) => b.name === 'CMC').phone).toBeNull();
  });

  it('closed for now: shown on the business page and in the owner list, with the people at each branch', async () => {
    await own(owner).post(`/branches/${w.branchA1}`, { closedForNow: 'yes' }).expect(400);
    await own(owner).post(`/branches/${w.branchA1}`, { closedForNow: true }).expect(201);
    expect((await page()).branches.find((b: { name: string }) => b.name === 'Piassa')).toMatchObject({ closedForNow: true });
    const list = (await own(owner).get('/branches').expect(200)).body;
    expect(list.find((b: { id: string }) => b.id === w.branchA1)).toMatchObject({ closedForNow: true, people: expect.arrayContaining([expect.any(String)]) });
    // Nothing else changes: the cashier at Piassa still signs in.
    await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(200);
    await own(owner).post(`/branches/${w.branchA1}`, { closedForNow: false }).expect(201);
    expect((await page()).branches.find((b: { name: string }) => b.name === 'Piassa').closedForNow).toBe(false);
  });

  it('managers cannot change the shop phone', async () => {
    await own(manager).post('/shop', { name: 'Moka House', phone: '0911111111' }).expect(403);
    expect((await page()).phone).toBe('0911234501');
  });
});
