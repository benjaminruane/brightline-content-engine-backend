# Review cost baseline

Read on 1 Dec 2026. No model calls. The figures are the cost already saved with each review (`analysisResult.meta.llmSpend`) in the production and preview databases, plus the known run in `docs/SPEND_LEDGER.md`. Word counts were computed in the database. This note does not contain draft text, source text, or user identities.

## In short

A typical stored review costs about USD 0.47 after the cache discount, and about USD 0.62 at list price. The cheapest stored review was USD 0.10. Nine in ten were at or under about USD 1.13. The most expensive was USD 1.98.

What moves the cost is the number of statements. One more statement is about USD 0.10. Longer drafts cost more because they contain more statements, about one statement per 21 draft words. The length of the sources, up to about 5,300 words in this set, barely moves the cost. A review with a 5,282 word source cost USD 0.94, less than shorter sources that had more statements.

Use these figures for the next paid run:

- About USD 0.10 per statement.
- If the statement count is not known yet, about USD 0.37 per 100 draft words.
- Do not use the older token formula. It estimated four example reviews at USD 0.79. They cost USD 1.76.

The on-screen warning is unchanged. It still uses the token formula and still starts at about 20,000 source tokens.

## How many reviews have a saved cost

Production has 89 saved texts. 31 have a cost. Preview has 154 saved texts. 60 have a cost. 23 of the production rows are the same review as a preview row (same review time, cost, word counts, statement count, and source count). The unique set is 68: the 60 preview rows plus 8 that exist only in production.

The saved costs run from 27 Sep 2026 through 1 Dec 2026. The first review time is 27 Sep 2026, 09:02 UTC. The last is 1 Dec 2026, 08:08 UTC.

Production is missing a cost on 58 rows. Preview is missing a cost on 94 rows (93 have an analysis object and no cost, and 1 has no analysis at all).

Why the cost is missing:

- The cost field starts with reviews analyzed on 27 Sep 2026. Ten reviews that do have statements were created from 24 Aug 2026 through 18 Sep 2026, before the cost was saved, and were saved again later.
- The rest have an analysis object but no statements and no meta. They are not completed reviews. The completion flag is not stored on the row, so a "done but no cost" count cannot be read. None of the rows are marked replayed.

One unique review has a draft word count of 0. Seven have a source count of 1 and a source word count of 0, which means the stored source text was empty. Those seven are a missing input. They are not evidence that sources are free. They are left out of the per-word rates below and listed on their own.

## Cost per review

68 unique reviews. Discounted is the saved `costUsd` (cached input at the cached rate). List price charges every input token at the published input rate and every output token at the published output rate. Cached tokens are already inside the input count, so the list price does not apply the cache discount. Every row used only priced models: gpt-4o-2024-08-06, gpt-4o-mini-2024-07-18, and claude-opus-4-7. Unpriced calls were 0.

| | Minimum | Median | 90th percentile | Maximum |
|---|---:|---:|---:|---:|
| Discounted USD | 0.098060 | 0.474383 | 1.130261 | 1.979767 |
| List USD | 0.137125 | 0.623997 | 1.552577 | 2.075767 |

The mean discounted cost is USD 0.631929. The mean is pulled up by the long investor letters in the outlier table. The median is the better typical figure.

## Cost per 100 draft words, and per 1,000 source words

| | Reviews | Minimum | Median | Maximum |
|---|---:|---:|---:|---:|
| USD per 100 draft words | 67 | 0.173685 | 0.369227 | 1.574514 |
| USD per 1,000 source words | 61 | 0.069702 | 0.841240 | 7.193235 |

The source-word rate is not a planning figure. A short source makes the rate look large even when the review was cheap. The median per 1,000 source words is USD 0.84, and the maximum is USD 7.19, because some sources are only a few hundred words.

## What drives the cost

On the 68 reviews, the correlation with discounted cost is:

| Driver | Correlation with cost |
|---|---:|
| Statement count | 0.94 |
| Draft words | 0.89 |
| Source count | 0.23 |
| Source words | 0.06 |

A straight line fitted to the same rows puts about USD 0.096 on each statement, about USD 0.0004 on each draft word, and about USD 0.017 on each 1,000 source words. Statement count is the driver. Draft length mostly comes along because longer drafts have more statements. Source length does not, inside the sources we have stored (the longest is 5,282 words).

## Typical cost for a planned draft

Statement count below uses the observed rate of about one statement per 21 draft words. "Neighbors" are stored reviews close to that size. "Extrapolation" means no stored review is close, so the figure is the fitted line, not a measured review.

