/**
 * Extra free gifts (OwnGifts and the Main board's "EXTRA FREE GIFTS"; DECISIONS 2026-11-24): the owner
 * offers a gift for following their pages and one for a Google review. As on the boards, the customer
 * follows every page the owner turned on, then shows the card to staff, who check the follow when they
 * scan it and approve the gift (DECISIONS 2026-11-25); the review = "Write a Google review", then "I showed
 * the waiter". Each customer gets each gift once per shop.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { cardCode, minuteOf } from '@temelash/codes';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Extra free gifts', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let owner: string;
  let manager: string;
  let customer: string;
  let staff: string;
  const api = () => request(app.getHttpServer());
  async function business(phone: string) {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: phone.slice(4), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200)).body.accessToken as string;
  }
  const own = (t: string) => ({
    get: () => api().get('/api/v1/owner/gifts').auth(t, { type: 'bearer' }),
    save: (body: object) => api().post('/api/v1/owner/gifts').auth(t, { type: 'bearer' }).send(body),
  });
  const card = async (tok = customer) => (await api().get('/api/v1/customer/cards').auth(tok, { type: 'bearer' }).expect(200)).body.find((c: { shop: { shopCode: string } }) => c.shop.shopCode === 'MOKA01');
  const follow = async (page: string, code: number, tok = customer) => (await api().post(`/api/v1/customer/cards/${(await card(tok)).id}/gifts/follow`).auth(tok, { type: 'bearer' }).send({ page }).expect(code)).body;
  const scan = async () => {
    const c = await card();
    return (await api().post('/api/v1/staff/scan').auth(staff, { type: 'bearer' }).send({ code: (await cardCode(c.qr.secret, c.shop.shopCode, c.qr.short, minuteOf(Date.now()))).qr }).expect(200)).body;
  };
  const review = async (step: string, code: number, tok = customer) => (await api().post(`/api/v1/customer/cards/${(await card(tok)).id}/gifts/review`).auth(tok, { type: 'bearer' }).send({ step }).expect(code)).body;

  const SETUP = {
    follow: { on: true, gift: 'Free soft drink', pages: { instagram: 'instagram.com/mokahouse', telegram: 'https://t.me/mokahouse', facebook: '', tiktok: 'tiktok.com/@mokahouse' } },
    review: { on: true, gift: 'Free dessert', link: 'g.page/r/mokahouse/review' },
  };

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    owner = await business(w.owner.phone);
    manager = await business(w.manager.phone);
    staff = (await api().post('/api/v1/auth/staff/signin').send({ phone: w.staff.phone.slice(4), pin: GOOD_PIN }).expect(200)).body.accessToken;
    customer = (await api().post('/api/v1/auth/customer/join').send({ phone: '913700001', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('starts off: no gifts on the card', async () => {
    expect((await own(owner).get().expect(200)).body).toMatchObject({ follow: { on: false }, review: { on: false } });
    expect((await card()).gifts).toEqual({ follow: null, review: null });
  });

  it('owner sets both gifts; links are checked and made https', async () => {
    await own(owner).save({ ...SETUP, follow: { ...SETUP.follow, gift: '' } }).expect(400); // a gift name is needed when on
    await own(owner).save({ ...SETUP, follow: { ...SETUP.follow, pages: { instagram: 'evil.example.com/x' } } }).expect(400); // not Instagram
    await own(owner).save({ ...SETUP, follow: { ...SETUP.follow, pages: {} } }).expect(400); // at least one page
    await own(owner).save({ ...SETUP, review: { ...SETUP.review, link: 'bit.ly/abc' } }).expect(400); // not a Google link
    await own(owner).save({ ...SETUP, follow: { ...SETUP.follow, gift: 'x'.repeat(41) } }).expect(400);
    await own(manager).save(SETUP).expect(403);
    await own(owner).save(SETUP).expect(201);
    const g = (await own(owner).get().expect(200)).body;
    expect(g.follow.pages).toEqual({ instagram: 'https://instagram.com/mokahouse', telegram: 'https://t.me/mokahouse', tiktok: 'https://tiktok.com/@mokahouse' });
    expect(g.review).toMatchObject({ on: true, gift: 'Free dessert', link: 'https://g.page/r/mokahouse/review' });
    expect((await own(manager).get().expect(200)).body.follow.on).toBe(true); // managers may look
  });

  it('the card shows the gifts, pages in a fixed order', async () => {
    const { gifts } = await card();
    expect(gifts.follow).toEqual({ gift: 'Free soft drink', claimed: false, waiting: false, pages: [
      { id: 'instagram', url: 'https://instagram.com/mokahouse', done: false },
      { id: 'telegram', url: 'https://t.me/mokahouse', done: false },
      { id: 'tiktok', url: 'https://tiktok.com/@mokahouse', done: false },
    ] });
    expect(gifts.review).toEqual({ gift: 'Free dessert', url: 'https://g.page/r/mokahouse/review', stage: 'todo' });
  });

  it('following every page waits for staff; staff see it on the scan and approve it once; it shows in history', async () => {
    await follow('facebook', 400); // not one of the shop's pages
    await follow('instagram', 201);
    await follow('instagram', 201); // again: no change
    expect((await card()).gifts.follow).toMatchObject({ claimed: false, waiting: false });
    expect((await scan()).gifts).toEqual([]);
    await follow('telegram', 201);
    const last = await follow('tiktok', 201);
    expect(last.follow).toMatchObject({ claimed: false, waiting: true });
    expect((await card()).gifts.follow.pages.every((p: { done: boolean }) => p.done)).toBe(true);
    // The cashier scans the card: the follow gift is waiting, with the pages to check.
    const seen = (await scan()).gifts;
    expect(seen).toEqual([{ id: expect.any(String), kind: 'follow', gift: 'Free soft drink', pages: ['instagram', 'telegram', 'tiktok'] }]);
    // A gift of another shop is not this cashier's to approve.
    const [other] = await sql<{ id: string }[]>`insert into tc.gift_claim (business_id, customer_id, kind, pages, stage) select ${w.bizB}, customer_id, 'follow', pages, 'waiting' from tc.gift_claim where id = ${seen[0].id} returning id`;
    await api().post(`/api/v1/staff/gifts/${other.id}/approve`).auth(staff, { type: 'bearer' }).expect(404);
    const ok = await api().post(`/api/v1/staff/gifts/${seen[0].id}/approve`).auth(staff, { type: 'bearer' }).expect(201);
    expect(ok.body).toMatchObject({ gift: 'Free soft drink' });
    await api().post(`/api/v1/staff/gifts/${seen[0].id}/approve`).auth(staff, { type: 'bearer' }).expect(409); // once
    expect((await card()).gifts.follow).toMatchObject({ claimed: true, waiting: false });
    expect((await scan()).gifts).toEqual([]);
    const [row] = await sql<{ approved_by: string }[]>`select approved_by from tc.gift_claim where id = ${seen[0].id}`;
    expect(row.approved_by).toBe(w.staff.id);
    const hist = (await api().get('/api/v1/customer/history').auth(customer, { type: 'bearer' }).expect(200)).body;
    expect(hist.filter((h: { type: string }) => h.type === 'bonus')).toEqual([expect.objectContaining({ kind: 'follow', reward: 'Free soft drink', shop: 'Moka House' })]);
  });

  it('the review: write, then show; showing first is refused', async () => {
    await review('shown', 409);
    await review('start', 201);
    expect((await card()).gifts.review.stage).toBe('pending');
    await review('shown', 201);
    expect((await card()).gifts.review.stage).toBe('claimed');
    await review('start', 201); // after claiming nothing changes
    expect((await card()).gifts.review.stage).toBe('claimed');
    const hist = (await api().get('/api/v1/customer/history').auth(customer, { type: 'bearer' }).expect(200)).body;
    expect(hist.filter((h: { type: string }) => h.type === 'bonus').map((h: { kind: string }) => h.kind).sort()).toEqual(['follow', 'review']);
  });

  it('owner sees the counts; a gift changed later keeps what the customer claimed', async () => {
    expect((await own(owner).get().expect(200)).body.stats).toEqual({ followed: 1, followGiven: 1, reviewsShown: 1, reviewGiven: 1 });
    await own(owner).save({ ...SETUP, follow: { ...SETUP.follow, gift: 'Free cake' } }).expect(201);
    const hist = (await api().get('/api/v1/customer/history').auth(customer, { type: 'bearer' }).expect(200)).body;
    expect(hist.find((h: { kind: string }) => h.kind === 'follow').reward).toBe('Free soft drink');
    const logs = await sql<{ type: string }[]>`select type from tc.audit_log where business_id = ${w.bizA} and type like 'gift.%' order by id`;
    expect(logs.map((l) => l.type)).toEqual(['gift.settings', 'gift.approved', 'gift.claimed', 'gift.settings']);
  });

  it('off hides them; another shop customer cannot touch this card', async () => {
    const other = (await api().post('/api/v1/auth/customer/join').send({ phone: '913700002', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
    const mine = (await card()).id;
    await api().post(`/api/v1/customer/cards/${mine}/gifts/follow`).auth(other, { type: 'bearer' }).send({ page: 'instagram' }).expect(404);
    await own(owner).save({ follow: { ...SETUP.follow, on: false }, review: { ...SETUP.review, on: false } }).expect(201);
    expect((await card(other)).gifts).toEqual({ follow: null, review: null });
    await follow('instagram', 409, other);
    // Off keeps the details for later.
    expect((await own(owner).get().expect(200)).body.review).toMatchObject({ on: false, gift: 'Free dessert' });
  });
});
