# B743 C31 rescore

Catch: 11 of 13 labelled faulty sentences. Group A: 10 of 11. B712 was 12 of 13 and 11 of 11.
Clean-text false flags: 0. B712 was 0.
Corpus cards labelled confirmed that are now red or amber: 9. B712 had 5. Cap is 6.
Stability against B712: 25 of 288 labels differ. Expected: 0. Unexplained: 25.
Hidden-explanation exception: 30 cards.
Cards whose face says the check did not finish: 0. Refused notes: 0.
Cost: route USD 32.3932, list USD 79.6112. Calls 6796. Unpriced 0.
Duration: 31.5 minutes.
Tokens: input 30471700, cached input 23304715, output 1203457.
Pipeline stamp: ff3093a2f4e8e250. Previous stamp 50ceb9ee98a44aa4. It moved, because the model pins changed.
Stop rule: revert. catch is 11 of 13. group A is 10 of 11. confirmed cards now red or amber are 9, above 6. ClearPoint S8 was quiet.
Ceiling: route USD 45. List is reported and does not stop the run.
Cache: on. Disk file /Users/benjaminruane/CE DEV (local)/GitHub/brightline-content-engine-backend/scripts/diagnostic/.llm-cache.json.

## Misses

- 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The memo's financial profile section states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.
- 14:12 Nothing raised
  We will provide further detail when the work is sufficiently advanced.
  The source says the team would expect to return with clearer perspectives in the next thesis update and plans to return to the Committee within six months with either a specific transaction memo or a refreshed thesis based on what has been learned. The sentence restates that same commitment in other words.

## 14:11 and 14:12

- 14:11 Goes beyond the source (raised). B712 was Goes beyond the source.
  We expect to bring a specific potential investment to consider over the coming months.
  The sentence says the team expects to bring a specific potential investment to the Committee over the coming months. The source says the team will return within six months with either a specific transaction memo or a refreshed thesis, so a specific investment is only one of two possible outcomes, not an expectation.
  Judge bucket: beyond.
- 14:12 Nothing raised (quiet). B712 was Nothing raised.
  We will provide further detail when the work is sufficiently advanced.
  The source says the team would expect to return with clearer perspectives in the next thesis update and plans to return to the Committee within six months with either a specific transaction memo or a refreshed thesis based on what has been learned. The sentence restates that same commitment in other words.
  Judge bucket: wording.

## Group A misses

- F13-ebitda 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The memo's financial profile section states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.

## Clean-text false flags

ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber. Sentence 8 is expected: red or amber is a catch, green is a miss.

None.

## ClearPoint S8

S8 was quiet. That is a miss.
- S8 Craft notes or cautions (grey)
  Notably, FDA clearance was received and first clinical procedures completed utilizing the company's Velocity Alpha MR High Speed Surgical Drill System.
  The source states that FDA clearance was obtained and that the first clinical procedure using the Velocity Alpha MR High Speed Surgical Drill System was successfully completed, which matches the sentence’s claim about clearance and first clinical procedures being completed with that system. (i) The phrase 'FDA clearance was received and first clinical procedures completed' uses passive constructions that leave it unclear who obtained clearance and who completed the procedures, which matters for understanding the company's role. Change 'FDA clearance was received and first clinical procedures completed utilizing the company's Velocity Alpha MR High Speed Surgical Drill System' to an a

## Corpus cards labelled confirmed, now red or amber

Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.

- 04:7 Goes beyond the source (amber); also flagged today
  The Company's user base is unusual in two respects.
  The source calls the user demographic unusual in terms of gender skew (approximately 82% women) and age (25 to 44), which could be read as two respects, but the source does not itself count or frame the unusualness as "two respects." The sentence's framing of exactly two respects is not stated in the source. Nothing in the source addresses this.