| Draft words | Source words | Statements used | Discounted USD | Basis |
|---:|---:|---:|---:|---|
| 150 | about 2,000 | 5 in the neighbors, 7 on the line | 0.39 to 0.53 measured; 0.57 on the line | Three stored reviews of 140 to 141 draft words and 2,213 source words cost USD 0.391764, 0.399006, and 0.533292. |
| 150 | about 6,000 | 7 | 0.64 | Extrapolation. No stored source is 6,000 words. The nearest short drafts have about 3,560 source words and cost about USD 0.49 to 0.50. |
| 400 | about 2,000 | 18 to 19 | about 1.50 to 1.98 | No stored draft is 400 words. The longest are 380 word investor letters, 17 or 18 statements, about 1,667 source words. The fitted line is USD 1.81. |
| 400 | about 6,000 | 19 | 1.88 | Extrapolation. Same 380 word letters, plus the small source-length term. |
| 1,500 | about 2,000 | 71 | 7.19 | Extrapolation. Nothing stored is near 1,500 draft words. |
| 1,500 | about 6,000 | 71 | 7.26 | Extrapolation. The source term adds about USD 0.07. |

The rule of thumb for these cells is simpler and close enough: USD 0.10 times the statement count. A 150 word draft is about 7 statements and about USD 0.70. A 400 word draft is about 19 statements and about USD 1.90. A 1,500 word draft is about 71 statements and about USD 7.10. Add nothing for source length unless the source is far beyond the 5,300 words measured here.

## Outliers

These are the reviews at or above the 90th percentile (discounted USD 1.130261). They are investor letters and one commentary, all new direct investments, and they are the reason the mean sits above the median. They are not folded back into a "typical" figure.

| Day | Output | Text type | Draft words | Source words | Sources | Statements | Calls | Discounted USD | List USD |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| 2026-11-14 | investor letter | new direct investment | 380 | 1667 | 1 | 18 | 128 | 1.979767 | 2.075767 |
| 2026-11-14 | investor letter | new direct investment | 380 | 1667 | 1 | 18 | 128 | 1.973236 | 2.071796 |
| 2026-11-13 | investor letter | new direct investment | 380 | 1668 | 1 | 18 | 127 | 1.972199 | 2.068199 |
| 2026-11-13 | investor letter | new direct investment | 380 | 1667 | 1 | 18 | 126 | 1.905833 | 2.047433 |
| 2026-11-14 | investor letter | new direct investment | 380 | 1667 | 1 | 18 | 129 | 1.627783 | 2.074023 |
| 2026-11-15 | reporting commentary | new direct investment | 380 | 1667 | 1 | 17 | 118 | 1.496792 | 1.804952 |
| 2026-11-13 | investor letter | new direct investment | 264 | 1057 | 2 | 10 | 114 | 1.166245 | 1.385606 |

The long source, kept out of the averages above as its own row. It cost less than the 18 statement letters.

| Day | Output | Text type | Draft words | Source words | Sources | Statements | Calls | Discounted USD | List USD |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| 2026-11-23 | investor letter | special topic | 301 | 5282 | 1 | 11 | 75 | 0.940104 | 1.793390 |

Reviews left out of a per-word rate because a word count was 0. A source count of 1 with 0 source words means the stored source text was empty.

| Day | Output | Text type | Draft words | Source words | Statements | Calls | Discounted USD | List USD | Left out of |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| 2026-11-12 | press release | new direct investment | 0 | 777 | 9 | 78 | 0.908237 | 1.091117 | per 100 draft words |
| 2026-10-31 | reporting commentary | new direct investment | 195 | 0 | 8 | 54 | 0.766227 | 0.814228 | per 1,000 source words |
| 2026-11-22 | reporting commentary | special topic | 255 | 0 | 10 | 69 | 0.750485 | 1.409788 | per 1,000 source words |
| 2026-11-22 | general text | general | 246 | 0 | 11 | 70 | 0.581623 | 0.844223 | per 1,000 source words |
| 2026-10-23 | reporting commentary | new direct investment | 150 | 0 | 6 | 38 | 0.525795 | 0.554275 | per 1,000 source words |
| 2026-11-20 | general text | general | 28 | 0 | 3 | 21 | 0.285828 | 0.323748 | per 1,000 source words |
| 2026-11-20 | reporting commentary | special topic | 18 | 0 | 2 | 12 | 0.283413 | 0.312693 | per 1,000 source words |
| 2026-09-27 | reporting commentary | new direct investment | 147 | 0 | 6 | 39 | 0.255317 | 0.422837 | per 1,000 source words |

## Langfuse, last 30 days

Twelve stored reviews from 1 Nov 2026 onward were looked up in Langfuse by their saved trace. Langfuse had a cost for each one. Its total was lower every time, between about a third and about two thirds of the saved route cost, and it counted fewer calls than the saved meter. The baseline uses the saved route cost.

Over the same 30 days Langfuse recorded USD 693.381775 across 40,253 observations. That is the whole project log, not these reviews. The largest shares were diagnostic pipeline stages and note-writing jobs: editorial style review USD 131.88, statement extraction USD 121.52, a note job USD 120.96, commentary generation USD 93.87, compliance review USD 81.70, and source matching USD 107.48 together. Parent spans with no cost of their own are not in those shares.

## A known diagnostic run, not in the 68

The 1 Dec 2026 example reviews in the spend ledger are four Reviews saved as example files, not rows of the stored-text set above. List USD 2.560161. Discounted USD 1.756868. 224 calls. The token formula had estimated USD 0.79 against a ceiling of USD 1.00. The ceiling did not stop the run. Those four stay in the ledger. They are not mixed into the percentiles.
