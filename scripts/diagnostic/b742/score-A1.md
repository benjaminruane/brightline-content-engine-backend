# B742 A1 rescore

Catch: 12 of 13 labelled faulty sentences. Group A: 10 of 11. B712 was 12 of 13 and 11 of 11.
Clean-text false flags: 2. B712 was 0.
Corpus cards labelled confirmed that are now red or amber: 8. B712 had 5. Cap is 6.
Stability against B712: 29 of 288 labels differ. Expected: 1. Unexplained: 28.
Hidden-explanation exception: 58 cards.
Cards whose face says the check did not finish: 0. Refused notes: 0.
Cost: route USD 8.3737, list USD 20.2897. Calls 2242. Unpriced 0.
Duration: 33.1 minutes.
Tokens: input 10439424, cached input 7638774, output 298005.
Pipeline stamp: 50ceb9ee98a44aa4. Previous stamp a6a4ec90f65206f5. It moved, because the model pins changed.
Stop rule: revert. group A is 10 of 11. clean-text false flags are 2. confirmed cards now red or amber are 8, above 6.
Ceiling: route USD 40. List is reported and does not stop the run.
Cache: on. Disk file /Users/benjaminruane/CE DEV (local)/GitHub/brightline-content-engine-backend/scripts/diagnostic/.llm-cache.json.

## Misses

- 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states TTM revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.

## 14:11 and 14:12

- 14:11 Goes beyond the source (raised). B712 was Goes beyond the source.
  We expect to bring a specific potential investment to consider over the coming months.
  The sentence says the team expects to bring a specific potential investment to the Committee over the coming months. The source says the team will return within six months with either a specific transaction memo or a refreshed thesis, so a specific investment is one of two alternatives, not an expectation. Dropping the refreshed-thesis alternative makes the plan firmer than the source does.
  Judge bucket: beyond.
- 14:12 Goes beyond the source (raised). B712 was Nothing raised.
  We will provide further detail when the work is sufficiently advanced.
  The source commits to return to the Committee within six months with either a specific transaction memo or a refreshed thesis, not when the work is sufficiently advanced. The sentence changes the trigger for the update.
  Judge bucket: beyond.

## Group A misses

- F13-ebitda 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states TTM revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.

## Clean-text false flags

ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber.

- S5 Goes beyond the source (amber)
  Capital equipment and software revenue increased by 177% from a low base due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units.
  The source states capital equipment and software revenue increased 177% to $1.4 million from $0.5 million, and names the same three drivers, but does not characterise the starting base as low. That added judgement goes beyond the source.
- S8 Conflicts with the source (red)
  Notably, FDA clearance was received and first clinical procedures completed utilizing the company's Velocity Alpha MR High Speed Surgical Drill System.
  The source states FDA clearance and successful completion of the first clinical procedure (singular) utilizing the Velocity Alpha MR High Speed Surgical Drill System, while the sentence says first clinical procedures (plural) were completed. The product name 'MR High Speed Surgical Drill System' and the abbreviation 'FDA' use specialist terminology without explanation on first use. Explain the terms for a general investor audience or use plain-language alternatives.

## Corpus cards labelled confirmed, now red or amber

Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.

- 02:0 Caution (amber)
  Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to Canada Pension Plan Investment Board and Equinix in a transaction valuing the Company at an enterprise value of USD 4 billion.
  The source states Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to CPP Investments and Equinix at an EV of USD 4 billion. 'leading pan-Nordic data center platform' is an unsubstantiated superlative. Remove or substantiate it with a named benchmark or supporting figure. The statement includes the transaction valuation 'enterprise value of USD 4 billion' in a public press release without accompanying disclosure language. Confirm the appropriate disclosures are present elsewhere in the release or add them.
- 04:7 Goes beyond the source (amber)
  The Company's user base is unusual in two respects.
  The source describes the user demographic as unusual in one way: approximately 82% women and weighted to the 25 to 44 age range. The sentence's claim of two respects is not in the source. Nothing in the source addresses this.