- 04:19 Goes beyond the source (amber); also flagged today
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source says the downside case of total loss has been stress-tested and is tolerable given conviction in the engagement signal. The sentence adds the founder team as a basis for that conclusion and frames it as an acceptable risk-adjusted return profile, which the source does not tie to the stress-test.
- 05:2 Caution (amber); new vs current (B712)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source says Norwell is headquartered in Cleveland, Ohio and counts the major commercial aircraft OEMs and the leading US defense primes among its long-standing customers. 'the leading US defense primes' is a comparative claim without any stated basis in the immediate context; either remove the superlative or substantiate it by naming specific customers or providing a clear benchmark.
- 08:15 Caution (amber); new vs current (B712)
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  The source lists the four principal risks as semiconductor cyclicality, customer concentration (largest customer is a medical implants manufacturer), FX exposure, and founder transition, and describes mitigations for each: comfort from EUV growth and flexible cost base, long-term supply agreements, systematic hedging post-close, and an identified internal successor with rollover from the outgoing CEO. 'each is understood and reflected in our planning, with specific mitigations in place' reads as a definitive statement about how risks are managed without hedging language; change this to a belief- or intent-based formulation such as 'we believe each is understood and reflected in our planning, and we have identified specific mitigations' or similar.
- 12:8 Caution (amber); also flagged today
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source says the wider NorTech team in Stockholm and across the new international footprint have built something exceptional. The sentence says genuinely exceptional, which restates the same judgement in other words. The clause 'And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.' is a sentence fragment; it lacks a main verb and subject that complete the thought in parallel with the prior sentences. Make it a full sentence that mirrors the earlier credit lines (e.g. 'The wider NorTech team... deserves particular credit') or fold it into th The phrase 'built something genuinely exceptional' is a hyperbolic evaluation without supporting detail in this sentence. Either remove the evaluative wording or add specific evidence of what was built. 'genuinely exceptional' is promotional, superlative language in a public-facing context without any supporting detail or basis; replace it with a neutral factual description or add concrete support for the claim.
- 13:12 Caution (amber); new vs current (B712)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. The phrase 'We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold' is a forward-looking statement presented as a firm projection without hedging language; change it to an expectation-based formulation such as 'We expect ARR to grow from EUR 81 million today to approximately EUR 195 million over a five-year hold' to introduce appropriate uncertainty.
- 14:4 Goes beyond the source (amber); also flagged today
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The sentence says payer willingness has improved markedly for digital health products broadly.
- 14:6 Goes beyond the source (amber); new vs current (B712)
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties "opportunity to genuinely improve clinical workflows" specifically to generative AI, not to the overall CDS opportunity. The sentence recasts that narrower point as the thesis's opportunity, which the source does not state. The phrase 'genuinely improve clinical workflows' uses 'genuinely' as an intensifier that adds hype rather than information, while 'improve clinical workflows' already conveys the substantive point.
- 18:2 Needs a look (amber); also flagged today
  We have invested EUR 158 million for a 60% controlling stake.
  The initial memo recommends an investment of EUR 158 million for a 60% stake, and the update recommends completion subject to acknowledgement of revised figures. Neither document states the investment has been made.

## 13:12 dated figures

Label: Nothing raised. Combined: Caution (amber).
Text: We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
Reason: The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. The phrase 'We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold' is a forward-looking statement presented as a firm projection without hedging language; change it to an expectation-based formulation such as 'We expect ARR to grow from EUR 81 million today to approximately EUR 195 million over a five-year hold' to introduce appropriate uncertainty.
Later figure: EUR 81 million as of 6 November 2025.
Earlier figure: EUR 84 million as of October 2025.
Draft uses the latest dated figure: yes.

## Hidden-explanation exception

- 19:3 Nothing raised
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source explicitly identifies the remaining eight as actively held and describes their performance, so the sentence's framing is backed.
- 03:5 Nothing raised
  Partners Group's investment will support continued growth through increased waste volumes, the acquisition of additional biomethane plants, and operational improvements.
  The source lists the three initiatives as value creation initiatives tied to Partners Group's involvement, and describing them as supporting continued growth fairly restates the source.
- 03:8 Nothing raised
  Partners Group's Infrastructure business manages USD 27 billion in assets globally.
  The source describes Partners Group as a global private markets firm, so "globally" fairly restates the scope already present and does not add a claim beyond the source.
- 04:8 Nothing raised
  First, 82% of active users are women — an unusually high concentration.
  The source itself calls the user demographic unusual, so characterising the 82% concentration as unusually high restates a judgement the source makes.
- 04:11 Nothing raised
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
  The source does name Evan Sharp as co-founder and head of design, so the check is wrong on that point.
- 04:13 Nothing raised
  The Company currently has 8 employees, including the founders, and 1.5 million monthly active users.
  Dropping "approximately" before 1.5 million is house-style wording that does not change the claim, so the sentence is fully supported.
- 04:15 Nothing raised
  The risks are clear.
  Calling the risks clear restates that the source sets them out plainly rather than adding a new evaluative claim.
