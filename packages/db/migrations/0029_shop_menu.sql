-- Shop page menu (DECISIONS 2026-11-23): a price list in sections, no photos. Each item may carry up
-- to two tags from a fixed list (the colours live in the apps). The owner shows or hides the whole
-- menu on the shop page; off keeps it for later. One menu per business, like the Wi-Fi.
-- Sections and items are a working list the owner rewrites, not a record, so they may be deleted.
create table tc.business_menu (
  business_id uuid primary key references tc.business(id),
  enabled boolean not null default false,
  updated_by uuid references tc.person(id),
  updated_at timestamptz not null default now()
);

create table tc.menu_section (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references tc.business(id),
  position integer not null check (position >= 0),
  name text not null check (char_length(name) between 1 and 40),
  unique (business_id, position)
);

create table tc.menu_item (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references tc.business(id),
  section_id uuid not null references tc.menu_section(id) on delete cascade,
  position integer not null check (position >= 0),
  name text not null check (char_length(name) between 1 and 60),
  price_birr numeric(10, 2) not null check (price_birr >= 0 and price_birr < 1000000),
  description text check (description is null or char_length(description) between 1 and 120),
  tags text[] not null default '{}'
    check (cardinality(tags) <= 2 and tags <@ array['hot', 'discount', 'new', 'popular', 'special', 'fasting']::text[]),
  unique (section_id, position)
);
create index menu_item_business on tc.menu_item (business_id);

grant select, insert, update on tc.business_menu to tc_app;
grant select, insert, update, delete on tc.menu_section, tc.menu_item to tc_app;

insert into tc.setting (key, value, changed_by) values
  ('menu.max_sections', '30', 'migration 0029'),
  ('menu.max_items', '200', 'migration 0029')
on conflict (key) do nothing;