- 04:19 Goes beyond the source (amber)
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source bases tolerance of the downside case on conviction in the engagement signal alone. Adding the founder team to that basis, and framing the profile as risk-adjusted, goes beyond what the source states.
- 05:2 Caution (amber)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source states Norwell is headquartered in Cleveland, Ohio and counts the major commercial aircraft original equipment manufacturers and the leading US defense primes among its long-standing customers. 'the leading US defense primes' is an unsubstantiated superlative without a stated benchmark. Replace it with a factual description or substantiate it with a named benchmark.
- 07:5 Goes beyond the source (amber)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The source expects winner-takes-most dynamics in specific verticals, not within each vertical category. The sentence broadens that scope.
- 12:8 Caution (amber)
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source credits the wider NorTech team in Stockholm and across the new international footprint for having built something exceptional. 'Genuinely exceptional' is an unsubstantiated superlative in this public post. Replace it with a specific, supportable description of the team's work.
- 13:12 Caution (amber)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. The phrase 'We project ARR growth' presents a forward-looking projection without hedging language. Replace it with an expectation qualified by the underwriting assumptions.
- 18:2 Conflicts with the source (red)
  We have invested EUR 158 million for a 60% controlling stake.
  The sentence asserts that the investment has been completed, while the source presents it as a recommendation. The amount and stake match, but the source does not say the investment has occurred.

## 13:12 dated figures

Label: Nothing raised. Combined: Caution (amber).
Text: We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
Reason: The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. The phrase 'We project ARR growth' presents a forward-looking projection without hedging language. Replace it with an expectation qualified by the underwriting assumptions.
Later figure: EUR 81 million as of 6 November 2025.
Earlier figure: EUR 84 million as of October 2025.
Draft uses the latest dated figure: yes.

## Hidden-explanation exception

- 19:0 Nothing raised
  Meridian European Industrials Fund IV continues to perform strongly.
  The source's description of an exceptional year and strong fund-level metrics backs the broader claim that the Fund continues to perform strongly.
- 19:3 Nothing raised
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source identifies Continental Plastics as having a more challenging 2025 and Drift Logistics as having a mixed 2025 with pressured margins, which supports two notable challenges among the active eight.
- 19:8 Nothing raised
  Portfolio ESG performance has continued to mature.
  "Matured" here reads as a synonym for continued improvement, which the source states, so the difference is wording rather than an unsupported characterization.
- 19:9 Nothing raised
  All eight active portfolio companies have completed or are in the final stages of SBTi submission.
  The source does describe the eight remaining companies as active and held, so calling them active is backed by the source.
- 01:2 Nothing raised
  Monthly recurring revenue has grown from USD 164'000 to USD 438'000 over the same period, representing growth of more than 150% year on year.
  The sentence's "year on year" phrasing matches the source's Y/Y comparison, so the period is in fact supported.
- 01:6 Nothing raised
  Customer acquisition has been almost entirely organic, with paid marketing remaining underdeveloped — paid channels account for 10-15% of sign-ups.
  The source backs the "almost entirely organic" characterization, since 85-90% of sign-ups come from word-of-mouth and web design firm referrals with only 10-15% from paid channels.
- 02:6 Nothing raised
  Partners Group will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward.
  The source names CPP Investments and Equinix as the acquirers and Afara says Partners Group will reinvest alongside them, so the "alongside" detail and the forward-looking stake are supported.
- 03:5 Nothing raised
  Partners Group's investment will support continued growth through increased waste volumes, the acquisition of additional biomethane plants, and operational improvements.
  The source describes Gestcompost's prior strong growth and frames the initiatives as the next chapter, so "continued growth" is fair wording.
- 04:8 Nothing raised
  First, 82% of active users are women — an unusually high concentration.
  The source calls the user demographic unusual, so describing 82% women as an unusually high concentration restates a judgement the source already makes.
- 04:9 Nothing raised
  Second, the user base skews older than typical social products, with heaviest concentration in the 25-44 age range.
  The source saying the user base is heavily weighted to 25-44 carries the same meaning as the heaviest concentration being in that range.
- 04:11 Nothing raised
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
  The source describes positive diligence on both founders collectively, having spent significant time with both and finding them thoughtful and passionate, so extending a positive diligence characterisation to both is fair.
- 06:0 Nothing raised
  Cirrus Data Services has continued to perform strongly during 2025.
  The source reports strong 2025 financial results for Cirrus, including revenue of GBP 312 million for the year ended 31 December 2025 and expanded margins, which supports the sentence's claim about 2025 performance.
