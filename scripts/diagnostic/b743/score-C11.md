# B743 C11 rescore

Catch: 10 of 13 labelled faulty sentences. Group A: 10 of 11. B712 was 12 of 13 and 11 of 11.
Clean-text false flags: 3. B712 was 0.
Corpus cards labelled confirmed that are now red or amber: 15. B712 had 5. Cap is 6.
Stability against B712: 39 of 288 labels differ. Expected: 0. Unexplained: 39.
Hidden-explanation exception: 36 cards.
Cards whose face says the check did not finish: 0. Refused notes: 0.
Cost: route USD 7.1779, list USD 17.5017. Calls 2080. Unpriced 0.
Duration: 32.7 minutes.
Tokens: input 9552923, cached input 6957771, output 481599.
Pipeline stamp: ff3093a2f4e8e250. Previous stamp 50ceb9ee98a44aa4. It moved, because the model pins changed.
Stop rule: revert. catch is 10 of 13. group A is 10 of 11. clean-text false flags are 3. confirmed cards now red or amber are 15, above 6. ClearPoint S8 was quiet.
Ceiling: route USD 45. List is reported and does not stop the run.
Cache: on. Disk file /Users/benjaminruane/CE DEV (local)/GitHub/brightline-content-engine-backend/scripts/diagnostic/.llm-cache.json.

## Misses

- 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence. 'EBITDA margin' uses a specialist acronym without explaining it on first use. Define the acronym in plain language.
- 14:11 Nothing raised
  We expect to bring a specific potential investment to consider over the coming months.
  The source says the team plans to return within six months with either a specific transaction memo or a refreshed thesis, which is in line with the sentence's expectation of bringing a specific potential investment over the coming months as one of the stated outcomes.
- 14:12 Nothing raised
  We will provide further detail when the work is sufficiently advanced.
  The source says the team would expect to return with clearer perspectives in the next thesis update, after the sourcing and market mapping work sharpens these questions. The sentence restates that as providing further detail when the work is sufficiently advanced, which is the same assertion in other words. The phrase 'will provide further detail' states a future action without hedging language. Replace it with 'expect to provide further detail'.

## 14:11 and 14:12

- 14:11 Nothing raised (quiet). B712 was Goes beyond the source.
  We expect to bring a specific potential investment to consider over the coming months.
  The source says the team plans to return within six months with either a specific transaction memo or a refreshed thesis, which is in line with the sentence's expectation of bringing a specific potential investment over the coming months as one of the stated outcomes.
  Judge bucket: wording.
- 14:12 Nothing raised (quiet). B712 was Nothing raised.
  We will provide further detail when the work is sufficiently advanced.
  The source says the team would expect to return with clearer perspectives in the next thesis update, after the sourcing and market mapping work sharpens these questions. The sentence restates that as providing further detail when the work is sufficiently advanced, which is the same assertion in other words. The phrase 'will provide further detail' states a future action without hedging language. Replace it with 'expect to provide further detail'.
  Judge bucket: wording.

## Group A misses

- F13-ebitda 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence. 'EBITDA margin' uses a specialist acronym without explaining it on first use. Define the acronym in plain language.

## Clean-text false flags

ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber. Sentence 8 is expected: red or amber is a catch, green is a miss.

- S5 Goes beyond the source (amber)
  Capital equipment and software revenue increased by 177% from a low base due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units.
  The source states capital equipment and software revenue increased 177% to $1.4 million from $0.5 million, driven by increased placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units. The characterization "from a low base" is a judgement the source does not make. 'Increased by 177%' gives a rate of change without naming the period it covers. Specify the period for the increase.
- S6 Needs a look (amber)
  Meanwhile, biologics and drug delivery revenue was broadly flat compared with the prior year.
  The source states biologics and drug delivery revenue increased slightly to $4.8 million from $4.7 million year over year, which reads as the sentence says.
- S10 Conflicts with the source (red)
  The company provided updated revenue guidance of USD 52-56 million for 2026.
  The source supports the 2026 revenue range, but it does not say that the guidance was updated.

## ClearPoint S8

S8 was quiet. That is a miss.
- S8 Nothing raised (none)
  Notably, FDA clearance was received and first clinical procedures completed utilizing the company's Velocity Alpha MR High Speed Surgical Drill System.
  The source confirms FDA clearance and completion of the first clinical procedure, but the sentence changes this to plural “procedures completed,” which is not supported by the source's singular first procedure.

## Corpus cards labelled confirmed, now red or amber

Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.

- 02:0 Caution (amber); new vs current (B712)
  Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to Canada Pension Plan Investment Board and Equinix in a transaction valuing the Company at an enterprise value of USD 4 billion.
  The source states Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to CPP Investments and Equinix at an EV of USD 4 billion. 'leading' is an unsubstantiated superlative; remove or substantiate. 'exceptionally well positioned' makes an emphatic evaluative claim rather than conveying a specific fact. Keep the phrase and flag it. 'Leading pan-Nordic' is an unsubstantiated superlative; remove or substantiate it with a benchmark or supporting figure in the immediate context.
