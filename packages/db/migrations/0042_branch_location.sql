-- Where each branch is (DECISIONS 2026-12-10): the owner pins it on the map, so customers find
-- Join Debo shops near them and get directions to the exact spot. Both set or both empty.
alter table tc.branch add column lat double precision, add column lng double precision;
alter table tc.branch add constraint branch_location_pair check ((lat is null) = (lng is null));
alter table tc.branch add constraint branch_location_range check (lat is null or (lat between -90 and 90 and lng between -180 and 180));
-- The customers' map reads every pinned branch of an open shop.
create index branch_location_idx on tc.branch (business_id) where lat is not null and status = 'active';
