# B741. OpenAI model retirement, read-only check

Plain summary: OpenAI shuts down `gpt-4o-2024-08-06` and `gpt-4o-mini-2024-07-18` on 14 January 2027. This check mapped every call that uses them, tested `gpt-6-luna` and `gpt-5.1-2025-11-13` on four stored texts, and changed no model pin, prompt, or threshold. Review still runs on the retiring models. On this sample both candidates changed Stage 2 labels, and both missed a consistency pair the current model found. Do not switch on this evidence. The later switch spec must run the full scored re-score (about USD 15) and a second identical pass against the 22-of-288 baseline.

Requested id B732 was already a closed row and a committed test prefix. B740 was taken by the local-db and release-pin ship. This diagnostic is B741.

Stamp before and after: `a6a4ec90f65206f5`. Unchanged. CONFIRMED `scripts/diagnostic/b741/results.json`.

Cost: estimate USD 0.655424. Cap USD 5. Route USD 0.393596. List USD 0.435892. 209 calls, 0 unpriced. Duration 313767 ms. Input 280869, cached 60963, output 16981. CONFIRMED `results.json` `spend`.

## Part A. Inventory

Every live QC call goes through `callLLM`, which always sends `temperature` (default 0) and can send `json_object` and `seed`. It does not send `reasoning_effort`, `max_tokens`, tools, or a JSON schema. CONFIRMED `lib/observability.js` L604-614 and L881-888.

Pins: CONFIRMED `lib/qc/model-config.mjs` L20-46.

Typical Review counts use the Harbourline 0.9.18 example: 13 statements, 120 calls, 105 on `gpt-4o-2024-08-06`, 1 on `gpt-4o-mini-2024-07-18`, 14 on `claude-opus-4-7`. CONFIRMED `lib/examples/saved/harbourline-investor-letter.json` `review.meta.llmSpend`.

| Step | File and lines | Model | Settings | Calls on a typical Review |
| --- | --- | --- | --- | --- |
| Stage 1 splitting | `lib/qc/pipeline-v4/stage1-extract-statements.mjs` L255-268 | `gpt-4o-2024-08-06` | temp 0, json_object, no seed, no max_tokens | 1, plus 1 retry if validation fails |
| Stage 1b claim spans | `lib/qc/pipeline-v4/stage1b-extract-claim-spans.mjs` L116-128 | `gpt-4o-2024-08-06` | temp 0, json_object | 0 or 1 batched call when claim spans are on and a compound exists |
| Stage 2 matching | `lib/qc/pipeline-v4/stage2-match-sources.mjs` L1504-1513 | `gpt-4o-2024-08-06` | temp 0, json_object, seed 1 | one call per statement x source, inside the 105 gpt-4o calls |
| Stage 2 passage retry | same file L1442-1455 | `gpt-4o-2024-08-06` | temp 0, json_object, seed 1 | only after a refused confirmation |
| Stage 2 span elicit | same file L1807-1819 | `gpt-4o-2024-08-06` | temp 0, json_object, seed 1 | only when an unsupported span is elicited |
| Stage 2 widened | `lib/qc/pipeline-v4/stage2-match-multipassage.mjs` L93-104 | `gpt-4o-2024-08-06` | temp 0, json_object, no seed | only when the first match needs a wider pass |
| Stage 5 commentary | `lib/qc/pipeline-v4/stage5-generate-commentary.mjs` L186-198 | `gpt-4o-2024-08-06` | temp 0, json_object | 1 per statement (Harbourline 13) |
| Editorial + style (live) | `lib/qc/editorial-compliance-reviewer.mjs` L2243-2258 | `gpt-4o-2024-08-06` | temp 0, json_object | 1 per statement |
| Editorial (legacy key) | same file L2136-2148 | `gpt-4o-2024-08-06` | temp 0, json_object | 0 on the live v4 path |
| Style (legacy key) | same file L2088-2100 | `gpt-4o-2024-08-06` | temp 0, json_object | 0 on the live v4 path |
| Compliance | same file L2499-2515 | `gpt-4o-2024-08-06` | temp 0, json_object | 1 per statement |
| Document-level | `lib/qc/document-level-review.mjs` L345-357 | `gpt-4o-2024-08-06` | temp 0, json_object | 0 on the live v4 path (`runDocumentLevelReview` is not imported by pipeline-v4) |
| Consistency find | `lib/qc/consistency.mjs` L11 and L576-586 | `gpt-4o-2024-08-06` via key `document-level-review` | temp 0, json_object | 2 find calls. Verify is `claude-opus-4-7` and is unaffected |
| Synthesize review | `api/synthesize-review.js` L82-124 | `gpt-4o-2024-08-06` | temp 0, no json | 0 on a typical Review. Endpoint remains |
| Claim extraction | `lib/qc/llm-claim-extraction.mjs` L233-244 | `gpt-4o-mini-2024-07-18` | temp 0, json_object | 0. No importer of `extractClaimsFromDraftLLM` |
| Claim verifier | `lib/qc/llm-claim-verifier.mjs` L75-86 | `gpt-4o-mini-2024-07-18` | temp 0, json_object | 0. No importer of `verifyClaimWithLLM` |
| Summarize source | `api/summarize-source.js` L80-91 | `gpt-4o-mini-2024-07-18` | temp 0, json_object | 0 during Review. 1 per uploaded source. Harbourline recorded 1 mini call |
| Suggest roles | `api/suggest-roles.js` L70-81 | `gpt-4o-mini-2024-07-18` via `summarize-source` | temp 0, json_object | 0 on a one-source Review |
| Summarize source usage | `api/summarize-source-usage.js` L56-73 | `gpt-4o-mini-2024-07-18` | temp 0, no json | 0 on Review. Used by generate/rewrite |
| Summarize rewrite label | `api/summarize-rewrite-label.js` L43-58 | `gpt-4o-mini-2024-07-18` | temp 0, no json | 0 on Review. 1 per rewrite instruction |
| Output scoring | `helpers/scoring.js` L63-75 | `gpt-4o-mini-2024-07-18` | temp 0, json_object | 0. `scoreOutput` has no caller in `api/` or `lib/` |
| Editorial duplication judge | `lib/qc/editorial-duplication-judge.mjs` L103-114 | `gpt-4o-mini-2024-07-18` | temp 0, json_object | 0 unless a conflicting card also has editorial or caution notes |
| Framing fidelity judge | `lib/qc/framing-fidelity.mjs` L160-174 | `gpt-4o-mini-2024-07-18` | temp 0, json_object | 0 unless a supported card carries evaluative wording the pre-filter keeps |