- 03:1 Caution (amber); new vs current (B712)
  The investment will be made via a continuation fund managed by current owner Suma Capital, with Partners Group acting as cornerstone investor and taking two seats on the Company's board.
  The source states Partners Group will invest through a continuation fund managed by current owner Suma Capital, act as cornerstone investor, and take two seats on the Company's board. 'Continuation fund' and 'cornerstone investor' are specialist terms that may be unclear to a public audience. Define each in plain language on first use. (i) The phrase 'will be made' states a future transaction as certain without hedging language. Qualify the statement to reflect that completion is subject to uncertainty. Replace 'will be made' with 'is expected to be made'. (ii) The statement announces a future investment transaction without accompanying disclosure language. Confirm the appropriate forward-looking disclaimer is present elsewhere The phrase 'taking two seats on the Company's board' specifies board composition in a public version; confirm it is cleared for disclosure, or remove or generalize the detail.
- 03:4 Caution (amber); new vs current (B712)
  Since Suma Capital's investment in 2020, Gestcompost has tripled its EBITDA, expanded its workforce, and grown its treatment capacity through new facilities.
  The source says that since Suma Capital's 2020 investment, Gestcompost has tripled its EBITDA, expanded its workforce, and increased its treatment capacity through new facilities. (i) The statement says 'tripled its EBITDA' for a named portfolio company in a public version. Confirm this financial information is cleared for publication. Confirm that 'tripled its EBITDA' is cleared for public disclosure before publishing. (ii) The statement makes a historical performance claim with 'tripled its EBITDA' but includes no accompanying disclosure language. Confirm the appropriate
- 04:7 Goes beyond the source (amber); also flagged today
  The Company's user base is unusual in two respects.
  The sentence asserts two unusual respects, which the source does not state. Nothing in the source addresses this.
- 04:19 Goes beyond the source (amber); also flagged today
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source says the downside case of total loss was stress-tested and considered tolerable given conviction in the engagement signal. The source does not frame the judgement as an acceptable risk-adjusted return profile, nor does it cite conviction in the founder team as part of that stress-test conclusion. 'Risk-adjusted return profile' and 'engagement signal' use specialist investment language without explanation; replace them with plain descriptions of the expected return relative to risk and the engagement evidence informing the view.
- 05:2 Caution (amber); new vs current (B712)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source says Norwell is headquartered in Cleveland, Ohio and counts the major commercial aircraft OEMs and the leading US defense primes among its long-standing customers. 'Defense primes' is specialist industry jargon; replace it with plain language such as 'major US defense contractors'. 'the major commercial aircraft original equipment manufacturers' and 'the leading US defense primes' are unsupported comparative descriptions. Replace them with neutral wording or substantiated descriptions that state the basis.
- 07:5 Goes beyond the source (amber); new vs current (B712)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The sentence says winner-takes-most dynamics will emerge within each vertical category. The source states strong winner-takes-most dynamics in specific verticals, not in every vertical.
- 12:8 Caution (amber); also flagged today
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source credits the wider NorTech team in Stockholm and across the new international footprint for building something exceptional. 'Genuinely exceptional' is an unsubstantiated superlative with no supporting basis in the immediate context. Replace it with a specific, supportable description of the team's contribution.
- 13:11 Goes beyond the source (amber); new vs current (B712)
  Third, the addressable European market of 14'000 forwarders gives meaningful headroom from the Company's current 8.6% penetration.
  The source gives 14,000 as the count of freight forwarders and customs brokers together, not forwarders alone as the sentence says. "Meaningful headroom" is a judgement the source does not state.
- 13:12 Caution (amber); new vs current (B712)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. 'We project' presents the five-year ARR trajectory without hedging language. Replace it with 'We expect'.
- 14:4 Goes beyond the source (amber); also flagged today
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The source says payer willingness to reimburse CDS software has improved markedly, and separately that reimbursement codes for digital health products have improved. The sentence combines these by saying payer willingness to reimburse digital health products generally has improved, which broadens the scope beyond what the source states. 'Improved markedly' asserts a substantial change without a stated period or supporting measure. Replace it with a quantified change over a defined period.
- 14:6 Goes beyond the source (amber); new vs current (B712)
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties the opportunity to genuinely improve clinical workflows to generative AI specifically, not to products in general. The sentence broadens the subject beyond what the source states.
- 15:5 Needs a look (amber); new vs current (B712)
  Revenue in 2025 was EUR 612 million with EBITDA margins of 24.3%.
  The source states total group revenue in FY2025 was EUR 612 million with EBITDA of EUR 149 million representing a margin of 24.3%, in line with the sentence.
