# Releasing

Specs land on `main`. Each push to `main` deploys a private preview. The live app changes only when the product owner releases.

There is one version number for both repos. The backend reads it from `VERSION`. The frontend reads it from the latest heading in `CHANGELOG.md`. Pass that same number to the release command in both repos.

## The two lanes

- `main` is the working branch. Vercel builds it as a preview. The frontend preview talks to the backend's stable main-branch preview.
- `release` is the live app. Vercel production builds this branch. It talks to the production backend.

Do not point production at `main`.

## What goes in a release

Improvements are bundled into one release at a time, not one release per change. Keep them in the Unreleased section of the frontend `CHANGELOG.md` until that release. That section is not shown in the app. A hotfix release is only for something broken or blocking users.

## The release command

From a clean `main` that is already pushed, in each repo:

```
npm run release -- 0.9.0
```

The command refuses a dirty tree or a `main` that is not the same commit as `origin/main`. It then writes `VERSION` to that number, updates the version pins in tests, and runs `npm run snapshots:update` so example snapshots match the saved reviews. If those steps change files, it commits and pushes them. It runs `verify:ship`. It fast-forwards `release` to that commit and refuses if that would need a merge commit. It tags `v0.9.0` and pushes the branch and the tag. It prints one line: `RELEASED v0.9.0 <sha>`.

The frontend still refuses when `CHANGELOG.md` has no heading for that number. Write that heading on `main`, and push, before the command. The frontend command updates the version pins in tests and runs `npm run snapshots:update` after example regeneration, then `verify:ship`.

The first `0.9.0` notes are a draft. Edit them before the first release. Do not run the command until both repos are ready for the same number.

## Before a release

- `npm run verify:ship` in both repos. The release command runs it again.
- When Review has changed, regenerate the saved example reviews and commit them before the release: `node scripts/diagnostic/b629/save-example-reviews.mjs`. That local script uses the preview database unless `USE_PRODUCTION_DB=1`. Estimate a Review at about USD 0.10 per statement, from the measured reviews in `docs/REVIEW_COST_BASELINE.md`. When the statement count is not known yet, use about USD 0.37 per 100 draft words. Do not use the older token formula. That formula estimated the 1 Dec 2026 run at USD 0.79. The measured cost was USD 1.76. The four example drafts are about USD 1.46 on the measured draft-word figure, above the default ceiling of USD 1.00, so a full regenerate sets `B629_SPEND_CAP` above both that estimate and the last measured total. The script stops before any call when the estimate is over the ceiling, and the spending guard stops before the next model call once the measured total would pass it. An admin then sees those reviews. If the stamp no longer matches, the examples start fresh.
- The end-to-end test set, when it exists. There is not one yet.
- A five-minute click-through on the preview: Generate, Review, House style, Feedback.

## Roll back

In the Vercel project, open Deployments, find the previous Production deployment, and choose Promote to Production. That puts the live app back on that deployment. It does not move `main`. The next `npm run release` fast-forwards `release` again, so a rollback that should stay put needs a later decision before the next release.

## Database

Previews use their own database branch, `preview/main`, copied from production. They do not share the production database.

`npm run db:migrate` defaults to the preview branch (`PREVIEW_DATABASE_URL_UNPOOLED`) and prints `Database: preview` (B670, B740). For a production ship, run `USE_PRODUCTION_DB=1 npm run db:migrate`, which applies production (`DATABASE_URL_UNPOOLED`) and then preview. Both values are read from `.env.local`. `VERCEL_ENV` in that file does not select production. If the preview variable is missing when production is included, the script prints one warning and does not fail the production run.

Migrations stay add-only. A migration that renames, drops, or rewrites a column would break whichever lane is still on the old code. Health applies a missing additive migration on production. It does not apply a migration that is not additive.

If the preview branch is ever badly out of step, reset `preview/main` from its parent in Neon.

## Vercel settings the product owner sets

Do not leave production tracking `main`.

In both projects, Settings, Git, Production Branch = `release`.

Frontend, Preview environment only:

- `VITE_API_BASE_URL` = `https://brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app`

That host answered `/api/health` on 22 November 2026. It is the backend's stable preview for `main`.

Production keeps the production backend. If `VITE_API_BASE_URL` is already set there, leave it as `https://brightline-content-engine-backend.vercel.app`. Do not put the preview address on Production. If Production has no `VITE_API_BASE_URL`, the production build uses the production backend because `VERCEL_ENV` is `production`.

The backend allows this frontend's `vercel.app` hosts (the production host and preview hosts such as `brightline-content-engine-frontend-git-main-brightline-5c69b471.vercel.app`) in CORS, and as a Clerk authorized party for that request. `FRONTEND_ORIGINS` stays the production list. An unrelated origin is still refused.
