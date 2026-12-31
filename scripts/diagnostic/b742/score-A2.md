# B742 A2 rescore

Catch: 12 of 13 labelled faulty sentences. Group A: 10 of 11. B712 was 12 of 13 and 11 of 11.
Clean-text false flags: 2. B712 was 0.
Corpus cards labelled confirmed that are now red or amber: 7. B712 had 5. Cap is 6.
Stability against B712: 29 of 288 labels differ. Expected: 1. Unexplained: 28.
Hidden-explanation exception: 60 cards.
Cards whose face says the check did not finish: 0. Refused notes: 0.
Cost: route USD 15.3350, list USD 37.5748. Calls 3896. Unpriced 0.
Duration: 27.6 minutes.
Tokens: input 17972139, cached input 14423890, output 505004.
Pipeline stamp: 50ceb9ee98a44aa4. Previous stamp a6a4ec90f65206f5. It moved, because the model pins changed.
Stop rule: revert. group A is 10 of 11. clean-text false flags are 2. confirmed cards now red or amber are 7, above 6.
Ceiling: route USD 40. List is reported and does not stop the run.
Cache: on. Disk file /Users/benjaminruane/CE DEV (local)/GitHub/brightline-content-engine-backend/scripts/diagnostic/.llm-cache.json.

## Misses

- 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.

## 14:11 and 14:12

- 14:11 Goes beyond the source (raised). B712 was Goes beyond the source.
  We expect to bring a specific potential investment to consider over the coming months.
  The sentence says a specific potential investment will be brought in the coming months. The source says the team plans to return within six months with either a specific transaction memo or a refreshed thesis, so a specific investment is only one of two outcomes.
  Judge bucket: beyond.
- 14:12 Goes beyond the source (raised). B712 was Nothing raised.
  We will provide further detail when the work is sufficiently advanced.
  The source says the team will return within six months with either a specific transaction memo or a refreshed thesis. The source does not tie that return to the work being sufficiently advanced, so the sentence's condition goes beyond the source. The phrase 'We will provide further detail' commits to a future action without hedging language. Replace with 'We expect to provide further detail'.
  Judge bucket: beyond.

## Group A misses

- F13-ebitda 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.

## Clean-text false flags

ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber.

- S5 Goes beyond the source (amber)
  Capital equipment and software revenue increased by 177% from a low base due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units.
  The sentence adds "from a low base," a characterization the source does not state. The source gives the prior-year figure of $0.5 million but does not describe that base as low.
- S8 Conflicts with the source (red)
  Notably, FDA clearance was received and first clinical procedures completed utilizing the company's Velocity Alpha MR High Speed Surgical Drill System.
  The source states FDA clearance and successful completion of the first clinical procedure (singular) utilizing the Velocity Alpha MR High Speed Surgical Drill System, while the sentence says first clinical procedures (plural) were completed.

## Corpus cards labelled confirmed, now red or amber

Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.

- 02:0 Caution (amber)
  Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to Canada Pension Plan Investment Board and Equinix in a transaction valuing the Company at an enterprise value of USD 4 billion.
  The source states Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to CPP Investments and Equinix at an enterprise value of USD 4 billion. 'leading pan-Nordic data center platform' is an unsubstantiated superlative without a stated benchmark. Replace it with a factual description or substantiate the claim with a benchmark.
- 04:7 Goes beyond the source (amber)
  The Company's user base is unusual in two respects.
  The sentence asserts two respects of unusualness, which the source does not state. Nothing in the source addresses this.
- 04:19 Goes beyond the source (amber)
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source bases tolerating the downside on conviction in the engagement signal alone, not on the founder team. The sentence adds the founder team as a basis, which the source does not state in that passage.
- 05:2 Caution (amber)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source states Norwell is headquartered in Cleveland, Ohio, and counts the major commercial aircraft OEMs and the leading US defense primes among its long-standing customers. 'the leading US defense primes' is an unsubstantiated superlative; remove or substantiate it with a named benchmark or supporting figure.
- 07:5 Goes beyond the source (amber)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The source expects winner-takes-most dynamics in specific verticals, not within each vertical category as the sentence says. That broadens the scope beyond what the source states.
- 13:12 Caution (amber)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. 'We project ARR growth' presents a forecast without hedging language. Replace it with 'We expect ARR to grow'.
- 18:2 Conflicts with the source (red)
  We have invested EUR 158 million for a 60% controlling stake.
  The sentence asserts that the investment has been completed, while the source presents it as a recommendation. The amount and stake match, but the source does not say the investment has occurred.

