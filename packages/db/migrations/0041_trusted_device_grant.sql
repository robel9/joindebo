-- 0040 made tc.trusted_device without letting the API role use it.
-- The API reads, adds, and marks rows used or revoked; it never deletes them.
grant select, insert, update on tc.trusted_device to tc_app;
