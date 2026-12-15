-- "Manage as owner" (DECISIONS 2026-12-15): an owner session that an admin opened for a business.
-- The admin is named here so refresh can check they are still allowed, the owner's list of
-- signed-in phones can leave it out, and signing it out never touches the owner's own phones.
alter table tc.session add column acting_admin_id uuid references tc.admin_user(id);