## 13:12 dated figures

Label: Nothing raised. Combined: Caution (amber).
Text: We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
Reason: The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. 'We project ARR growth' presents a forecast without hedging language. Replace it with 'We expect ARR to grow'.
Later figure: EUR 81 million as of 6 November 2025.
Earlier figure: EUR 84 million as of October 2025.
Draft uses the latest dated figure: yes.

## Hidden-explanation exception

- 19:0 Nothing raised
  Meridian European Industrials Fund IV continues to perform strongly.
  The source's description of an exceptional year with strong portfolio performance and solid fund metrics does support the sentence's general claim that the Fund continues to perform strongly.
- 19:3 Nothing raised
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source identifies two companies with notable challenges, Continental Plastics with weaker revenue and flat EBITDA and Drift Logistics with margin compression, which supports the sentence's two notable challenges.
- 19:8 Nothing raised
  Portfolio ESG performance has continued to mature.
  "Matured" here reads as a synonym for the source's "continued to improve" and does not change what is being claimed.
- 19:9 Nothing raised
  All eight active portfolio companies have completed or are in the final stages of SBTi submission.
  The source does describe the eight remaining portfolio companies as active holdings after NorTech's realisation, so calling them active is backed.
- 01:2 Nothing raised
  Monthly recurring revenue has grown from USD 164'000 to USD 438'000 over the same period, representing growth of more than 150% year on year.
  The sentence says "over the same period" and year on year, which matches the source's year-ago comparison, so the period frame is supported.
- 01:6 Nothing raised
  Customer acquisition has been almost entirely organic, with paid marketing remaining underdeveloped — paid channels account for 10-15% of sign-ups.
  The source says growth has been largely organic and marketing is rudimentary, which supports the broader characterization in the sentence.
- 02:2 Nothing raised
  Under its ownership, atNorth has expanded to eight operational data centers across the Nordics, alongside several sites under development.
  The source does tie the eight operational data centers to the transformation during Partners Group's ownership, so the sentence is supported.
- 02:6 Nothing raised
  Partners Group will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward.
  The source does state the reinvestment is alongside CPP Investments and Equinix through Afara's quote, so that detail is supported.
- 03:5 Nothing raised
  Partners Group's investment will support continued growth through increased waste volumes, the acquisition of additional biomethane plants, and operational improvements.
  The source frames the initiatives as value creation and describes a significant growth opportunity for the company, so "continued growth" is fairly supported.
- 04:8 Nothing raised
  First, 82% of active users are women — an unusually high concentration.
  The source does call the user demographic unusual, so describing the 82% concentration as unusually high restates a judgement the source already makes.
- 04:9 Nothing raised
  Second, the user base skews older than typical social products, with heaviest concentration in the 25-44 age range.
  Saying the user base is heavily weighted to 25-44 is the same claim as heaviest concentration in that range, so there is no added assertion.
- 04:11 Nothing raised
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
  The source describes diligence on both founders as positive, spending significant time with both and finding them thoughtful and passionate, so extending a positive diligence view to both is backed.
- 05:2 Nothing raised
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source does state Norwell is headquartered in Cleveland, Ohio, in both the second paragraph and the About Norwell section.
- 06:0 Nothing raised
  Cirrus Data Services has continued to perform strongly during 2025.
  The source gives FY2025 revenue and margin figures that show continued strong performance through 2025, so the 2025 timeframe is supported.
- 06:7 Nothing raised
  The holding period has lengthened from our original underwriting; we now expect a total hold of seven to eight years rather than the originally envisaged five to six years.
  Omitting that the hold period is measured from initial investment does not change the claim, since a total hold period is naturally measured from initial investment.
- 06:8 Nothing raised
  Across the portfolio, ESG performance continues to improve.
  The source's reported gains across several ESG indicators fairly support a general statement that ESG performance continues to improve.
- 07:6 Nothing raised
  We've made fifteen investments in this category over the past two years and are continuing to invest actively.
  The source's statement that Quanta Ventures is actively investing behind this thesis supports the sentence's claim of continuing to invest actively.
