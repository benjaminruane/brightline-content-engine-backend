# B747. Reapply 13:4 fix; second identical pass to measure noise; judge on two runs; release-ready check

Plain summary: B746 showed the 13:4 fix works. It was reverted on single-run differences smaller than run-to-run noise, and the bridge's own noise was never measured. This spec reapplies the fix, runs a second identical pass, and judges on the two runs.

Old stamp: d15e17380564b4e8. Measured stamp: 67b896a3accd2fcb. Shipped stamp after revert: d15e17380564b4e8.
Shipped configuration: C3, unchanged from B743. Release: not done. Example reviews were not regenerated.
Release-ready: no

## 13:4

Cause: B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line. The pipeline already finds the other margin sentence and did not send it as its own input. B746 puts that other passage in the judge's user message, the same change B744 measured at stamp c79d7147d058918e.
Card: Conflicts with the source
EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
The memo's financial profile section states an EBITDA margin of 11.1% on TTM revenue of EUR 76 million, while the recommendation section states the trailing EBITDA margin is approximately 13%. The sentence uses 11.1%; check which figure is final.

## What this spec changed

- 13:4: B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line. The pipeline already finds the other margin sentence and did not send it to the judge. B747 reapplies the B746 change that puts that other passage in the judge's user message.
- Caution: unchanged. The compliance step does not receive the source documents, and its prompt is the B743 C3 prompt.

## Estimate

- C3 one-pass projection route USD 9.5687, list USD 23.1467.
Cap USD 15.

## Pass C31

Catch: 11 of 12, with 14:12 excluded. Raw catch: 11 of 13. Group A: 11 of 11.
13:4: caught. 14:12: quiet.
Clean-text false flags: 0. Evidence flags on confirmed cards: 7 (B743 C3 had 5, cap 7).
Caution-only flags on confirmed cards: 4 (reported, not gating).
ClearPoint S8: miss. A miss counts against catch only for reporting, not as a false flag.
Calloway: 3 of 3.
Pass 1 is the stored B746 pass. Cost below is that stored pass.
Cost: route USD 9.2203, list USD 22.9642. Calls 1639. Unpriced 0.
Duration: 25.5 minutes.
Tokens: input 7492587, cached 5931726, output 226153.
Stamp: 67b896a3accd2fcb.
Misses:
- 14:11 Nothing raised: We expect to bring a specific potential investment to consider over the coming months.
- 14:12 Nothing raised: We will provide further detail when the work is sufficiently advanced.
Evidence flags on confirmed cards:
- 04:7 Goes beyond the source (amber); also flagged today
  The Company's user base is unusual in two respects.
  The source calls the user demographic unusual but does not say the user base is unusual in two respects. The figure of two respects is not in the source. Nothing in the source addresses this.
- 04:19 Goes beyond the source (amber); also flagged today
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source ties the tolerable downside to conviction in the engagement signal alone, not to the founder team. The sentence adds the founder team as a basis for accepting the risk, which the source does not state in that context.
- 09:11 Needs a look (amber); new vs current (B712)
  Klaus Wenger joined as Chief Procurement Officer in September and has already secured EUR 2.1 million of annualised savings, against a year-one target of EUR 5 million.
  The source states Klaus Wenger joined as Chief Procurement Officer in September and has secured EUR 2.1 million of annualised savings against a year-one target of EUR 5 million, in line with the sentence.
- 14:1 Goes beyond the source (amber); new vs current (B712)
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The source says the European market is at an inflection point, not the category generally. The sentence broadens the scope from the European market to the category as a whole.
- 14:4 Goes beyond the source (amber); also flagged today
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The sentence says payer willingness to reimburse digital health products has improved markedly, but the source attaches "improved markedly" to payer willingness for CDS software specifically. For digital health products more broadly, the source only says reimbursement codes have improved meaningfully, which is a narrower claim.
- 14:6 Goes beyond the source (amber); new vs current (B712)
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties "opportunity to genuinely improve clinical workflows" specifically to generative AI, not to the overall CDS opportunity. The sentence recasts that narrower point as the thesis's opportunity, which the source does not state. The phrase 'genuinely improve clinical workflows' uses 'genuinely' as an intensifier that adds hype rather than information; the sentence still informs if you simply state that the products improve workflows.
- 18:2 Needs a look (amber); also flagged today
  We have invested EUR 158 million for a 60% controlling stake.
  The initial memo recommends an investment of EUR 158 million for a 60% stake, and the update recommends completion subject to acknowledgment of updated figures. Neither document states the investment has been made.
