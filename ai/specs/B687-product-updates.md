BUILD SPEC. Ids: B687. B688 (production migrate) is separate.

WHY
Ben can tell friends about new features with clear, recorded consent, without building email sending into the app. A newsletter tool (Buttondown or Mailchimp) handles sending, unsubscribe links and the legal footer.

======================================================================
PART 0A. CLAIMS. STOP IF A BLOCKING ONE IS FALSE.
======================================================================
C1 BLOCKING. Signed-in header shows Feedback next to other actions. CONFIRMED: src/App.jsx FeedbackButton; FeedbackButton.jsx.
C2 BLOCKING. emailIsAdmin gates admin-only routes with 404 for non-admins. CONFIRMED: api/admin-accounts.js, api/feedback.js GET.
C3 BLOCKING. Account deletion removes that account's rows in one SQL CTE (feedback, problems, status, reviews) and nulls spend. CONFIRMED: api/account-delete.js DELETE_SQL.
C4 BLOCKING. Latest migration number is 019. Next free is 020. CONFIRMED: db/migrations/019_past_final_writer_picked.sql.
C5 CHECK. npm run db:migrate defaults to preview only. CONFIRMED: scripts/db/migrate.mjs, lib/db/local-target.mjs.
C6 CHECK. expected-schema must name every migration file or verify:ship fails. CONFIRMED: lib/db/expected-schema.mjs, scripts/db/check-migration-coverage.mjs.

======================================================================
PART 0B. DESIGN. Agree, amend, or reject each. Then build.
======================================================================
D1 AGREE. Migration 020 creates product_updates_consent (id, account_id, email, opted_in_at, wording_shown, wording_version, opted_out_at). Additive. expected-schema updated. Apply to preview only in this spec. B688 applies to production.

D2 AGREE. Wording constants (shared FE/BE via mirrored strings): label "Get product updates"; line "Occasional emails from Ben about new features. Unsubscribe any time."; wording_version "1". wording_shown is "Get product updates. Occasional emails from Ben about new features. Unsubscribe any time."

D3 AGREE. api/product-updates.js: GET current status for the signed-in user; PUT { optedIn: true|false }. Opt in inserts a new row. Opt out stamps opted_out_at on the open row. Opting back in inserts a new row. History is kept. No email sending.

D4 AGREE. api/product-updates-export.js: GET text/csv for admins only (404 otherwise). Columns: email, name, opted_in_at. Currently subscribed only (opted_out_at is null). One admin UI action "Export subscribers (CSV)" on the People panel.

D5 AGREE. DELETE_SQL also deletes product_updates_consent for the account.

D6 AGREE. Frontend: self-contained ProductUpdatesControl next to Feedback. Shows current state. Same control opts in and out. Exact wording visible when consenting. Admin export on People panel.

D7 AGREE. Tests: tests/b687-product-updates.test.mjs (both repos). Non-admin cannot call export. No paid calls.

======================================================================
SHIP
======================================================================
Both repos. Commit message: B687 Get product updates opt-in, consent record, admin CSV export
Preview migrate only. Push, verify:ship. USD 0.
