-- OwnStaffPin "Text the PIN and link" (DECISIONS 2026-11-24): the sign-in addresses put in that text,
-- /staff for cashiers and /owner for managers.
-- Open item: confirm the addresses before launch (joindebo.com is not registered yet).
insert into tc.setting (key, value, changed_by) values
  ('links.staff_url', '"https://joindebo.com/staff"', 'migration 0035'),
  ('links.owner_url', '"https://joindebo.com/owner"', 'migration 0035')
on conflict (key) do nothing;
