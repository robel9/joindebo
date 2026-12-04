-- OwnBranchForm "Closed for now" (DECISIONS 2026-11-24): repairs or holidays. Customers see the branch as
-- closed on the business page; nothing else changes (cashiers still sign in, the plan fee is the same).
-- Not the same as status 'closed', which removes a branch for good.
alter table tc.branch add column closed_for_now boolean not null default false;
