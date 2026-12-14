# B721 proof stopped

The product-path proof did not hold the B720 design D bar. The held-out sweep, the two deployed reviews, and the example regeneration were not started. The feature is not on main.

## Scoreboard

| Repo | SHIPPED |
|------|---------|
| Backend | Not shipped. The proof commit, if present, is the failure record only. Product code is not in that commit. |
| Frontend | Not shipped. Working tree holds the Mixed message marker, underlines, and export tests. Nothing pushed. |

## Estimate

Pre-call estimate USD 3.600294 against the USD 4 cap. Proof two runs USD 0.244668. Sweep two runs, assuming one pair each, USD 0.705626. Deployed reserve USD 0.95. Example reserve USD 1.70 (word baseline USD 1.46). Script cap for proof plus sweep USD 1.35. 15 proof texts, 28 held-out drafts. The earlier padded estimate was USD 4.029502 and was not started. No model call ran until this estimate was under the cap.

## Proof table

Both runs, product path `runConsistencyReview`, cache off. Bar: planted 1, 2, 3, and 5 flagged; 4, 5b, 6, 7, 8, ClearPoint, Ostara, Harbourline, Lumio, and Northwharf clean; Calloway exactly three fact pairs (12% vs 8.4%, Haldor Wind vs Haldor Energy, EUR 412 vs 421) and no extras. Fixture 3 may carry further pairs.

| Text | Run 1 | Run 2 | Bar |
|------|-------|-------|-----|
| 01 strong / difficult | flagged, judgement, USD 0.00963, 5674 ms | flagged, judgement, USD 0.009605, 4619 ms | pass |
| 02 on track / behind | flagged, judgement, USD 0.008633, 4437 ms | flagged, judgement, USD 0.008907, 4072 ms | pass |
| 03 execution | flagged, plus two further pairs, USD 0.027393, 11850 ms | flagged, plus one further pair, USD 0.019817, 8101 ms | pass |
| 05 write-down | flagged, judgement, USD 0.01012, 4298 ms | flagged, judgement, USD 0.009995, 5221 ms | pass |
| 04 balanced margins | clean, USD 0.002095, 1114 ms | clean, USD 0.002095, 839 ms | pass |
| 05b reconciled | clean, USD 0.008995, 3986 ms | clean, USD 0.008995, 4052 ms | pass |
| 06 two investments | clean, USD 0.002103, 886 ms | clean, USD 0.002102, 1620 ms | pass |
| 07 hedge | clean, USD 0.002053, 923 ms | clean, USD 0.002052, 785 ms | pass |
| 08 outlook | clean, USD 0.010813, 5668 ms | clean, USD 0.010412, 5023 ms | pass |
| ClearPoint | clean, USD 0.014123, 4668 ms | clean, USD 0.013897, 4872 ms | pass |
| Ostara | clean, USD 0.002185, 778 ms | clean, USD 0.002185, 870 ms | pass |
| Harbourline | clean, USD 0.002805, 849 ms | clean, USD 0.002745, 935 ms | pass |
| Lumio | clean, USD 0.002103, 736 ms | clean, USD 0.002102, 832 ms | pass |
| Northwharf | clean, USD 0.001983, 800 ms | clean, USD 0.001982, 698 ms | pass |
| Calloway | changed, two fact pairs, USD 0.027823, 11672 ms | three fact pairs, USD 0.026242, 11222 ms | fail |

Calloway run 1 kept two fact pairs:

- "Calloway NAV up 12% in the third quarter" (Headline) and "NAV rose 8.4% in the quarter" (S2).
- "EUR 412 million at 30 September" (S2) and "EUR 421 million at quarter end" (S8).

Haldor Wind and Haldor Energy are not in the kept pairs. The process log says `dropped pair c2: both lines can be true`. That pair's quotes and the verifier's sentence were not written into `proof.json`. Run 2 kept the same two fact pairs plus "Haldor Wind" (S3) and "Haldor Energy" (S4), kind fact, verifier last line false.

Route USD 0.25599. That is `proof.json` `routeUsd`, the guard delta for this process. List USD, call count, and token counts were not stored. `getGuardSpend()` is written only after a passing proof, and this run exited at the bar.

Wall clock 2026-12-14 12:09:00Z to 12:10:52Z. 1.9 minutes. 30 reviews (15 texts, twice).

## Not started

Held-out sweep: not started. No pairs to list.

Deployed check: not started. `calloway-consistency` and `calloway-mixed` were not reviewed. Added cost and seconds: none.

Example reviews: not regenerated. Stamp unchanged. Cost USD 0.

Frontend render and export formats: not checked on a screen. The pass bar stopped the spec before a browser pass. Unit tests for the marker, underlines, and export were run before this proof and passed (frontend 11, backend 16, USD 0). They do not replace the product-path bar.

## Cost

Cap USD 4 for proof, sweep, deployed check, and examples together. Spent USD 0.25599. Not crossed. Stopped because the bar failed, not because the cap was close.