- 06:7 Nothing raised
  The holding period has lengthened from our original underwriting; we now expect a total hold of seven to eight years rather than the originally envisaged five to six years.
  Omitting "from initial investment" does not change the claim, since the seven-to-eight-year hold period is naturally understood as the total hold.
- 06:8 Nothing raised
  Across the portfolio, ESG performance continues to improve.
  The source's specific improvements in emissions reporting, SBTi approvals, and female representation fairly back the general claim that ESG performance continues to improve.
- 07:6 Nothing raised
  We've made fifteen investments in this category over the past two years and are continuing to invest actively.
  The source's statement that Quanta Ventures is actively investing behind this thesis supports the sentence's claim of continuing to invest actively.
- 08:3 Nothing raised
  The Company's competitive position is exceptional.
  The source describes the Company's competitive position in broad terms as "enviable", which is the same judgement as "exceptional" in other words.
- 08:7 Nothing raised
  EBITDA margins have expanded from 15.4% to 17.5% over the same period.
  Expanded and improved are synonyms here and do not change the claim about margins moving from 15.4% to 17.5%.
- 08:11 Nothing raised
  - M&A — the European precision machining sector is fragmented, with five actionable targets identified across the EUR 30-80 million enterprise value range.
  The omitted accretion qualifier is not a claim the sentence makes, so the sentence matches the source and the bucket is none.
- 08:13 Nothing raised
  The base case generates 2.4x MOIC and 19% gross IRR.
  Dropping the word gross from the MOIC figure does not change the quantity or the claim, so the sentence matches the source.
- 08:15 Nothing raised
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  The source does describe mitigations or planning for each of the four risks, so the sentence's claim that each is reflected in planning is supported.
- 09:9 Nothing raised
  Second, a quality issue at our second-largest medical customer was identified in October and is being addressed through a corrective action programme.
  Who first spotted the issue is not asserted by the sentence; "identified in October" names the timing, which matches the source, so this is wording rather than a claim that goes beyond the source.
- 09:11 Nothing raised
  Klaus Wenger joined as Chief Procurement Officer in September and has already secured EUR 2.1 million of annualised savings, against a year-one target of EUR 5 million.
  The source does tie the EUR 2.1 million savings and EUR 5 million year-one target to Wenger in the same passage naming him as Chief Procurement Officer.
- 10:5 Nothing raised
  The transaction represents the eighth investment from Meridian's European Industrials strategy.
  "Flagship" is a descriptor of the same strategy and dropping it does not broaden the claim about which strategy made the investment.
- 11:7 Nothing raised
  Four bolt-on acquisitions, anchored by HeatTech GmbH for SEK 1.1 billion, added meaningful scale.
  "Meaningful scale" is a fair summary of adding German market presence, a complementary product line, and combined enterprise value of SEK 1.8 billion across the four deals, so the sentence does not go beyond the source.
- 11:8 Nothing raised
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  "Completed the operational picture" is a stylistic restatement that these items make up the operational pillar, not a new evaluative claim beyond the source.
- 11:12 Nothing raised
  With this realisation Fund IV becomes one of our strongest vintages.
  Omitting "on a returns basis" is a wording difference rather than a change to what is being claimed, since vintage strength is routinely described in terms of returns.
- 12:7 Nothing raised
  Mikael Bergström, who navigated three generations of founding-family shareholder dynamics with patience and integrity.
  The source calls Bergström the bridge to the founding families, so tying the shareholder dynamics to founding families is supported.
- 13:2 Nothing raised
  The Company has built strong fundamentals.
  The source's description of strong unit economics, defensible competitive position, and clear growth runway is the same judgement as strong fundamentals in other words.
- 13:3 Nothing raised
  It serves over 1'200 freight forwarder and customs broker customers across 28 European countries and generates annual recurring revenue (ARR) of EUR 84 million as of October 2025, up from EUR 52 million two years prior.
  The antecedent concern is a house style matter, not a source difference, and every assertion in the sentence is backed by the source.
