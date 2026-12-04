-- Extra free gifts (OwnGifts board; DECISIONS 2026-11-24). The owner offers a gift for following
-- their pages and one for a Google review; off keeps the details. As on the Main board, customers
-- claim them on their own phone and each customer gets each gift once per shop.
create table tc.business_gifts (
  business_id uuid primary key references tc.business(id),
  follow_on boolean not null default false,
  follow_gift text not null default '' check (char_length(follow_gift) <= 40),
  -- The pages turned on, page id to https link: instagram, telegram, facebook, tiktok.
  pages jsonb not null default '{}',
  review_on boolean not null default false,
  review_gift text not null default '' check (char_length(review_gift) <= 40),
  review_link text not null default '' check (char_length(review_link) <= 200),
  updated_by uuid references tc.person(id),
  updated_at timestamptz not null default now(),
  check (not follow_on or (follow_gift <> '' and pages <> '{}'::jsonb)),
  check (not review_on or (review_gift <> '' and review_link <> ''))
);

create table tc.gift_claim (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references tc.business(id),
  customer_id uuid not null references tc.customer(id),
  kind text not null check (kind in ('follow', 'review')),
  -- follow: the pages opened so far; review: unused.
  pages text[] not null default '{}',
  stage text not null default 'started' check (stage in ('started', 'claimed')),
  -- The gift's name when it was claimed, so a later change does not rewrite history.
  gift text,
  started_at timestamptz not null default now(),
  claimed_at timestamptz,
  unique (business_id, customer_id, kind),
  check ((stage = 'claimed') = (claimed_at is not null and gift is not null))
);
create index gift_claim_customer on tc.gift_claim (customer_id);

grant select, insert, update on tc.business_gifts, tc.gift_claim to tc_app;