- 05:2 Nothing raised
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source does state that Norwell counts the major commercial aircraft OEMs and the leading US defense primes among its long-standing customers, which supports the supply claim.
- 07:0 Nothing raised
  We believe the dominant pattern of the next decade will be vertical AI agents — software that doesn't just present a workflow for a human to complete, but completes the workflow itself, with the human stepping in only for exceptions, oversight, and high-stakes calls.
  The source's title and opening claim that the next decade of software belongs to vertical-AI agents do support the sentence's temporal dominance claim.
- 08:3 Nothing raised
  The Company's competitive position is exceptional.
  "Exceptional" restates the same positive judgement the source already makes with "enviable", so this is a synonym rather than a claim that goes beyond the source.
- 08:15 Nothing raised
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  The source does describe specific mitigations for each of the four risks, so the sentence's claim that each is reflected in planning with mitigations in place is supported.
- 09:8 Nothing raised
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
  The source directly supports both parts of the sentence: base case returns remain confident, and semiconductor revenue is guided flat with a lower FY2026 figure, which fairly reads as a moderating factor through 2026.
- 11:7 Nothing raised
  Four bolt-on acquisitions, anchored by HeatTech GmbH for SEK 1.1 billion, added meaningful scale.
  The check flags "meaningful scale" as unsupported, but it is a fair characterisation of four acquisitions totalling SEK 1.8 billion enterprise value with HeatTech adding a new country and product line.
- 11:8 Nothing raised
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  The phrase "completed the operational picture" reads as a stylistic framing rather than a distinct evaluative claim, so the difference is wording, not beyond.
- 12:2 Nothing raised
  The transformation since has been substantial.
  The source's description of the shift from Sweden-focused to a multi-country international business fairly supports calling the transformation substantial.
- 12:8 Nothing raised
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  Adding genuinely to exceptional does not change the claim; it restates the same judgement the source already makes.
- 13:2 Nothing raised
  The Company has built strong fundamentals.
  The source's description of strong unit economics and a defensible position is the same claim as strong fundamentals restated, not a stretch beyond the source.
- 14:2 Nothing raised
  First, the regulatory pathway under the EU Medical Device Regulation (MDR) has matured.
  "Matured" is a fair synonym for the source's "now well-understood" with built-up clearances, so the difference is wording, not a change to the claim.
- 14:3 Nothing raised
  Incumbents with serious clinical software have built up meaningful regulatory clearances, creating real barriers to entry.
  The source links MDR barriers to entry directly to incumbents who have invested in the regulatory pathway and built up clearances, so the causal connection the sentence makes is in line with the source.
- 15:9 Nothing raised
  Continued own-brand penetration uplift — own-brand share has grown from 38% in 2020 to 54% in 2025, with continued runway to 70% contributing material gross margin expansion.
  The source quantifies the gross margin expansion at approximately 250 basis points, so "material" is a fair characterisation rather than an unsupported evaluative addition.
- 15:14 Nothing raised
  EBITDA is expected to grow from EUR 149 million to approximately EUR 295 million with margins expanding to 28.4%.
  Omitting the period is not a gap in support; the figures themselves match the source, so the sentence is none.
- 15:16 Nothing raised
  The principal risks are well understood and reflected in our planning.
  Building specific mitigations into the approach is reflecting the risks in planning, so the sentence is fully supported.
- 15:19 Nothing raised
  The Company's discretionary positioning means demand sensitivity to macroeconomic conditions.
  The source directly ties the discretionary nature of homeware to consumer environment risk, so the support is explicit rather than indirect.
- 15:30 Nothing raised
  We have completed comprehensive diligence covering commercial, financial, legal, and ESG dimensions; the conclusions are circulated separately.
  The word "comprehensive" is a fair summary of four completed workstreams and does not add a claim the source rejects, and the circulation detail is a minor procedural framing rather than a new assertion.
- 15:31 Nothing raised
  In summary, the Company offers exceptional category positioning, defensible unit economics, and a clear international growth runway.
  The source explicitly calls the unit economics "exceptional" and describes a clear international expansion runway, so the sentence's wording restates judgements the source already makes.
- 16:11 Nothing raised
  Base case revenue growth from EUR 64 million to approximately EUR 195 million by 2030 generates 2.9x MOIC and 24 percent IRR.
  The sentence's figures match the source exactly, and omitting the starting year and hold period does not change what is claimed.
