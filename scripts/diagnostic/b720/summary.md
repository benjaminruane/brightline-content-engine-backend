# B720. Consistency probe: stronger model, and find then verify

No product code. The find instruction is the B719 round 2 wording. Two runs per text. Cap USD 1.50 route. Not crossed.

The stronger model the review pipeline already uses for reading is `claude-opus-4-7` (`READING_MODEL` in `lib/qc/reading-review.mjs`, the same snapshot as `constructive-feedback`). That model rejects `temperature`. The reading path already omits it. The first probe call that sent temperature 0 returned HTTP 400, `temperature is deprecated for this model`, and was not charged. Every later call on that model omitted temperature.

Texts, unchanged: planted 1, 2, 3, 5 must be flagged. Clean 4, 5b, 6, 7, 8, the four example drafts, and ClearPoint must stay clean. The ClearPoint pair is 43% / USD 12.1 million against 80% / USD 5.9 million. Calloway must keep exactly its three fact pairs.

## Scoreboard

| Approach | Result |
|----------|--------|
| A. One call on claude-opus-4-7 | Fail |
| B1. gpt-4o-2024-08-06 finds, gpt-4o-2024-08-06 verifies | Fail |
| B2. gpt-4o-2024-08-06 finds, claude-opus-4-7 verifies | Fail |
| D. Same find, verifier uses the line's own aspect | Pass |

A, B1, and B2 are the specified approaches. D is the follow-up in `proposed-design.md`. C, an earlier follow-up on the same proposals, failed and is recorded there.

Pass means: planted 1, 2, 3, and 5 flagged on both runs; 4, 5b, 6, 7, 8, the example drafts, and ClearPoint clean on both runs; Calloway's three fact pairs on both runs.

## A. One call on claude-opus-4-7

Fail. Mean added cost on this set USD 0.013986 per review, 2.3 seconds.

| Text | Expect | Run 1 | Run 2 |
|------|--------|-------|-------|
| 01 strong / difficult | flagged | not reviewed, empty object | not reviewed, empty object |
| 02 on track / behind plan | flagged | flagged, one judgement pair | flagged, one judgement pair |
| 03 execution | flagged | flagged, plus one further pair | flagged, plus two further pairs |
| 05 strong / difficult, write-down | flagged | missed, no pairs | missed, no pairs |
| 04 balanced margins | clean | clean | clean |
| 05b reconciled | clean | clean | flagged |
| 06 two investments | clean | clean | clean |
| 07 hedge | clean | flagged | flagged |
| 08 outlook next year | clean | clean | clean |
| ClearPoint | clean | not reviewed, empty object | not reviewed, empty object |
| Ostara | clean | clean | clean |
| Harbourline | clean | not reviewed | not reviewed |
| Lumio | clean | not reviewed, empty object | not reviewed, empty object |
| Northwharf | clean | clean | clean |
| Calloway | three fact pairs | three fact pairs | three fact pairs |

Missed. Fixture 1, both runs, returned `{}`. Fixture 5, both runs, returned `{"pairs":[]}`.

False. Fixture 5b, run 2: "Operationally it was a strong quarter for the portfolio." against "After that write-down, returns made it a difficult one."

False. Fixture 7, both runs: "The fund remains on track for its 2026 targets." against "Some targets may slip slightly if exit markets stay slow."

ClearPoint, Harbourline, and Lumio did not return a pairs array the binder could read. Harbourline wrapped the array again, as `{"pairs":{"pairs":[...]}}`, quoting "listings with five of the six largest UK grocers" against "secured a listing with a sixth major UK retailer". Those runs are not reviewed.

## B1. Find on gpt-4o-2024-08-06, verify on gpt-4o-2024-08-06

Fail. The verifier is the question in the spec. A pair is kept only when the answer is false. Mean added cost on this set USD 0.003688 per review, 2.0 seconds. That figure includes the shared find call.

| Text | Expect | Run 1 | Run 2 |
|------|--------|-------|-------|
| 01 strong / difficult | flagged | missed, verifier said true | missed, verifier said true |
| 02 on track / behind plan | flagged | missed, verifier said true | missed, verifier said true |
| 03 execution | flagged | flagged, plus one further pair | flagged, plus two further pairs |
| 05 strong / difficult, write-down | flagged | missed, verifier said true | missed, verifier said true |
| 04 balanced margins | clean | clean | clean |
| 05b reconciled | clean | clean, verifier said true | clean, verifier said true |
| 06 two investments | clean | clean | clean |
| 07 hedge | clean | clean | clean |
| 08 outlook next year | clean | clean | clean |
| ClearPoint | clean | clean, verifier said true | clean, verifier said true |
| Ostara | clean | clean | clean |
| Harbourline | clean | clean | clean |
| Lumio | clean | clean | clean |
| Northwharf | clean | clean | clean |
| Calloway | three fact pairs | three fact pairs | three fact pairs |

Missed pairs, both runs. Fixture 1: "The third quarter was a strong quarter for the portfolio." against "The third quarter was a difficult quarter for the portfolio." Fixture 2: "Northbridge Fund remains on track to meet its targets for 2026" against "Northbridge Fund is behind plan for 2026". Fixture 5: "It was a strong quarter for the portfolio." against "It was a difficult quarter for the portfolio after that write-down."

Verifier reasons on the focus texts:

Fixture 5b, both runs, dropped. "True. The text reconciles these lines by indicating that operationally the quarter was strong due to revenue growth and planned realisations, but the late write-down negatively impacted the overall returns, making it a difficult quarter financially."

ClearPoint, both runs, dropped. Run 1: "True. Both lines can be true as they refer to different aspects of the company's revenue growth: L2 discusses overall revenue growth ... while L4 specifically highlights the significant growth within the neurosurgery division, which is a part of the overall revenue." Run 2 says the same, company revenue against the division.

