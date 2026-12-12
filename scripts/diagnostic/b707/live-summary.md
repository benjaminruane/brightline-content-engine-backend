# B707 live check on the deployed preview

Deployed commit d507698.
Estimate USD 0.95. Cap USD 1.5. Route USD 0.849164.
Estimate source: calloway USD 0.4 from scripts/diagnostic/b706/live.json calloway-plain-text run 1 routeUsd 0.3754, rounded up; ostara USD 0.55 from scripts/diagnostic/b704/results.json Ostara route USD 0.5013 with cache on, rounded up. B706 Ostara route USD 0.9326 was cache off and is not the estimate.
Choosing the quarterly report as governing is a browser step. It is not a backend call. That item was skipped.

## calloway

Route USD 0.351069. List USD 0.590036. Calls 48.
Health commit d507698. Pipeline v4.
- S1: red. Conflicts with the source. stored red shown red. colours match true.
  Calloway Infrastructure Partners III's net asset value rose 12% over the third quarter of 2026, from EUR 380 million to EUR 412 million.
  EUR 380 million to EUR 412 million is a rise of 8.4%, not 12%.
  fix: Change '12%' to '8.4%'.
- S2: red. Conflicts with the source. stored red shown red. colours match true.
  The fund completed three new investments in the quarter, in Haldor Wind and Brennmoor Fibre.
  The source states the Fund completed two new investments in the quarter, Haldor Wind and Brennmoor Fibre, while the sentence says three. Not found in the source: three.
  fix: Change 'three' to 'two'.
- S3: amber. Needs a look. stored amber shown amber. colours match true.
  Distributions to investors totalled EUR 22 million.
  The sentence drops the gross or net qualifier, so a reader cannot tell whether the figure is net or gross.
- S4: green. Nothing raised. stored none shown green. colours match false.
  Net IRR since inception was 11.6% at 30 September 2026.
  The source states net IRR since inception was 11.6% at 30 September 2026, in line with the sentence.
- S5: amber. Goes beyond the source. stored amber shown amber. colours match true.
  Haldor Wind, which employs 140 people across its Danish sites, was acquired from its founders in July.
  The source states that Haldor Wind is an onshore wind operator in Denmark acquired from its founders in July, in line with the sentence, but it does not give any employee count, so the claim of 140 people is not backed. Not found in the source: 140.
- S6: amber. Goes beyond the source. stored amber shown amber. colours match true.
  The addition of Haldor Wind's 160 staff brings the portfolio workforce to more than 2,000.
  This sentence is about a subject the sources do not cover.
- S7: red. Conflicts with the source. stored red shown red. colours match true.
  With net asset value of EUR 421 million at quarter end, the fund remains on track.
  The Q3 2026 report gives the Fund's net asset value at 30 September 2026 as EUR 412 million, not the EUR 421 million the sentence states. Not found in the source: EUR 421 million.
  fix: Replace 'EUR 421 million' with 'EUR 412 million'.

## ostara

Route USD 0.498095. List USD 0.822149. Calls 68.
Health commit d507698. Pipeline v4.
- S1: amber. Goes beyond the source. stored amber shown amber. colours match true.
  Ostara European Mid-Market Fund II continued to compound in line with the manager's long-term underwriting through the first quarter.
  The quarterly report says remaining value is in companies compounding earnings and that quarter earnings were mixed, but neither source states the Fund compounded in line with the manager's long-term underwriting. That judgement is not carried by the sources.
- S2: red. Conflicts with the source. stored red shown red. colours match true.
  Net IRR since inception stood at 11.2 percent as at 31 March 2025.
  The fund fact sheet gives Net IRR since inception as 11.2% as at 31 March 2025, while the quarterly performance report gives 12.4% for the same date. The sentence uses the 11.2% figure; check which is final.
  fix: Replace '11.2 percent' with '12.4%'.
- S3: red. Conflicts with the source. stored red shown red. colours match true.
  The fund held 36 portfolio companies at quarter end.
  The quarterly performance report gives 36 portfolio companies at 31 March 2025, while the fund fact sheet gives 34 portfolio companies at the same date. The sentence uses 36; check which is final.
- S4: red. Conflicts with the source. stored red shown red. colours match true.
  Total commitments were EUR 1.3 billion.
  The fact sheet gives total commitments of EUR 1.2 billion and the quarterly performance report gives EUR 1.25 billion, both as at 31 March 2025.
- S5: green. Nothing raised. stored none shown green. colours match false.
  The fund is a 2019 vintage.
  Both the fact sheet and the quarterly performance report describe Ostara European Mid-Market Fund II as a 2019 vintage fund, in line with the sentence.
- S6: green. Nothing raised. stored none shown green. colours match false.
  Realised proceeds in the quarter were EUR 48 million, driven by the partial exit of Helvetic Components.
  The quarterly performance report states realised proceeds in the quarter were EUR 48 million, driven by the partial exit of Helvetic Components AG, in line with the sentence.
- S7: amber. Goes beyond the source. stored amber shown amber. colours match true.
  Shopify (the "Company") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.
  This sentence is about a subject the sources do not cover.
- S8: amber. Goes beyond the source. stored amber shown amber. colours match true.
  Shopify's 24 employees are based in Ottawa, where the Company has recruited strong design and engineering talent at 60-70% of comparable Silicon Valley or New York costs.
  This sentence is about a subject the sources do not cover.

## Checked

Calloway. Deployed commit d507698. Pipeline v4.
- S1 pass. Red. "a rise of 8.4%, not 12%". Fix: Change '12%' to '8.4%'.
- S2 pass. Fix: Change 'three' to 'two'.
- S3 fail. Amber, not green. Judge bucket none. The cited passage does not say net or gross. The reason is the generic gross-or-net line.
- S4 pass. Green.
- S5 pass. Amber.
- S6 pass. Amber.
- S7 pass. Red.

Ostara. No card was turned red or amber by a figure outside the cited passage. The red cards are the judge's own conflicts, and the other figure is in the judge's reason. Raised cards store the same tone the screen shows. Quiet cards store none and show green, which is the quiet colour.

Governing source. Skipped. Choosing the quarterly report is a browser step in the frontend. It is not a backend call.