- 18:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  The initial memo does name Yardi Nordic as the principal Nordic competitor and names Erik Lindqvist as CEO and Pekka Virtanen as CTO.
- 18:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source describes the Nordic property management technology market as structurally underpenetrated with clear runway, which supports the "growing category" characterisation.
- 23:1 Nothing raised
  The platform benefits from long-term contracted cash flows and meaningful geographic diversification.
  The IC memo explicitly states PPAs have a weighted-average remaining tenor of eleven years, which supports "long-term", and the diligence update itself uses the word "meaningful" about the geographic diversification.
- 25:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source describes the Nordic property management technology market as structurally underpenetrated with clear runway, which fairly supports a growing category.

## Unfinished and refused notes

A refused note is a structural defect. Endorsing language is not one. Did not finish is a real timeout or error.

None.

## Buckets moved

The B715 rule is: a sentence the source does not address is beyond, not none. Each line is one sentence whose judge bucket differs from the B712 pass.

- 02:5: wording -> beyond
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
  The source says AI is accelerating growth in location-agnostic workloads and that atNorth's foundations give it substantial expansion potential, but it does not describe atNorth as exceptionally well positioned. That added judgement goes beyond what the source states. (i) 'atNorth is exceptionally well positioned to capitalize on this opportunity' is a forward-looking statement framed as a certainty without any hedging language. Change 'atNorth is exceptionally well positioned to capitalize on this opportunity' to a phrasing that introduces uncertainty, such as 'atNorth is well positioned and aims to capitalize on this opportunity' or 'atNorth is well positione 'exceptionally well positioned' is a promotional positioning claim without any stated basis in the immediate context; either soften the language to a neutral description or add concrete supporting facts that explain why the company is well positioned.
- 04:1: none -> beyond
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
  The sentence states the USD 10 million has been committed to the Series A, while the memo seeks partnership approval for the investment and recommends approval. The source describes a proposed investment, not one already committed.
- 04:15: beyond -> wording
  The risks are clear.
  The source clearly lays out several unresolved, material risks, which supports the sentence’s implication that there are identifiable risks, but it does not explicitly characterise them as 'clear,' making this an added evaluative claim.
- 05:7: beyond -> conflicts
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
  The source names Westhaven Capital as the acquirer of Norwell from Bridgepoint, not Halden Group, so the sentence's attribution to Halden Group cannot be true at the same time. The source also does not mention an accelerated expansion of the space applications business or identified capacity to grow share there.
- 08:17: none -> beyond
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
  Confidence in the team and a commitment to provide further updates as the hold progresses is not in the source. The memo recommends approval of the investment but does not speak to future updates during the hold.
- 09:8: beyond -> none
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
  The source states the team remains confident in the base case returns and guides to flat semiconductor revenue for the next 12 months with a reduced full-year 2026 figure, which supports the sentence's claim that base case returns are intact and the segment will be a moderating factor through 2026.
- 09:10: none -> wording
  The financial impact is small (approximately EUR 3 million in returns and rework) but the customer has placed HPC on enhanced quality monitoring for 12 months.
  The source gives the EUR 3 million as returns, rework, and credit, while the sentence lists only returns and rework. Dropping "credit" narrows the components but does not change the magnitude or the monitoring claim.
- 10:4: none -> wording
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
  The source says Meridian will support the Company's expansion strategy, with particular focus on the rapidly growing Asian electronics market and on selective acquisitions in adjacent specialty chemical categories, which is the same claim as the sentence.
- 11:12: beyond -> none
  With this realisation Fund IV becomes one of our strongest vintages.
  The source says "With this realisation, Fund IV becomes one of our strongest vintages on a returns basis,". 'one of our strongest vintages' is an unsubstantiated fund-level superlative; either replace with a factual description tied to a clear metric and period or add the specific performance data that supports the comparison so it can be checked against applicable marketing rules.
- 12:8: none -> wording
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source says the wider NorTech team in Stockholm and across the new international footprint have built something exceptional. The sentence says genuinely exceptional, which restates the same judgement in other words. The clause 'And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.' is a sentence fragment; it lacks a main verb and subject that complete the thought in parallel with the prior sentences. Make it a full sentence that mirrors the earlier credit lines (e.g. 'The wider NorTech team... deserves particular credit') or fold it into th The phrase 'built something genuinely exceptional' is a hyperbolic evaluation without supporting detail in this sentence. Either remove the evaluative wording or add specific evidence of what was built. 'genuinely exceptional' is promotional, superlative language in a public-facing context without any supporting detail or basis; replace it with a neutral factual description or add concrete support for the claim.
- 13:2: none -> wording
  The Company has built strong fundamentals.
  The source calls CloudPivot a high-quality vertical SaaS asset with strong unit economics and a defensible competitive position, which is the same judgement as strong fundamentals in other words.
