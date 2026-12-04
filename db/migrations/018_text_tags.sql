-- B655. One name list per account, and the tags on each text.
-- Additive only. Safe to run more than once. No backfill in this file:
-- a backfill that stamps rows (migration 014) is not safe to re-run.

create table if not exists account_names (
  account_id text not null,
  name text not null,
  name_key text not null,
  created_at timestamptz not null default now(),
  primary key (account_id, name_key)
);

create table if not exists text_tags (
  review_id text not null,
  account_id text not null,
  kind text not null,
  position integer not null,
  name text not null,
  name_key text not null,
  primary key (review_id, kind, name_key)
);

create index if not exists text_tags_account_idx
  on text_tags (account_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'account_names_account_id_fkey'
  ) then
    alter table account_names
      add constraint account_names_account_id_fkey
      foreign key (account_id) references accounts (id) on delete cascade;
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'text_tags_review_id_fkey'
  ) then
    alter table text_tags
      add constraint text_tags_review_id_fkey
      foreign key (review_id) references review_state (review_id) on delete cascade;
  end if;
end
$$;
