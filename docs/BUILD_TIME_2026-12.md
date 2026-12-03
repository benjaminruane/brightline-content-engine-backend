# Backend preview build time, December 2026

B642. Backend only. No model calls. USD 0.

The last three READY preview deployments on `main` were read from the Vercel API (deployment `v13` plus build events). Frontend is the same window, for comparison. Times are from those logs, not from a guess.

## Backend

All three restored the build cache from the previous deployment on the branch. None ran lint, tests, or the schema check. The only commands in the log are the ignore check, `vercel build`, and an install that printed `up to date`.

| Deployment | Commit | Queue | Clone | Cache | Ignore check | Install | Function bundle | Upload and deploy | Cache save after ready | Created to ready |
|---|---|---|---|---|---|---|---|---|---|---|
| c1pv56ylh | 590dfd0 | 13.3s | 2.164s | hit, 89.41 MB | 0.4s | 620ms | 119.5s (log says 2m) | 133.1s | 3s + 1.586s | 4m 30s |
| lg9qxysn6 | 76696d4 | 7.6s | 2.115s | hit, 89.41 MB | 0.4s | 682ms | 120.3s (log says 2m) | 131.0s | 4s + 1.433s | 4m 23s |
| qeh95ug8d | bb24c0b | 15.2s | 2.229s | hit, 89.41 MB | 0.5s | 770ms | 156.0s (log says 3m) | 136.6s | 4s + 1.835s | 5m 13s |

Queue is `buildingAt` minus `createdAt`. Clone, install, and the rounded bundle minute are the log lines. Bundle seconds are from the last install line to `Build Completed`. Upload is `Deploying outputs` to `Deployment completed`. The cache save runs after ready, so it is not part of the 4 to 5 minutes you wait.

Build machine: 8 cores, 16 GB, Enhanced, region iad1. Functions run in fra1. Node 22.x. Vercel metered the build at 300s, 300s, and 360s (cpu time 2400s, 2400s, and 2880s, which is the core count times that meter). That meter is not a model bill.

Functions: 42. That is 41 files matching `api/*.js` plus `api/cron/langfuse-retention.js`. The four files under `api/_lib` are not functions. The deployment object lists 42 outputs and does not record a size for any of them. The build log does not either.

What those 42 functions are told to carry, from `vercel.json` at the time of these builds: `includeFiles` was `{node_modules/**,lib/**,tests/**}` and `excludeFiles` was the tesseract pair. Locally that tree is `node_modules` 286 MB (13763 files), `lib` 6.5 MB, `tests` 11 MB. The restored cache has 13779 files, which matches the full install including devDependencies, not a production-only install (12962 files, 261 MB, measured with `npm ci --omit=dev` in a temp directory, 2.4s). The log line `45 packages are looking for funding` is the full install. The omit-dev install says 29. So devDependencies are in the cached tree, and the blanket include puts that tree in every function. `excludeFiles` does not cut a hole in `includeFiles: node_modules/**`. That was measured in August 2026: `api/adapt` stayed 269.01 MB uncompressed and byte-identical after the tesseract exclude (`docs/R7_BUNDLE_ANALYZE_FINDINGS.md`). These three logs do not repeat that per-function size.

There is no second install. `installCommand` is `npm ci`, and the log is `up to date in 620ms` (682ms, 770ms). That is a cache hit, not a fresh `npm ci`.

## Frontend

Same method. Static output, zero functions. Cache hit on all three, 47.16 MB. Standard machine, 4 cores, 8 GB. The build does run a check: `prebuild` is `eslint`.

| Deployment | Commit | Queue | Clone | Install | Lint then vite | Upload | Created to ready |
|---|---|---|---|---|---|---|---|
| 6a9hvdgk3 | 00b33ab | 1.3s | 687ms | 889ms | built in 7.05s, build step 12s | 1.3s | 16.9s |
| ioixwngfb | bd912ff | 1.1s | 636ms | 927ms | built in 5.10s, build step 9s | 0.9s | 12.8s |
| qy7oqzo2o | fa30b0c | 1.2s | 641ms | 750ms | built in 4.98s, build step 9s | 0.8s | 12.7s |

