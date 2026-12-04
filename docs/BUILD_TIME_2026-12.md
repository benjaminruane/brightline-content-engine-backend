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

1. Replace `includeFiles: node_modules/**` with file tracing plus an explicit list for the imports tracing has missed. This is the change that touches the two long phases (119 to 156 seconds of bundling plus 131 to 137 seconds of upload). B645 measured it and then reverted it. The section below has the sizes and the two preview times. Risk: B42. Tracing has missed the dynamic `import("officeparser")` and OpenAI transitive dependencies before. A missing file changes an endpoint at runtime. `excludeFiles` cannot punch that hole while the blanket include stays (R7, 269.01 MB, byte-identical). Production would take the same risk on the next release build.

2. `npm ci --omit=dev` on Vercel. Local measurement: 286 MB and 13763 files with devDependencies, 261 MB and 12962 files without, install 2.4s. That is about 9 percent of the tree, so about 20 seconds off the two long phases, and only if the pruned tree is what gets bundled. The live log does not run `npm ci` on a cache hit. It prints `up to date`. The cache file count matches the full install. The flag might do nothing until the lockfile changes, or it might throw away the cache once. devDependencies are not imported by `api/` or `lib/`. Not done. The ship checks need them locally and do not run on Vercel either way.

3. Remove or move lint, tests, or the schema check. They are not in the backend build log. Taking them off `verify:ship` would not shorten preview, and it would drop a check. Not done.

## B645. Functions carry traced files plus named dynamic loads

Tried on commit `c59c479`, deployment `36rz7lj4k`. Reverted on `a91b091`, deployment `ni1rzqfic`. The blanket `{node_modules/**,lib/**}` is what preview is running again. Production was not deployed.

Same measurement as the before sizes above: local `vercel build`, then the union of files in each `.func` directory and the `filePathMap` in `.vc-config.json`. That map is what deploy copies in. `includeFiles` are not copied during the local build, which is why a local build stayed near 50 seconds while the preview spent its time packaging the map.

`includeFiles` is capped at 256 characters. A long `node_modules/<pkg>/**` list does not fit. Each route used one brace glob under that cap. `node_modules/**` was removed. `lib/**` stayed on every function: stage prompts are `readFile` of a path under `lib/qc/pipeline-v4/prompts`, example reviews read `lib/examples/saved/<id>.json` by id, and the example stamp `readdir`s `lib/qc`. Those reads are not fully traced. `VERSION` was named beside `lib/**` because health and problem reports read it.

Tesseract was not named. `officeparser` imports it only when creating an OCR worker. Extract sets `ocr` off, and `terminateOcr` does not import it. There is no traineddata file in the repo. `excludeFiles` still drops `tesseract.js` and `tesseract.js-core` if a trace picks them up.

What each group named, and why:

| Routes | Named beyond `lib/**` and `VERSION` | Why |
|---|---|---|
| Every function, including the cron | `@clerk/backend` | `import("@clerk/backend")` inside account checks |
| Account, feedback, query, recheck, suggestions, summaries, synthesize | OpenAI, Anthropic, `node-fetch`, `formdata-node`, `form-data-encoder`, `abort-controller`, `agentkeepalive`, `json-schema-to-ts` | Static SDK imports, plus the node shim's `require("formdata-node/file-from-path")` and `tr46` `mappingTable.json`, which tracing left out |
| Fetch URL | `jsdom`, `lru-cache`, `entities`, `mime-db`, `tr46`, `whatwg-encoding` | HTML extract. Partial traces of `lru-cache` and `entities` do not load (`type: module` with only the CommonJS file). `mime-db/db.json` and the encoding tables were missing |
| Extract only (draft text, source relevance, review state) | The fetch-url set, plus `officeparser`, `pdfjs-dist`, `file-type` and its tokenizer packages | `import("officeparser")`, `import("file-type")` behind `String()`, and `pdfjs-dist/legacy/build/pdf.mjs` plus `pdf.worker.mjs` |
| Draft, review, rewrite, adapt, source summary, revise actions | The LLM set and the extract set | Those routes reach both |
| Health | That combined set, plus `db/migrations/**` | Health reads migration files with `readdir` when it applies an additive migration. `agentkeepalive` was left off this one line so the glob stayed within 256 characters. It was already in the traced set on adapt. |
| Export | `pdfkit` | AFM fonts and the sRGB profile are `readFileSync` under `pdfkit/js/data`. Tracing copied the code and not those files |