Outside `model-config`:

- `lib/qc/llm-claim-extraction.mjs` L28 fallback `gpt-4o-mini`, used only if the table row is missing.
- `lib/qc/request-budget.mjs`, `preflight-guard.mjs`, `stage-schedule.mjs`, `token-estimate.mjs` use the gpt-4o / gpt-4o-mini strings for TPM defaults, not completions.
- `lib/observability.js` `callOpenAI` takes a caller-supplied model. Live product callers use `callLLM`.
- Diagnostic scripts hard-code retiring ids. Not the Review path.
- `gpt-4.1` and `gpt-4.1-mini`: no occurrence in this backend.

Unaffected, as named: `gpt-5.1-2025-11-13` for writing, adapt, and ask. `claude-opus-4-7` for the reviewer's note and consistency verify.

No tool calls on any retiring-model site. Structured output today is JSON mode (`json_object`), not a JSON schema.

## Part B. API differences

Quotes are from pages fetched on 1 January 2027.

Deprecations, `https://developers.openai.com/api/docs/deprecations`:

> Jan 14, 2027 | `gpt-4o`, `gpt-4o-2024-08-06`, `gpt-4o-2024-11-20` | Deprecated | `gpt-6-luna` | Oct 14, 2026

> Jan 14, 2027 | `gpt-4o-mini`, `gpt-4o-mini-2024-07-18` | Deprecated | `gpt-6-luna` | Oct 14, 2026

> Jan 14, 2027 | `gpt-4.1`, `gpt-4.1-2025-04-14` | Deprecated | `gpt-6-luna` | Oct 14, 2026

> Jan 14, 2027 | `gpt-4.1-mini`, `gpt-4.1-mini-2025-04-14` | Deprecated | `gpt-6-luna` | Oct 14, 2026

> Apr 1, 2027 | `gpt-5.1`, `gpt-5.1-2025-11-13` | Deprecated | `gpt-6.2-sol` | Oct 1, 2026

`gpt-6-luna` model page, `https://developers.openai.com/api/docs/models/gpt-6-luna`:

> `reasoning.effort` supports `none`, `low`, `medium` (default), `high`, `xhigh`, and `max`.

