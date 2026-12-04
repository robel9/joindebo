-- BusinessPage board (DECISIONS 2026-11-24): customers tap Call on the business page. The owner sets
-- the shop's phone in Details and each branch's phone in the branch form (Owner board, PHONE NUMBER).
-- Landlines are allowed, so only the shape is checked: digits, spaces and a leading plus.
alter table tc.business add column phone text check (phone is null or phone ~ '^\+?[0-9 ]{9,18}$');
alter table tc.branch add column phone text check (phone is null or phone ~ '^\+?[0-9 ]{9,18}$');