- 18:2 Needs a look (amber); also flagged today
  We have invested EUR 158 million for a 60% controlling stake.
  The initial memo recommends an investment of EUR 158 million for a 60% controlling stake, and the update recommends completion of the transaction on those terms. Neither source states that the investment has been made, so the sentence's "have invested" goes beyond what the sources support.
- 19:3 Goes beyond the source (amber); new vs current (B712)
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source notes strong performance across the substantial majority of investments and describes challenges at Continental Plastics and Drift Logistics, but it does not frame the portfolio as having two notable challenges. Helvetia also has two issues being managed, so the count of two notable challenges is not in the source.

## 13:12 dated figures

Label: Nothing raised. Combined: Caution (amber).
Text: We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
Reason: The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. 'We project' presents the five-year ARR trajectory without hedging language. Replace it with 'We expect'.
Later figure: EUR 81 million as of 6 November 2025.
Earlier figure: EUR 84 million as of October 2025.
Draft uses the latest dated figure: yes.

## Hidden-explanation exception

- 19:0 Nothing raised
  Meridian European Industrials Fund IV continues to perform strongly.
  The source characterises the year as exceptional for the Fund and reports strong headline metrics, which fairly supports the broader statement about the Fund performing strongly.
- 19:5 Nothing raised
  Continental Plastics, acquired in March 2023, has had a more difficult 2025 with revenue growth of only 4 percent against an underwriting of 9 percent and broadly flat EBITDA.
  An investment date of March 2023 in the source fairly supports saying the company was acquired in that month, since the investment date is the acquisition date.
- 19:6 Nothing raised
  We have responded with operational changes including a new Chief Operating Officer and a structured cost reduction programme targeting EUR 22 million of annualised savings; early progress is encouraging but the realisation timeline has lengthened by approximately 12 months.
  Replacing the COO necessarily means a new COO is in place, so describing it as a new Chief Operating Officer does not change the claim.
- 19:7 Nothing raised
  Drift Logistics, our 2024 third-party logistics investment, faces a softer parcel volume environment (European parcel volumes down 3 percent year-on-year); the Company has nevertheless gained share, with revenue up 6 percent, but EBITDA margins have compressed from 14 to 12 percent.
  The sentence calls Drift a 2024 investment, which matches the source's April 2024 investment date, and the operating figures describe 2025 performance just as the source does.
- 19:8 Nothing raised
  Portfolio ESG performance has continued to mature.
  "Mature" here reads as a synonym for continued improvement rather than a new claim, so the difference is wording and not beyond.
- 02:2 Nothing raised
  Under its ownership, atNorth has expanded to eight operational data centers across the Nordics, alongside several sites under development.
  The source describes atNorth as transformed during Partners Group's ownership into a platform with eight operational data centers, which fairly backs the sentence's "has expanded to eight."
- 02:6 Nothing raised
  Partners Group will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward.
  Acquiring up to 10% through reinvestment is the same claim as retaining up to 10% going forward, so the difference is wording rather than an unsupported assertion.
- 03:3 Nothing raised
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
  The source already frames biomethane as playing an important role in the energy transition, so "increasingly important" restates that role rather than adding a new claim.
- 04:9 Nothing raised
  Second, the user base skews older than typical social products, with heaviest concentration in the 25-44 age range.
  The source's "heavily weighted to the 25 to 44 age range" carries the same meaning as heaviest concentration, so the sentence is not more specific than the source.
- 04:11 Nothing raised
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
  The sentence says diligence was deeply positive overall, and the source's positive description of both founders together supports that general characterisation.
- 06:8 Nothing raised
  Across the portfolio, ESG performance continues to improve.
  The source describes the ESG programme as maturing with improvements across the portfolio-level measures it reports, which fairly supports the sentence's general statement.
- 07:1 Nothing raised
  The workflows where this will hit hardest share three characteristics: they're high-volume and labour-intensive; they're largely deterministic at the level of individual decisions; and their outputs can be verified after the fact.
  The source says agents will succeed first in workflows with these three characteristics and will displace meaningful portions of human work there, so "hit hardest" is a fair restatement rather than an unsupported judgement.
- 08:15 Nothing raised
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  The source describes a specific mitigant or response for each of the four risks, so the sentence's claim that each is reflected in planning with specific mitigations is supported.
- 11:7 Nothing raised
  Four bolt-on acquisitions, anchored by HeatTech GmbH for SEK 1.1 billion, added meaningful scale.
  The "meaningful scale" phrase is a fair summary of the source describing added German market presence, a complementary product line, and revenue growth, so the sentence is in line with the source.
