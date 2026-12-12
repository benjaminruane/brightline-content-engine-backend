BUILD SPEC. Ids: B703.

WHY
When someone turns Get product updates on or off, Ben gets a short alert so he can keep Buttondown in step. The user gets nothing. A failed alert never blocks the switch.

Note: the prompt asked for B701. B701 is already taken (durable check answers). This build uses the next free id, B703.

======================================================================
PART 0A. CLAIMS. STOP IF A BLOCKING ONE IS FALSE.
======================================================================
C1 BLOCKING. Product updates consent is written by api/product-updates.js via optIn / optOut on product_updates_consent. CONFIRMED: api/product-updates.js, lib/product-updates.mjs.
C2 BLOCKING. First-review alert emails Ben via Resend, FEEDBACK_EMAIL_FROM / FEEDBACK_EMAIL_TO, production only, failures logged and never fail the user request. CONFIRMED: lib/account-alerts.mjs (alertsEnabledInEnv, sendResendEmail, maybeSendFirstReviewAlert), api/review-state.js.
C3 CHECK. Account deletion removes consent rows with DELETE SQL and does not call optOut. CONFIRMED: api/account-delete.js DELETE_SQL.
C4 CHECK. optIn is a no-op when an open consent already exists; optOut returns null when none is open. CONFIRMED: lib/product-updates.mjs.

======================================================================
PART 0B. DESIGN. Agree, amend, or reject each. Then build.
======================================================================
D1 Extend lib/account-alerts.mjs with product-updates on/off subject and body helpers and maybeSendProductUpdatesAlert. Same Resend settings, same production gate, same VITEST guard, same failure logging as first-review.
D2 After a real consent change in api/product-updates.js, send the alert. On: new insert (including re-opt-in). Off: opted_out_at set. Repeat click to the same state: no send. Account deletion path untouched.
D3 Body: name, email, Singapore time, "Subscribers now: N", and the on/off action line from the prompt. Recipient is FEEDBACK_EMAIL_TO only.
D4 Tests in tests/b703-product-updates-alert.test.mjs: on, off, on again (three emails), repeat click (none), send failure (switch saved, failure logged), account deletion (no email).
D5 Preview: first-review does not send on preview (alertsEnabledInEnv is production only). This alert follows that. Live preview toggle check is skipped for that reason.

======================================================================
SHIP
======================================================================
Backend only. Commit message: B703 alert Ben when product updates is switched on or off. Push origin main. npm run verify:ship. BACKLOG closed row. USD 0. No model calls.
