# Spend breakdown, 1 Nov through 1 Dec 2026

Window: 1 Nov 2026 00:00 UTC through 2 Dec 2026 00:00 UTC. That is the same window as the Langfuse total in `docs/REVIEW_COST_BASELINE.md`. No draft text, source text, account id, or trace id is in this note.

Figures below are aggregates. Langfuse summed every observation in the window (cost, call count, and token count) and grouped those sums by name, trace name, model, day, environment, and account id. Nothing was paged observation by observation. The 10 most expensive runs are the top 10 trace ids from that same grouped sum. Those traces were not opened. A later call that would have attached a calendar day to each of them was refused by the Langfuse rate limit, so the day is filled in only where two aggregates already match. Saved review costs are every stored review with a cost in the window, from the live database and the preview database, not a sample.

Rows of dollars are rounded to the cent, so a column of rounded rows can miss the exact total by a cent.

## The three biggest findings

1. Almost half the Langfuse bill is 16 calls on 18 Nov. One account that is not in the accounts table has USD 320.00 across 16 calls: statement extraction USD 120.00 (4 calls), style review USD 80.00 (4), commentary USD 80.00 (4), compliance USD 40.00 (2), and 2 calls at USD 0. Those dollars land on 18 Nov, because that day's step totals are USD 120.04, USD 81.09, USD 80.26, and USD 40.74 for the same four steps. Statement extraction for the whole month is USD 121.52 across 300 calls, so the other 296 extraction calls cost about USD 1.52. The other 40,239 observations in the month cost USD 373.39.

2. Saved user reviews are a small slice of the bill. In this window, 65 unique stored reviews have a route cost of USD 41.42. Five friend accounts that can be matched come to USD 74.10 in Langfuse. Accounts on the admin list, Ben's, have no Langfuse cost and no saved review cost in the window. USD 294.01 of Langfuse has no account id. That is local and diagnostic work.

3. The same fixture pass was run four times, and the spend ledger does not contain the expensive day. The ledger records the same full fixture set on 9 Nov (b485, USD 23.95), 10 Nov (b486, USD 24.93), and twice on 11 Nov (b490, USD 25.82 and USD 25.52), cache off. Those are route costs of runs already inside the Langfuse daily totals, not a second bill. The ledger's discounted total for the window is USD 198.60. It misses the 18 Nov spike of USD 326.64.

## Where the total comes from

Langfuse project total for the window: **USD 693.393567** across **40,255** observations. An earlier read of the same window, written into `docs/REVIEW_COST_BASELINE.md`, was USD 693.381775 across 40,253 observations. The few cents and two observations are the log still receiving calls on 1 Dec.

Of the 40,255 observations, 30,197 are generations and hold the whole USD 693.393567. The other 10,058 are spans and cost USD 0. They are wrappers named `qc-run` and `llm-completion`. Token sums on the same observations: 136,344,616 input tokens and 35,070,810 output tokens.

| Source | What it counts | What it misses | This window |
|---|---|---|---|
| Langfuse observation cost | Every traced generation and span in the project, at Langfuse's calculated cost | Calls that were not traced. On 12 stored reviews checked for the baseline, Langfuse was about a third to about two thirds of the saved route cost, and it counted fewer calls. | USD 693.393567, 40,255 observations |
| Saved route cost | `meta.llmSpend.costUsd` on a stored review, after the same review is counted once if it sits in both databases | Generate, Rewrite, diagnostic runs that were not saved, reviews with no stored cost, and the four example reviews saved as files on 1 Dec (b629) | 65 unique reviews, USD 41.423838, 4,298 calls |
| Spend ledger | Passes written down by hand in `docs/SPEND_LEDGER.md`, using the route cost when one was stored | Most of the Langfuse log, including 18 Nov. Many rows are USD 0. The list-price column is empty on 25 of the 77 rows, so the list column is not a total. | 77 rows, discounted USD 198.598675, of which 38 rows are above zero |

Do not add these three numbers. The ledger rows for 9, 10, 11, and 15 Nov already sit inside those Langfuse days. The saved review cost is the route meter on completed reviews, and Langfuse both misses part of that meter and includes a much larger set of diagnostic calls.

