-- OwnPoster "How customers joined" and OwnCustomer "Joined … by QR / by shop code" (DECISIONS 2026-11-24):
-- how each card was added. Recorded from now on; older cards have none.
alter table tc.card add column joined_via text check (joined_via in ('qr', 'code'));