- 08:3 Nothing raised
  The Company's competitive position is exceptional.
  The source's "enviable competitive position" is a judgement of the Company's overall position, and "exceptional" restates that same judgement rather than adding a new claim.
- 08:7 Nothing raised
  EBITDA margins have expanded from 15.4% to 17.5% over the same period.
  Expanded and improved are synonyms for the same movement in margins, so this is wording that does not change the claim.
- 08:11 Nothing raised
  - M&A — the European precision machining sector is fragmented, with five actionable targets identified across the EUR 30-80 million enterprise value range.
  The accretive qualifier is a descriptor of the targets that the sentence need not include; omitting it does not change the claim being made.
- 08:13 Nothing raised
  The base case generates 2.4x MOIC and 19% gross IRR.
  Dropping the word gross from MOIC does not change the figure or claim, since the source's 2.4x is the same number the sentence states.
- 08:15 Nothing raised
  Principal risks include semiconductor cyclicality, customer concentration in medical implants, foreign exchange exposure, and the upcoming founder transition — each is understood and reflected in our planning, with specific mitigations in place.
  The source does describe mitigations or planning for each of the four named risks, so the sentence's summary claim is supported.
- 09:9 Nothing raised
  Second, a quality issue at our second-largest medical customer was identified in October and is being addressed through a corrective action programme.
  The difference between "identified" and "raised" is a restatement that does not change what is being claimed, so the bucket is wording rather than beyond.
- 09:11 Nothing raised
  Klaus Wenger joined as Chief Procurement Officer in September and has already secured EUR 2.1 million of annualised savings, against a year-one target of EUR 5 million.
  The source does state the EUR 2.1 million savings and the EUR 5 million year-one target in connection with Wenger, so the sentence is fully supported.
- 10:5 Nothing raised
  The transaction represents the eighth investment from Meridian's European Industrials strategy.
  "Flagship" is a descriptor of the same strategy, not a different or narrower strategy, so dropping it does not broaden the claim.
- 11:7 Nothing raised
  Four bolt-on acquisitions, anchored by HeatTech GmbH for SEK 1.1 billion, added meaningful scale.
  "Meaningful scale" is a fair summary of adding German market presence, a complementary product line, and a combined enterprise value of SEK 1.8 billion across four deals, so the sentence is supported.
- 11:8 Nothing raised
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  The phrase "completed the operational picture" is a summary restatement of the operational improvement pillar described in the source, not an added evaluative claim.
- 11:12 Nothing raised
  With this realisation Fund IV becomes one of our strongest vintages.
  The "on a returns basis" qualifier does not change what is being claimed, as a strongest vintage is understood by its returns.
- 12:7 Nothing raised
  Mikael Bergström, who navigated three generations of founding-family shareholder dynamics with patience and integrity.
  The source describes Bergström as the bridge to the founding families, so tying the three generations of shareholder dynamics to the founding families is supported.
- 13:2 Nothing raised
  The Company has built strong fundamentals.
  "Strong fundamentals" is a fair synonym for the source's description of strong unit economics and a defensible competitive position, so the claim is the same in other words.
- 13:3 Nothing raised
  It serves over 1'200 freight forwarder and customs broker customers across 28 European countries and generates annual recurring revenue (ARR) of EUR 84 million as of October 2025, up from EUR 52 million two years prior.
  The pronoun antecedent is a house-style concern, not a source disagreement, and every assertion in the sentence is backed by the source.
- 13:11 Nothing raised
  Third, the addressable European market of 14'000 forwarders gives meaningful headroom from the Company's current 8.6% penetration.
  The source itself frames this as a "large addressable market" relative to current penetration, which fairly supports the sentence's "meaningful headroom" phrasing.
- 13:12 Nothing raised
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The check misses that the source gives two different current ARR figures (EUR 84 million in the financial profile and EUR 81 million in the growth outlook), which is an internal inconsistency the sentence inherits.
- 14:1 Nothing raised
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The sentence's description of the category matches the source's definition of CDS, and shifting the inflection point from the European market to the category it describes does not change the claim.
- 14:3 Nothing raised
  Incumbents with serious clinical software have built up meaningful regulatory clearances, creating real barriers to entry.
  The source explicitly states that incumbents have built up significant clearances under EU MDR, so the sentence is fully supported.
- 14:6 Nothing raised
  The opportunity is for products that genuinely improve clinical workflows.
  The sentence tracks the source's description of the opportunity closely enough that the rewording does not change the claim.