> Chat Completions supports function calling only with `reasoning_effort` set to `none`.

> 1,050,000 context window

> 128,000 max output tokens

> Input $0.10 / Cached input $0.01 / Output $0.50

> Structured outputs Supported

> Function calling Supported

> Snapshots: gpt-6-luna

Using GPT-6 migration quickstart, `https://developers.openai.com/api/docs/guides/latest-model/gpt-6-astra.md`:

> GPT-6.1 Terra, GPT-6 Sol, and GPT-6 Luna support `none`.

> GPT-6 Sol and GPT-6 Luna support function calling in Chat Completions only with `reasoning_effort: "none"`.

> Unsupported parameters: When reasoning effort is not `none`, remove `temperature`, `top_p`, and `top_logprobs`.

`gpt-5.1` model page, `https://developers.openai.com/api/docs/models/gpt-5.1`:

> GPT-5.1 Deprecated `gpt-5.1-2025-11-13`

> Reasoning.effort supports: none (default), low, medium, and high.

> 400,000 context window

> 128,000 max output tokens

> Input $1.25 / Cached input $0.125 / Output $10.00

> Chat Completions v1/chat/completions

> Structured outputs Supported

> Function calling Supported

Using GPT-5.1, `https://developers.openai.com/api/docs/guides/gpt-5.1`:

> `gpt-5.1` is available in the Responses API and Chat Completions API.

> `reasoning.effort` supports `none` (the default), `low`, `medium`, and `high`.

> GPT-5.1 introduces a new reasoning mode: `none`. Unlike GPT-5's prior `minimal` setting, `none` forces the model to never use reasoning tokens, making it much more similar in usage to GPT-4.1, GPT-4o, and other prior non-reasoning models.

Today's retiring models, for comparison. `gpt-4o` page: Input $2.50, Cached input $1.25, Output $10.00, 128,000 context, 16,384 max output. `gpt-4o-mini` page: Input $0.15, Cached input $0.075, Output $0.60, 128,000 context, 16,384 max output.

What breaks today's calls:

- CONFIRMED probe: `gpt-6-luna` with today's shape (`temperature: 0`, no `reasoning_effort`) returned HTTP 400: `Unsupported value: 'temperature' does not support 0 with this model. Only the default (1) value is supported.`
- CONFIRMED probe: the same luna model with `temperature: 0` and `reasoning_effort: "none"` returned `{"ok":true}`.
- CONFIRMED probe: `gpt-5.1-2025-11-13` accepted today's shape (`temperature: 0`).
- `callLLM` cannot send `reasoning_effort`. A pin change to `gpt-6-luna` with no caller change would 400 every QC call.
- Luna default effort is `medium`. If a switch omitted effort, temperature 0 would still be unsupported, and reasoning tokens would bill as output.
- `gpt-6-luna` is not in `PRICING` in `lib/observability.js`. An unlisted model is priced at the highest published rates and warned. CONFIRMED `lib/observability.js` L13-16 of `model-config.mjs` and PRICING L73-87.
- The luna model page lists snapshot `gpt-6-luna` only. There is no dated snapshot string to pin.
- `gpt-5.1-2025-11-13` itself shuts down on 1 April 2027. It is a stopgap, not a destination.
- Today's calls use no tools, so the Chat Completions function-calling limit on luna does not hit Review. It would hit any later tool-calling path.

Candidate tests used luna with `temperature: 0` and `reasoning_effort: "none"`, and gpt-5.1 with `temperature: 0`. Luna reasoning tokens on this run: 0. CONFIRMED usage on `results.json`.

## Part C. Candidate tests

Sample: fixtures 01 Shopify, 02 atNorth, 05 Halden / Westhaven (faulty sentence), and ClearPoint Q1 2026 clean text. Same stored inputs through the current model and both candidates. Cache off. Cap checked before every call. 17 steps x 4 samples x 3 models, plus 5 billed probes (the luna today probe returned 400 and was not charged).

Compliance used a reconstructed system prompt because `buildComplianceSystemPrompt` is not exported. Other live prompts were taken from the exported builders or the source prompt strings.

Schema-valid rate was 4/4 on every step and every model. CONFIRMED `results.json` `byStep`.

Agreement below is the field that matters for that step, against the current model's output on the same input. Free-text fields (commentary, explanation, usage line, rewrite label, synthesize paragraph) are expected to differ; they are not verdicts.

