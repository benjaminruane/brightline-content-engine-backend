-- B687. Product updates email consent. History is kept: opting back in
-- inserts a new row. Currently subscribed means opted_out_at is null.

create table if not exists product_updates_consent (
  id               bigserial primary key,
  account_id       text not null,
  email            text not null,
  opted_in_at      timestamptz not null default now(),
  wording_shown    text not null,
  wording_version  text not null,
  opted_out_at     timestamptz null
);

create index if not exists product_updates_consent_account_idx
  on product_updates_consent (account_id, opted_in_at desc);

create index if not exists product_updates_consent_subscribed_idx
  on product_updates_consent (opted_out_at, opted_in_at desc)
  where opted_out_at is null;
