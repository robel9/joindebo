/**
 * A full card empties once its reward is given (the user asked, DECISIONS 2026-11-25): 8 of 8 with the reward
 * waiting stays full; when the cashier confirms the full-card reward, the card shows 0 of 8 on the next
 * round, and the next stamp is 1 of 8. Undoing that reward makes it full again.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Sql } from '@temelash/db';
import { GOOD_PIN, createTestApp, describeDb, resetDb, seedWorld, type World } from './harness';

describeDb('Full card resets after the reward is given', () => {
  let sql: Sql;
  let app: INestApplication;
  let w: World;
  let tok = '';
  let cardId = '';
  const api = () => request(app.getHttpServer());
  const card = async () => (await api().get('/api/v1/customer/cards').auth(tok, { type: 'bearer' }).expect(200)).body.find((c: { id: string }) => c.id === cardId);
  const stamp = () => sql`insert into tc.stamp (card_id, kind, method, needs_approval) values (${cardId}, 'add', 'scan', false)`;

  beforeAll(async () => {
    sql = await resetDb();
    app = await createTestApp(sql);
    w = await seedWorld(sql);
    tok = (await api().post('/api/v1/auth/customer/join').send({ phone: '913950001', pin: GOOD_PIN, language: 'en', consent: true, shopCode: 'MOKA01' }).expect(201)).body.accessToken;
    cardId = (await sql<{ id: string }[]>`select c.id from tc.card c join tc.customer u on u.id = c.customer_id where u.phone = '+251913950001'`)[0].id;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end();
  });

  it('full with the reward waiting: stays full', async () => {
    const { total } = await card();
    for (let i = 0; i < total; i++) await stamp();
    expect(await card()).toMatchObject({ count: total, round: 1 });
  });

  let redemption = '';
  it('reward given: the card shows 0 on the next round', async () => {
    // The full-card reward of round 1 (unlocked when the card filled).
    const [top] = await sql<{ id: string }[]>`select id from tc.reward where card_id = ${cardId} and card_round = 1 order by tier desc limit 1`;
    const [d] = await sql<{ id: string }[]>`insert into tc.redemption (reward_id, person_id, branch_id) values (${top.id}, ${w.staff.id}, ${w.branchA1}) returning id`;
    redemption = d.id;
    expect(await card()).toMatchObject({ count: 0, round: 2 });
  });

  it('the next stamp is 1 on that round', async () => {
    await stamp();
    expect(await card()).toMatchObject({ count: 1, round: 2 });
  });

  it('an earlier reward undone does not matter once the new round has stamps', async () => {
    await sql`insert into tc.redemption_void (redemption_id, person_id, reason) values (${redemption}, ${w.owner.id}, 'mistake')`;
    expect(await card()).toMatchObject({ count: 1, round: 2 });
  });
});