| Step | Current | Luna schema | Luna agree | Luna mean ms | 5.1 schema | 5.1 agree | 5.1 mean ms | Current mean ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stage1-splitting | gpt-4o | 4/4 | 4/4 | 2607 | 4/4 | 4/4 | 3591 | 2922 |
| stage1b-claim-spans | gpt-4o | 4/4 | 1/4 | 1171 | 4/4 | 2/4 | 1300 | 1294 |
| stage2-matching | gpt-4o | 4/4 | 2/4 | 1935 | 4/4 | 3/4 | 2555 | 1569 |
| stage5-commentary | gpt-4o | 4/4 | 0/4 | 1508 | 4/4 | 0/4 | 1666 | 1462 |
| editorial-style-review | gpt-4o | 4/4 | 3/4 | 1545 | 4/4 | 3/4 | 1601 | 1710 |
| compliance-review | gpt-4o | 4/4 | 3/4 | 1081 | 4/4 | 4/4 | 1156 | 1067 |
| document-level-review | gpt-4o | 4/4 | 4/4 | 994 | 4/4 | 4/4 | 984 | 859 |
| consistency-find | gpt-4o | 4/4 | 3/4 | 1075 | 4/4 | 3/4 | 1055 | 986 |
| framing-fidelity-judge | gpt-4o-mini | 4/4 | 4/4 | 1047 | 4/4 | 3/4 | 1583 | 1728 |
| editorial-duplication-judge | gpt-4o-mini | 4/4 | 4/4 | 918 | 4/4 | 4/4 | 1217 | 1003 |
| claim-extraction | gpt-4o-mini | 4/4 | 1/4 | 1400 | 4/4 | 0/4 | 1567 | 2065 |
| claim-verifier | gpt-4o-mini | 4/4 | 0/4 | 1328 | 4/4 | 0/4 | 1494 | 1634 |
| summarize-source | gpt-4o-mini | 4/4 | 4/4 | 1148 | 4/4 | 4/4 | 1989 | 1716 |
| summarize-source-usage | gpt-4o-mini | 4/4 | 0/4 | 1159 | 4/4 | 0/4 | 1147 | 1356 |
| summarize-rewrite-label | gpt-4o-mini | 4/4 | 0/4 | 1010 | 4/4 | 0/4 | 1041 | 996 |
| output-scoring | gpt-4o-mini | 4/4 | 4/4 | 1669 | 4/4 | 1/4 | 1277 | 1387 |
| synthesize-review | gpt-4o | 4/4 | 0/4 | 1944 | 4/4 | 0/4 | 2518 | 2014 |

Sample cost on the four texts, current / luna / 5.1: Stage 2 USD 0.056013 / 0.001853 / 0.031255. Editorial-style USD 0.054993 / 0.001570 / 0.026139. CONFIRMED `byStep.costUsd`.

### Verdict moves

Stage 2, fixture 01. Current `confirmed`. Luna `partially_confirmed`. gpt-5.1 `confirmed`. Stored human label `partially_confirmed`. Sentence:

> Shopify (the "Company") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.

Stage 2, fixture 02. Current `confirmed`. Luna `partially_confirmed`. gpt-5.1 `partially_confirmed`. Stored human label `partially_confirmed`. Sentence:

> As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.

Stage 2, fixture 05 faulty sentence. All three models `conflicting`. Sentence:

> Halden Group has agreed to acquire Norwell Aerospace Components, a leading manufacturer of structural composite components and titanium machined parts, from Westhaven Capital.

Stage 2, ClearPoint. All three models `partially_confirmed` on:

> The company delivered 43% year-on-year growth in revenue to USD 12.1 million, driven by an expansion of the activated installed base to more than 175 global centers and ongoing integration of the recently-acquired IRRAflow product portfolio.

On this one-pass sample, both candidates moved closer to the stored labels on 01 and 02, and held the planted conflict. That is not a switch warrant. Current gpt-4o itself disagreed with the stored labels on 01 and 02 on this pass. Stage 2 stability is a two-pass measurement.

Editorial-style, fixture 05. Current and luna raised `hyperbole_vs_qualitative`. gpt-5.1 raised none. Same Halden sentence as above.

Editorial-style, ClearPoint. Current and gpt-5.1 raised none. Luna raised `defined_term_capitalisation` and `growth_period` on the ClearPoint revenue sentence above. ClearPoint is the clean-text fixture. A new flag there is a false-flag risk.

