-- B639. A name and the list fields, stored beside the text.
-- Additive only. No existing row is deleted or rewritten.

alter table review_state add column if not exists text_name text;

create table if not exists text_list (
  review_id         text primary key references review_state (review_id) on delete cascade,
  account_id        text not null,
  word_count        integer not null,
  source_count      integer not null,
  output_type       text,
  text_type         text,
  writing_for       text,
  visibility        text,
  draft_head        text,
  version_label     text,
  reviewed_version  text,
  draft_matches     boolean not null,
  has_review        boolean not null,
  last_reviewed_at  text,
  final_edited      boolean not null,
  assessment_label  text,
  filled_at         timestamptz not null default now()
);

create index if not exists text_list_account_idx
  on text_list (account_id);