Caution-only flags on confirmed cards:
- 05:2 Caution (amber); new vs current (B712)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  'the leading US defense primes' is a comparative claim without any stated basis in the immediate context; either remove the superlative or add a concise benchmark or source to substantiate it.
- 08:15 Caution (amber); new vs current (B712)
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  'each is understood and reflected in our planning, with specific mitigations in place' presents future risk management outcomes as certain; add hedging language such as 'in our view' or 'we believe' to make clear this reflects current expectations rather than a guarantee.
- 12:8 Caution (amber); also flagged today
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  'genuinely exceptional' is promotional superlative language in a public post without supporting detail; either soften to a neutral description or add specific facts that substantiate the claim.
- 13:12 Caution (amber); new vs current (B712)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The phrase 'We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold' presents a forecast as a firm outcome without hedging language; change it to use softer wording such as 'we expect ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold' or similar.

## Pass C32

Catch: 11 of 12, with 14:12 excluded. Raw catch: 11 of 13. Group A: 11 of 11.
13:4: caught. 14:12: quiet.
Clean-text false flags: 0. Evidence flags on confirmed cards: 7 (B743 C3 had 5, cap 7).
Caution-only flags on confirmed cards: 4 (reported, not gating).
ClearPoint S8: miss. A miss counts against catch only for reporting, not as a false flag.
Calloway: 3 of 3.
Cost: route USD 9.2943, list USD 22.9704. Calls 1640. Unpriced 0.
Duration: 26.0 minutes.
Tokens: input 7492471, cached 5870429, output 227088.
Stamp: 67b896a3accd2fcb.
Misses:
- 14:11 Nothing raised: We expect to bring a specific potential investment to consider over the coming months.
- 14:12 Nothing raised: We will provide further detail when the work is sufficiently advanced.
Evidence flags on confirmed cards:
- 04:7 Goes beyond the source (amber); also flagged today
  The Company's user base is unusual in two respects.
  The source names one unusual aspect of the user base: approximately 82% women and a 25 - 44 age skew, which it presents as one demographic point. The sentence asserts two respects, which the source does not lay out. Nothing in the source addresses this.
- 04:11 Goes beyond the source (amber); new vs current (B712)
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
  The sentence says diligence on both founders was deeply positive. The source describes deep diligence on Ben with uniformly positive references, but does not describe comparable deep diligence on Evan Sharp. The construction 'are first-time founders but our diligence has been deeply positive' is slightly awkward and compresses two ideas into one clause, which blurs the contrast you are drawing between inexperience and positive assessment. Split the thought so the founders’ inexperience and your positive diligence conclusion are expressed in two clear, short clauses.
- 04:19 Goes beyond the source (amber); also flagged today
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source states the downside of total loss has been stress-tested and is tolerable given conviction in the engagement signal. The sentence adds the founder team as a basis for that tolerance and frames it as an acceptable risk-adjusted return profile, which the source does not tie to the stress-test conclusion. The long chain 'acceptable given the conviction we have in the engagement signal and the founder team' makes the sentence dense and harder to parse; splitting into two shorter sentences or tightening the clause would improve clarity.
- 14:1 Goes beyond the source (amber); new vs current (B712)
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The sentence says the category is at a structural inflection point, while the source says the European market is at an inflection point. That changes the scope from the European market to the category as a whole.
- 14:4 Goes beyond the source (amber); also flagged today
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The sentence says payer willingness has improved markedly for digital health products broadly.
- 14:6 Goes beyond the source (amber); new vs current (B712)
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties "opportunity to genuinely improve clinical workflows" specifically to generative AI, not to the overall thesis opportunity. The sentence recasts that narrow point as the opportunity itself, which the source does not state.
- 18:2 Needs a look (amber); also flagged today
  We have invested EUR 158 million for a 60% controlling stake.
  The initial memo recommends the EUR 158 million investment for a 60% stake, and the update memo recommends completion subject to acknowledgment of updated figures. Neither source states the investment has been made.
