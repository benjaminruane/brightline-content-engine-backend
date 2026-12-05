# B660b Part 0

## agreeVerdictWithReason: silent vs difference

CONFIRMED in `lib/qc/exit-gate.mjs`. Today it matches words in the reason:

- Silent: `/\b(?:says nothing|nothing (?:in the source|about)|does not (?:state|mention|describe|address|say|support|cover)|is silent|not stated)\b/i`
- Different: `/\b(?:instead of|rather than|differ(?:s|ed|ing)?|disagrees|asserts)\b/i`

When the state is conflicts or not_in_source and the reason matches silent and not different, the label becomes Goes beyond the source.

That is a wording-match rule. Item 4 replaces it with a structured field (`sourceStance` on the reading note: `silent` | `different` | `none`).

## Past-text short name

CONFIRMED in `pastTextShortForm` (`lib/past-finals.mjs`). It prefers `row.title` (from `text_name`) over `outputLabel`. The B660a Harrow fixture stores `title: "investor letter"` and `outputType: "investor_letter"` while the Generate job is a reporting commentary, so the mark said investor letter. Fix: short form uses the past text's `outputLabel` / output type, not the freeform title.

## Generate latency

CONFIRMED path: `beginPastFinals` (suitability call) then draft then `completePastFinals` (sense call, optional redraft, second sense). That is up to four model calls after B660a. Preview ~2 minutes vs ~20 seconds earlier fits an extra sense/redraft pass on a slow drafting model. Fold: keep one sense call; after a redraft, apply deterministic cleanup and do not call sense again unless the redraft left a named invention. Report wall times on the live fixtures.

## Why the standing description is dropped

HYPOTHESIS confirmed by prompts: sense says prefer leaving out an assertion only a past text provides, and may `pass: false` on the description; redraft then removes it. `absorbCarriedFailure` only rescues a quoted lookAt that overlaps a past text. When the model fails without quoting, or redrafts it away, nothing puts it back. Round 2 kept it when the model listed it in `carried` instead of failing. Fix: instruct that a standing company/fund description today's sources lack is carried and marked (pass stays true); after sense, ensure it is present and judged for marking.

## AGREE / AMEND / REJECT

| Item | Verdict | Reason |
|------|---------|--------|
| 1 Standing description | AGREE | Matches B656c option b and B658. |
| 2 Every source fact kept | AGREE | Principle: sources decide what is said; do not invent fillers. |
| 3 Panel wording | AGREE | Instruct the panel writer; stop post-hoc phrase replace as the fix. |
| 4 No wording-match rules | AGREE | Replace reason-text regex with `sourceStance`. |
| 5 Names and speed | AGREE | Short form from output type; drop the second sense call after redraft. |

## NEW FILES

- `tests/b660b-drafting.test.mjs`
- `scripts/diagnostic/b660b/PART0.md`, `live.mjs`, `live.json`, `RESULT.md`
