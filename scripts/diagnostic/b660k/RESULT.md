# B660k live check

Stamp before: `15bdc8f6610b659e`. Stamp after: `8799f27268a838d4`. Cache OFF. Cap USD 0.15. Spent USD 0.137451. Stopped approaching the cap during pass 3 (after harrow and norvane). Not crossed.

Sixteen completed drafts via `scripts/diagnostic/b660h/measure.mjs` with `B660H_OUT=scripts/diagnostic/b660k`: five campaign cases plus press-same and exit-legacy-choice. Passes 1 and 2 complete for all seven; pass 3 only harrow and norvane.

## Score table (final draft, House-style-aware scorer)

| Case | Runs | Pass sum | Max | Sense | Avg USD |
|---|---:|---:|---:|---|---:|
| harrow | 3 | 21 | 24 | 3/3 | 0.010467 |
| norvane | 3 | 22 | 24 | 3/3 | 0.010735 |
| norvane-rewrite | 2 | 16 | 16 | 2/2 | 0.013065 |
| press | 2 | 12 | 16 | 0/2 | 0.005306 |
| exit | 2 | 14 | 16 | 0/2 | 0.005920 |
| press-same | 2 | 15 | 16 | 2/2 | 0.007596 |
| exit-legacy-choice | 2 | 14 | 16 | 0/2 | 0.005034 |

## Extra-case pass criteria

(a) press-same: FOR IMMEDIATE RELEASE, headline on its own line, panel naming Brightwell Dental press release (Final, 5 December 2026). Met on both completed runs. Pass 1 had an R5 investment-repeat miss; pass 2 was 8/8.

(b) exit-legacy-choice: stored chosen Ostrava without writerPicked. pastMode stayed `default`, selected empty, no Ostrava panel on either run. Source return terms used (`gross multiple of 2.1x`, `gross IRR of 17%`). Still missing the words "strategic buyer" on both runs (same residual as exit).

## Remaining misses

- exit / exit-legacy-choice R3: missing "strategic buyer" (all completed exit runs). Buyer name Arlo Propulsion is kept; the source's "a strategic buyer" phrase is not. Exit outline buyer line was tightened after this measurement; no second live pass (cap).
- harrow R4: invented fund-type sentence ("growth-focused private equity fund" / "growth equity fund") on all 3 runs. Portfolio company is no longer scored as a miss.
- norvane R4: outlook or consolidation language on passes 2 and 3.
- press pass 2: empty model output (headline and body missing); 4/8. Pass 1 was 8/8.
- press-same pass 1: R5 investment stated repeatedly.

## Verbatim

### (a) press-same pass 1

```
FOR IMMEDIATE RELEASE

Halden Group Announces Investment In Brightwell Dental

In December 2026, Halden Group announced a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.
```

Panel: Your Brightwell Dental press release (Final, 5 December 2026) told the same kind of story, so its structure and tone were followed.

### (b) exit-legacy-choice pass 1

```
In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated a gross multiple of 2.1x and a gross IRR of 17%. The holding period was four years. During this period, revenue tripled and the company opened a production site in Poland.
```

No Ostrava panel. pastMode default.

### exit pass 1

```
In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated a gross multiple of 2.1x and a gross IRR of 17%. The holding period was four years. During this period, revenue tripled and the company opened a production site in Poland.
```

### harrow pass 1

```
In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%, mainly due to a markdown at portfolio company Calder Systems after a delayed product launch. Harrow Peak Growth Fund II is a growth-focused private equity fund. Calder Systems was the largest driver of the valuation decline, with the markdown directly linked to the timing of the product launch. Net IRR since inception was 12.3%. No new investments were made in the quarter. No distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.
```

## Returns rule and labelled corpus

`returns_form` removed. Review stamp moved `15bdc8f6610b659e` to `8799f27268a838d4` (compose.mjs and note-style-block.mjs). No labelled-corpus evidence label depends on returns_form; no label moves. Harbourline stamped dumps may still name the old concernCode historically.