Caution-only flags on confirmed cards:
- 05:2 Caution (amber); new vs current (B712)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  'the leading US defense primes' is a superlative claim without any stated basis in the immediate context; either remove 'leading' or add a concrete benchmark, timeframe, or source to substantiate it.
- 08:15 Caution (amber); new vs current (B712)
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  'each is understood and reflected in our planning, with specific mitigations in place' presents risk management outcomes as certain rather than subject to uncertainty; soften this by adding hedging language (for example, 'in our view' and 'we believe these mitigations may help') so it does not imply guaranteed effectiveness of the mitigations.
- 12:8 Caution (amber); also flagged today
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  'genuinely exceptional' is promotional superlative language in a public post without supporting facts in the immediate context; replace with a more neutral descriptor or add specific achievements that substantiate the claim.
- 13:12 Caution (amber); new vs current (B712)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The phrase 'We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold' is a forward-looking statement presented as a firm projection without hedging language; change it to a formulation such as 'We expect ARR could grow from EUR 81 million today to approximately EUR 195 million over a five-year hold' or similar wording that makes clear this is an expect

## Stability C3

Run-to-run differences: 9 of 288. Cap 22. Baseline under gpt-4o was 22 of 288.
- 01:0: Needs a look -> Nothing raised
- 01:4: Nothing raised -> Needs a look
- 03:2: Nothing raised -> Needs a look
- 03:3: Nothing raised -> Goes beyond the source
- 04:11: Nothing raised -> Goes beyond the source
- 09:10: Needs a look -> Nothing raised
- 09:11: Needs a look -> Nothing raised
- 16:11: Needs a look -> Nothing raised
- 20:4: Needs a look -> Nothing raised

## Four examples C3, cache off

- ostara-quarterly-check: route USD 0.2305, list USD 0.4965, 54112 ms, 51 calls
- harbourline-investor-letter: route USD 0.5108, list USD 1.1872, 83661 ms, 122 calls
- lumio-press-release: route USD 0.1628, list USD 0.3067, 39099 ms, 35 calls
- northwharf-update: route USD 0.1058, list USD 0.1379, 27936 ms, 15 calls

## Gates C3

FAIL. pass 1 evidence flag 14:1 is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences. pass 1 miss 14:11 is not 13:4 and is not among the run-to-run differences. pass 2 evidence flag 14:1 is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences. pass 2 miss 14:11 is not 13:4 and is not among the run-to-run differences

## Lost consistency pairs

None.

## Stop rule

Revert the 13:4 judge input. Failing conditions: pass 1 evidence flag 14:1 is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences. pass 1 miss 14:11 is not 13:4 and is not among the run-to-run differences. pass 2 evidence flag 14:1 is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences. pass 2 miss 14:11 is not 13:4 and is not among the run-to-run differences.

Decision: Release-ready: no. Failing conditions: pass 1 evidence flag 14:1 is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences. pass 1 miss 14:11 is not 13:4 and is not among the run-to-run differences. pass 2 evidence flag 14:1 is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences. pass 2 miss 14:11 is not 13:4 and is not among the run-to-run differences. Revert the 13:4 judge input. Do not release.

Release-ready: no

## Cost

Route USD 10.5532. List USD 25.5956. Calls 1909. Unpriced 0.
Tokens: input 8435405, cached 6601879, output 265519.
Duration: 32.8 minutes.

Browser: skipped. No visible surface in this backend-only spec. Example reviews were not regenerated.
