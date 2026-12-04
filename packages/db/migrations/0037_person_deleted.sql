-- OwnStaffDetail "Delete" (DECISIONS 2026-11-25): a turned-off person can be deleted. The row stays,
-- because stamps, rewards and the activity log point to it; deleted people are hidden and cannot sign in.
alter table tc.person drop constraint person_status_check;
alter table tc.person add constraint person_status_check check (status in ('active', 'disabled', 'deleted'));