## By kind of run

User reviews, from the saved route cost, counted once:

| Where the review is stored | Reviews | Route USD |
|---|---:|---:|
| Preview database | 57 | 36.74 |
| Live database | 28 | 24.86 |
| In both databases (already inside the two rows above) | 20 |  |
| Unique | 65 | 41.42 |

Langfuse has no environment value named preview. The live server's Langfuse environment is `production` (USD 50.24). A deployment recorded the environment as `developmemnt`, misspelled (USD 122.00), and every observation in that environment has no account id. The rest, USD 521.15, is the SDK default `default`, which is what the code uses when the environment variable is unset. Friend account 1's Langfuse cost is entirely in `default`, and that account's 37 saved reviews are in the preview database.

Langfuse observation names, which sum to the project total. Review steps include diagnostic reruns, not only the 65 saved reviews. The USD 320.00 spike is inside the review-step row.

| Kind | USD | Calls | What it is |
|---|---:|---:|---|
| Review steps | 538.10 | 24,536 | Statement extraction, source matching, style review, compliance, commentary, and the small judges |
| Note jobs | 137.67 | 4,560 | The per-sentence finding and the reviewer's note, including retries |
| Generate and Rewrite | 3.79 | 496 | Drafting calls, including shorten, lengthen, and adapt |
| Other named steps | 13.84 | 993 | Proposals, wording looks, source descriptions, and a smoke call |
| Parent spans | 0.00 | 9,670 | `qc-run` and `llm-completion` wrappers. The cost is on the generations inside them. |

Rounded rows above come to USD 693.40. The unrounded sum is USD 693.393563.

Note jobs are the calls that write prose about the review, rather than checking a fact. `b404-note` writes the finding for one sentence (USD 120.96, 3,920 calls). `b404-note-retry` is the second try when that finding is refused (USD 6.12, 201 calls). `b404-writer` turns the findings into the reviewer's note (USD 10.04, 406 calls), and `b404-writer-retry` is its second try (USD 0.44, 22 calls). `constructive-feedback` is the older note writer (USD 0.11, 9 calls). These are the live span names. They are not limited to the October b404 spec. The code sends the note writer and constructive feedback to `claude-opus-4-7`.

Generate and Rewrite are small. The `writing-generate` trace splits by environment as USD 3.21 (`developmemnt`), USD 0.30 (`default`), and USD 0.12 (`production`). `writing-rewrite` is USD 0.10 on `default` and USD 0.05 on `production`. The whole `developmemnt` environment has no account id, so that USD 3.21 is diagnostic drafting. Live-server drafting is the production slice, about USD 0.17.

Observation names at or above USD 1, so the kind rows can be checked. Trace name is a different cut of the same money: generations inside a review are rolled up as trace name `qc-run` (USD 538.10), and calls that never set a trace name are rolled up as `llm-completion` (USD 151.29). Adding trace names on top of observation names would count the bill twice.

| Observation | USD | Calls |
|---|---:|---:|
| editorial-style-review | 131.88 | 3,951 |
| stage1-extract-statements | 121.52 | 300 |
| b404-note | 120.96 | 3,920 |
| stage5-generate-commentary | 93.87 | 3,960 |
| qc-compliance-review | 81.70 | 3,943 |
| stage2-match-sources | 66.75 | 6,307 |
| stage2-match-multipassage | 40.73 | 4,508 |
| b411-proposal | 11.18 | 364 |
| b404-writer | 10.04 | 406 |
| b404-note-retry | 6.12 | 201 |
| writing-generate | 3.56 | 430 |
| b465-wording-look | 1.54 | 196 |
| b471-second-look | 1.01 | 110 |

`b411-proposal` is the suggested replacement offered when a fact is not found. `b465-wording-look` and `b471-second-look` are diagnostic wording passes. The ledger's b465 row on 2 Nov is USD 1.56 for a second look at wording notes, against USD 1.54 on the observation name.

## By day

Days with no cost: 4, 5, 6, 8, 17, 28, and 29 Nov. 7 Nov was USD 0.01 (10 calls).