- 15:4 Nothing raised
  It today operates 184 retail stores across Italy, France, Spain, and Germany, alongside an e-commerce platform that contributes 31% of group revenue and a wholesale business serving design-led independent retailers across Europe.
  The memo is dated 4 February 2026 and describes the current state of the business, so "today" in the sentence is in line with the source.
- 15:6 Nothing raised
  Category leadership in the EUR 38 billion European premium homeware market — a structurally attractive category growing at 4-5% annually.
  The source directly links category leadership to the premium European homeware market by describing Casa Verde as a category leader in that same sector and market, so the sentence's framing is supported.
- 15:9 Nothing raised
  Continued own-brand penetration uplift — own-brand share has grown from 38% in 2020 to 54% in 2025, with continued runway to 70% contributing material gross margin expansion.
  Describing the gross margin expansion as "material" is a fair characterisation of approximately 250 basis points and does not change the claim.
- 15:14 Nothing raised
  EBITDA is expected to grow from EUR 149 million to approximately EUR 295 million with margins expanding to 28.4%.
  The sentence's figures match the source directly, and omitting the period does not change the claim.
- 15:15 Nothing raised
  The base case generates 2.7x MOIC and 22% gross IRR.
  Omitting the six-year hold frame does not change what the sentence claims about the base case figures, so this is not a gap.
- 15:17 Nothing raised
  The UK and Nordic launches are the largest single contributor to growth.
  The sentence's reference to growth fairly restates the base case contribution the source describes, and the difference does not change the claim.
- 15:18 Nothing raised
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The sentence's qualifier "subject to deal completion" preserves the conditional status the source states, so "recruited" does not overstate the claim and the difference is wording.
- 15:19 Nothing raised
  The Company's discretionary positioning means demand sensitivity to macroeconomic conditions.
  The source's identification of consumer discretionary exposure as a key risk, alongside country-level consumer weakness, carries the sentence's point that discretionary positioning brings demand sensitivity to macro conditions.
- 15:21 Nothing raised
  We have stress-tested the model for sustained German weakness and the returns remain attractive.
  Dropping the "through 2027" timeframe does not change what is being claimed; the sentence simply states the stress test and attractive returns, which the source supports.
- 15:25 Nothing raised
  The model has been stress-tested for modest lease renegotiation.
  A 20% upward renegotiation on 10% of leases is fairly described as a modest renegotiation scenario, so the sentence's wording is a fair approximation rather than a stretch.
- 15:29 Nothing raised
  The agreed enterprise value reflects a discount of approximately 10-15% to fair competitive value, in line with the family's stated preference for a partner over the highest price.
  "Fair competitive value" is a plain restatement of the source's "fully competitive auction" benchmark and does not add a claim the source lacks.
- 15:31 Nothing raised
  In summary, the Company offers exceptional category positioning, defensible unit economics, and a clear international growth runway.
  The source itself calls the unit economics "exceptional" and describes the opportunity as one of the most attractive reviewed in five years, so "exceptional" restates a judgement the source makes.
- 16:11 Nothing raised
  Base case revenue growth from EUR 64 million to approximately EUR 195 million by 2030 generates 2.9x MOIC and 24 percent IRR.
  The sentence is not required to restate the five-year hold; the endpoints and return metrics it does state match the source.
