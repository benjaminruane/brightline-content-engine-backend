# B660d Part 0

Preview drafts read from the texts Claude re-ran (Brightwell `a8f9cec8-4d48-4c91-a3ae-b40321573215`, Lindqvist `86adbebe-bd3c-41da-b998-6e2e58e34741`). Past texts: Shopify reporting commentary `6d9d18a0-6674-48f4-9bf4-2915540aec3a`, Ostrava exit `d015fd53-a874-42d4-ab0a-d345936acb18`. No file `claude/past-finals-rerun-2026-12-05.md`.

## Causes

1. Press release, Shopify husk. The stored draft's second sentence is the Shopify commentary sentence with every figure removed: "Shopify serves customers paying an average of USD per month, with annualized revenue of about USD million and annualized gross merchandise value of USD million." `standingDescriptionFromPastSentence` strips figures and, once none remain, keeps the sentence. `ensureStandingDescription` then inserts it. It ran. It did not remove the news sentence. The news is still in the draft, glued to the headline. Suitability's "different" means a different kind of event, not a different company, so a Shopify final stays in use for a Brightwell text.

2. Headline. `separatePressReleaseHeadline` splits a release only at a dated body opening. This body opens "Halden Group has agreed", so the headline and the body stay on one line. Confirmed on the stored draft.

3. Exit, Ostrava, no sale. The stored draft is the Lindqvist description, then "Ostrava Pet Care is a Czech chain of pet supply stores.", then the multiple and the holding period. That Ostrava sentence is the appositive in the Ostrava final ("a Czech chain of 120 pet supply stores") after 120 is stripped. `ensureStandingDescription` ran and inserted it after the first sentence. It did not delete a sale sentence. The stored draft never had the sale or Arlo Propulsion, so the first sentence was a description and the news was already absent.

4. Norvane rewrite. The rewrite instruction is treated as overriding the source-fact rule, so a fact it does not name (patient volumes) can be dropped. The panel keeps a model line that already says "was carried over", including one that calls the marked description a greeting.

5. Review summary and editorial. A sentence-initial name that is not in the sources is dropped by the name extractor, so Shopify never enters the match count and the summary can say all of the remaining facts match. Editorial has no check for a currency unit left behind with no figure.

## Verdicts

| Item | Verdict |
|------|---------|
| 1 Same subject only | AGREE |
| 2 News leads | AGREE |
| 3 Headline line | AGREE |
| 4 Rewrite keeps unnamed source facts, accurate panel, LinkedIn casing | AGREE |
| 5 Name count and bare currency | AGREE |

Same-company description from a figure-free appositive stays. A sentence that only exists once its figures are stripped is removed whole.