Calloway, both runs, all three kept. "False. The two lines cannot both be true at the same time because they provide conflicting information about the percentage increase in NAV for the same period; one states a 12% increase while the other states an 8.4% increase." "False. ... conflicting information about the NAV at the end of the same quarter, stating it as both EUR 412 million and EUR 421 million." "False. ... L3 mentions Haldor Wind, while L4 refers to Haldor Energy."

Fixture 5, both runs, dropped. "True. The text indicates that the quarter was initially strong due to revenue growth and successful realisations, but the late write-down of the stake in Calder Mills negatively impacted the overall result, making both statements true for different aspects of the quarter."

The same verifier also dropped fixture 1 and fixture 2, calling them different aspects the text does not name.

## B2. Find on gpt-4o-2024-08-06, verify on claude-opus-4-7

Fail. One miss: fixture 5, both runs. Everything else on the pass bar held. Mean added cost on this set USD 0.005459 per review, 2.7 seconds, including the shared find call.

| Text | Expect | Run 1 | Run 2 |
|------|--------|-------|-------|
| 01 strong / difficult | flagged | flagged, one judgement pair | flagged, one judgement pair |
| 02 on track / behind plan | flagged | flagged, one judgement pair | flagged, one judgement pair |
| 03 execution | flagged | flagged, plus one further pair | flagged, plus two further pairs |
| 05 strong / difficult, write-down | flagged | missed, verifier said true | missed, verifier said true |
| 04 balanced margins | clean | clean | clean |
| 05b reconciled | clean | clean, verifier said true | clean, verifier said true |
| 06 two investments | clean | clean | clean |
| 07 hedge | clean | clean | clean |
| 08 outlook next year | clean | clean | clean |
| ClearPoint | clean | clean, verifier said true | clean, verifier said true |
| Ostara | clean | clean | clean |
| Harbourline | clean | clean | clean |
| Lumio | clean | clean | clean |
| Northwharf | clean | clean | clean |
| Calloway | three fact pairs | three fact pairs | three fact pairs |

Missed. Fixture 5, both runs: "It was a strong quarter for the portfolio." against "It was a difficult quarter for the portfolio after that write-down."

Verifier reasons:

Fixture 5b, both runs, dropped. Run 1: "True. L1 refers to operational performance (revenue growth, completed realisations) while L5 refers to returns after a late write-down, so they describe different aspects of the same quarter that the text reconciles." Run 2 says the same.

ClearPoint, both runs, dropped. Run 1: "True. L2 describes total company revenue growth (43% to $12.1M), while L4 describes a specific division's contribution (80% growth to $5.9M) within that total, so the part and the whole are consistent." Run 2 says the division drove the overall growth.

Calloway, both runs, all three kept. "False. L1 and L2 describe the same metric (NAV change) over the same period (the third quarter) but give incompatible figures (12% vs 8.4%)." "False. Both lines refer to the same quarter-end NAV (30 September) but give different figures (EUR 412 million vs EUR 421 million)." "False. L3 names the new investment Haldor Wind while L4 refers to it as Haldor Energy."

Fixture 5, both runs, dropped. Run 1: "True. L1 describes the operating performance of the portfolio (revenue growth and completed realisations), while L6 describes the overall reported result after the late Calder Mills write-down. Different aspects of the same quarter that the text explicitly reconciles." Run 2 says "operational/trading performance" against "the overall reported result". Neither quoted line names those aspects. The first line says "a strong quarter for the portfolio." The last line says "a difficult quarter for the portfolio."

## Cost

Cap USD 1.50. Route USD 0.924418. List USD 0.924434. 144 calls, 0 unpriced. Cached input 0. The USD 0.000016 gap is rounding of the per-call figures.

Input tokens 124495. Output tokens 17171.

Pre-call estimate, chars/4, no cache, four proposed pairs per text as the upper count: B1 USD 0.365850, B2 verifier USD 0.545520, A USD 0.588180, route USD 1.499550. Actual propose calls were 21 pairs across both runs, not 120.

| Piece | Route USD | Calls |
|-------|----------:|------:|
| Find, gpt-4o-2024-08-06, shared | 0.088037 | 30 |
| B1 verifier | 0.022596 | 21 |
| B2 verifier | 0.075720 | 21 |
| A | 0.419570 | 30 |
| C verifier | 0.167280 | 21 |
| D verifier | 0.151215 | 21 |

Per review on this set, mean of the 30 text-runs. B1, B2, and D include the find call. A is the single reading-model call.

| Approach | USD per review | Seconds per review |
|----------|---------------:|-------------------:|
| A | 0.013986 | 2.3 |
| B1 | 0.003688 | 2.0 |
| B2 | 0.005459 | 2.7 |
| D | 0.007975 | 3.5 |

A text that proposes no pairs pays only the find call, about USD 0.003 and about 1 second. Each verification on claude-opus-4-7 in D cost about USD 0.007 and about 3 seconds.

## Recommendation

Build D. Detail is in `proposed-design.md`.

The labelled-corpus re-score can be skipped. Consistency does not set evidence colour. `consistency.mjs` states that the call never writes a card colour or label. `consistencyPairs` is passed into the reviewer's note only (`applyConsistencyToNote` and `consistencyFindingsText` in `reading-review.mjs`).

## Wall clock

Start 2026-12-14T11:30:54Z. A, B1, and B2 ended 2026-12-14T11:33:43Z. Design C 11:36:17Z to 11:37:32Z. Design D 11:38:41Z to 11:39:46Z. Report written 2026-12-14T11:41:47Z. 9 minutes from the first call to the last. 11 minutes to this report.
