# B663 live check

Stamp before: `8799f27268a838d4`. Stamp after: `073295c50d379d88`. Cache OFF. Cap USD 0.15. Spent USD 0.133607. Stopped approaching the cap during pass 3 (after norvane-rewrite). Not crossed.

Seventeen completed drafts via `scripts/diagnostic/b660h/measure.mjs` with `B660H_OUT=scripts/diagnostic/b663`: five campaign cases plus press-same and exit-legacy-choice (harness default). Passes 1 and 2 complete for all seven; pass 3 harrow, norvane, and norvane-rewrite only.

## Pass criteria

- No empty drafts: met. Zero empty finals. One empty-draft retry recorded (press-same pass 2) that recovered a non-empty draft.
- Harrow has no fund-type sentence: met on 3/3. No "growth-focused", "growth equity", or "private equity fund" wording.
- No rule that passed in B660k fails more often: met. Harrow R4, press completeness, and exit "strategic buyer" all improved. press-same R5 still misses on completed runs (same residual class as B660k pass 1). norvane R4 outlook miss fell from 2/3 in B660k to 1/3 here.

## Score table (final draft)

| Case | Runs | Pass sum | Max | Sense | Avg USD | Empty retry |
|---|---:|---:|---:|---|---:|---:|
| harrow | 3 | 24 | 24 | 3/3 | 0.008513 | 0 |
| norvane | 3 | 23 | 24 | 3/3 | 0.011924 | 0 |
| norvane-rewrite | 3 | 24 | 24 | 3/3 | 0.009632 | 0 |
| press | 2 | 16 | 16 | 0/2 | 0.004850 | 0 |
| exit | 2 | 16 | 16 | 0/2 | 0.005175 | 0 |
| press-same | 2 | 14 | 16 | 2/2 | 0.008677 | 1 |
| exit-legacy-choice | 2 | 16 | 16 | 0/2 | 0.002998 | 0 |

## Misses

- norvane pass 1 R4: outlook or consolidation language.
- press-same passes 1 and 2 R5: investment stated repeatedly.

## Verbatim

### harrow pass 1

```
In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%, mainly due to a markdown at portfolio company Calder Systems after a delayed product launch. Calder Systems was the largest driver of the fund's valuation movement in the period, as the markdown more than offset stable performance elsewhere in the portfolio. Meridal Foods continued to trade in line with plan. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter.
```

### exit pass 1

```
In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. Arlo Propulsion is a strategic buyer. During Halden Group's four-year holding period, revenue at Lindqvist Marine tripled and the company opened a production site in Poland. The exit generated a gross multiple of 2.1x and a gross IRR of 17%.
```

## Labelled corpus

Evidence labels: no labelled-corpus item depends on the new `repeated_information` editorial rule or on the DRAFT_FACTS_LINE wording. No evidence label moves. Example reviews were not regenerated. Stamp moved because `editorialRules.js` is in the review stamp set.