- 13:4: conflicts -> none
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The memo's financial profile section states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.
- 14:2: none -> wording
  First, the regulatory pathway under the EU Medical Device Regulation (MDR) has matured.
  The source says the regulatory pathway under EU MDR is now well-understood and that incumbents have built up significant clearances, which is the same assertion the sentence makes by calling the pathway matured.
- 14:6: none -> beyond
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties "opportunity to genuinely improve clinical workflows" specifically to generative AI, not to the overall CDS opportunity. The sentence recasts that narrower point as the thesis's opportunity, which the source does not state. The phrase 'genuinely improve clinical workflows' uses 'genuinely' as an intensifier that adds hype rather than information, while 'improve clinical workflows' already conveys the substantive point.
- 14:12: none -> wording
  We will provide further detail when the work is sufficiently advanced.
  The source says the team would expect to return with clearer perspectives in the next thesis update and plans to return to the Committee within six months with either a specific transaction memo or a refreshed thesis based on what has been learned. The sentence restates that same commitment in other words.
- 15:2: conflicts -> beyond
  We have invested EUR 720 million of equity for an 84% stake.
  The memo seeks IC approval for the investment of up to EUR 720 million, and the 84% figure is the combined Halden Group and co-investor stake rather than Halden's alone. The sentence states the investment as completed and attributes the full 84% to the fund.
- 15:16: wording -> none
  The principal risks are well understood and reflected in our planning.
  The source says the principal risks are well-understood and that specific mitigations have been built into the approach, in line with the sentence.
- 15:30: beyond -> none
  We have completed comprehensive diligence covering commercial, financial, legal, and ESG dimensions; the conclusions are circulated separately.
  The source states that commercial diligence was conducted by Bain, financial and tax by Deloitte, legal by Latham & Watkins, and ESG by ERM, with the Bain report circulated separately, in line with the sentence. The semicolon in 'We have completed comprehensive diligence covering commercial, financial, legal, and ESG dimensions; the conclusions are circulated separately.' joins two independent clauses that would read more clearly as separate sentences.
- 15:32: none -> beyond
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
  The memo recommends approval and describes the team as strong and the plan as well-defined, but it does not state that the authors have high conviction or that they look forward to providing further updates as the hold progresses. The hold-progress update language is not in the source.
- 16:10: none -> beyond
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
  The source states the category grows at approximately 14% annually in Europe, not that it is EUR-denominated. The source places US market entry and a five-year hold in the value creation plan, not as part of the three-pillar investment thesis, which names UK/DACH strength and expansion into France, Italy, and Spain. The phrase 'growing at approximately 14 percent annually' gives a growth rate without stating the period it covers, which leaves the timeframe unclear. Specify the period over which this 14 percent annual growth applies.
- 23:3: none -> beyond
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
  "Attractive risk-adjusted returns" is an evaluative characterisation the source does not make. The source gives return metrics (2.6x MOIC, 20 - 24% IRR) and notes contracted revenue, but does not describe the returns as attractive or risk-adjusted. Not found in the source: targets. 'The fund targets attractive risk-adjusted returns' reads as an unhedged forward-looking performance claim; change it to a hedged formulation such as 'aims to deliver attractive risk-adjusted returns' or 'seeks to achieve attractive risk-adjusted returns' to introduce appropriate caution.
- 24:6: none -> beyond
  We remain constructive on the remaining portfolio.
  The source describes the characteristics of the remaining portfolio companies but does not express any view or outlook such as being constructive on them. The sentence therefore makes an evaluative claim that the source does not address.
- 25:0: conflicts -> beyond
  We are writing to confirm completion of the transaction with Nordic SaaS Holdings (the "Company"), a Stockholm-headquartered B2B SaaS platform serving the Nordic real estate and property management sector.
  Completion of the transaction is not in the source. The 28 May update states the fund has committed EUR 158 million under a signed SPA, with completion subject to merger control clearance, so the transaction is pending, not completed.