`@napi-rs/canvas` was not named. `pdfjs-dist` loads it when drawing is set up. The full install has it, so the blanket include did too. The narrow list did not.

### Before and after sizes

Before, with `includeFiles` `{node_modules/**,lib/**}`. Every function was 275.33 to 275.37 MB and 14084 files, except health at 275.34 MB and 14102 files. Total 11564.0 MB.

After, on the local build of `c59c479`:

| Function | MB | Files |
|---|---|---|
| account-claim | 10.40 | 699 |
| account-delete | 10.40 | 699 |
| account | 24.17 | 3719 |
| adapt | 77.78 | 5304 |
| admin-accounts | 10.40 | 699 |
| analyse-statements-restamp-edit | 10.40 | 699 |
| analyse-statements-restamp-status | 10.40 | 699 |
| analyse-statements | 77.79 | 5304 |
| constructive-feedback | 24.17 | 3719 |
| cron/langfuse-retention | 12.88 | 992 |
| debug-node | 10.40 | 699 |
| example-review | 14.81 | 1395 |
| export | 20.16 | 784 |
| extract-draft-text | 64.09 | 2320 |
| feedback | 10.40 | 699 |
| fetch-url | 17.30 | 1591 |
| generate-minimal | 10.40 | 699 |
| generate | 77.80 | 5304 |
| health | 77.77 | 5318 |
| house-style | 10.40 | 699 |
| import-web-helper-test | 10.40 | 699 |
| problem-event | 10.40 | 699 |
| query-sources | 24.17 | 3719 |
| query | 24.17 | 3719 |
| recheck-statements | 24.16 | 3719 |
| review-state | 64.10 | 2320 |
| reviewer-decisions | 10.40 | 699 |
| reviews | 10.40 | 699 |
| revise-actions-apply | 77.77 | 5305 |
| revise-actions | 77.77 | 5305 |
| rewrite | 77.81 | 5304 |
| source-relevance | 64.09 | 2320 |
| stacktrace-test | 10.40 | 699 |
| suggest-revision | 24.17 | 3719 |
| suggest-roles | 24.17 | 3719 |
| summarize-rewrite-label | 24.16 | 3719 |
| summarize-source-usage | 24.17 | 3719 |
| summarize-source | 77.77 | 5304 |
| synthesize-review | 24.17 | 3719 |
| text-status | 10.40 | 699 |
| texts | 10.40 | 699 |
| web-search | 10.40 | 699 |
| Total | 1298.1 | 42 functions |

1298.1 MB is 11 percent of 11564.0 MB. The check printed `BUNDLES OK 42 functions 1298.1 MB`.

### Preview times

Same log method as the tables above. Queue here is `createdAt` to the first "Running build" line. The inspect object did not include `buildingAt`. Bundle seconds are from the last install line to `Build Completed`. Upload is `Deploying outputs` to `Deployment completed`.

| Deployment | Commit | Queue | Clone | Install | Function bundle | Upload and deploy | Created to ready |
|---|---|---|---|---|---|---|---|
| 36rz7lj4k | c59c479 | 1.0s | 2.078s | 575ms | 93.2s (log says 2m) | 11.6s | 1m 49s |
| ni1rzqfic | a91b091 | 0.7s | 2.124s | 572ms | 118.5s (log says 2m) | 4.9s | 2m 8s |

Both restored the build cache. The narrow deploy restored the earlier 89.41 MB cache. The revert restored the cache saved by `c59c479`. Install was `up to date` with 45 funding packages both times.