## The two causes

The bundle step is the first cause. After an install of well under a second, `vercel build` spends 2 to 3 minutes packaging 42 functions that are each told to include the whole `node_modules` tree, plus `lib` and `tests`.

The upload is the second cause. Sending those 42 bundles takes 2 minutes 11 seconds to 2 minutes 17 seconds. Clone, cache restore, and install are a few seconds combined, on both repos.

## What changed

`includeFiles` on both function entries is now `{node_modules/**,lib/**}`. `tests/**` is no longer force-copied into every function. No route imports `tests/`. `lib/resolve-qc-test-sources.mjs` reads `tests/qc_corpus` and is only imported by `scripts/run_qc_regression.mjs`, which does not run on Vercel.

`ignoreCommand` also excludes `tests`, the same way it already excluded `test`, `docs`, and `scripts/diagnostic`. A push that only changes `tests/` does not start a build. `release` still exits 1 before that diff, so a production deploy is not skipped. `npm test`, the syntax check, and `scripts/db/check-migration-coverage.mjs` are unchanged and still run in `npm run verify:ship`, which is local, not on Vercel.

## Before and after

Before, created to ready: 4m 30s (590dfd0), 4m 23s (76696d4), 5m 13s (bb24c0b).

After is deployment qmbgpr70a, commit 0c46a69, state READY. Cache hit again (89.41 MB, 13779 files, restored from the 590dfd0 build). Install still `up to date in 841ms` with 45 funding packages, so devDependencies are still in the tree. 42 functions.

| Queue | Clone | Install | Function bundle | Upload and deploy | Created to ready |
|---|---|---|---|---|---|
| 1.2s | 2.362s | 841ms | 167.4s (log says 3m) | 128.3s | 5m 2s |

That is not shorter. 5m 2s sits inside the previous range of 4m 23s to 5m 13s. Dropping `tests/**` (11 MB beside a 286 MB install) did not move the two long phases. The main preview alias health answered `ok: true`, commit `0c46a69`, ref `main`, version `0.9.13`.

## Options not taken

1. Replace `includeFiles: node_modules/**` with file tracing plus an explicit list for the imports tracing has missed. This is the change that touches the two long phases (119 to 156 seconds of bundling plus 131 to 137 seconds of upload). Estimated saving: most of those four minutes, if the traced bundles are actually small. Not measured, because it was not shipped. Risk: B42. Tracing has missed the dynamic `import("officeparser")` and OpenAI transitive dependencies before. A missing file changes an endpoint at runtime. `excludeFiles` cannot punch that hole while the blanket include stays (R7, 269.01 MB, byte-identical). Production would take the same risk on the next release build.

2. `npm ci --omit=dev` on Vercel. Local measurement: 286 MB and 13763 files with devDependencies, 261 MB and 12962 files without, install 2.4s. That is about 9 percent of the tree, so about 20 seconds off the two long phases, and only if the pruned tree is what gets bundled. The live log does not run `npm ci` on a cache hit. It prints `up to date`. The cache file count matches the full install. The flag might do nothing until the lockfile changes, or it might throw away the cache once. devDependencies are not imported by `api/` or `lib/`. Not done. The ship checks need them locally and do not run on Vercel either way.

3. Remove or move lint, tests, or the schema check. They are not in the backend build log. Taking them off `verify:ship` would not shorten preview, and it would drop a check. Not done.

## Spend

No model calls. USD 0. Vercel build meters above are seconds of build machine, not a model price. No USD figure was returned by the deployment API.

## Step timings for this diagnosis

| Step | Time |
|---|---|
| Vercel identity refresh | 1.7s |
| Deployment list, backend and frontend | 2.8s |
| Six deployment records and build logs | 8.5s |
| `npm ci --omit=dev` size check | 2.4s |
| Current preview health read, before the change | 3.6s |
| Preview deployment of 0c46a69, created to ready | 5m 2s |
| Health read after that deployment | 3.9s |