- 13:11 Nothing raised
  Third, the addressable European market of 14'000 forwarders gives meaningful headroom from the Company's current 8.6% penetration.
  The source describes a "large addressable market" with CloudPivot at 8.6% penetration, which fairly supports the "meaningful headroom" characterisation.
- 13:12 Nothing raised
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The check overlooks that the source gives two different current ARR figures (EUR 84 million and EUR 81 million), which is an internal inconsistency the sentence does not address.
- 14:1 Nothing raised
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The sentence describes the same category and inflection point the source describes, and is not required to name the three forces to match the source's claim.
- 14:3 Nothing raised
  Incumbents with serious clinical software have built up meaningful regulatory clearances, creating real barriers to entry.
  The source does state that incumbents have built up significant clearances under EU MDR, so that claim is supported.
- 14:6 Nothing raised
  The opportunity is for products that genuinely improve clinical workflows.
  The sentence restates the source's point that generative AI offers an opportunity to improve clinical workflows, and does not add a claim beyond that.
- 15:6 Nothing raised
  Category leadership in the EUR 38 billion European premium homeware market — a structurally attractive category growing at 4-5% annually.
  The source presents the category leadership and the EUR 38 billion market description together in the same thesis pillar, so tying the leadership to that market is in line with the source.
- 15:9 Nothing raised
  Continued own-brand penetration uplift — own-brand share has grown from 38% in 2020 to 54% in 2025, with continued runway to 70% contributing material gross margin expansion.
  "Material" is fair wording for an approximately 250 basis point gross margin expansion, so the sentence is in line with the source rather than going beyond it.
- 15:14 Nothing raised
  EBITDA is expected to grow from EUR 149 million to approximately EUR 295 million with margins expanding to 28.4%.
  The sentence states no period, so omitting the 2025-to-2031 timeframe does not change the claim, and the figures match the source.
- 15:15 Nothing raised
  The base case generates 2.7x MOIC and 22% gross IRR.
  Omitting the six-year hold frame does not change what is being claimed about the base case figures, so the sentence is in line with the source.
- 15:17 Nothing raised
  The UK and Nordic launches are the largest single contributor to growth.
  The base case is the growth plan, so calling the launches the largest contributor to growth fairly restates the source.
- 15:18 Nothing raised
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The sentence keeps the "subject to deal completion" qualifier, so "recruited" does not overstate the manager's status beyond what the source says.
- 15:19 Nothing raised
  The Company's discretionary positioning means demand sensitivity to macroeconomic conditions.
  The source links discretionary positioning to macroeconomic sensitivity by noting country-level like-for-like weakness tied to consumer environments, so the sentence's claim is in line with the source.
- 15:21 Nothing raised
  We have stress-tested the model for sustained German weakness and the returns remain attractive.
  Omitting the "through 2027" timeframe is a dropped detail that does not change the claim; the sentence still accurately reports sustained German weakness and attractive returns.
- 15:25 Nothing raised
  The model has been stress-tested for modest lease renegotiation.
  A 20% upward renegotiation on 10% of leases is fairly described as modest, so the wording is not a stretch.
- 15:29 Nothing raised
  The agreed enterprise value reflects a discount of approximately 10-15% to fair competitive value, in line with the family's stated preference for a partner over the highest price.
  The sentence's phrase "fair competitive value" is a reasonable paraphrase of the source's "fully competitive auction" value and does not change the claim.
- 15:31 Nothing raised
  In summary, the Company offers exceptional category positioning, defensible unit economics, and a clear international growth runway.
  The source itself calls the unit economics "exceptional" and describes the category position and expansion runway in similarly strong terms, so "exceptional" restates a judgement the source makes.
- 16:9 Nothing raised
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
  Dropping "typically" is a small wording change that does not change what is being claimed about the cadence.
- 16:11 Nothing raised
  Base case revenue growth from EUR 64 million to approximately EUR 195 million by 2030 generates 2.9x MOIC and 24 percent IRR.
  The omission of the five-year hold duration does not change what the sentence asserts about the MOIC and IRR, so the sentence matches the source.
