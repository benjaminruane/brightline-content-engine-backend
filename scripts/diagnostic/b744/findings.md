# B744. Bridge configuration (C3) fixes: 13:4 restored, Caution noise principle, re-measure

Plain summary: C3 is close to today's Review but misses 13:4 and adds Caution noise. This spec restored the other source figure for the reading judge, added one Caution principle, and re-measured. 14:12 stays quiet by rule. The measured pass caught 13:4 and recovered catch and group A, but correct cards flagged rose from 9 to 14. The stop rule reverted the fixes. C3 stays as B743 left it.

Old stamp: d15e17380564b4e8. Measured stamp: c79d7147d058918e. Shipped stamp after revert: d15e17380564b4e8.
Shipped configuration: C3, unchanged from B743. Release: not done. Example reviews were not regenerated.
Release-ready: no

## 13:4 cause

B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line and wrote bucket none. The pipeline already finds the other margin sentence and did not send it as its own input. The measured B744 pass put that other passage in the judge's user message.

Measured card: Conflicts with the source
EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
The memo gives two different EBITDA margin figures on a trailing basis: approximately 13% in the recommendation section and 11.1% in the financial profile section. The sentence uses 11.1%; check which figure is final.

## Estimate

- C3 one-pass projection route USD 9.6339, list USD 23.6662.
Cap USD 25. Not crossed.

## Pass C31

Catch: 12 of 12, with 14:12 excluded. Raw catch: 12 of 13. Group A: 11 of 11.
13:4: caught. 14:12: quiet.
Clean-text false flags: 0. Correct cards flagged: 14 (B743 C3 had 9, cap 6).
ClearPoint S8: miss. A miss counts against catch only for reporting, not as a false flag.
Calloway: 3 of 3.
Cost: route USD 9.3567, list USD 23.6523. Calls 1645. Unpriced 0.
Duration: 28.2 minutes.
Tokens: input 7996043, cached 6380252, output 228263.
Stamp during measurement: c79d7147d058918e.
Misses:
- 14:12 Nothing raised: We will provide further detail when the work is sufficiently advanced. Known disagreement. Stays quiet by rule. Does not count as a miss.

Confirmed cards flagged:
- 03:1 Caution (amber); new vs current (B712)
  The investment will be made via a continuation fund managed by current owner Suma Capital, with Partners Group acting as cornerstone investor and taking two seats on the Company's board.
  The source states that Partners Group will invest as a cornerstone investor in a continuation fund established and managed by Suma Capital and will take two seats on the Company's board. 'The investment will be made via a continuation fund managed by current owner Suma Capital, with Partners Group acting as cornerstone investor and taking two seats on the Company's board' states future transaction steps as certain; add hedging language such as 'is expected to be made' and 'is expected to act' to reflect potential execution risk.
- 04:7 Goes beyond the source (amber); also flagged today
  The Company's user base is unusual in two respects.
  The source calls the user demographic unusual in one respect - about 82% women and weighted to the 25 to 44 age range - but does not say the user base is unusual in two respects. Nothing in the source addresses this. The sentence 'The Company's user base is unusual in two respects.' sets up a list ('two respects') but does not itself introduce or connect to the forthcoming numbered points, so it reads as a slightly hanging setup rather than a complete, integrated lead-in to the list that follows.
- 04:19 Goes beyond the source (amber); also flagged today
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source ties the tolerable downside to conviction in the engagement signal alone, while the sentence adds the founder team as a second basis for that conclusion. The source also does not frame this as an acceptable risk-adjusted return profile.
- 06:6 Caution (amber); new vs current (B712)
  Operational changes introduced during 2025 — including a new Chief Commercial Officer and a new Chairman — are expected to begin contributing meaningfully in 2026, and we continue to view the underlying business as fundamentally sound.
  The source states the operational changes introduced in 2025 include a new Chief Commercial Officer and a new Chairman, says "We expect these changes to begin contributing meaningfully in 2026," and describes the underlying business as fundamentally sound. The phrase 'are expected to begin contributing meaningfully in 2026' reads as an unqualified prediction rather than a stated view; change it to 'we expect these changes to begin contributing meaningfully in 2026' or similar language that clearly frames this as an expectation.
