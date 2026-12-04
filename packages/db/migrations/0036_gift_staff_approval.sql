-- Follow gift checked by staff (DECISIONS 2026-11-25): after following every page the claim waits;
-- a cashier scanning the customer's card checks the follow and approves it. Who approved is kept.
alter table tc.gift_claim drop constraint gift_claim_stage_check;
alter table tc.gift_claim add constraint gift_claim_stage_check check (stage in ('started', 'waiting', 'claimed'));
alter table tc.gift_claim add column approved_by uuid references tc.person(id);
