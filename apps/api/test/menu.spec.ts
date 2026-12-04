/**
 * Shop page menu (DECISIONS 2026-11-23): the owner writes a price list in sections, with up to two
 * tags from a fixed list on each item, and shows or hides it on the shop page. No photos.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, lastSmsCode, resetDb, seedWorld, type World } from './harness';

describeDb('Shop page menu', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  const api = () => request(app.getHttpServer());
  const local = (e164: string) => e164.slice(4);
  async function business(phone: string) {
    const s = await api().post('/api/v1/auth/business/signin').send({ phone: local(phone), pin: GOOD_PIN }).expect(200);
    return (await api().post('/api/v1/auth/business/signin/verify').send({ ticket: s.body.ticket, code: await lastSmsCode(sql, phone) }).expect(200)).body.accessToken as string;
  }
  const get = (tok: string) => api().get('/api/v1/owner/menu').auth(tok, { type: 'bearer' });
  const save = (tok: string, body: unknown) => api().post('/api/v1/owner/menu').auth(tok, { type: 'bearer' }).send(body as object);
  const pub = async (code = 'MOKA01') => (await api().get(`/api/v1/shops/${code}`).expect(200)).body.menu;

  const MENU = {
    enabled: true,
    sections: [
      { name: ' Breakfast ', items: [
        { name: 'Firfir', price: '120', description: 'With injera', tags: ['hot', 'popular'] },
        { name: 'Chechebsa', price: 95.5, description: '', tags: [] },
      ] },
      { name: 'Drinks', items: [{ name: 'Macchiato', price: '45', tags: ['discount'] }] },
    ],
  };

  let owner: string;
  let manager: string;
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

  it('starts empty and off, with the fixed tag list; the shop page shows no menu', async () => {
    const body = (await get(owner).expect(200)).body;
    expect(body).toMatchObject({ enabled: false, sections: [] });
    expect(body.tags).toEqual(['hot', 'discount', 'new', 'popular', 'special', 'fasting']);
    expect(await pub()).toBeNull();
  });

  it('owner saves sections and items in order; the shop page lists names and prices while it is on', async () => {
    await save(owner, MENU).expect(201);
    const menu = await pub();
    expect(menu).toEqual([
      { name: 'Breakfast', items: [
        { name: 'Firfir', price: 120, description: 'With injera', tags: ['hot', 'popular'] },
        { name: 'Chechebsa', price: 95.5, description: null, tags: [] },
      ] },
      { name: 'Drinks', items: [{ name: 'Macchiato', price: 45, description: null, tags: ['discount'] }] },
    ]);
    // The owner's copy carries ids so the editor can keep its place.
    const mine = (await get(owner).expect(200)).body;
    expect(mine.enabled).toBe(true);
    expect(mine.sections[0]).toMatchObject({ id: expect.any(String), name: 'Breakfast' });
    expect(mine.sections[0].items[1]).toMatchObject({ id: expect.any(String), name: 'Chechebsa', price: 95.5 });
  });

  it('saving again replaces the whole menu, including a new order', async () => {
    await save(owner, { enabled: true, sections: [MENU.sections[1], MENU.sections[0]] }).expect(201);
    expect((await pub()).map((s: { name: string }) => s.name)).toEqual(['Drinks', 'Breakfast']);
  });

  it('off hides it from the shop page but keeps it for later', async () => {
    await save(owner, { ...MENU, enabled: false }).expect(201);
    expect(await pub()).toBeNull();
    expect((await get(owner).expect(200)).body.sections).toHaveLength(2);
    await save(owner, MENU).expect(201);
  });

  it('refuses bad menus and leaves the saved one as it was', async () => {
    const one = (item: Record<string, unknown>) => ({ enabled: true, sections: [{ name: 'Food', items: [{ name: 'Tibs', price: '200', tags: [], ...item }] }] });
    await save(owner, one({ name: '' })).expect(400);
    await save(owner, one({ name: 'x'.repeat(61) })).expect(400);
    await save(owner, one({ price: '-1' })).expect(400);
    await save(owner, one({ price: 'free' })).expect(400);
    await save(owner, one({ price: '12.345' })).expect(400);
    await save(owner, one({ price: '1000000' })).expect(400);
    await save(owner, one({ description: 'x'.repeat(121) })).expect(400);
    await save(owner, one({ tags: ['spooky'] })).expect(400);
    await save(owner, one({ tags: ['hot', 'new', 'popular'] })).expect(400);
    await save(owner, one({ tags: ['hot', 'hot'] })).expect(400);
    await save(owner, { enabled: true, sections: [{ name: '', items: [] }] }).expect(400);
    await save(owner, { enabled: true, sections: [{ name: 'x'.repeat(41), items: [] }] }).expect(400);
    await save(owner, { enabled: true, sections: 'nope' }).expect(400);
    // On needs at least one item to show.
    await save(owner, { enabled: true, sections: [] }).expect(400);
    await save(owner, { enabled: true, sections: [{ name: 'Empty', items: [] }] }).expect(400);
    expect(await pub()).toHaveLength(2);
  });

  it('limits come from tc.setting', async () => {
    await sql`insert into tc.setting (key, value, changed_by) values ('menu.max_items', '2', 'test')
              on conflict (key) do update set value = excluded.value`;
    await save(owner, MENU).expect(400); // three items
    await sql`update tc.setting set value = '200' where key = 'menu.max_items'`;
    await sql`insert into tc.setting (key, value, changed_by) values ('menu.max_sections', '1', 'test')
              on conflict (key) do update set value = excluded.value`;
    await save(owner, MENU).expect(400); // two sections
    await sql`update tc.setting set value = '30' where key = 'menu.max_sections'`;
    await save(owner, MENU).expect(201);
  });

  it('managers may look but not change it; other businesses are untouched', async () => {
    expect((await get(manager).expect(200)).body.sections).toHaveLength(2);
    await save(manager, MENU).expect(403);
    expect(await pub('SHEB02')).toBeNull();
  });

  it('every save is in the audit log with counts, not the list', async () => {
    const logs = await sql<{ type: string; detail: Record<string, unknown> }[]>`
      select type, detail from tc.audit_log where business_id = ${w.bizA} and type = 'shop.menu' order by id`;
    expect(logs.length).toBeGreaterThanOrEqual(5);
    expect(logs[logs.length - 1].detail).toEqual({ enabled: true, sections: 2, items: 3 });
  });

  it('a paused business shows no shop page, so no menu', async () => {
    await sql`update tc.business set status = 'paused' where id = ${w.bizA}`;
    await api().get('/api/v1/shops/MOKA01').expect(404);
    await sql`update tc.business set status = 'active' where id = ${w.bizA}`;
  });
});