| Day | USD | Calls |
|---|---:|---:|
| 1 Nov | 24.21 | 3,486 |
| 2 Nov | 1.54 | 392 |
| 3 Nov | 1.01 | 220 |
| 9 Nov | 32.10 | 4,606 |
| 10 Nov | 29.28 | 3,980 |
| 11 Nov | 51.32 | 4,061 |
| 12 Nov | 6.32 | 550 |
| 13 Nov | 9.04 | 846 |
| 14 Nov | 30.85 | 2,486 |
| 15 Nov | 48.75 | 4,778 |
| 16 Nov | 2.26 | 251 |
| 18 Nov | 326.64 | 745 |
| 19 Nov | 4.84 | 520 |
| 20 Nov | 16.74 | 1,694 |
| 21 Nov | 34.82 | 1,675 |
| 22 Nov | 9.28 | 613 |
| 23 Nov | 7.14 | 851 |
| 24 Nov | 14.52 | 1,825 |
| 25 Nov | 9.57 | 1,419 |
| 26 Nov | 9.82 | 1,574 |
| 27 Nov | 17.64 | 2,860 |
| 30 Nov | 1.35 | 172 |
| 1 Dec | 4.33 | 641 |

The ten most expensive days, by trace name. These names are the whole day, to the cent. `qc-run` is a review trace. `llm-completion` is the default name when the caller did not set one.

| Day | USD | What ran |
|---|---:|---|
| 18 Nov | 326.64 | `qc-run` 323.86, `llm-completion` 2.78. Step totals: statement extraction 120.04 (11 calls), style review 81.09 (79), commentary 80.26 (79), compliance 40.74 (77), sentence notes 2.22 (75). |
| 11 Nov | 51.32 | `qc-run` 28.06, `llm-completion` 23.26. The ledger's two b490 passes that day are USD 51.34 of route cost. |
| 15 Nov | 48.75 | `qc-run` 29.00, `llm-completion` 19.39, `writing-generate` 0.33. |
| 21 Nov | 34.82 | `qc-run` 18.49, `llm-completion` 15.02, `writing-generate` 1.27. |
| 9 Nov | 32.10 | `qc-run` 21.44, `llm-completion` 10.66. |
| 14 Nov | 30.85 | `qc-run` 17.32, `llm-completion` 13.52. |
| 10 Nov | 29.28 | `qc-run` 18.94, `llm-completion` 10.34. |
| 1 Nov | 24.21 | `qc-run` 15.88, `llm-completion` 8.33. |
| 27 Nov | 17.64 | `qc-run` 11.87, `llm-completion` 5.72, plus a few cents of Generate and Rewrite. |
| 20 Nov | 16.74 | `qc-run` 8.49, `llm-completion` 6.98, `writing-generate` 1.22. |

## By model

Model totals are a Langfuse aggregate. Which job uses which model is the code table in `lib/qc/model-config.mjs` and the note writer in `lib/qc/reading-review.mjs`. A job-by-model cross-tab was not pulled. The review-step total (USD 538.10) and the gpt-4o total (USD 538.04) match within a dime, which fits the code: those review steps are pinned to `gpt-4o-2024-08-06`.

| Model | USD | Calls |
|---|---:|---:|
| gpt-4o-2024-08-06 | 538.04 | 23,856 |
| claude-opus-4-7 | 151.39 | 5,223 |
| gpt-5.1-2025-11-13 | 3.43 | 236 |
| gpt-5.1 | 0.43 | 43 |
| gpt-4o-mini-2024-07-18 | 0.11 | 839 |
| No model (spans) | 0.00 | 10,058 |

Generate and Rewrite are pinned to `gpt-5.1-2025-11-13`. The separate `gpt-5.1` row is the unpinned alias, USD 0.43. The mini model is the small judges (duplication, framing fidelity) and similar short calls. Opus is the note writer and constructive feedback.

## The 10 most expensive runs

Grouped by trace id, top 10 by summed observation cost. The traces were not opened, and their days were not sampled after the rate limit. All ten are named `qc-run`. The first two belong to unidentified account 1 and together are that account's entire USD 320.00 and 16 calls, which the day aggregate places on 18 Nov. The step mix is known for the pair, not for each trace. Runs 3 to 10 have no account id. Their days are blank on purpose.