Compliance, fixture 05. Current and gpt-5.1 raised none. Luna raised `comparative_claim_without_basis` on "a leading manufacturer" in the Halden sentence.

Consistency find, fixture 02. Current kept pair L2 / L4, kind fact: "Partners Group originally acquired atNorth in 2022" against "over the four-year holding period". Luna returned no pairs. gpt-5.1 returned no pairs.

Framing fidelity, fixture 05. Current and luna `clear`. gpt-5.1 `fire`. Same Halden sentence.

## Part D. Recommendation

No model is switched by this spec.

Per step, if a later spec must name a candidate:

| Step | Candidate to take into the switch spec | Why |
| --- | --- | --- |
| Stage 1 splitting | `gpt-6-luna` with `reasoning_effort` none | 4/4 statement-list agreement, schema 4/4, cheaper, similar latency |
| Stage 1b claim spans | hold; measure luna and 5.1 on the span corpus | luna 1/4, 5.1 2/4. Spans can upgrade a partial. They must not be assumed stable |
| Stage 2 matching | hold. Do not switch on this sample | luna 2/4, 5.1 3/4 against current labels. This is the verdict step |
| Stage 5 commentary | `gpt-6-luna` with effort none, after a Review read of the prose | schema 4/4. Commentary cannot change a verdict |
| Editorial + style | hold | luna flagged ClearPoint. 5.1 dropped the 05 hyperbole flag |
| Compliance | `gpt-5.1-2025-11-13` only as a stopgap; luna after the extra 05 flag is judged | 5.1 agreed 4/4. 5.1 shuts down 1 April 2027 |
| Document-level | `gpt-6-luna` with effort none | 4/4 finding-id agreement. Not on the live v4 path |
| Consistency find | hold | both candidates missed the 02 fact pair the current model kept |
| Framing fidelity | `gpt-6-luna` with effort none | 4/4. 5.1 fired on 05 where mini stayed clear |
| Duplication judge | `gpt-6-luna` with effort none | 4/4 |
| Summarize source | `gpt-6-luna` with effort none | publicationState 4/4 |
| Output scoring | `gpt-6-luna` with effort none | overall 4/4. No live caller |
| Unused mini steps (claim extraction, verifier) | `gpt-6-luna` if those paths are revived | not on the live Review path |
| Free-text mini and synthesize | `gpt-6-luna` with effort none, after a read of the lines | schema held. Wording will change |

Destination after 14 January is `gpt-6-luna`, because that is the named replacement. `gpt-5.1-2025-11-13` can keep today's `temperature: 0` shape, and it shuts down on 1 April 2027.

Expected Harbourline Review cost if token counts stay as the 0.9.18 example and luna runs at effort none:

- Today route USD 0.993650, of which gpt-4o USD 0.7195575, mini USD 0.0000666, opus USD 0.274026.
- Same gpt-4o tokens on luna rates: about USD 0.022160. Same mini tokens on luna rates: about USD 0.000045. Opus unchanged. Projected Review about USD 0.296. HYPOTHESIS: token counts will move.
- Same gpt-4o tokens on gpt-5.1 rates: about USD 0.307456. Mini on 5.1 rates: about USD 0.000600. Projected Review about USD 0.582. HYPOTHESIS, same token-count assumption.

Prompt or code changes a switch spec must make for luna:

- Teach `callLLM` to send `reasoning_effort: "none"` for luna, or every QC call 400s on temperature 0.
- Add `gpt-6-luna` to `PRICING`.
- Decide the pin string. The model page lists only `gpt-6-luna`.
- Revisit TPM defaults that still name gpt-4o.
- Leave prompts and thresholds unchanged until the re-score says otherwise.

Stage 2 matching stability risk: high. Seed 1 already does not pin `hasConflict` (B61). On this sample luna moved 2 of 4 labels and 5.1 moved 1 of 4, against the current model. A cheaper or closer-to-label result on one pass is not stability.

What the switch spec must measure:

- The full scored re-score, about USD 15, on the labelled corpus plus ClearPoint.
- A second identical pass for stability against the 22-of-288 baseline.
- Catch, group A, clean-text false flags, and confirmed cards that become red or amber.
- Luna with `reasoning_effort` none, not the default `medium`.
- Consistency pairs on Calloway and fixture 02, because both candidates dropped the 02 pair here.

Browser: skipped. No visible surface. Product code was not changed.