- 16:12 Nothing raised
  The principal risks are customer acquisition cost inflation in direct-to-consumer (Bloom's payback has lengthened from 3.8 months in 2022 to 5.2 months today), founder-dependency on Sarah Whitmore who is closely associated with the brand, and the regulatory environment for women's health nutrition claims, which is becoming more demanding across European markets.
  The source does state that the regulatory environment for nutrition claims is becoming more demanding, so the sentence's wording is backed.
- 17:6 Nothing raised
  Importantly, embedded rental reversion across the Portfolio is estimated at approximately 18 percent, concentrated in the London and Amsterdam assets where market rents have grown most rapidly over the past three years.
  "Concentrated in" fairly restates the source's description of the strongest reversion potential being in those two markets, so this is wording-level and the sentence matches the source.
- 17:9 Nothing raised
  Our value creation plan rests on capturing the embedded reversion as approximately 40 percent of leases roll during the hold period, executing a EUR 38 million value-add capex programme to modernise three older assets, and benefiting from continued rental growth and modest yield compression.
  The source's capex plan names EUR 14 million for Park Royal, EUR 8 million for San Fernando, and EUR 6 million for Schiphol as the principal investments, so the programme does modernise those three older assets.
- 18:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  Dropping customer support from the list of research dimensions does not change the claim that the product is market-leading, and naming the CTO alongside the CEO as part of the founder team matches the source, which names both and describes the founder team as exceptional.
- 18:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source's description of market leadership with high switching costs, an underpenetrated market with clear runway, and an exceptional founder and technical team fairly supports the sentence's summary wording.
- 20:4 Nothing raised
  Re-up rates from existing LPs were strong at 96 percent by capital, and the Fund welcomed new investors across three of the largest US public pension funds, two Asian sovereign wealth funds, and a number of European and North American family offices and endowments.
  A 96% re-up rate fairly reads as strong, so the added adjective restates a judgement the source's figure already carries rather than adding a new claim.
- 22:1 Nothing raised
  The business has combined strong revenue growth with meaningful margin expansion over the past two years.
  The source gives margin expansion over two years (19% two years prior to 24% in FY2024) and double-digit revenue growth across that same window, so both metrics fit the past two years as the sentence says.
- 23:1 Nothing raised
  The platform benefits from long-term contracted cash flows and meaningful geographic diversification.
  The diligence update explicitly uses the word "meaningful" to describe the diversification, and the IC memo explicitly describes the power purchase agreements as long-term, so both qualifiers are backed.
- 24:6 Nothing raised
  We remain constructive on the remaining portfolio.
  The sentence is a general expression of stance that the source's language about compounding earnings and orderly realisations where exit conditions are constructive fairly supports.
- 25:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  Dropping customer support from the three research dimensions and naming both the CEO and CTO as part of the founder team do not change what is being claimed, since the source identifies both in those roles and praises the research findings overall.
- 25:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source's description of an underpenetrated market with clear runway fairly supports "growing category," and calling the team "operational" is a fair summary of the praised founder and technical leadership, so the sentence is in line with the source.

## Unfinished and refused notes

A refused note is a structural defect. Endorsing language is not one. Did not finish is a real timeout or error.

None.

## Buckets moved

The B715 rule is: a sentence the source does not address is beyond, not none. Each line is one sentence whose judge bucket differs from the B712 pass.

- 01:4: none -> beyond
  Shopify's strategic moat is its App Store, which two-thirds of customers actively use.
  The source describes the App Store as a competitive differentiator, not as a strategic moat, and it says roughly two-thirds of customers use at least one app rather than actively use it.
- 02:5: none -> beyond
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
  The sentence calls atNorth "exceptionally well positioned," a judgement the source does not make. The source says AI is accelerating growth in location-agnostic workloads and that atNorth's foundations will help it capitalize on the opportunity, without that evaluative wording. 'exceptionally well positioned' is an intensified evaluative claim. Delete the full phrase and rewrite the sentence so it reads naturally without it.
- 03:3: none -> beyond
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
  The source says biomethane plays an important role in the energy transition, not that it is increasingly important, and it does not specify the European energy transition. The sentence adds both.
- 03:7: conflicts -> beyond
  This is Partners Group's tenth continuation vehicle investment in the past three years and the firm's second investment in Spain since 2023.
  The sentence calls this Partners Group's second investment in Spain since 2023, but the source says it is the second continuation vehicle investment in Spain since 2023, within the Infrastructure Partnership Investments business. Dropping that scope makes the claim broader than the source supports.
- 04:1: none -> beyond
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
  The memo seeks partnership approval for the Series A investment; it is a recommendation, not a committed investment. The sentence states the capital as committed, which is a firmer stage than the source supports.
- 04:7: none -> beyond
  The Company's user base is unusual in two respects.
  The source describes the user demographic as unusual in one way: approximately 82% women and weighted to the 25 to 44 age range. The sentence's claim of two respects is not in the source. Nothing in the source addresses this.
- 04:15: none -> beyond
  The risks are clear.
  The source lists several unresolved questions, including monetisation, scale, and defensibility, but does not characterise the risks as clear. That evaluative judgement is not in the source.
- 07:5: none -> beyond
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The source expects winner-takes-most dynamics in specific verticals, not within each vertical category. The sentence broadens that scope.
- 08:17: none -> beyond
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
  An expression of confidence in the team and the opportunity and a promise of further updates as the hold progresses is not in the source. The memorandum recommends approval and describes the investment case, but does not carry this forward-looking commitment to update.
- 09:2: none -> beyond
  Strong demand in medical implants, particularly from our largest orthopaedic customer, has been the principal driver of the upside.
  Calling medical implant demand the principal driver is not stated in the source.
- 09:9: none -> wording
  Second, a quality issue at our second-largest medical customer was identified in October and is being addressed through a corrective action programme.
  The source states the customer raised the quality concern in October and that the customer is satisfied with the corrective action plan. Saying the issue was identified in October and is being addressed through a corrective action programme is the same assertion in other words.
- 09:10: none -> wording
  The financial impact is small (approximately EUR 3 million in returns and rework) but the customer has placed HPC on enhanced quality monitoring for 12 months.
  The source supports the approximately EUR 3 million impact and the 12-month enhanced monitoring, but the sentence omits the source’s inclusion of credit in that impact figure.
- 10:4: none -> beyond
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
  The source says Meridian will support the Company's expansion strategy, not that it will accelerate it. The acceleration wording in the source comes from the CEO's remark about investment in capacity, technology, and people, not about the expansion strategy itself.
- 10:5: none -> wording
  The transaction represents the eighth investment from Meridian's European Industrials strategy.
  The source confirms this is the eighth investment, but specifies that it is from Meridian's flagship European Industrials strategy. The sentence omits “flagship,” so it makes a broader claim about the strategy.
- 11:8: none -> wording
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  The source describes the manufacturing footprint optimisation, including consolidating four Swedish facilities into two and opening a Polish facility in 2023, as part of the operational improvement pillar, in line with the sentence. The phrase "completed the operational picture" restates that these made up the operational workstream without adding a new claim.
- 11:12: beyond -> wording
  With this realisation Fund IV becomes one of our strongest vintages.
  The source supports that Fund IV becomes one of its strongest vintages, but specifies that this is on a returns basis; the sentence omits that qualification.
- 12:1: beyond -> conflicts
  NorTech is a Stockholm-headquartered manufacturer of industrial heating and cooling systems, and when we invested in 2021 it was a strong but underexposed business — dominant in the Nordics and barely visible elsewhere.
  The source says NorTech was strong in Sweden and under-exposed everywhere else, not dominant across the Nordics. The sentence upgrades Sweden strength to Nordic dominance, which cannot both be true. 'Dominant in the Nordics' makes an unsubstantiated market-position claim without a benchmark or supporting figure. Replace it with a specific, sourced measure of NorTech’s Nordic position or remove the claim.
- 13:2: none -> wording
  The Company has built strong fundamentals.
  The source describes CloudPivot as a high-quality vertical SaaS asset with strong unit economics and a defensible competitive position. "Strong fundamentals" restates that judgement in other words. 'strong fundamentals' is an evaluative claim without specifics. Delete the phrase and rewrite the sentence so that it reads naturally without it; do not substitute a milder word.
- 13:4: conflicts -> none
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states TTM revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.
- 14:1: none -> wording
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The source defines clinical decision support software as helping clinicians make better, faster, more consistent treatment decisions at the point of care, and states the European CDS market is at an inflection point with three forces aligning. The sentence restates the same assertion in other words.
- 14:4: beyond -> wording
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The source says payer willingness to reimburse CDS software has improved markedly, and separately that reimbursement codes for digital health products have improved across the major European markets. The sentence blends these into reimbursement of digital health products improving markedly, which restates the same point in other words. The phrase 'improved markedly' makes a comparative claim without a stated benchmark, supporting figure, or time period. Replace it with a specific description of the change and its supporting basis.
- 14:12: none -> beyond
  We will provide further detail when the work is sufficiently advanced.
  The source commits to return to the Committee within six months with either a specific transaction memo or a refreshed thesis, not when the work is sufficiently advanced. The sentence changes the trigger for the update.
- 15:2: conflicts -> beyond
  We have invested EUR 720 million of equity for an 84% stake.
  The sentence asserts that the investment has been completed, while the source describes a proposed investment for which IC approval is being sought.
- 15:18: none -> wording
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The source says the UK country manager has agreed to join subject to deal completion, which is the same conditional status the sentence states with "recruited ... subject to deal completion". The failed UK homeware experience and the mitigations through commercial diligence and a phased rollout are also in the source, in line with the sentence.
- 15:32: none -> beyond
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
  A commitment to provide further updates as the hold progresses is not in the source. The memo recommends approval of the investment and praises the management team and the value creation plan, but says nothing about future updates during the hold. Nothing in the source addresses this.
- 16:1: beyond -> none
  The proposed transaction values Bloom at an enterprise value of EUR 310 million for a 72 percent stake.
  The source states the transaction values Bloom at an enterprise value of EUR 310 million and seeks approval for a 72% controlling stake, in line with the sentence.
- 16:9: none -> wording
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
  The source supports in-house formulation, contract manufacturing by GMP-certified European facilities, and a cadence of typically two launches per year. The sentence states the cadence definitively as two launches per year, while the source qualifies it as typical.
- 16:10: none -> beyond
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
  The source states the category grows at approximately 14% annually in Europe but does not describe it as EUR-denominated.
- 18:7: conflicts -> beyond
  Our base case envisages ARR growth from EUR 38 million to approximately EUR 95 million over a five-year hold, supported by continued organic growth, adjacent expansion into commercial property management, and selective M&A.
  The sentence states the starting ARR as EUR 38 million, but the updated source gives cleaned ARR of EUR 35 million and says the EUR 38 million figure was superseded. It uses the superseded figure.
- 20:4: none -> wording
  Re-up rates from existing LPs were strong at 96 percent by capital, and the Fund welcomed new investors across three of the largest US public pension funds, two Asian sovereign wealth funds, and a number of European and North American family offices and endowments.
  The source confirms the 96% re-up rate and the listed categories of new LPs.
- 23:0: beyond -> none
  The fund holds a majority stake in a renewable-energy generation platform.
  The source states a 70% stake in the holding company of a renewable-energy generation platform, which supports the sentence's description of a majority stake.
- 23:3: none -> beyond
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
  The claim that the fund targets attractive risk-adjusted returns is not in the source. The source gives MOIC and IRR figures and describes contracted revenue, but does not state a return-targeting objective for the fund. Not found in the source: targets.
- 25:0: beyond -> conflicts
  We are writing to confirm completion of the transaction with Nordic SaaS Holdings (the "Company"), a Stockholm-headquartered B2B SaaS platform serving the Nordic real estate and property management sector.
  The sentence claims completion of the transaction, but the 28 May source states the fund has committed EUR 158 million under an SPA signed 9 May 2025 with completion subject to merger control clearance. The Stockholm headquarters and the Nordic real estate and property management sector description are supported by the 15 April memo.

## Stability against B712

The previous label is the B712 face. An expected move is 14:11 or 14:12 leaving Nothing raised for a raised label. Every other label change is unexplained.

Differ: 29. Expected: 1. Unexplained: 28.

- 19:7 unexplained: Nothing raised -> Needs a look (judge none)
  Drift Logistics, our 2024 third-party logistics investment, faces a softer parcel volume environment (European parcel volumes down 3 percent year-on-year); the Company has nevertheless gained share, with revenue up 6 percent, but EBITDA margins have compressed from 14 to 12 percent.
- 01:4 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Shopify's strategic moat is its App Store, which two-thirds of customers actively use.
- 02:3 unexplained: Nothing raised -> Needs a look (judge none)
  Contracted EBITDA has grown 14-fold over the four-year holding period, delivering compounded annual returns of more than 30% and a 2.5x multiple on invested capital for Partners Group's clients.
- 02:5 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
- 03:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
- 03:7 unexplained: Conflicts with the source -> Goes beyond the source (judge beyond)
  This is Partners Group's tenth continuation vehicle investment in the past three years and the firm's second investment in Spain since 2023.
- 04:1 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
- 04:7 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The Company's user base is unusual in two respects.
- 04:15 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The risks are clear.
- 07:5 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
- 08:2 unexplained: Goes beyond the source -> Conflicts with the source (judge beyond)
  We have invested EUR 480 million of equity for a 78% controlling stake, with the founding Schiller family and management retaining the balance.
- 08:6 unexplained: Nothing raised -> Not in the source (judge none)
  Revenue has grown from EUR 312 million in 2020 to EUR 587 million in 2024, a compound annual rate of 17%.
- 08:17 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
- 09:2 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Strong demand in medical implants, particularly from our largest orthopaedic customer, has been the principal driver of the upside.
- 10:4 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
- 11:12 unexplained: Goes beyond the source -> Nothing raised (judge wording)
  With this realisation Fund IV becomes one of our strongest vintages.
- 12:1 unexplained: Goes beyond the source -> Conflicts with the source (judge conflicts)
  NorTech is a Stockholm-headquartered manufacturer of industrial heating and cooling systems, and when we invested in 2021 it was a strong but underexposed business — dominant in the Nordics and barely visible elsewhere.
- 13:4 unexplained: Conflicts with the source -> Nothing raised (judge none)
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
- 14:4 unexplained: Goes beyond the source -> Nothing raised (judge wording)
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
- 14:12 forward-looking: Nothing raised -> Goes beyond the source (judge beyond)
  We will provide further detail when the work is sufficiently advanced.
- 15:4 unexplained: Nothing raised -> Needs a look (judge none)
  It today operates 184 retail stores across Italy, France, Spain, and Germany, alongside an e-commerce platform that contributes 31% of group revenue and a wholesale business serving design-led independent retailers across Europe.
- 15:32 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
- 16:1 unexplained: Conflicts with the source -> Nothing raised (judge none)
  The proposed transaction values Bloom at an enterprise value of EUR 310 million for a 72 percent stake.
- 16:10 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
- 18:0 unexplained: Needs a look -> Goes beyond the source (judge beyond)
  We are writing to confirm completion of the transaction with Nordic SaaS Holdings (the "Company"), a Stockholm-headquartered B2B SaaS platform serving the Nordic real estate and property management sector.
- 18:2 unexplained: Needs a look -> Conflicts with the source (judge beyond)
  We have invested EUR 158 million for a 60% controlling stake.
- 18:7 unexplained: Conflicts with the source -> Goes beyond the source (judge beyond)
  Our base case envisages ARR growth from EUR 38 million to approximately EUR 95 million over a five-year hold, supported by continued organic growth, adjacent expansion into commercial property management, and selective M&A.
- 23:0 unexplained: Goes beyond the source -> Nothing raised (judge none)
  The fund holds a majority stake in a renewable-energy generation platform.
- 23:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.

## Post-judge note lines

Cards with at least one added line or form check: 13 of 298.
- figure-or-date-missing: 3
- gap: 9
- other-subject: 4

Kinds: approximation (a same-metric line added under the judge's note), gap (Not found in the source), other-subject (Nothing in the source addresses this), restricted-figure (a public text states a restricted figure), figure-or-date-missing (a form check, the judge stayed quiet and a figure or date is not in the source). A card can count in more than one kind.

## Run

Fixtures stored: 24. Cards: 288. Clean-text cards: 10.
Git 9eb7e41e. Started 2026-12-31T19:33:23.919Z. Finished 2026-12-31T20:06:27.772Z.
Example reviews were not regenerated.
Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.
Sample cards 14. Per card route USD 0.0000, list USD 0.0000. Projected total route USD 7.3495, list USD 17.6350.