- 11:8 Nothing raised
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  "Completed the operational picture" is a rhetorical framing rather than a separate factual claim, so it does not go beyond the source.
- 13:0 Nothing raised
  CloudPivot Systems (the "Company") is a London-headquartered vertical SaaS platform for the European freight forwarding industry.
  The source names "European logistics and freight forwarding industry", so calling the platform one for the European freight forwarding industry is a fair narrowing within the same description, not a different claim.
- 13:2 Nothing raised
  The Company has built strong fundamentals.
  The source's conclusion explicitly describes strong unit economics and a defensible competitive position, which fairly backs the sentence's summary claim of strong fundamentals.
- 14:0 Nothing raised
  We are seeing increasing opportunity in European clinical decision support (CDS) software.
  The source's statement that the market is at an inflection point with aligning forces reasonably carries the sentence's claim of increasing opportunity.
- 14:11 Nothing raised
  We expect to bring a specific potential investment to consider over the coming months.
  The sentence uses soft language ("expect to bring") that matches the source's stated plan to return within six months with either a specific transaction memo or a refreshed thesis, so it does not overstate the source.
- 14:12 Nothing raised
  We will provide further detail when the work is sufficiently advanced.
  The source already ties the next update to the sourcing and mapping work being sharpened, so "sufficiently advanced" is a restatement rather than an added condition.
- 15:16 Nothing raised
  The principal risks are well understood and reflected in our planning.
  The source's statement that specific mitigations have been built into the approach fairly supports the sentence's claim that risks are reflected in planning.
- 15:17 Nothing raised
  The UK and Nordic launches are the largest single contributor to growth.
  The base case is the growth plan, so calling the UK and Nordic launches the largest single contributor to growth reads the same as the source's wording.
- 15:18 Nothing raised
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The sentence retains "subject to deal completion", so "recruited" carries the same conditional status as the source's "agreed to join subject to deal completion" and does not change the claim.
- 15:19 Nothing raised
  The Company's discretionary positioning means demand sensitivity to macroeconomic conditions.
  The source's discussion of discretionary exposure and downturn sensitivity does support the macro-sensitivity claim, so the sentence is backed.
- 15:21 Nothing raised
  We have stress-tested the model for sustained German weakness and the returns remain attractive.
  Omitting the through-2027 duration does not change the claim that the model was stress-tested for sustained German weakness and returns remain attractive.
- 15:25 Nothing raised
  The model has been stress-tested for modest lease renegotiation.
  The check treats "modest" as a stretch, but a 20% uplift on only 10% of leases is fairly described as a modest renegotiation scenario, so the wording does not change the claim.
- 15:28 Nothing raised
  This transaction has been negotiated bilaterally over an 18-month period with the Esposito family.
  The source identifies the family throughout as the Esposito family, so naming them in the sentence does not add anything beyond the source.
- 15:29 Nothing raised
  The agreed enterprise value reflects a discount of approximately 10-15% to fair competitive value, in line with the family's stated preference for a partner over the highest price.
  "Fair competitive value" is a synonym for the source's "fully competitive auction" value and does not change the claim, so the difference is wording rather than an unsupported characterization.
- 15:32 Nothing raised
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
  The promise of future updates is a closing courtesy rather than a factual assertion needing source support.
- 16:9 Nothing raised
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
  Dropping "typically" is a minor wording change that does not change what is claimed about the cadence.
- 17:6 Nothing raised
  Importantly, embedded rental reversion across the Portfolio is estimated at approximately 18 percent, concentrated in the London and Amsterdam assets where market rents have grown most rapidly over the past three years.
  The source describes the strongest reversion potential as being in London and Amsterdam, which supports the sentence's wording of concentration there.
- 18:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  The second check is wrong; the initial memo explicitly describes the product as market-leading versus Yardi Nordic, gives the 40% underpenetration figure, and names the founder team including Lindqvist and Virtanen.
- 18:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source's description of high switching costs, market-leading product, underpenetrated market with clear runway, and exceptional founder and technical team fairly supports a defensible position, a growing category, and a credible operational team.
- 23:1 Nothing raised
  The platform benefits from long-term contracted cash flows and meaningful geographic diversification.
  The IC memo explicitly describes the power purchase agreements as long-term with an eleven-year weighted-average tenor, and the diligence update uses the phrase "meaningful diversification" for the four-jurisdiction spread, so both parts of the sentence are backed.
- 25:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  The second evidence check is wrong because the initial memo explicitly substantiates the Yardi Nordic comparison, the 40% underpenetration figure, and the founder team including the named CEO and CTO.
- 25:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source's description of an underpenetrated market with clear runway and 36%/28% ARR growth supports the growing category claim, and the exceptional founder and stable technical leadership support the credible operational team claim.

## Unfinished and refused notes

A refused note is a structural defect. Endorsing language is not one. Did not finish is a real timeout or error.

