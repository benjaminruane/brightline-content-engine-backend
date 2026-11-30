# B620 — Why Ostara shows no “Which source governs?”

Read-only diagnostic. No code changes. No paid model calls. No secrets printed.

## 1. Review under test

| Field | Value |
| --- | --- |
| Account first name | Shanthi |
| Ref | R-39F7 |
| review_id | `8879b02f-5f44-463f-9c3b-a60ac11f07f5` |
| updated_at | 2026-11-30T12:19:09.093Z |
| lastAnalysedAt | 2026-11-30T12:17:14.080Z |

Most recent production Ostara hit on any account was this one (not Benjamin). Other reviews on Shanthi’s account were not opened.

The UI question is driven by the **action-list** entry (`governancePair` + `sources_disagree*` explain codes), not by the card reason alone. `review_state` for this run has **no persisted action list** (`actionList` length 0). Card-level `governancePair` / `disagreementPassages` / `askGoverningSource` are also absent on the conflict card. Pure offline replay of `applyConflictProposal` / `fillAction` on the saved statements (stubbed model; no LLM) reproduces what the action list would have returned.

## 2. Red / amber cards citing two or more sources

Only one card qualifies.

| S | Shown label | disagreementPassages | governancePair | askGoverningSource | Action-list explainCode |
| --- | --- | --- | --- | --- | --- |
| S1 | Conflicts with the source | absent | absent | absent / null | not stored; pure replay → `conflict_suppressed_figure_agrees` |

S2 (“Total commitments were EUR 1.3 billion”) cites two sources and once looked like a multi-source money clash, but B602 rounding set it to green (`nothing_raised`) with `askGoverningSource: false` and `multiSourceFigures` for 1.25bn / 1.2bn. It is **not** red/amber, so it is out of step 2’s list. S3 and S4 are green / single supporting source for the claim.

## 3. Cause for S1 (no governancePair)

**Classification: (b)** — disagreement was detected by the evidence reading, then a later rule removed the governance path.

Evidence that disagreement was detected:

- `matchExplanations`: source 0 **confirmed** at 11.2%; source 1 **conflicting** at 12.4% (“magnitude conflict beyond rounding”).
- `supportSpans`: source 0 passage `Net IRR since inception … 11.2%` (confirmed); source 1 passage `Net IRR since inception was 12.4%.` (conflicting).
- `shownReason` ends: “The sentence uses the 11.2% figure; check which is final.” Same calendar date on both docs (31 March 2025) — **not** the cross-date agreed-vs-completed clear.

Rule that then removes the ask:

- Name: **`conflict_suppressed_figure_agrees`** (B336 AGREEMENT pass in `conflict-engagement.mjs`).
- Trigger words/figures: draft **`11.2%`** agrees with primary excerpt **`Net IRR since inception 11.2%`** (`explain.values`: `draftRaw: "11.2%"`, `sourceRaw: "11.2%"`).
- Effect: `findCandidatePairs` yields **no** pairs (AGREED draft tokens are excluded); `detectDisagreementOnFinding` returns **null** when the pairing source confirms the draft (it never promotes the other span’s 12.4% into a `governancePair`); with empty pairs + non-empty agreements the outcome is unaddressed under that slug, **without** `governancePair` / `disagreementPassages`.
- So the card still reads as a two-source conflict, but the action-list path that would show “Which source governs?” never stamps the pair. Not run-to-run variance: the same saved card always replays to this slug.

Not (a): the reading clearly named two different values. Not cross-date clear. The missing action-list persistence in `review_state` is secondary; even when the list is rebuilt from this save, the question still does not appear.

## 4. Older Ostara saves (any account) with the question

None found. Scan of Ostara-mentioning `review_state` rows (skipping other Shanthi reviews) found **zero** saves with `askGoverningSource`, stored `governancePair`, `disagreementPassages`, or `sources_disagree` in analysis.

Closest older multi-source Ostara conflict save (anonymous account, updated 2026-11-20T05:04:32Z, no ref):

| Card | Compare to R-39F7 S1 |
| --- | --- |
| S2 IRR (“…11.2 percent…”) | Same pattern: conflicts, no ask / pair / passages |
| S3 portfolio companies | conflicts, no ask / pair / passages |
| S4 commitments EUR 1.3bn | conflicts, no ask / pair / passages (unlike R-39F7 where B602 greened commitments) |

Benjamin’s older Ostara rows in this scan had no red/amber multi-source cards with a governance stamp either.

## 5. Verdict

S1 is a **rule misfire / design gap**, not variance: reading prose asks “check which is final,” but B336 `conflict_suppressed_figure_agrees` (pairing excerpt agrees with draft 11.2%) suppresses both a rewrite and the governing-source question, even though the other source’s 12.4% span is on the card.
