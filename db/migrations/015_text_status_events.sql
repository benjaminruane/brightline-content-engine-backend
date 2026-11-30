-- B620. Append-only status log. Inserts only.
-- Account deletion removes these rows with the rest of the account.
create table if not exists text_status_events (
  id            bigserial primary key,
  account_id    text not null,
  owner_key     text not null,
  review_id     text not null,
  version_id    text not null,
  action        text not null,
  actor_id      text not null,
  created_at    timestamptz not null default now(),
  review_code   text not null,
  red_count     integer,
  new_review_id text,
  payload       jsonb not null default '{}'::jsonb
);

create index if not exists text_status_events_review_idx
  on text_status_events (review_id, id);

create index if not exists text_status_events_account_idx
  on text_status_events (account_id, id);