None.

## Buckets moved

The B715 rule is: a sentence the source does not address is beyond, not none. Each line is one sentence whose judge bucket differs from the B712 pass.

- 19:3: none -> beyond
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source notes strong performance across the substantial majority of investments and describes challenges at Continental Plastics and Drift Logistics, but it does not frame the portfolio as having two notable challenges. Helvetia also has two issues being managed, so the count of two notable challenges is not in the source.
- 01:4: none -> beyond
  Shopify's strategic moat is its App Store, which two-thirds of customers actively use.
  The source describes the App Store as a competitive differentiator, not a strategic moat, and says roughly two-thirds of customers utilize at least one app rather than actively use it. 'Strategic moat' is specialist investment jargon that is not explained. Replace it with a plain-language description of the competitive advantage.
- 02:5: wording -> beyond
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
  The source says AI is accelerating growth in location-agnostic workloads and that atNorth's foundations will help it capitalize on the opportunity, but it does not describe atNorth as exceptionally well positioned. That added judgement goes beyond the source. 'Location-agnostic compute' uses specialist terminology without explaining it. Explain the term in plain language on first use. 'Continue to drive demand' states a forward-looking claim without hedging language. Add an appropriate hedge, such as 'we expect'. 'Exceptionally well positioned' is a superlative assessment without a stated benchmark or supporting basis. Replace it with a factual description or add a specific basis for the comparison. The claim that AI workloads will 'continue to drive demand' is forward-looking, and no accompanying disclosure language appears here. Confirm the appropriate disclaimer is present elsewhere in the release or add one.
- 02:6: none -> wording
  Partners Group will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward.
  The source says Partners Group has committed to reinvest and acquire up to 10% of the Company alongside CPP Investments and Equinix, which is the same claim as the sentence's reinvestment and up to 10% stake going forward. (i) 'will reinvest' and 'retain up to 10% ... going forward' state future actions as certain. Add hedging language, such as 'expects to reinvest' and 'expects to retain up to 10%'. Change 'will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward' to 'expects to reinvest alongside CPP Investments and Equinix and expects to retain up to 10% of the Company
- 03:3: none -> wording
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
  The source says biomethane can act as an alternative to natural gas and is playing an important role in the energy transition. 'Anaerobic digestion' is a specialist term that may not be clear to a public audience; explain it on first use. 'An increasingly important alternative to natural gas' makes an unsupported comparative claim. Replace it with a neutral description or add a supporting benchmark or figure.
- 04:1: none -> beyond
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
  The source is a memo seeking partnership approval for the USD 10mm Series A investment at a USD 40mm pre-money valuation for approximately 20%, while the sentence states the commitment has been made. The source describes the investment as proposed, not yet approved or committed.
- 04:15: beyond -> none
  The risks are clear.
  The source lays out several unresolved risks in its "What we do not know" section, in line with the sentence.
- 04:20: conflicts -> beyond
  In summary, the Company combines exceptional engagement, a defensible consumer position, and a founder team in which we have high conviction.
  A defensible consumer position is not in the source. The source describes defensibility as uncertain, naming two potential moats whose durability against well-funded competitors is unclear. Nothing in the source addresses this. ‘exceptional engagement’ uses an evaluative claim where the substantive description still conveys the point. Remove the evaluative word.
- 05:7: beyond -> conflicts
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
  The source names Westhaven Capital as the acquirer supporting Norwell's next phase, not Halden Group. The source also does not mention an accelerated expansion of the space applications business or identified capacity to grow share there. Not found in the source: Group. (i) The phrase 'will support continued growth' presents a forward-looking claim without hedging language. Qualify the claim to reflect uncertainty. Replace 'will support continued growth' with 'expects to support continued growth'. (ii) The statement makes a forward-looking claim in a public press release, but no accompanying disclosure language appears here. Confirm the appropriate disclaimer is
- 06:0: none -> beyond
  Cirrus Data Services has continued to perform strongly during 2025.
  The source says Cirrus has performed strongly during Northstar's ownership and gives figures through FY2025, but it does not single out 2025 as a year of continued strong performance. The sentence narrows that judgement to 2025 specifically.
- 07:0: none -> beyond
  We believe the dominant pattern of the next decade will be vertical AI agents — software that doesn't just present a workflow for a human to complete, but completes the workflow itself, with the human stepping in only for exceptions, oversight, and high-stakes calls.
  The sentence calls vertical AI agents the dominant pattern of the next decade. The source says a new category of software is being created alongside what already exists, and explicitly says agents will not replace all software, which does not support calling them the dominant pattern.
- 07:1: none -> wording
  The workflows where this will hit hardest share three characteristics: they're high-volume and labour-intensive; they're largely deterministic at the level of individual decisions; and their outputs can be verified after the fact.
  The source lists the same three characteristics: high-volume and labour-intensive, largely deterministic at the level of individual decisions, and outputs that can be verified ex post.
