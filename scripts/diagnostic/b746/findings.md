# B746. Reapply the 13:4 judge input alone on C3; split noise gate; release-ready check

Plain summary: B744 showed the 13:4 fix works, but it was reverted together with a Caution change that added noise. This spec reapplies the 13:4 fix alone, measures it alone, and judges noise with two numbers: evidence flags on correct sentences (gate) and Caution notes (reported, not gating).

Old stamp: d15e17380564b4e8. Measured stamp: 67b896a3accd2fcb. Shipped stamp after revert: d15e17380564b4e8.
Shipped configuration: C3, unchanged from B743. Release: not done. Example reviews were not regenerated.
Release-ready: no

## 13:4

Cause: B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line. The pipeline already finds the other margin sentence and did not send it as its own input. B746 puts that other passage in the judge's user message, the same change B744 measured at stamp c79d7147d058918e.
Card: Conflicts with the source
EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
The memo's financial profile section states an EBITDA margin of 11.1% on TTM revenue of EUR 76 million, while the recommendation section states the trailing EBITDA margin is approximately 13%. The sentence uses 11.1%; check which figure is final.

## What this spec changed

- 13:4: B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line. The pipeline already finds the other margin sentence and did not send it to the judge. B746 puts that other passage in the judge's user message.
- Caution: unchanged. The compliance step does not receive the source documents, and its prompt is the B743 C3 prompt.

## Estimate

- C3 one-pass projection route USD 11.1624, list USD 23.1395.
Cap USD 20.

## Pass C31

Catch: 11 of 12, with 14:12 excluded. Raw catch: 11 of 13. Group A: 11 of 11.
13:4: caught. 14:12: quiet.
Clean-text false flags: 0. Evidence flags on confirmed cards: 7 (B743 C3 had 5, cap 6).
Caution-only flags on confirmed cards: 4 (reported, not gating).
ClearPoint S8: miss. A miss counts against catch only for reporting, not as a false flag.
Calloway: 3 of 3.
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

## Four examples C3, cache off

- ostara-quarterly-check: route USD 0.2323, list USD 0.4954, 48512 ms, 51 calls
- harbourline-investor-letter: route USD 0.4977, list USD 1.1953, 88058 ms, 122 calls
- lumio-press-release: route USD 0.1638, list USD 0.3059, 34331 ms, 35 calls
- northwharf-update: route USD 0.1009, list USD 0.1379, 23082 ms, 15 calls

## Gates C3

FAIL. catch is 11 of 12, with 14:12 excluded (raw 11 of 13). evidence flags on confirmed cards are 7, above 6

## Lost consistency pairs

None.

## Stop rule

Stop rule: revert. Revert item 1. Worse on evidence flags on confirmed cards (7 against B743 C3's 5). Catch stayed 11 of 12, with 14:12 excluded. Group A recovered to 11 of 11. The 13:4 judge input was reverted. C3 stays as B743 left it.

Decision: Gates failed. Failures: catch is 11 of 12, with 14:12 excluded (raw 11 of 13). evidence flags on confirmed cards are 7, above 6. Stop rule reverts item 1 because it is worse than B743 C3. Release-ready: no. Do not release.

Release-ready: no

## Cost

Route USD 10.4621. List USD 25.5934. Calls 1908. Unpriced 0.
Tokens: input 8433940, cached 6681992, output 265328.
Duration: 32.2 minutes.

Browser: skipped. No visible surface in this backend-only spec. Example reviews were not regenerated.
