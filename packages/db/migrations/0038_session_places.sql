-- StaffMenuMulti "Switch shop" (Open 5, DECISIONS 2026-11-25): the places ("person:branch") the PIN opened
-- at sign-in, kept with the session so the menu can switch between exactly those without the PIN again.
alter table tc.session add column places text[];