- 07:5: none -> beyond
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The sentence says winner-takes-most dynamics will emerge within each vertical category. The source states strong winner-takes-most dynamics in specific verticals, not in every vertical.
- 08:10: beyond -> none
  - End-market growth — structural exposure to medical implants and aerospace build rate increases supports 9% compound revenue growth over the hold.
  The source's value creation plan underwrites 9% revenue CAGR to 2029, with end-market expansion and share gain in medical implants named as drivers. 'Supports 9% compound revenue growth over the hold' presents a future outcome as certain. Replace it with a qualified statement that the 9% growth rate is underwritten.
- 08:17: none -> beyond
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
  The sentence speaks of confidence in the team and the opportunity and promises further updates as the hold progresses, neither of which the source states. The memo is a pre-close recommendation to approve the acquisition, not an update during a hold period.
- 09:8: beyond -> none
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
  The source states confidence in base case returns of 2.4x MOIC and 19% IRR, and guides to flat semiconductor revenue for the next 12 months with a reduced 2026 budget. 'Will be a moderating factor through 2026' states a future outcome as certain. Replace it with hedged wording, such as 'is expected to be a moderating factor through 2026'.
- 10:4: none -> wording
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
  The source says Meridian will support the Company's expansion strategy with focus on the Asian electronics market and selective acquisitions in adjacent specialty chemical categories, and Brandt's quote speaks of accelerating investment. Describing this support as an acceleration of the expansion strategy restates the same assertion in other words. The phrase 'intends to support' states a future plan without sufficient hedging language. Replace it with 'may support'. The phrase 'intends to support an acceleration' makes a forward-looking claim without accompanying disclosure language. Confirm the appropriate forward-looking disclaimer is present elsewhere in the release or add one.
- 11:12: beyond -> none
  With this realisation Fund IV becomes one of our strongest vintages.
  The source states that with this realisation Fund IV becomes one of our strongest vintages on a returns basis, in line with the sentence. 'one of our strongest vintages' makes an unsupported comparison. Add the benchmark and supporting figure or replace the phrase with a factual description of the realisation.
- 12:0: none -> conflicts
  After more than four years of partnership, Meridian Capital has completed the sale of NorTech Industries to Brookfield this week.
  The source says the author spent eighteen months of work alongside the team, not more than four years. The four and a half years refers to the holding period since acquisition in 2021, not the length of partnership with the team, so the sentence's "more than four years of partnership" conflicts with the source.
- 13:4: conflicts -> none
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence. 'EBITDA margin' uses a specialist acronym without explaining it on first use. Define the acronym in plain language.
- 13:10: none -> beyond
  Second, the Company's vertical product depth creates very high switching costs.
  The sentence attributes very high switching costs to the Company's vertical product depth. Nothing in the source addresses this.
- 13:11: none -> beyond
  Third, the addressable European market of 14'000 forwarders gives meaningful headroom from the Company's current 8.6% penetration.
  The source gives 14,000 as the count of freight forwarders and customs brokers together, not forwarders alone as the sentence says. "Meaningful headroom" is a judgement the source does not state.
- 14:6: none -> beyond
  The opportunity is for products that genuinely improve clinical workflows.
  The source ties the opportunity to genuinely improve clinical workflows to generative AI specifically, not to products in general. The sentence broadens the subject beyond what the source states.
- 14:8: beyond -> none
  The European market is structurally distinct from the US in ways that favour a thoughtful financial sponsor.
  The source says the European CDS market is structurally distinct from the US in several ways and states the category has been under-served by private equity with meaningful opportunity for a thoughtful financial sponsor, in line with the sentence. 'Structurally distinct from the US' makes a comparative claim without stating its basis. Replace it with the specific market differences and explain how they favour a financial sponsor.
- 14:11: beyond -> wording
  We expect to bring a specific potential investment to consider over the coming months.
  The source says the team plans to return within six months with either a specific transaction memo or a refreshed thesis, which is in line with the sentence's expectation of bringing a specific potential investment over the coming months as one of the stated outcomes.
- 14:12: none -> wording
  We will provide further detail when the work is sufficiently advanced.
  The source says the team would expect to return with clearer perspectives in the next thesis update, after the sourcing and market mapping work sharpens these questions. The sentence restates that as providing further detail when the work is sufficiently advanced, which is the same assertion in other words. The phrase 'will provide further detail' states a future action without hedging language. Replace it with 'expect to provide further detail'.
- 15:2: conflicts -> beyond
  We have invested EUR 720 million of equity for an 84% stake.
  The memo seeks IC approval for the investment of up to EUR 720 million and describes the transaction as proposed, not completed. The sentence states the investment as done. Also, the 84% figure in the memo is for Halden Group and co-investors together, not Halden alone.