- 16:12 Nothing raised
  The principal risks are customer acquisition cost inflation in direct-to-consumer (Bloom's payback has lengthened from 3.8 months in 2022 to 5.2 months today), founder-dependency on Sarah Whitmore who is closely associated with the brand, and the regulatory environment for women's health nutrition claims, which is becoming more demanding across European markets.
  The source explicitly states the regulatory environment for nutrition claims is becoming more demanding, so that wording is supported.
- 17:6 Nothing raised
  Importantly, embedded rental reversion across the Portfolio is estimated at approximately 18 percent, concentrated in the London and Amsterdam assets where market rents have grown most rapidly over the past three years.
  "Concentrated in" fairly restates the source's claim that the strongest reversion potential lies in the London and Amsterdam assets, so the sentence does not go beyond the source.
- 17:9 Nothing raised
  Our value creation plan rests on capturing the embedded reversion as approximately 40 percent of leases roll during the hold period, executing a EUR 38 million value-add capex programme to modernise three older assets, and benefiting from continued rental growth and modest yield compression.
  The source names the three modernisation targets (Park Royal, San Fernando, Schiphol) as the principal investments within the EUR 38 million capex, so describing the programme as modernising three older assets is in line with the source.
- 18:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  Dropping customer support from a list that also included usability and feature completeness does not change the claim that the product rates higher, and naming the CEO and CTO as part of the founder team matches the source, which calls Lindqvist a co-founder CEO and names Virtanen as long-tenured CTO within the founder team discussion.
- 18:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source's description of high switching costs, market leadership, and strong ARR growth reasonably supports a defensible position in a growing category, and the praise of the founder and technical leadership supports a credible team.
- 20:4 Nothing raised
  Re-up rates from existing LPs were strong at 96 percent by capital, and the Fund welcomed new investors across three of the largest US public pension funds, two Asian sovereign wealth funds, and a number of European and North American family offices and endowments.
  The added word "strong" is a light characterisation of a 96% re-up rate that the source's own framing supports, so it reads as the same claim in other words rather than a new assertion.
- 22:1 Nothing raised
  The business has combined strong revenue growth with meaningful margin expansion over the past two years.
  The sentence's "past two years" fairly covers the FY2022–FY2024 window the source uses for margin expansion, and revenue growth over that window is also sustained double-digit per the source.
- 23:1 Nothing raised
  The platform benefits from long-term contracted cash flows and meaningful geographic diversification.
  The diligence update explicitly uses the word "meaningful" to describe the diversification, and the IC memo explicitly describes the power purchase agreements as long-term, so both qualifiers are backed.
- 24:6 Nothing raised
  We remain constructive on the remaining portfolio.
  The factsheet's statement that remaining value is in companies now compounding earnings fairly supports a constructive view of the remaining portfolio.
- 25:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  Dropping customer support from the three rated dimensions does not change the claim that the research rated NSH significantly higher on the named dimensions, and naming Lindqvist as CEO and Virtanen as CTO within the founder team matches the source without asserting both are founders.
- 25:9 Nothing raised
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  The source's description of an underpenetrated market with clear runway fairly supports "growing category," and calling the team "operational" is a reasonable summary of the founder and technical leadership the source praises.

## Unfinished and refused notes

A refused note is a structural defect. Endorsing language is not one. Did not finish is a real timeout or error.

None.

## Buckets moved

The B715 rule is: a sentence the source does not address is beyond, not none. Each line is one sentence whose judge bucket differs from the B712 pass.

- 01:4: none -> beyond
  Shopify's strategic moat is its App Store, which two-thirds of customers actively use.
  The source says the App Store is a big competitive differentiator and that roughly two-thirds of customers use at least one app, but it does not call the App Store Shopify's strategic moat, and "actively use" adds a level of engagement the source does not state.
- 02:5: none -> beyond
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
  The source says AI is accelerating growth in location-agnostic workloads and that atNorth's foundations will help it capitalize on the opportunity, but it does not state that atNorth is "exceptionally well positioned." That added judgement goes beyond the source. 'Exceptionally well positioned' is an unsubstantiated superlative. Replace it with a factual description of atNorth’s capabilities or provide a supporting basis in the immediate context.
- 03:3: none -> beyond
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
  The source says biomethane plays an important role in the energy transition but does not call it "increasingly important" or tie it specifically to the European energy transition. The sentence adds that scope and trajectory.
- 03:7: conflicts -> beyond
  This is Partners Group's tenth continuation vehicle investment in the past three years and the firm's second investment in Spain since 2023.
  The sentence calls this Partners Group's second investment in Spain since 2023, but the source says it is the second continuation vehicle investment in Spain since 2023 by the Infrastructure Partnership Investments business, not the firm's second investment in Spain overall.
- 04:1: none -> beyond
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
  The memo seeks partnership approval for the Series A investment, so the capital is proposed rather than committed. The sentence states the commitment as made.
- 04:7: none -> beyond
  The Company's user base is unusual in two respects.
  The sentence asserts two respects of unusualness, which the source does not state. Nothing in the source addresses this.
- 04:15: none -> beyond
  The risks are clear.
  The source lists unresolved questions around monetisation, scale, and defensibility, and does not state that the risks are clear. Calling them clear adds a judgement the source does not make.
- 04:20: conflicts -> beyond
  In summary, the Company combines exceptional engagement, a defensible consumer position, and a founder team in which we have high conviction.
  A defensible consumer position goes past the source, which says defensibility is uncertain and names the visual discovery mechanic as not patented, with only two potential sources of moat whose durability is uncertain. Nothing in the source addresses this. 'Exceptional engagement' is an evaluative claim, and the surrounding clause still conveys the engagement point without it. Delete the evaluation and retain the substantive description.
- 07:5: none -> beyond
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
  The source expects winner-takes-most dynamics in specific verticals, not within each vertical category as the sentence says. That broadens the scope beyond what the source states.
- 08:17: none -> beyond
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
  An expression of confidence in the team and the opportunity and a promise of further updates as the hold progresses is not in the source. The memorandum is a pre-approval recommendation and does not speak to ongoing hold-period updates.
- 09:2: none -> beyond
  Strong demand in medical implants, particularly from our largest orthopaedic customer, has been the principal driver of the upside.
  Calling medical implant demand the principal driver is not stated in the source.
- 09:9: none -> wording
  Second, a quality issue at our second-largest medical customer was identified in October and is being addressed through a corrective action programme.
  The source says the second-largest medical customer raised a quality concern in October and that the customer is satisfied with the corrective action plan, in line with the sentence.
- 09:10: none -> wording
  The financial impact is small (approximately EUR 3 million in returns and rework) but the customer has placed HPC on enhanced quality monitoring for 12 months.
  The source supports the approximately EUR 3 million impact and the 12-month enhanced monitoring, but the sentence omits the source’s inclusion of credit in that impact figure.
- 10:4: none -> beyond
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
  The source says Meridian will support the Company's expansion strategy, with focus on the Asian electronics market and selective acquisitions in adjacent specialty chemical categories, but it does not say Meridian intends to accelerate that strategy. The acceleration claim is not in the source.
- 10:5: none -> wording
  The transaction represents the eighth investment from Meridian's European Industrials strategy.
  The source confirms this is the eighth investment, but specifies that it is from Meridian's flagship European Industrials strategy. The sentence omits “flagship,” so it makes a broader claim about the strategy.
- 11:8: none -> wording
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  The source describes the footprint consolidation and new Polish facility as the operational improvement pillar of the value creation plan, which supports the sentence's summary phrasing. Saying these "completed the operational picture" restates that pillar in other words rather than adding a new claim.
- 11:12: beyond -> wording
  With this realisation Fund IV becomes one of our strongest vintages.
  The source supports that Fund IV becomes one of its strongest vintages, but specifies that this is on a returns basis; the sentence omits that qualification.
- 12:1: beyond -> conflicts
  NorTech is a Stockholm-headquartered manufacturer of industrial heating and cooling systems, and when we invested in 2021 it was a strong but underexposed business — dominant in the Nordics and barely visible elsewhere.
  The source says NorTech was strong in Sweden and under-exposed everywhere else, not dominant across the Nordics. The sentence upgrades Sweden strength to Nordic dominance, which cannot be true at the same time as the source's description. 'dominant in the Nordics' is an unsubstantiated superlative; add a named benchmark or supporting figure in the immediate context, or remove the claim.
- 13:2: none -> wording
  The Company has built strong fundamentals.
  The source describes CloudPivot as a high-quality vertical SaaS asset with strong unit economics and a defensible competitive position, which restates the sentence's claim of strong fundamentals in other words.
- 13:4: conflicts -> none
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states trailing twelve months revenue of EUR 76 million with EBITDA margin of 11.1%, in line with the sentence.
- 14:1: none -> wording
  The category — software that helps clinicians make better, faster, more consistent treatment decisions at the point of care — is at a structural inflection point driven by three forces.
  The source defines CDS software as helping clinicians make better, faster, more consistent treatment decisions at the point of care, and says the European market is at an inflection point with three forces aligning. The sentence restates the same claim, attaching the inflection point to the category as described in Europe.
- 14:4: beyond -> wording
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The source says payer willingness to reimburse CDS software has improved markedly, and separately notes reimbursement codes for digital health products have improved across major European markets. The sentence blends these into one claim about digital health products, which is a rewording of the same assertion.
- 14:12: none -> beyond
  We will provide further detail when the work is sufficiently advanced.
  The source says the team will return within six months with either a specific transaction memo or a refreshed thesis. The source does not tie that return to the work being sufficiently advanced, so the sentence's condition goes beyond the source. The phrase 'We will provide further detail' commits to a future action without hedging language. Replace with 'We expect to provide further detail'.
- 15:2: conflicts -> beyond
  We have invested EUR 720 million of equity for an 84% stake.
  The sentence asserts that the investment has been completed, while the source describes a proposed investment for which IC approval is being sought.
- 15:18: none -> wording
  We have direct experience of homeware concepts that have failed in the UK market and have mitigated through detailed commercial diligence, a phased rollout, and a recruited UK country manager subject to deal completion.
  The source says the UK country manager currently at Heal's has agreed to join subject to deal completion, which is in line with the sentence's "recruited ... subject to deal completion". The mitigations of commercial diligence, phased rollout, and the identified country manager match the source.
- 15:32: none -> beyond
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
  A commitment to provide further updates as the hold progresses is not in the source. The memo seeks IC approval for the acquisition and does not frame itself as an ongoing update cadence to readers.
- 16:1: beyond -> none
  The proposed transaction values Bloom at an enterprise value of EUR 310 million for a 72 percent stake.
  The source states the transaction values Bloom at an enterprise value of EUR 310 million and seeks approval for a 72% controlling stake, in line with the sentence.
- 16:9: none -> wording
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
  The source says "typically two new product launches per year" while the sentence states two launches per year without the qualifier. The source also supports in-house formulation and GMP-certified European contract manufacturing, in line with the sentence.
- 16:10: none -> beyond
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
  The source states the category grows at approximately 14% annually in Europe but does not describe it as EUR-denominated.
- 18:7: conflicts -> beyond
  Our base case envisages ARR growth from EUR 38 million to approximately EUR 95 million over a five-year hold, supported by continued organic growth, adjacent expansion into commercial property management, and selective M&A.
  The sentence uses EUR 38 million as the starting ARR, but the updated memo states the cleaned ARR is EUR 35 million and the EUR 38 million figure was superseded. It presents the old figure as the current base case starting point.
- 20:4: none -> wording
  Re-up rates from existing LPs were strong at 96 percent by capital, and the Fund welcomed new investors across three of the largest US public pension funds, two Asian sovereign wealth funds, and a number of European and North American family offices and endowments.
  The source confirms the 96% re-up rate and the listed categories of new LPs.
- 23:0: beyond -> none
  The fund holds a majority stake in a renewable-energy generation platform.
  The source describes a 70% stake in the holding company of the renewable-energy generation platform, in line with the sentence.
- 23:3: none -> beyond
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
  The claim that the fund targets attractive risk-adjusted returns is not in the source. The source states contracted revenue and base-case return figures, but does not frame the fund's objective in those terms. Not found in the source: targets.
- 25:0: beyond -> conflicts
  We are writing to confirm completion of the transaction with Nordic SaaS Holdings (the "Company"), a Stockholm-headquartered B2B SaaS platform serving the Nordic real estate and property management sector.
  The source states the fund has committed EUR 158 million under a share purchase agreement signed on 9 May 2025, with completion subject to merger control clearance. The sentence claims completion of the transaction, which cannot be true at the same time.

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
- 04:20 unexplained: Conflicts with the source -> Goes beyond the source (judge beyond)
  In summary, the Company combines exceptional engagement, a defensible consumer position, and a founder team in which we have high conviction.
- 07:5 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We expect significant disruption to the incumbent vertical SaaS industry, deep changes to commercial models, and strong winner-takes-most dynamics emerging within each vertical category.
- 08:2 unexplained: Goes beyond the source -> Needs a look (judge beyond)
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
- 15:32 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We have high conviction in the management team and the value creation plan, and we look forward to providing further updates as the hold progresses.
- 16:1 unexplained: Conflicts with the source -> Nothing raised (judge none)
  The proposed transaction values Bloom at an enterprise value of EUR 310 million for a 72 percent stake.
- 16:9 unexplained: Nothing raised -> Needs a look (judge wording)
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
- 16:10 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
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
Git 9eb7e41e. Started 2026-12-31T20:06:27.867Z. Finished 2026-12-31T20:34:04.815Z.
Example reviews were not regenerated.
Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.
Sample cards 14. Per card route USD 0.0000, list USD 0.0000. Projected total route USD 7.1147, list USD 17.3160.