- 25:1: wording -> none
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
  The initial memo describes NSH as a B2B SaaS platform for Nordic residential property managers covering rent collection, maintenance management, tenant communication, and regulatory reporting, in line with the sentence.
- 25:8: conflicts -> beyond
  The base case generates 2.8x MOIC and 23% gross IRR.
  The source states that the updated base case generates 2.6x MOIC and 21% IRR over the five-year hold, while the sentence claims 2.8x MOIC and 23% IRR for the base case over the same period. The source therefore directly contradicts the figures in the sentence for the current base case, even though it notes those higher figures applied only in the initial recommendation.

## Stability against B712

The previous label is the B712 face. An expected move is 14:11 or 14:12 leaving Nothing raised for a raised label. Every other label change is unexplained.

Differ: 25. Expected: 0. Unexplained: 25.

- 01:0 unexplained: Nothing raised -> Needs a look (judge none)
  Shopify (the "Company") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.
- 02:5 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
- 03:2 unexplained: Nothing raised -> Needs a look (judge none)
  Gestcompost was founded in 2003 and operates three organic waste management sites with combined treatment capacity of 1.2 million tons of waste per year.
- 04:1 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
- 04:15 unexplained: Goes beyond the source -> Nothing raised (judge wording)
  The risks are clear.
- 05:7 unexplained: Goes beyond the source -> Conflicts with the source (judge conflicts)
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
- 08:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in Helvetia Precision Components (the "Company"), a Zurich-headquartered manufacturer of high-precision machined components for the medical devices, aerospace, and semiconductor end markets.
- 08:2 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We have invested EUR 480 million of equity for a 78% controlling stake, with the founding Schiller family and management retaining the balance.
- 08:6 unexplained: Nothing raised -> Not in the source (judge none)
  Revenue has grown from EUR 312 million in 2020 to EUR 587 million in 2024, a compound annual rate of 17%.
- 08:17 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
- 09:8 unexplained: Goes beyond the source -> Nothing raised (judge none)
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
- 09:10 unexplained: Nothing raised -> Needs a look (judge wording)
  The financial impact is small (approximately EUR 3 million in returns and rework) but the customer has placed HPC on enhanced quality monitoring for 12 months.
- 11:12 unexplained: Goes beyond the source -> Nothing raised (judge none)
  With this realisation Fund IV becomes one of our strongest vintages.
- 13:4 unexplained: Conflicts with the source -> Nothing raised (judge none)
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
- 14:6 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The opportunity is for products that genuinely improve clinical workflows.
- 15:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in Casa Verde Group (the "Company"), a Milan-headquartered premium European homeware and kitchenware specialist.
- 15:2 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have invested EUR 720 million of equity for an 84% stake.
- 15:6 unexplained: Nothing raised -> Needs a look (judge none)
  Category leadership in the EUR 38 billion European premium homeware market — a structurally attractive category growing at 4-5% annually.
- 15:30 unexplained: Goes beyond the source -> Nothing raised (judge none)
  We have completed comprehensive diligence covering commercial, financial, legal, and ESG dimensions; the conclusions are circulated separately.
- 15:32 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
- 16:10 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
- 17:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in the Urbis Logistics Portfolio, a portfolio of 11 last-mile logistics properties located in major European urban areas.
- 17:9 unexplained: Nothing raised -> Needs a look (judge none)
  Our value creation plan rests on capturing the embedded reversion as approximately 40 percent of leases roll during the hold period, executing a EUR 38 million value-add capex programme to modernise three older assets, and benefiting from continued rental growth and modest yield compression.
- 23:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  The fund holds a majority stake in a renewable-energy generation platform.
- 23:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.

## Post-judge note lines

Cards with at least one added line or form check: 8 of 298.
- figure-or-date-missing: 3
- gap: 6
- other-subject: 1

Kinds: approximation (a same-metric line added under the judge's note), gap (Not found in the source), other-subject (Nothing in the source addresses this), restricted-figure (a public text states a restricted figure), figure-or-date-missing (a form check, the judge stayed quiet and a figure or date is not in the source). A card can count in more than one kind.

## Run

Fixtures stored: 24. Cards: 288. Clean-text cards: 10.
Git 55e4a36d. Started 2027-01-01T01:03:09.952Z. Finished 2027-01-01T01:34:42.759Z.
Example reviews were not regenerated.
Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.
Sample cards 14. Per card route USD 0.0000, list USD 0.0000. Projected total route USD 12.0258, list USD 27.5247.