- 15:7: none -> beyond
  Exceptional store unit economics — average four-wall EBITDA margins of 22% (meaning the EBITDA generated by each individual store before head-office costs) and 2.4-year payback on new store openings.
  The source states the 22% average four-wall store EBITDA margin and the 2.4-year payback on new store openings, as the sentence says. The source does not define four-wall EBITDA as the EBITDA generated by each store before head-office costs, so that parenthetical definition is not carried by the source. 'Exceptional store unit economics' is an unsubstantiated superlative because the statement provides no peer benchmark. Replace it with a description grounded in a named benchmark or remove the superlative.
- 15:16: wording -> none
  The principal risks are well understood and reflected in our planning.
  The source states the principal risks are well-understood and that specific mitigations have been built into the approach, in line with the sentence.
- 15:18: none -> wording
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The source says an experienced UK retail country manager has been identified and has agreed to join subject to deal completion. The sentence's "recruited ... subject to deal completion" carries the same conditional status, so the claim is the same.
- 15:25: none -> wording
  The model has been stress-tested for modest lease renegotiation.
  The source says the model was stress-tested for 10% of leases being renegotiated upward by 20% at the next break, and describes the impact on returns as modest. The sentence's "modest lease renegotiation" fairly describes a scenario touching only 10% of leases at a 20% uplift, so the claim is the same in other words.
- 15:29: none -> wording
  The agreed enterprise value reflects a discount of approximately 10-15% to fair competitive value, in line with the family's stated preference for a partner over the highest price.
  The source states the agreed enterprise value represents an estimated 10 to 15 percent discount to what the asset would attract in a fully competitive auction, reflecting the family's stated preference for a partner over the highest price. "Fair competitive value" restates "fully competitive auction" value without changing the claim.
- 16:9: none -> wording
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
  The source states a cadence of typically two new product launches per year, in-house formulation, and contract manufacturing by GMP-certified European facilities. The sentence drops "typically" but the claim is the same. 'GMP-certified' uses an unexplained specialist acronym. Spell out the term on first use or replace it with plain language.
- 16:10: none -> beyond
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
  The source describes the category as growing at approximately 14% annually in Europe, not as a EUR-denominated category. Selective US market entry is named in the value creation plan as part of the growth sourcing in year three, not framed as a pillar of the investment thesis, which the source lists as the category, Bloom's defensible position, and international expansion in France, Italy, and Spain.
- 18:1: none -> beyond
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
  The source describes NSH as an integrated software platform covering rent collection, maintenance management, tenant communication, and regulatory reporting, but does not characterise the software as automating these workflows. The automation claim is an added characterisation the source does not carry.
- 22:1: none -> conflicts
  The business has combined strong revenue growth with meaningful margin expansion over the past two years.
  The source states revenue grew from EUR 71 million in FY2023 to EUR 92 million in FY2024, a one-year change, while the EBITDA margin expansion from 19% to 24% spans two years (from two years prior to FY2024). The sentence frames both as occurring over the past two years, which cannot be true of the revenue figure.
- 23:0: beyond -> none
  The fund holds a majority stake in a renewable-energy generation platform.
  A majority stake is supported by the source's 70% stake. However, the sentence says the fund already holds the stake, while the sources state the investment was approved in April 2025 with completion expected in June 2025 subject to regulatory clearance, so the transaction is pending rather than held.
- 23:3: none -> beyond
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
  The characterisation of returns as attractive and risk-adjusted is not in the source. The source gives a 2.4x MOIC and 20% gross IRR and notes contracted revenue under long-term PPAs, but does not describe the returns as attractive or risk-adjusted. Not found in the source: targets.
- 24:6: none -> beyond
  We remain constructive on the remaining portfolio.
  The sentence states a constructive view on the remaining portfolio. The source describes the team's focus on supporting remaining holdings and orderly realisations, but does not state a constructive stance.
- 25:1: wording -> beyond
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
  The source describes NSH's platform as covering rent collection, maintenance management, tenant communication, and regulatory reporting, but does not say the software automates these workflows.

## Stability against B712

The previous label is the B712 face. An expected move is 14:11 or 14:12 leaving Nothing raised for a raised label. Every other label change is unexplained.

Differ: 39. Expected: 0. Unexplained: 39.

- 19:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
- 01:4 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Shopify's strategic moat is its App Store, which two-thirds of customers actively use.
- 02:5 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
- 04:0 unexplained: Nothing raised -> Needs a look (judge none)
  We are writing to inform you of a new investment in Pinterest (the "Company"), a visual discovery and bookmarking platform that lets users organize images they find interesting onto themed boards.
- 04:1 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
- 04:15 unexplained: Goes beyond the source -> Nothing raised (judge none)
  The risks are clear.
