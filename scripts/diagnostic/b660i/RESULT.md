# B660i live check

Stamp: `15bdc8f6610b659e` (unchanged). Cache OFF. Cap USD 0.15. Spent USD 0.103916. Not crossed.

Three passes of the five campaign cases via `scripts/diagnostic/b660h/measure.mjs` with `B660H_OUT=scripts/diagnostic/b660i` and the R1 scorer fix. No automatic check-and-redraft. Judgement call (`past-final-sense`) only when a same-investment past text is usable.

## Score table (final draft, fixed scorer, out of 24)

| Case | Pass / 24 | Sense calls | Avg USD / draft | Avg ms / draft |
|---|---:|---|---:|---:|
| harrow | 21 | 3/3 | 0.009231 | 6362 |
| norvane | 24 | 3/3 | 0.009467 | 5890 |
| norvane-rewrite | 24 | 3/3 | 0.008073 | 5880 |
| press | 24 | 0/3 | 0.003557 | 1583 |
| exit | 18 | 0/3 | 0.004310 | 2245 |
| **all** | **111/120** |  |  |  |

B660h first-draft total was 107/120; final after redraft 99/120. B660i final (first draft) 111/120 with the R1 fix.

## Press release checks (all 3 passes)

Every press run has `FOR IMMEDIATE RELEASE`, headline on its own line, EUR 35 million, and no placeholders.

## Norvane description

Present once and marked on all six Norvane / Norvane-rewrite runs. No EUR 62 million (no resulting amounts) on any of the 15 runs.

## Timing and cost per draft (avg of 3), before (B660h) vs after (B660i)

| Case | Before USD | Before ms | After USD | After ms |
|---|---:|---:|---:|---:|
| harrow | 0.021230 | 10287 | 0.009231 | 6362 |
| norvane | 0.016077 | 7949 | 0.009467 | 5890 |
| norvane-rewrite | 0.022891 | 10802 | 0.008073 | 5880 |
| press | 0.012936 | 7560 | 0.003557 | 1583 |
| exit | 0.016118 | 7737 | 0.004310 | 2245 |

Batch: B660h USD 0.267757; B660i USD 0.103916.

## Rule misses across all 15 runs

- exit R3 missing "strategic buyer" (passes 1, 2, 3)
- exit R4 "gross primary returns" (passes 1, 2, 3)
- harrow R4 "portfolio company" (passes 1, 2) / "growth equity fund" (pass 3)

## Verbatim (one run per case)

### Harrow (pass 1)

```
In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%, mainly due to a markdown at portfolio company Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.
```

### Norvane (pass 1)

```
Dear Investors,

In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.

The valuation uplift reflects EBITDA growth of 12% year on year. Patient volumes rose 10% year on year in the same period. The company opened four new clinics in the quarter and now operates 68 clinics.
```

### Norvane Rewrite (pass 1)

```
Dear Investors,

In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.

The valuation uplift reflects EBITDA growth of 12% year on year. Patient volumes rose 10% year on year in the same period. The company opened four new clinics in the quarter and now operates 68 clinics.
```

### Brightwell press (pass 1)

```
FOR IMMEDIATE RELEASE

Halden Group Announces Investment in Brightwell Dental

In December 2026, Halden Group announced a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.
```

### Lindqvist exit (pass 1)

```
In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated gross primary returns of 2.1x cost and 17% IRR over a four-year holding period. During Halden Group's ownership, revenue tripled and the company opened a production site in Poland.
```