`c59c479` is 1m 49s against B642's 4m 23s to 5m 13s, and against the 5m 2s after `tests/**` was dropped. The revert, with the blanket include put back, was 2m 8s. The bundle step moved with the include (93.2s narrow, 118.5s blanket, against 119 to 167 seconds before). The upload step was 11.6s and 4.9s, against 128 to 137 seconds on the B642 deploys. Both of today's uploads were short, so the drop from about five minutes to about two is not only the narrower include.

### Why it was reverted

Preview health on `c59c479` returned 500 with `FUNCTION_INVOCATION_FAILED`. The runtime log is `ReferenceError: DOMMatrix is not defined` while loading `pdfjs-dist/legacy/build/pdf.mjs`, after `Cannot load "@napi-rs/canvas"`. The process exited 1. The smoke script waited for `build.commit` and printed `SMOKE NOT OK /api/health timeout`. No route was skipped. OPTIONS is answered before the handler, and health and the retention cron are GET. Preview `AUTH_MODE` is on.

The local check imported the health entry and printed `BUNDLES OK`. Node resolves a missing package by walking up from `.vercel/output/functions` into the repo `node_modules`, where `@napi-rs/canvas` is installed. On Vercel the function root is `/var/task`, so that walk stops and the import throws. Importing `pdfjs-dist` from the repo root locally succeeds for the same reason. `DOMMatrix` is not a global in the local Node 24 either.

`a91b091` put the blanket include back. Its preview health showed that commit, and the same smoke script printed `SMOKE OK 42 routes`.

A later attempt has to name `@napi-rs/canvas` on every function that carries `pdfjs-dist`, and the bundle check has to treat a module that resolves outside the function directory as missing.

## B645b. Canvas is named, and the bundle check cannot see the repo

The B645 includes are back, plus `node_modules/@napi-rs/**` on every function that carries `pdfjs-dist`. That is the extract set, the combined set, and health. The glob covers the platform package npm ci installs on Vercel, for example `@napi-rs/canvas-linux-x64-gnu`. The local machine has the macOS binary instead. That is enough for the import check. The Linux file is asserted from `vercel.json`, because it is not installed here.

`installCommand`, `maxDuration`, `ignoreCommand`, and `excludeFiles` are unchanged. No route handler changed.

Vercel rejects an `includeFiles` string longer than 256 characters, and it applies one functions key per file: the first match. A second key for the same route does not add files. Putting `@napi-rs` in the existing brace took the combined routes to 260 characters and health to 262. Nothing was dropped. On the combined routes, `pdfjs-dist` is written `pdfjs*`, which matches only `pdfjs-dist`. On health, `whatwg-encoding` is written `whatwg-e*`, which matches only `whatwg-encoding`. Both lines are 256 characters. Health still leaves `agentkeepalive` off that line, as B645 did. The extract routes had room, so their names stayed written out.

The bundle check copies each `.func` directory to a new folder under the OS temp directory, outside this repo, and follows symlinks so the copy is the files deploy would ship. Imports run there with `NODE_PATH` unset. If a module resolves to a path outside that copy, the check prints `BUNDLES NOT OK`. It also imports `pdfjs-dist/legacy/build/pdf.mjs` on every function that carries it. That import throws `DOMMatrix is not defined` when canvas is absent. B645's check imported from inside the repo, so Node walked up into `node_modules` and the missing canvas package looked present.

Preview smoke, while it is waiting for health to name this commit, fails immediately if health returns a 5xx or a body that says `FUNCTION_INVOCATION_FAILED`. It prints the status and the first 300 characters of the body. The ten minute wait remains only when health answers and the commit is an older one.

Removing `@napi-rs` from health only, then running the check, printed:

`BUNDLES NOT OK api/health.func include does not cover node_modules/@napi-rs/canvas-linux-x64-gnu/package.json`

`BUNDLES NOT OK api/health.func DOMMatrix is not defined; pdfjs-dist/legacy/build/pdf.mjs DOMMatrix is not defined; @napi-rs/canvas Cannot find package '@napi-rs/canvas'`