| Rank | USD | Calls | Account | Day | What it was |
|---:|---:|---:|---|---|---|
| 1 | 280.00 | 8 | Unidentified account 1 | 18 Nov, from the day match above | Review trace. One of the two traces that make up the 16-call spike. |
| 2 | 40.00 | 8 | Unidentified account 1 | 18 Nov, from the day match above | The other trace in that pair. |
| 3 | 3.91 | 65 | Scripts | Not sampled | Review trace, no account id |
| 4 | 3.05 | 64 | Scripts | Not sampled | Review trace, no account id |
| 5 | 2.56 | 54 | Scripts | Not sampled | Review trace, no account id |
| 6 | 2.28 | 213 | Scripts | Not sampled | Review trace, no account id |
| 7 | 1.63 | 186 | Scripts | Not sampled | Review trace, no account id |
| 8 | 1.14 | 138 | Scripts | Not sampled | Review trace, no account id |
| 9 | 1.13 | 119 | Scripts | Not sampled | Review trace, no account id |
| 10 | 1.12 | 146 | Scripts | Not sampled | Review trace, no account id |

## By account group

An account is Ben's if its email is on the admin list. None of the account ids on these observations, and none on the window's saved reviews, matched that list. Friend accounts are ids that have a row in the accounts table and are not on the admin list, numbered by Langfuse spend. Unidentified accounts are Clerk-shaped ids with no accounts row. A profile lookup did not succeed, including for ids that are in the accounts table, so a failed lookup is not treated as proof the id is gone. Scripts are observations with no account id.

Saved route cost is the unique stored reviews. It is not a slice of the Langfuse column. Do not subtract one from the other.

| Group | Langfuse USD | Langfuse calls | Saved reviews | Saved route USD |
|---|---:|---:|---:|---:|
| Ben | 0.00 | 0 | 0 | 0.00 |
| Friend account 1 | 48.32 | 6,858 | 37 | 16.56 |
| Friend account 2 | 21.52 | 2,003 | 16 | 10.21 |
| Friend account 3 | 2.54 | 275 | 2 | 1.21 |
| Friend account 4 | 1.06 | 149 | 1 | 1.04 |
| Friend account 5 | 0.67 | 112 | 1 | 0.23 |
| Unidentified account 1 | 320.00 | 16 | 0 | 0.00 |
| Unidentified account 2 | 1.39 | 145 | 0 | 0.00 |
| Unidentified account 3 | 1.37 | 146 | 0 | 0.00 |
| Unidentified account 4 | 1.32 | 123 | 0 | 0.00 |
| Unidentified account 5 | 1.19 | 139 | 0 | 0.00 |
| Scripts (no account id) | 294.01 | 30,289 | 8 | 12.17 |

Friend account 1 is entirely environment `default`, and the 37 reviews are in the preview database. Friend accounts 2 through 5 are environment `production`. Unidentified accounts are environment `default`. The script row splits as environment `default` USD 147.56, `developmemnt` USD 122.00, and `production` USD 24.46.

Unidentified account 2's Langfuse total matches the ledger's b532 discounted cost to the cent (USD 1.393701). The call counts do not match (Langfuse 145, ledger 120). Unidentified account 3 matches b533 the same way (USD 1.370918, Langfuse 146 calls, ledger 128). Those two ledger rows are single local reviews. The Langfuse dollars are the same totals, not an extra bill. Unidentified accounts 4 and 5 do not match a ledger row to the cent.

The 8 saved reviews with no account id are the same 8 rows in both databases. They are grouped with scripts because no person is stored on them.

## Repeated work

Stated from the ledger and from the stored-review totals. Company and draft names are left out.

The same full fixture set, cache off, was run four times in three days. b485 on 9 Nov (USD 23.95, 1,977 calls), b486 on 10 Nov (USD 24.93, 1,990 calls), and b490 twice on 11 Nov (USD 25.82 and USD 25.52, about 2,000 calls each). The two b490 route costs add to USD 51.34, against a Langfuse day of USD 51.32. The 9 Nov and 10 Nov Langfuse days are USD 32.10 and USD 29.28, so those passes are most of each day and not all of it.

