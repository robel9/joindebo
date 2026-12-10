-- Owner sign-up: when the kind of business is "Other", the owner types what it is
-- (the user asked, DECISIONS 2026-12-10). Only filled when category = 'other'.
alter table tc.business add column category_other text
  check (category_other is null or char_length(category_other) between 2 and 40);