The canvas lookup was from the temp copy, not from this repo. Restoring the include printed `BUNDLES OK 42 functions 1583.0 MB`.

| Function | MB | Files |
|---|---|---|
| account-claim | 10.40 | 699 |
| account-delete | 10.40 | 699 |
| account | 24.17 | 3719 |
| adapt | 103.67 | 5317 |
| admin-accounts | 10.40 | 699 |
| analyse-statements-restamp-edit | 10.40 | 699 |
| analyse-statements-restamp-status | 10.40 | 699 |
| analyse-statements | 103.68 | 5317 |
| constructive-feedback | 24.17 | 3719 |
| cron/langfuse-retention | 12.88 | 992 |
| debug-node | 10.40 | 699 |
| example-review | 14.81 | 1395 |
| export | 20.16 | 784 |
| extract-draft-text | 89.99 | 2333 |
| feedback | 10.40 | 699 |
| fetch-url | 17.30 | 1591 |
| generate-minimal | 10.40 | 699 |
| generate | 103.70 | 5317 |
| health | 103.66 | 5331 |
| house-style | 10.40 | 699 |
| import-web-helper-test | 10.40 | 699 |
| problem-event | 10.40 | 699 |
| query-sources | 24.17 | 3719 |
| query | 24.17 | 3719 |
| recheck-statements | 24.16 | 3719 |
| review-state | 89.99 | 2333 |
| reviewer-decisions | 10.40 | 699 |
| reviews | 10.40 | 699 |
| revise-actions-apply | 103.67 | 5318 |
| revise-actions | 103.67 | 5318 |
| rewrite | 103.70 | 5317 |
| source-relevance | 89.98 | 2333 |
| stacktrace-test | 10.40 | 699 |
| suggest-revision | 24.17 | 3719 |
| suggest-roles | 24.17 | 3719 |
| summarize-rewrite-label | 24.16 | 3719 |
| summarize-source-usage | 24.17 | 3719 |
| summarize-source | 103.66 | 5317 |
| synthesize-review | 24.17 | 3719 |
| text-status | 10.40 | 699 |
| texts | 10.40 | 699 |
| web-search | 10.40 | 699 |
| Total | 1583.0 | 42 functions |

1583.0 MB is the B645 total of 1298.1 MB plus the canvas library on the 11 PDF routes.

### Preview times

Same log method as the B645 table. Queue is `createdAt` to the first "Running build" line. Bundle seconds are from the last install line to `Build Completed`. Upload is `Deploying outputs` to `Deployment completed`. Both restored the build cache. Install was `up to date` with 45 funding packages. The first restored the cache saved by the revert (`a91b091`). The second restored the cache saved by `242533b`.

| Deployment | Commit | Queue | Clone | Install | Function bundle | Upload and deploy | Created to ready |
|---|---|---|---|---|---|---|---|
| jSURCfMuQwFAdSkUbKR5ovfRnXsH | 242533b | 0.9s | 2.170s | 555ms | 91.0s (log says 2m) | 16.1s | 1m 53s |
| 5Qr955WhMAce8kxMgA9SiMRh4Pf7 | 041415b | 0.8s | 2.061s | 564ms | 92.9s (log says 2m) | 16.9s | 1m 55s |

`242533b` is the narrow packages plus canvas. `041415b` changes one comment in a library file, so every function bundle differs and nothing else runs differently. Its upload is 16.9s, next to 16.1s, not the 4.9s of the revert. Preview health named each commit, and the smoke check printed `SMOKE OK 42 routes` both times. Production was not deployed.

### The 4.9s upload

Yes. The revert `a91b091` uploaded in 4.881s. That tree is the same as `298b1a5` (`git diff` is empty), and `298b1a5` had already uploaded those outputs in 122.2s. The packaged total was 11564 MB. Sending that in 4.9s would be about 2.4 GB/s. The build log splits this from the build-cache upload, which was 1.8s and 89.41 MB. The 4.9s step is Vercel accepting outputs it already had. The comment-only push did not get that shortcut, because the library file inside every function had changed.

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
