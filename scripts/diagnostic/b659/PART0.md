# B659 Part 0

## Where P1 to P5 are decided today

| Principle | Sites | SEEN cause |
|-----------|-------|------------|
| P1 whole-sentence support | Stage 3 (`anyConfirmed` before partial); `checksDisagreeGoesGreen` / `everyReadingFactMatched` vacuous true with no figure/date/name; reading bucket `none` greening a half-backed sentence; exit-gate Rule B | SEEN 1 and 2: invented or half-backed prose greened when facts list empty or one clause matched |
| P2 support passage must state the claim | Closest-passage / primary excerpt can be a title or header (`alignEvidenceWithReason`, `clearUnaddressedExcerpt`, B606 relevant passages); matcher can still classify confirmed | SEEN 1: closest passage = memo title line |
| P3 status only when draft stronger | `decideTransactionStatus`: `!chosen && (defaultStatusNeedsConfirm \|\| claimed)` asks on any claim; `completionEffect` ignores source already done | SEEN 3 and 4: completion / status question when source already matches or is stronger |
| P4 status never replaces | `shownTrace`: `completionEffect` replaces non-LOUD states including `beyond`/`partial`; `applyStatusRuling` restamps colour and reason alone when `needsConfirm` | SEEN 5: Shopify description finding replaced by completion only |
| P5 reason names backed and gap | `alignEvidenceWithReason` / `clearUnaddressedExcerpt` absolute "Nothing in the source addresses this." when furniture or weak overlap; naming path skips when reason already that phrase | SEEN 6: figures backed, description not; absolute nothing copy |

## AGREE / AMEND / REJECT

| | Verdict | Reason |
|---|---|---|
| P1 | AGREE | Matches labelled-set adjudication (mixed sentence is P). Mechanism: refuse vacuous green; keep beyond/partial when reading or unmatched prose names a gap; do not retune labels. |
| P2 | AGREE | A title or nearby line is furniture, not support. Mechanism: demote quiet confirmed faces whose primary is heading-only and shares no claim content. |
| P3 | AGREE | Mechanism: infer source status rank; ask only when draft claim rank exceeds source rank and chosen rank. |
| P4 | AGREE | Mechanism: do not let completionEffect replace a raised face; compose status reason with prior findings; colour = most severe. |
| P5 | AGREE | Mechanism: when part is backed, compose "supports X, but not Y"; never absolute nothing in that case. |

No REJECT. No AMEND of the principles. Approximation (B657a), figure/date/name checks, and verdict labels stay.

## Labelled-set cost

Closed corpus: fixtures 01 to 20, 261 statements. Labels are not moved.

Full before-and-after evidence re-score estimate: 261 statements x about USD 0.10 per statement x 2 passes = about USD 52. That exceeds USD 8.00.

Cost rule applied: run only affected rows (B426 census partial-support quiet greens and completion-status rows) plus a 5-fixture sample. Full-run estimate recorded above; partial run only.

## NEW FILES

- `lib/qc/claim-coverage.mjs`
- `scripts/diagnostic/b659/PART0.md`
- `scripts/diagnostic/b659/RESULT.md`
- `scripts/diagnostic/b659/live.mjs`
- `scripts/diagnostic/b659/live.json`
- `scripts/diagnostic/b659/labelled-score.mjs`
- `scripts/diagnostic/b659/labelled-score.json`
- `scripts/diagnostic/b659/labelled-before.json`
- `scripts/diagnostic/b659/labelled-before-score.json`
- `scripts/diagnostic/b659/labelled-after.json`
- `scripts/diagnostic/b659/evidence-after/` (sample evidence pass)
- `tests/b659-whole-sentence-support.test.mjs`
- `tests/fixtures/b659/seen-cases.json`
