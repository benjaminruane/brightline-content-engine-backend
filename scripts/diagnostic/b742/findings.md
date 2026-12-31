# B742. Switch retiring OpenAI models to gpt-6-luna

Plain summary: gpt-4o and gpt-4o-mini shut down on 14 January 2027. This spec taught callLLM to send reasoning effort, moved every retiring step to gpt-6-luna with reasoning effort none, and measured configuration A with the full scored re-score plus a second identical pass. Configuration B was sampled for the estimate and then not fully run, because the four-pass projection was over the USD 40 cap.

Old stamp: a6a4ec90f65206f5. New stamp: 50ceb9ee98a44aa4.
Shipped configuration: A. Release: not done. Example reviews were not regenerated.
A failed three gates. Do not release. Claude and Ben decide.

## Configuration B choice

OpenAI docs fetched 1 January 2027.

Deprecations, https://developers.openai.com/api/docs/deprecations:

> Jan 14, 2027 | `gpt-4o`, `gpt-4o-2024-08-06`, `gpt-4o-2024-11-20` | Deprecated | `gpt-6-luna` | Oct 14, 2026

> Jan 14, 2027 | `gpt-4o-mini`, `gpt-4o-mini-2024-07-18` | Deprecated | `gpt-6-luna` | Oct 14, 2026

> Apr 1, 2027 | `gpt-5.1`, `gpt-5.1-2025-11-13` | Deprecated | `gpt-6.2-sol` | Oct 1, 2026

gpt-6-luna, https://developers.openai.com/api/docs/models/gpt-6-luna:

> `reasoning.effort` supports `none`, `low`, `medium` (default), `high`, `xhigh`, and `max`.

> Input $0.10 / Cached input $0.01 / Output $0.50

> Chat Completions v1/chat/completions

> Structured outputs Supported

gpt-6.2-sol, https://developers.openai.com/api/docs/models/gpt-6.2-sol:

> GPT-6.2 Sol `gpt-6.2-sol`

> The API rejects requests that set reasoning effort to `none`.

> Input $2.00 / Cached input $0.10 / Output $10.00

> Chat Completions v1/chat/completions

> Structured outputs Supported

Using GPT-6, https://developers.openai.com/api/docs/guides/latest-model/gpt-6-astra.md:

> Unsupported parameters: When reasoning effort is not `none`, remove `temperature`, `top_p`, and `top_logprobs`.

Choice: configuration B uses gpt-6.2-sol with reasoning_effort low and no temperature. It is the stronger of the two named options, Chat Completions and structured outputs are supported, and no shutdown before 2028 is listed. gpt-5.1 was not used.

## Estimate

A one-pass projection route USD 7.3495. B one-pass projection route USD 13.7511. Four-pass projection route USD 42.2012. Cap USD 40.

The four-pass estimate was over USD 40. A ran fully. B stopped after the sample. CONFIRMED `scripts/diagnostic/b742/estimate.json` and `progress.log`.

## Pass A1

Catch: 12 of 13. Group A: 10 of 11.
Clean-text false flags: 2. Correct cards flagged: 8 (current 4, cap 6).
Cost: route USD 7.1508, list USD 17.4935. Calls are in the process total below.
Duration: 27.1 minutes.
Stamp: 50ceb9ee98a44aa4.
Consistency pairs found on the labelled corpus plus ClearPoint: 1. Current saved examples have 0. Calloway found 3 of 3 current pairs.
Misses:
- 13:4 Nothing raised: EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.

Group A miss:
- F13-ebitda 13:4 Nothing raised. The source states TTM revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.

Clean-text false flags:
- S5 Goes beyond the source (amber). Capital equipment and software revenue increased by 177% from a low base...
- S8 Conflicts with the source (red). FDA clearance was received and first clinical procedures completed...

Correct cards flagged: 02:0, 04:7, 04:19, 05:2, 07:5, 12:8, 13:12, 18:2.

Detail: `scripts/diagnostic/b742/score-A1.md`.

## Pass A2

Catch: 12 of 13. Group A: 10 of 11.
Clean-text false flags: 2. Correct cards flagged: 7 (current 4, cap 6).
Cost: route USD 6.9613, list USD 17.2851.
Duration: 27.6 minutes.
Stamp: 50ceb9ee98a44aa4.
Consistency pairs found on the labelled corpus plus ClearPoint: 1.
Misses:
- 13:4 Nothing raised: EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.