- 07:5 Caution (amber); new vs current (B712)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The source states the team expects significant disruption to incumbent vertical SaaS, deep changes to commercial models, and strong winner-takes-most dynamics in specific verticals. The phrase 'We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category' is a forward-looking claim presented without explicit hedging language or a disclaimer in this standalone public post; adjust the wording to use softer belief-based phrasing (for example, 'we believe t
- 08:15 Caution (amber); new vs current (B712)
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  The source lists the four principal risks as semiconductor cyclicality, customer concentration (with the largest customer being an orthopaedic implants manufacturer), FX exposure, and founder transition, and describes mitigations such as the flexible cost base, long-term supply agreements, systematic hedging, and the identified successor plus rollover. 'each is understood and reflected in our planning, with specific mitigations in place' presents risk management outcomes as certain; soften this by adding hedging language such as 'well understood', 'to the extent currently possible', or 'mitigations identified where possible' to acknowledge residual uncertainty.
- 09:11 Needs a look (amber); new vs current (B712)
  Klaus Wenger joined as Chief Procurement Officer in September and has already secured EUR 2.1 million of annualised savings, against a year-one target of EUR 5 million.
  The source says Klaus Wenger joined as Chief Procurement Officer in September and has secured EUR 2.1 million of annualised savings against a year-one target of EUR 5 million, in line with the sentence.
- 12:8 Caution (amber); also flagged today
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source confirms that the wider NorTech team in Stockholm and across the new international footprint built something exceptional, but the draft adds the qualifier 'genuinely' which is an extra evaluative claim not present in the source. The clause 'And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.' is a sentence fragment; it lacks a main verb and subject that complete the thought in parallel with the prior sentences. Align it structurally with the preceding credit lines by adding a finite verb and subject (for example, 'deserves particular credit'). The phrase 'built something genuinely exceptional' is a pure evaluation without any supporting detail in the immediate context, so the wording reads as hype rather than information. Either remove the evaluative phrase or replace it with a brief, concrete description of what the team built. 'genuinely exceptional' is an unsubstantiated superlative-style claim in a public post; either soften the language to a neutral description or add a specific achievement that explains what makes the outcome exceptional.
- 13:12 Caution (amber); new vs current (B712)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. The phrase 'representing 19% CAGR' gives a growth rate without stating the period it covers, even though the sentence mentions a five-year hold; spell out that the 19% figure is over five years. The phrase 'We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold' presents future performance as a firm projection without hedging; add language such as 'we expect', 'we believe ARR could grow', or similar to signal that this is an estimate rather than a certainty.
- 14:1 Caution (amber); new vs current (B712)
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The source describes CDS software as helping clinicians make better, faster, more consistent treatment decisions at the point of care, says the European market is at an inflection point, and names three aligning forces. 'is at a structural inflection point' presents the market’s future trajectory as a certainty; add hedging language such as 'appears to be' or 'we believe it is' to frame this as an assessment rather than a definitive outcome.
- 14:4 Goes beyond the source (amber); also flagged today
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The sentence says payer willingness to reimburse digital health products has improved markedly.
- 14:6 Goes beyond the source (amber); new vs current (B712)
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties "opportunity to genuinely improve clinical workflows" specifically to generative AI, not to the overall thesis opportunity. The sentence recasts that narrower point as the opportunity itself.
- 15:18 Caution (amber); new vs current (B712)
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The source describes direct experience of homeware concepts failing in the UK (citing Habitat) and names the same three mitigations — detailed commercial diligence, a phased rollout, and a UK country manager from Heal's who has agreed to join subject to deal completion —. The long chain 'and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion' makes the sentence dense and hard to parse; splitting the mitigation actions into a second sentence will improve clarity. 'have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion' implies the risk is fully addressed rather than reduced; add hedging language such as 'sought to mitigate' or 'partially mitigated' to reflect that these actions reduce but do not eliminate risk.
- 18:2 Needs a look (amber); also flagged today
  We have invested EUR 158 million for a 60% controlling stake.
  The sentence says the investment has been made. The initial memo recommends an investment of EUR 158 million for a 60% stake, and the update recommends completion of the transaction, so the deal is not yet closed.

05:2 was quiet on this pass. 02:0 stayed Nothing raised on evidence, with a grey Editorial note. 13:12 and 08:15 were still asked for more hedging.

## Four examples C3, cache off

- ostara-quarterly-check: route USD 0.2376, list USD 0.5080, 50608 ms, 51 calls
- harbourline-investor-letter: route USD 0.5076, list USD 1.1973, 76370 ms, 120 calls
- lumio-press-release: route USD 0.2053, list USD 0.3605, 38830 ms, 40 calls
- northwharf-update: route USD 0.1095, list USD 0.1486, 28664 ms, 16 calls

## Gates C3

FAIL. correct cards flagged are 14, above 6.
Catch 12 of 12 with 14:12 excluded, group A 11 of 11, clean-text false flags 0, and Calloway 3 of 3 held. The second identical pass was not run.

## Stop rule

Stop rule: revert. Worse on correct cards flagged (14 against B743 C3's 9). Better on catch (12 of 12 against 11 of 12) and group A (11 of 11 against 10 of 11). The 13:4 restore and the Caution principles were reverted. C3 stays as B743 left it.

## Consistency

Calloway found 3 of 3. No real clash was lost.

## Decision

The measured fixes did not pass. Stop rule reverted them. C3 remains pinned. Release-ready: no. gpt-5.1 shuts down on 1 April 2027, so the long-term model choice is B745, before March.

## Cost

Route USD 10.6705. List USD 26.3712. Calls 1918. Unpriced 0.
Tokens: input 8987436, cached 7131326, output 267892.
Duration: 32.5 minutes.
Cap USD 25. Not crossed.

Browser: skipped. No visible surface in this backend-only spec. Example reviews were not regenerated.