15 Nov stacked four diagnostic passes on fixture sets: b510 USD 17.66 (1,442 calls), b512 USD 10.00 (872), b513 USD 10.09 (841), and b514 USD 6.59 (564). Together USD 44.34 of route cost, against a Langfuse day of USD 48.75.

21 Nov recorded a review of the local draft rows at USD 24.48 (b559, 813 calls), plus a run of two of those rows (b561, USD 5.43) and a five-row run with one row repeated (b560, USD 3.84). The same day also recorded several Generate sweeps of the local rows (b552 through b558), each under USD 0.32 except b559's reviews. The Langfuse day is USD 34.82.

Four saved investor-letter reviews on 13 and 14 Nov have the same shape: 380 draft words, about 1,667 source words, one source, 17 or 18 statements. Route cost USD 1.97, USD 1.91, and USD 1.63, then a reporting commentary on 15 Nov at the same draft length, USD 1.50. Those four are in the stored-review set, not in the fixture passes above.

18 Nov in the ledger is two single local reviews, USD 1.39 and USD 1.34. The Langfuse day is USD 326.64. The ledger does not record the 16-call spike.

`b404-note` at 3,920 calls is one finding per statement, plus a retry when the finding is refused (201 calls). It is large because reviews and reruns each pay it per sentence, not because one script was launched 3,920 times on its own.

## 18 Nov spike

The USD 320 was not a provider bill, and it was not a long document. It was two local runs of the v4 review, two minutes apart, with the model stub switched on (`STUB_LLM_USD`). The draft was 49 characters and the source count was 0. Eight of the calls recorded 0 input tokens, 0 cached tokens, and 4,000,000 output tokens. At the gpt-4o output price of USD 10 per million, that is USD 40 a call, which is the stub amount. Six more calls on the second run recorded zeros, which is what the stub does after the first charge inside one request. Langfuse stored the invented usage, so the dollars sit in the month total. No provider was called.

The account id on those traces is not in the accounts table in the live database or the preview database. Both sign-in instances (production, and the development instance used by preview) could not be queried from this machine: no Clerk secret is stored here, and the Vercel token in `.env.local` is expired. The id is not matched to any known account.

The generation list returned 14 of the account's 16 observations for the month. Those 14 hold the entire USD 320. The other two cost nothing and were not in the generation list. Every generation is trace name `qc-run`, model `gpt-4o-2024-08-06`, pipeline v4, output type reporting commentary, statement index 0, and `stub: true`. The service name is `unknown_service:node`, and the account's environment aggregate is `default`, which is what the SDK uses when `LANGFUSE_TRACING_ENVIRONMENT` is unset. The current local env file sets that variable to `developmemnt`, and the live server uses `production`, so this process had neither. Cached tokens were not on the usage object. The stub writes cached tokens as 0.

| Time (UTC) | Step | Attempt | Input | Cached | Output | USD |
|---|---|---:|---:|---:|---:|---:|
| 03:04:41.421 | stage1-extract-statements |  | 0 | 0 | 4,000,000 | 40.00 |
| 03:04:41.424 | stage1-extract-statements |  | 0 | 0 | 4,000,000 | 40.00 |
| 03:04:41.441 | editorial-style-review | 1 | 0 | 0 | 4,000,000 | 40.00 |
| 03:04:41.441 | compliance |  | 0 | 0 | 4,000,000 | 40.00 |
| 03:04:41.442 | editorial-style-review | 2 | 0 | 0 | 4,000,000 | 40.00 |
| 03:04:41.449 | stage5-generate-commentary | 1 | 0 | 0 | 4,000,000 | 40.00 |
| 03:04:41.449 | stage5-generate-commentary | 2 | 0 | 0 | 4,000,000 | 40.00 |
| 03:06:42.509 | stage1-extract-statements |  | 0 | 0 | 4,000,000 | 40.00 |
| 03:06:42.511 | stage1-extract-statements |  | 0 | 0 | 0 | 0.00 |
| 03:06:42.524 | editorial-style-review | 1 | 0 | 0 | 0 | 0.00 |
| 03:06:42.525 | compliance |  | 0 | 0 | 0 | 0.00 |
| 03:06:42.526 | editorial-style-review | 2 | 0 | 0 | 0 | 0.00 |
| 03:06:42.533 | stage5-generate-commentary | 1 | 0 | 0 | 0 | 0.00 |
| 03:06:42.533 | stage5-generate-commentary | 2 | 0 | 0 | 0 | 0.00 |