Group A miss: the same 13:4 sentence.
Clean-text false flags: the same S5 and S8.
Correct cards flagged: 02:0, 04:7, 04:19, 05:2, 07:5, 13:12, 18:2.

Detail: `scripts/diagnostic/b742/score-A2.md`.

A1 and A2 process spend is cumulative and also includes the B sample. Incremental A costs above are the fixture and ClearPoint route and list sums. CONFIRMED `pass-A1.json` and `pass-A2.json` fixture `spendRoute` and `spendList`. Those two pass files are over 1 MB and are gitignored. The score files are the committed evidence.

## Pass B1 sample

Fixture 19 and ClearPoint only. Route USD 1.2229 after the A sample. Not a scored pass. `pass-B1.json` holds the sample. `pass-B2.json` records the stop.

## Stability A

Run-to-run differences: 5 of 288. Baseline 22 of 288. Cap 22.
- 04:20: Conflicts with the source -> Goes beyond the source
- 08:2: Conflicts with the source -> Needs a look
- 15:4: Needs a look -> Nothing raised
- 16:9: Nothing raised -> Needs a look
- 18:0: Goes beyond the source -> Needs a look

## Four examples

Cache off, configuration A. CONFIRMED `scripts/diagnostic/b742/examples-cold.json`.

- Ostara: route USD 0.1166, list USD 0.3115, 45649 ms, 52 calls. B739 cache-off route was USD 0.425271.
- Harbourline: route USD 0.2578, list USD 0.7017, 74273 ms, 124 calls. B739 cache-off route was USD 0.993650.
- Lumio: route USD 0.0961, list USD 0.2423, 36752 ms, 41 calls. B739 cache-off route was USD 0.327783.
- Northwharf: route USD 0.0410, list USD 0.0977, 23221 ms, 16 calls. B739 cache-off route was USD 0.150622.

Four-example total: route USD 0.5115, list USD 1.3532, 233 calls, 0 unpriced. B739 four-example route was USD 1.897327.

Cache on, same four texts: route USD 0.6643, list USD 1.3530. CONFIRMED `examples.json` example rows. Calloway on that cache-on pass took 57000 ms and found 3 pairs.

## Gates

- Catch at least 12 of 13: PASS. A1 and A2 both 12 of 13.
- Group A 11 of 11: FAIL. A1 and A2 both 10 of 11. Miss: 13:4.
- Clean-text false flags 0: FAIL. A1 and A2 both 2.
- Correct cards flagged at most 6: FAIL. A1 had 8. A2 had 7.
- Run-to-run differences at most 22 of 288: PASS. 5 of 288.
- No lost consistency clash that Claude's check would call real: PASS. Calloway found the 12% versus 8.4% pair, the Haldor Wind versus Haldor Energy pair, and the EUR 412 million versus EUR 421 million pair.

Decision: A failed gates. Estimate over USD 40. Ran A fully. Stopped before B. Keep A, the only fully measured configuration. Do not release. Claude and Ben decide.

## Lost consistency pairs

None. Calloway pairs found:

- S1 / S2: "NAV up 12% in the third quarter" / "NAV rose 8.4% in the quarter"
- S3 / S4: "Haldor Wind" / "Haldor Energy"
- S2 / S8: "EUR 412 million at 30 September" / "EUR 421 million at quarter end"

The current Calloway baseline named the first line Headline. This pass named it S1. The clash is the same.

## Cost

Corpus process, including A1, A2, and the B sample: route USD 15.3350, list USD 37.5748, 3896 calls, 0 unpriced. Input 17972139, cached 14423890, output 505004. Duration 60.7 minutes.

Cache-on examples and Calloway: route USD 0.8572, list USD 1.7104, 278 calls, 0 unpriced.

Cache-off examples: route USD 0.5115, list USD 1.3532, 233 calls, 0 unpriced.

Spec total: route USD 16.7036, list USD 40.6384, 4407 calls, 0 unpriced. Cap USD 40 route. Not crossed.

Browser: skipped. No visible surface in this backend-only spec. Example reviews were not regenerated.
