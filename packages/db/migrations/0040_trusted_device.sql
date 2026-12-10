-- Owner and manager sign-in: the SMS code is asked only on a new phone or computer
-- (the owner decided, DECISIONS 2026-12-10). Once a code is confirmed on a device, that
-- device gets a secret (stored here only as a SHA-256 hash) and, until it expires, signs in
-- with phone + PIN alone. The PIN is still checked every time.
create table tc.trusted_device (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references tc.person(id),
  token_hash text not null unique,
  user_agent text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  -- Set on a PIN reset or a phone change, so old devices need a code again.
  revoked_at timestamptz
);
create index on tc.trusted_device (person_id);

insert into tc.setting (key, value, changed_by) values
  ('auth.business.trusted_device_days', '30', 'migration 0040')
on conflict (key) do nothing;