The first run charged every call because each call looked like the first charge. The second run charged once and then recorded zeros. The month rollup calls the compliance step `qc-compliance-review`. The step names above are the `stage` value on each generation. Neither run wrote a `spend_events` row in the live database or the preview database. The ledger's 18 Nov rows are two small local reviews, not this stub.

This was not a live user action and not a preview deployment. It was a local process with the stub on. A very long source was not involved. The 4,000,000 output tokens are the arithmetic in `usageForFixedUsd`: stub dollars divided by the model's output price.

### Would the spending guard have stopped it

No. The guard throws only after a diagnostic script calls `armSpendCap`. The live app does not arm it, and this run was not the live app. The stub does call the guard check, and then records the invented usage anyway when nothing is armed. Evidence the guard was not armed: the first run recorded seven charged calls, and a ceiling under USD 40 would have stopped the second one.

What would stop a repeat of this false bill is to not send stub usage to Langfuse, or to record USD 0 when `stub` is true. What would stop a real USD 20 call on the live app, where no ceiling applies, is a limit on tokens per call or on source length. Review today only warns at about 20,000 source tokens. Generate and Rewrite refuse a file source past about 200,000 estimated tokens. Neither of those fired here, because there was no source.

### Why the earlier note showed USD 0 for admin accounts

Those calls are not missing an account id. The earlier split labeled an account as Ben only when its email was on the admin list. That list is not in the local environment, so nobody was labeled Ben, and every stored account was called a friend. The traces for Ben's signed-in use do carry the account id.

The spend with no account id is a different bucket: USD 294.01, of which USD 24.46 is on the `production` environment and the rest is `default` or `developmemnt`. That is a run that never called `rememberAccount`. Local scripts and any request with auth off land there. It cannot be split into Ben versus anyone else.

### Accounts, corrected

An account is treated as Ben's own when the email is benruanenz@gmail.com, when `created_environment` is preview, or when the email contains his name. That last rule is what picks up the live sign-in the earlier note had called a friend. Two production accounts match none of those rules. They have no costed review in the window and no Langfuse observations, so real friend use in this period is USD 0. Emails were used only to classify. None are printed here.

Generate and Rewrite counts are Langfuse writing calls (generate, rewrite, adapt). One product run is usually one of those calls.

| Account | Who | Live Langfuse USD | Other Langfuse USD | Saved reviews, live | Saved reviews, preview | Writing calls |
|---|---|---:|---:|---:|---:|---:|
| 1 | Ben, preview sign-in (created 22 Nov) | 0.00 | 48.32 on `default` | 0 | 37 | 44 |
| 2 | Ben, name in the address, created 18 Nov, environment not stored | 21.52 | 0.00 | 16 | 10, the same reviews | 24 |
| 3 | Ben's alternate, benruanenz@gmail.com, created 18 Nov | 2.54 | 0.00 | 2 | 2, the same reviews | 0 |
| 4 | Ben, name in the address, created on production 1 Dec | 1.06 | 0.00 | 1 | 0 | 0 |
| 5 | Ben, name in the address, created on production 30 Nov | 0.67 | 0.00 | 1 | 0 | 2 |
| 6 | Ben, name in the address, created 29 Nov | 0.00 | 0.00 | 0 | 0 | 0 |

Ben's own use under these accounts is USD 74.10 in Langfuse. Real friend use is USD 0.

Four more Clerk-shaped ids are not in either accounts table. They are not in the table above. Their Langfuse totals are USD 1.39, USD 1.37, USD 1.32, and USD 1.19, all environment `default`, with real token counts (about 460,000 to 490,000 input tokens each). The first matches the ledger's b532 discounted cost to the cent, and the second matches b533. They are local reviews, not the stub, and not a known account.

## This pass

No model call. USD 0. The 18 Nov section added no model call either. USD 0.