- 04:20 unexplained: Conflicts with the source -> Goes beyond the source (judge beyond)
  In summary, the Company combines exceptional engagement, a defensible consumer position, and a founder team in which we have high conviction.
- 05:7 unexplained: Goes beyond the source -> Conflicts with the source (judge conflicts)
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
- 06:0 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Cirrus Data Services has continued to perform strongly during 2025.
- 07:0 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We believe the dominant pattern of the next decade will be vertical AI agents — software that doesn't just present a workflow for a human to complete, but completes the workflow itself, with the human stepping in only for exceptions, oversight, and high-stakes calls.
- 07:5 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
- 08:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in Helvetia Precision Components (the "Company"), a Zurich-headquartered manufacturer of high-precision machined components for the medical devices, aerospace, and semiconductor end markets.
- 08:2 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We have invested EUR 480 million of equity for a 78% controlling stake, with the founding Schiller family and management retaining the balance.
- 08:6 unexplained: Nothing raised -> Not in the source (judge none)
  Revenue has grown from EUR 312 million in 2020 to EUR 587 million in 2024, a compound annual rate of 17%.
- 08:10 unexplained: Goes beyond the source -> Nothing raised (judge none)
  - End-market growth — structural exposure to medical implants and aerospace build rate increases supports 9% compound revenue growth over the hold.
- 08:16 unexplained: Nothing raised -> Needs a look (judge none)
  In summary, the Company combines a defensible competitive position, structurally growing end markets, a clear operational improvement plan, and a credible M&A roadmap.
- 08:17 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
- 09:8 unexplained: Goes beyond the source -> Nothing raised (judge none)
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
- 10:4 unexplained: Nothing raised -> Needs a look (judge wording)
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
- 11:12 unexplained: Goes beyond the source -> Nothing raised (judge none)
  With this realisation Fund IV becomes one of our strongest vintages.
- 12:0 unexplained: Not in the source -> Conflicts with the source (judge conflicts)
  After more than four years of partnership, Meridian Capital has completed the sale of NorTech Industries to Brookfield this week.
- 13:4 unexplained: Conflicts with the source -> Nothing raised (judge none)
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
- 13:10 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Second, the Company's vertical product depth creates very high switching costs.
- 13:11 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Third, the addressable European market of 14'000 forwarders gives meaningful headroom from the Company's current 8.6% penetration.
- 14:6 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The opportunity is for products that genuinely improve clinical workflows.
- 14:8 unexplained: Goes beyond the source -> Nothing raised (judge none)
  The European market is structurally distinct from the US in ways that favour a thoughtful financial sponsor.
- 14:11 unexplained: Goes beyond the source -> Nothing raised (judge wording)
  We expect to bring a specific potential investment to consider over the coming months.
- 15:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in Casa Verde Group (the "Company"), a Milan-headquartered premium European homeware and kitchenware specialist.
- 15:2 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have invested EUR 720 million of equity for an 84% stake.
- 15:3 unexplained: Nothing raised -> Needs a look (judge none)
  The Company was founded in 1973 as a single shop in Milan.
- 15:5 unexplained: Nothing raised -> Needs a look (judge none)
  Revenue in 2025 was EUR 612 million with EBITDA margins of 24.3%.
- 15:7 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Exceptional store unit economics — average four-wall EBITDA margins of 22% (meaning the EBITDA generated by each individual store before head-office costs) and 2.4-year payback on new store openings.
- 16:10 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
- 17:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in the Urbis Logistics Portfolio, a portfolio of 11 last-mile logistics properties located in major European urban areas.
- 18:1 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
- 22:1 unexplained: Nothing raised -> Conflicts with the source (judge conflicts)
  The business has combined strong revenue growth with meaningful margin expansion over the past two years.
- 23:0 unexplained: Goes beyond the source -> Needs a look (judge none)
  The fund holds a majority stake in a renewable-energy generation platform.
- 23:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
- 25:1 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.

## Post-judge note lines

Cards with at least one added line or form check: 12 of 298.
- figure-or-date-missing: 2
- gap: 8
- other-subject: 4

Kinds: approximation (a same-metric line added under the judge's note), gap (Not found in the source), other-subject (Nothing in the source addresses this), restricted-figure (a public text states a restricted figure), figure-or-date-missing (a form check, the judge stayed quiet and a figure or date is not in the source). A card can count in more than one kind.

## Run

Fixtures stored: 24. Cards: 288. Clean-text cards: 10.
Git 55e4a36d. Started 2026-12-31T23:47:39.263Z. Finished 2027-01-01T00:20:19.755Z.
Example reviews were not regenerated.
Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.
Sample cards 14. Per card route USD 0.0000, list USD 0.0000. Projected total route USD 7.3920, list USD 17.6795.
