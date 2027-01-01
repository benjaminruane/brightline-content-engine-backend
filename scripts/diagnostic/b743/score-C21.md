# B743 C21 rescore

Catch: 11 of 13 labelled faulty sentences. Group A: 10 of 11. B712 was 12 of 13 and 11 of 11.
Clean-text false flags: 2. B712 was 0.
Corpus cards labelled confirmed that are now red or amber: 26. B712 had 5. Cap is 6.
Stability against B712: 56 of 288 labels differ. Expected: 0. Unexplained: 56.
Hidden-explanation exception: 37 cards.
Cards whose face says the check did not finish: 0. Refused notes: 0.
Cost: route USD 20.6490, list USD 50.1599. Calls 4440. Unpriced 0.
Duration: 33.5 minutes.
Tokens: input 19960540, cached input 14753029, output 866387.
Pipeline stamp: ff3093a2f4e8e250. Previous stamp 50ceb9ee98a44aa4. It moved, because the model pins changed.
Stop rule: revert. catch is 11 of 13. group A is 10 of 11. clean-text false flags are 2. confirmed cards now red or amber are 26, above 6.
Ceiling: route USD 45. List is reported and does not stop the run.
Cache: on. Disk file /Users/benjaminruane/CE DEV (local)/GitHub/brightline-content-engine-backend/scripts/diagnostic/.llm-cache.json.

## Misses

- 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states TTM revenue of EUR 76 million with EBITDA of EUR 8.4 million representing an 11.1% EBITDA margin, in line with the sentence. 'EBITDA' is unexplained on first use, and 'trailing twelve months revenue' can be stated more plainly. Define EBITDA and describe the revenue as covering the past 12 months.
- 14:12 Nothing raised
  We will provide further detail when the work is sufficiently advanced.
  The source says the team will return to the Committee within six months with either a specific transaction memo or a refreshed thesis, in line with the sentence.

## 14:11 and 14:12

- 14:11 Goes beyond the source (raised). B712 was Goes beyond the source.
  We expect to bring a specific potential investment to consider over the coming months.
  The source says the team will return within six months with either a specific transaction memo or a refreshed thesis, while the sentence states a specific potential investment as the expected outcome and drops the alternative of a refreshed thesis. 'bring a specific potential investment to consider' leaves it unclear whether the firm will consider the investment itself or present it for consideration. Use 'present a specific investment opportunity for consideration' to clarify the action.
  Judge bucket: beyond.
- 14:12 Nothing raised (quiet). B712 was Nothing raised.
  We will provide further detail when the work is sufficiently advanced.
  The source says the team will return to the Committee within six months with either a specific transaction memo or a refreshed thesis, in line with the sentence.
  Judge bucket: none.

## Group A misses

- F13-ebitda 13:4 Nothing raised
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states TTM revenue of EUR 76 million with EBITDA of EUR 8.4 million representing an 11.1% EBITDA margin, in line with the sentence. 'EBITDA' is unexplained on first use, and 'trailing twelve months revenue' can be stated more plainly. Define EBITDA and describe the revenue as covering the past 12 months.

## Clean-text false flags

ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber. Sentence 8 is expected: red or amber is a catch, green is a miss.

- S4 Goes beyond the source (amber)
  Topline growth was driven by the neurosurgery navigation, therapy and access division, which achieved an 80% increase in revenue to USD 5.9 million, benefitting from contributions from the IRRAflow product line and the 3.0 operating room navigation software.
  The source states the neurosurgery navigation, therapy and access division grew 80% to $5.9 million, driven by IRRAflow sales and the 3.0 operating room navigation software, in line with part of the sentence. The source does not identify this division as the driver of overall topline growth. '80% increase in revenue' does not identify the comparison period. State the period explicitly. 'Topline growth' is financial shorthand. Replace it with 'Overall revenue growth'.
- S10 Conflicts with the source (red)
  The company provided updated revenue guidance of USD 52-56 million for 2026.
  The source states the company estimates 2026 revenue between $52.0 million and $56.0 million, but does not describe this guidance as updated from a prior range.

## ClearPoint S8

S8 was flagged. That is a catch.

## Corpus cards labelled confirmed, now red or amber

Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.

- 01:3 Needs a look (amber); new vs current (B712)
  The Company is profitable and has raised just USD 1 million to date.
  The source says the business is profitable and has raised just $1mm to date, in line with the sentence.
- 02:0 Caution (amber); new vs current (B712)
  Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to Canada Pension Plan Investment Board and Equinix in a transaction valuing the Company at an enterprise value of USD 4 billion.
  The source says Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to CPP Investments and Equinix at an enterprise value of USD 4 billion. 'valuing the Company at an enterprise value of' repeats the valuation concept. State the enterprise value directly. "leading" is an unsubstantiated superlative; remove or substantiate.
- 03:1 Caution (amber); new vs current (B712)
  The investment will be made via a continuation fund managed by current owner Suma Capital, with Partners Group acting as cornerstone investor and taking two seats on the Company's board.
  The source states Partners Group will invest as a cornerstone investor in a continuation fund managed by current owner Suma Capital and will take two seats on the Company's board, in line with the sentence. 'Continuation fund' and 'cornerstone investor' are private equity terms that a general audience may not know. Explain that the fund allows Suma Capital to continue holding its investment in Gestcompost and describe Partners Group as a major investor in the fund. 'will be made' presents the planned investment and related governance arrangements as certain. Recast the sentence to describe them as expected. 'taking two seats on the Company's board' discloses a specific governance term. Confirm that the seat count is cleared for public disclosure; if only the general arrangement is cleared, refer to board representation without specifying the number of seats. The statement describes a planned transaction without accompanying forward-looking disclosure. Confirm that appropriate disclosure is included elsewhere in the release or add it.
- 03:4 Caution (amber); new vs current (B712)
  Since Suma Capital's investment in 2020, Gestcompost has tripled its EBITDA, expanded its workforce, and grown its treatment capacity through new facilities.
  The source states that since Suma Capital's 2020 investment, Gestcompost tripled its EBITDA, expanded its workforce, and increased its treatment capacity through new facilities. 'EBITDA' is an unexplained financial abbreviation. Spell it out on first use as 'earnings before interest, taxes, depreciation and amortisation'. The phrase 'tripled its EBITDA' discloses a specific growth multiple for a named portfolio company. Confirm that the figure is cleared for public release or omit it.
- 04:7 Goes beyond the source (amber); also flagged today
  The Company's user base is unusual in two respects.
  The source calls the user demographic unusual in terms of gender skew (approximately 82% women) and age (25 to 44), which could be read as two respects, but the source does not itself enumerate the user base as unusual "in two respects." The framing as exactly two respects is not stated in the source. Nothing in the source addresses this. 'unusual in two respects' implies a comparison without identifying a benchmark or supporting facts. Recast the sentence to introduce the two characteristics without claiming they are uncommon.
- 04:11 Needs a look (amber); new vs current (B712)
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
  The source names Ben Silbermann and Evan Sharp as co-founders and first-time founders, and describes diligence findings as positive, in line with the sentence. 'deeply positive' is an intensified verdict that tells investors nothing about what the diligence found. Flag it for a concrete finding rather than toning down the praise.
- 04:19 Goes beyond the source (amber); also flagged today
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source says the downside case of total loss was stress-tested and considered tolerable given conviction in the engagement signal alone. The sentence adds the founder team as a second basis for accepting the risk, which the source does not tie to the stress-test conclusion. 'Stress-tested for total loss' and 'engagement signal' compress two concrete points into jargon. Say that the firm assessed a scenario in which it loses its entire investment and that the user engagement metrics inform its judgment.
- 05:2 Caution (amber); new vs current (B712)
  Norwell, headquartered in Cleveland, Ohio, supplies the major commercial aircraft original equipment manufacturers and the leading US defense primes.
  The source says Norwell is headquartered in Cleveland, Ohio and counts the major commercial aircraft OEMs and leading US defense primes among its customers. The labels 'major' and 'leading' imply market standing without a stated benchmark or source.
- 05:4 Caution (amber); new vs current (B712)
  Revenue has grown at a compound annual rate of approximately 11 percent over the past five years, supported by the post-pandemic recovery in commercial aerospace and sustained strength in defense end markets.
  The source states Norwell has grown revenue at a compound annual rate of approximately 11 percent over the past five years, benefiting from the post-pandemic recovery in commercial aerospace build rates and sustained strength in defense end markets. 'Defense end markets' is industry shorthand. Replace it with 'the defense sector' for a general audience. The phrase 'approximately 11 percent over the past five years' gives a specific revenue growth metric in a public release. Confirm that the figure is cleared for public disclosure; if not, replace it with 'revenue has grown over the past five years'.
- 06:2 Needs a look (amber); new vs current (B712)
  Adjusted EBITDA grew from GBP 41 million to GBP 78 million over the same period, with margins expanding from 21.9 percent to 25.0 percent.
  The source states Adjusted EBITDA grew from GBP 41 million to GBP 78 million with margins expanding from 21.9 percent to 25.0 percent, in line with the sentence. 'Adjusted EBITDA' is a specialist metric used without explanation on first mention. Spell out the acronym and clarify that the measure includes adjustments.
- 10:1 Needs a look (amber); new vs current (B712)
  Headquartered in Frankfurt, the Company operates three production facilities across Germany and Belgium and employs approximately 850 people.
  The source states Lumen is headquartered in Frankfurt, operates three production facilities across Germany and Belgium, and employs approximately 850 people.
- 10:2 Needs a look (amber); new vs current (B712)
  It supplies more than 600 customers worldwide, with particular strength in ultra-high-purity solvents used in semiconductor wafer fabrication and pharmaceutical active ingredient manufacturing.
  The sentence says "pharmaceutical active ingredient manufacturing" while the source says "active pharmaceutical ingredient manufacturing". The word order differs but the claim is the same. 'Semiconductor wafer fabrication and pharmaceutical active ingredient manufacturing' uses specialist production terms without explanation. Describe the uses in plain language: making semiconductor wafers and producing the active ingredients in medicines.
- 12:8 Caution (amber); also flagged today
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source credits the wider NorTech team in Stockholm and across the new international footprint with having built something exceptional. The sentence's "genuinely exceptional" restates that same judgement in other words. 'The new international footprint' uses corporate shorthand for the markets where the team now operates. Use 'NorTech’s new international markets' to make the reference concrete. 'genuinely exceptional' is an unsupported superlative. Describe the team's role in the international expansion instead.
- 13:2 Goes beyond the source (amber); new vs current (B712)
  The Company has built strong fundamentals.
  "Strong fundamentals" is a general judgement the source does not state in those terms. The source describes strong unit economics, low churn, and a defensible position, but does not make the broad claim that the Company has built strong fundamentals overall. Nothing in the source addresses this.
- 14:4 Goes beyond the source (amber); also flagged today
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
  The sentence says payer willingness to reimburse digital health products has improved markedly across major European markets. Broadening payer willingness to digital health products as a whole goes beyond what the source states. The comparative claim 'has improved markedly' lacks a stated baseline or supporting evidence for the scale of the change across major European markets. Specify the markets and comparison period, and cite the evidence supporting the change.
- 15:5 Needs a look (amber); new vs current (B712)
  Revenue in 2025 was EUR 612 million with EBITDA margins of 24.3%.
  The source states total group revenue in the financial year ended 31 December 2025 was EUR 612 million with EBITDA of EUR 149 million representing a margin of 24.3%, in line with the sentence. 'EBITDA margins' uses an acronym the draft has not defined. Explain that the 24.3% figure is earnings before interest, taxes, depreciation and amortisation as a share of revenue.
- 16:3 Needs a look (amber); new vs current (B712)
  Trailing twelve months revenue is EUR 64 million, up from EUR 19 million in 2022 — a 47 percent compound annual growth rate.
  The source states trailing twelve months revenue is EUR 64 million, up from EUR 19 million in 2022, representing a 47% compound annual growth rate, in line with the sentence. 'compound annual growth rate' is a technical term that can be expressed in plain language. Describe the figure as annualized revenue growth. The '47 percent compound annual growth rate' has no stated end date. Specify when the trailing twelve months ended and verify the rate over the resulting interval.
- 16:6 Needs a look (amber); new vs current (B712)
  Channel mix is approximately 64 percent direct-to-consumer, 19 percent Amazon, 14 percent premium wholesale, and 3 percent clinic channel.
  The source states channel mix is approximately 64% direct-to-consumer, 19% Amazon, 14% premium wholesale, and 3% from clinic-channel relationships, in line with the sentence. 'Channel mix' is shorthand for the breakdown of sales by channel. Use 'Sales by channel' to make clear what the percentages represent.
- 16:8 Needs a look (amber); new vs current (B712)
  Bloom is supported by a clinical advisory board of seven specialists across endocrinology, nutrition, and women's health.
  The source says Bloom has a clinical advisory board of seven specialists across endocrinology, nutrition, and women's health, in line with the sentence.
- 17:1 Needs a look (amber); new vs current (B712)
  The transaction values the Portfolio at EUR 612 million, representing a going-in net initial yield of 5.4 percent and approximately EUR 1,820 per lettable square metre.
  The source states the EUR 612 million valuation, the 5.4% going-in net initial yield, and the EUR 1,820 price per square metre, in line with the sentence. 'Going-in net initial yield' uses overlapping terms for the timing of the yield and leaves the metric unexplained. State the yield in plain language as the annual net rental yield at acquisition.
- 17:10 Needs a look (amber); new vs current (B712)
  Levered at 55 percent loan-to-value, the base case generates an equity gross IRR of 16.8 percent and an MOIC of 2.1x over a five-year hold.
  The source states the base case underwrites a five-year hold and that, levered at 55% LTV, the equity gross IRR is 16.8% and the MOIC is 2.1x, in line with the sentence. (i) 'Levered at 55 percent loan-to-value' grammatically modifies 'the base case', but the financing assumption applies to the investment. State the leverage as an explicit assumption in the base case. Replace 'Levered at 55 percent loan-to-value' with 'Assuming debt equal to 55 percent of the property value'. (ii) 'Levered at 55 percent loan-to-value', 'equity gross IRR' and 'MOIC' leave the finan
- 18:2 Needs a look (amber); also flagged today
  We have invested EUR 158 million for a 60% controlling stake.
  The initial memo recommends an investment of EUR 158 million for a 60% stake, and the update recommends completion subject to acknowledgement of revised figures. Neither document states the investment has been made.
- 19:3 Goes beyond the source (amber); new vs current (B712)
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source describes eight active portfolio companies and strong performance across the substantial majority, which supports the broadly positive framing. The characterisation of "two notable challenges" is not in the source: Continental Plastics is described as more challenging and Drift Logistics as mixed, but the source does not group these as two notable challenges against the rest.
- 19:5 Needs a look (amber); new vs current (B712)
  Continental Plastics, acquired in March 2023, has had a more difficult 2025 with revenue growth of only 4 percent against an underwriting of 9 percent and broadly flat EBITDA.
  The source states Continental Plastics was acquired in March 2023, had a more challenging 2025 with revenue growth of 4% against an underwriting of 9%, and EBITDA broadly flat, in line with the sentence. 'against an underwriting of 9 percent' uses deal shorthand without saying what the 9 percent measures. State that the investment case assumed 9 percent revenue growth.
- 19:9 Needs a look (amber); new vs current (B712)
  All eight active portfolio companies have completed or are in the final stages of SBTi submission.
  The source says all eight portfolio companies have completed SBTi submissions or are in the final stages of doing so, and describes the remaining eight as actively held, in line with the sentence. 'SBTi submission' uses an unexplained acronym and leaves readers to infer what the companies are submitting. Spell out the initiative’s name and identify the submission as emissions reduction targets.
- 20:0 Needs a look (amber); new vs current (B712)
  We are pleased to announce the final close of Meridian European Industrials Fund V at hard cap, with total commitments of EUR 4.8 billion.
  The source states that Meridian European Industrials Fund V held its final close at hard cap with total commitments of EUR 4.8 billion, in line with the sentence. 'at hard cap' uses fundraising shorthand without explaining that the fund reached its fundraising limit. Replace it with 'at its fundraising limit'.

## 13:12 dated figures

Label: Nothing raised. Combined: Craft notes or cautions (grey).
Text: We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
Reason: The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025. 'CAGR' appears without explanation on first use. Spell it out as 'compound annual growth rate'.
Later figure: EUR 81 million as of 6 November 2025.
Earlier figure: EUR 84 million as of October 2025.
Draft uses the latest dated figure: yes.

## Hidden-explanation exception

- 19:7 Nothing raised
  Drift Logistics, our 2024 third-party logistics investment, faces a softer parcel volume environment (European parcel volumes down 3 percent year-on-year); the Company has nevertheless gained share, with revenue up 6 percent, but EBITDA margins have compressed from 14 to 12 percent.
  The source does state the Company gained share with revenue growing 6% against the negative market backdrop.
- 01:0 Goes beyond the source
  Shopify (the "Company") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.
  The source places Shopify's office and employees in Ottawa and describes it as a local Ottawa startup success story, which fairly supports Ottawa as the founding location.
- 01:1 Nothing raised
  The Company has grown rapidly, with customers increasing from 5'500 a year ago to nearly 10'000 today.
  The sentence uses "nearly 10,000," matching the source's wording, and "The Company" is a standard way to refer to Shopify in a memo about it.
- 01:4 Nothing raised
  Shopify's strategic moat is its App Store, which two-thirds of customers actively use.
  The source does call the App Store "a big competitive differentiator" and says roughly two-thirds (66%) of customers use at least one app, which supports both parts of the sentence.
- 01:5 Nothing raised
  The product is simple enough that a non-technical user can set up a fully functioning online store within a few hours.
  The source explicitly says a non-techie can set up a store in a few hours, so the sentence's "non-technical user" is backed.
- 01:7 Nothing raised
  We see significant headroom to accelerate growth through marketing investment, international expansion, and continued development of the App Store ecosystem.
  Expanding applications available in the App Store through business development is fairly described as continued development of the App Store ecosystem, so the sentence matches the source.
- 02:0 Nothing raised
  Partners Group has agreed to sell atNorth, a leading pan-Nordic data center platform, to Canada Pension Plan Investment Board and Equinix in a transaction valuing the Company at an enterprise value of USD 4 billion.
  The sentence gives the full name Canada Pension Plan Investment Board, not a shortened form.
- 02:6 Nothing raised
  Partners Group will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward.
  The source explicitly says Partners Group has committed to reinvest and acquire up to 10% of the Company, contrary to the check.
- 03:3 Nothing raised
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
  The added word "European" is a light geographic framing that does not change the claim about biomethane's role in the energy transition, so the sentence reads as wording rather than a problem.
- 04:12 Nothing raised
  Mr. Silbermann in particular has built a reputation at Google for being unusually focused on users and product.
  The source's description of uniformly positive references from his Google colleagues fairly supports the sentence's claim about his reputation there.
- 04:14 Nothing raised
  There is no revenue yet — the founders have deliberately deferred monetization in favour of growing engagement.
  Dropping the additional mention of product depth does not change the claim that monetisation has been deferred in favour of engagement growth.
- 07:1 Nothing raised
  The workflows where this will hit hardest share three characteristics: they're high-volume and labour-intensive; they're largely deterministic at the level of individual decisions; and their outputs can be verified after the fact.
  The shift from "succeed first" to "hit hardest" is a restatement of the same claim about where agents take hold, not a change in what is being asserted.
- 08:16 Nothing raised
  In summary, the Company combines a defensible competitive position, structurally growing end markets, a clear operational improvement plan, and a credible M&A roadmap.
  The source's conclusion explicitly names "a clear operational improvement plan" and describes M&A opportunity with identified targets and expected add-ons, so both elements are supported.
- 09:8 Nothing raised
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
  The source does state base case returns remain intact (2.4x MOIC, 19% IRR) and guides flat semiconductor revenue with a reduced 2026 budget, supporting the moderating-factor characterisation.
- 09:9 Nothing raised
  Second, a quality issue at our second-largest medical customer was identified in October and is being addressed through a corrective action programme.
  The source does refer to a corrective action plan that the customer is satisfied with, which supports the sentence's description of a corrective action programme.
- 09:13 Nothing raised
  The Brno automation programme has progressed to first-phase capex approval of EUR 18 million, with installation targeted for Q3 2026.
  "Progressed to" is a fair restatement of approval having been given and does not change the claim.
- 11:7 Nothing raised
  Four bolt-on acquisitions, anchored by HeatTech GmbH for SEK 1.1 billion, added meaningful scale.
  "Added meaningful scale" is a fair summary of four bolt-ons totalling SEK 1.8 billion including HeatTech, not an added judgement beyond the source.
- 12:8 Nothing raised
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  Adding "genuinely" as emphasis does not change what is being claimed, since the source already describes what the team built as exceptional.
- 13:0 Nothing raised
  CloudPivot Systems (the "Company") is a London-headquartered vertical SaaS platform for the European freight forwarding industry.
  The source pairs logistics with freight forwarding as the industry served, and naming freight forwarding alone does not change the claim about what the Company is.
- 13:6 Nothing raised
  The team is led by founder-CEO Mr. Tom Fairfield and CTO Mr. James O'Brien.
  The source says the senior team is strong and names Fairfield and O'Brien as the co-founders who remain deeply engaged, which supports describing them as leading the team.
- 14:3 Nothing raised
  Incumbents with serious clinical software have built up meaningful regulatory clearances, creating real barriers to entry.
  The source ties the barriers to entry and the incumbents' clearances together as part of the same point, so the sentence's phrasing does not change the claim.
- 15:1 Nothing raised
  The transaction values the Company at an enterprise value of EUR 1.85 billion, representing 12.4x trailing twelve months EBITDA.
  The sentence does give the full 12.4x multiple and twelve months, and referring to Casa Verde as the Company is the same defined term the source uses.
- 15:7 Nothing raised
  Exceptional store unit economics — average four-wall EBITDA margins of 22% (meaning the EBITDA generated by each individual store before head-office costs) and 2.4-year payback on new store openings.
  The parenthetical is a standard definition of the four-wall term, not an added claim that needs source support, so the sentence matches the source.
- 15:13 Nothing raised
  Our value creation plan envisages revenue growth from EUR 612 million to approximately EUR 1.04 billion by 2031, a 9.2% CAGR.
  The memo's base case sits within the value creation plan section, so calling it the value creation plan does not change the claim.
- 15:17 Nothing raised
  The UK and Nordic launches are the largest single contributor to growth.
  Dropping "base case" here does not change the claim, since the source's base case is precisely its growth forecast, so the sentence states the same assertion in other words.
- 15:27 Nothing raised
  Underlying relationships are stable but the dependency is noted.
  Leaving out that the relationships were reviewed in diligence does not change the claim that they are stable and the dependency is noted.
- 15:28 Nothing raised
  This transaction has been negotiated bilaterally over an 18-month period with the Esposito family.
  The memo repeatedly identifies the selling family as the Esposito family, so naming them as such in the sentence is backed by the source.
- 16:9 Nothing raised
  Product development cadence is two new product launches per year, supported by in-house formulation capability and contract manufacturing through GMP-certified European facilities.
  The source groups the clinical advisory board, in-house formulation capability, and disciplined product development cadence together as competitive moats, so tying the cadence to the formulation and manufacturing capabilities is a fair reading.
- 16:10 Nothing raised
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
  Calling a European category EUR-denominated is a restatement of the same scope, not an added claim the source does not support.
- 16:11 Nothing raised
  Base case revenue growth from EUR 64 million to approximately EUR 195 million by 2030 generates 2.9x MOIC and 24 percent IRR.
  The source's value creation plan explicitly states the EUR 195 million 2030 revenue target, the 2.9x MOIC, and the 24% IRR, contrary to the check.
- 17:6 Nothing raised
  Importantly, embedded rental reversion across the Portfolio is estimated at approximately 18 percent, concentrated in the London and Amsterdam assets where market rents have grown most rapidly over the past three years.
  The source says the strongest reversion potential is in the London and Amsterdam assets, which supports the sentence's concentration wording.
- 18:1 Nothing raised
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
  The source's description of an integrated platform covering rent collection, maintenance management, tenant communication, and regulatory reporting is the same claim as automating those workflows, and maintenance scheduling restates maintenance management.
- 18:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  The initial memo explicitly lays out the three factors, names Yardi Nordic as the principal competitor rated below NSH, gives the 40% legacy figure, and identifies Lindqvist as CEO and Virtanen as CTO within the founder team discussion.
- 22:0 Nothing raised
  Adriatic Logistics Partners operates six distribution centres across the Adriatic region.
  The IC memo directly states the Company operates six distribution centres across Croatia, Slovenia, and northern Italy, which backs the sentence; the update memo's mention of two openings during diligence does not override that.
- 24:6 Nothing raised
  We remain constructive on the remaining portfolio.
  The sources describe the portfolio as compounding earnings and the outlook for realisations as constructive, which supports the sentence's constructive stance.
- 25:1 Nothing raised
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
  The source does state the platform serves residential property managers across the Nordic countries and covers these workflow areas, so the sentence restates the source without a material change.
- 25:6 Nothing raised
  The investment thesis is anchored on three pillars: a genuinely market-leading product (independent customer research rates the Company significantly higher than the principal Nordic competitor Yardi Nordic on usability and feature completeness), a structurally underpenetrated market (approximately 40% of Nordic property management companies still use legacy systems or spreadsheets), and an exceptional founder team led by CEO Mr. Erik Lindqvist and CTO Mr. Pekka Virtanen.
  The initial memo explicitly sets out the three investment thesis factors, names Lindqvist and Virtanen with their titles, reports the Yardi Nordic comparison, and cites the 40% legacy-systems figure.

## Unfinished and refused notes

A refused note is a structural defect. Endorsing language is not one. Did not finish is a real timeout or error.

None.

## Buckets moved

The B715 rule is: a sentence the source does not address is beyond, not none. Each line is one sentence whose judge bucket differs from the B712 pass.

- 19:3: none -> beyond
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
  The source describes eight active portfolio companies and strong performance across the substantial majority, which supports the broadly positive framing. The characterisation of "two notable challenges" is not in the source: Continental Plastics is described as more challenging and Drift Logistics as mixed, but the source does not group these as two notable challenges against the rest.
- 19:4: none -> beyond
  Helvetia Precision Components, acquired in June 2025, is six months into the hold and tracking modestly ahead of underwriting; the recently-acquired Lumen Specialty Chemicals is on track with its 100-day plan; Brightway Industrial Coatings has had a strong 2025 with revenue and EBITDA growing 14 percent and 21 percent respectively; Eltex Power Systems has performed exceptionally, with revenue growing 23 percent and EBITDA growing 31 percent year-on-year supported by an order backlog that has grown from EUR 285 million at acquisition to EUR 480 million today.
  The source attributes Eltex's strong performance to substantial increases in European power infrastructure investment, and reports the backlog figures separately without tying them to the growth rates as a cause. (i) The transitions at '; the recently-acquired Lumen Specialty Chemicals', '; Brightway Industrial Coatings' and '; Eltex Power Systems' pack four company updates into one sentence. Give each company its own sentence. Split the updates at '; the recently-acquired Lumen Specialty Chemicals', '; Brightway Industrial Coatings' and '; Eltex Power Systems' into separate sentences beginning 'The recent 'Six months into the hold' and 'ahead of underwriting' use deal shorthand for time since acquisition and performance against projections, while 'EBITDA' is not spelled out on first use. Use plain language for the Helvetia update and expand EBITDA at its first mention.
- 01:8: none -> beyond
  The team, led by founder-CEO Mr. Lütke, has demonstrated strong product and management instincts despite Mr. Lütke being a first-time CEO.
  The source credits Tobi Lütke himself with good product and management instincts, not the team as a whole. Extending that assessment to the team goes beyond what the source states. 'founder-CEO Mr. Lütke' uses a lowercase title directly before a name. Capitalise it as 'Founder-CEO Mr. Lütke'.
- 02:5: wording -> none
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
  The source says AI is accelerating growth in location-agnostic workloads and that atNorth's secured power and demand pipeline provide substantial expansion potential. 'location-agnostic compute' obscures a simple point for a general audience. Replace it with 'computing capacity that does not need to be in a specific location'. (i) 'continue to drive demand' treats future demand growth as settled rather than as an expectation. Replace 'As AI workloads continue to drive demand' with 'As AI workloads are expected to continue to drive demand'. (ii) The outlook that AI workloads will 'continue to drive demand' has no accompanying forward-looking disclosure. 'Exceptionally well positioned' implies an unusually strong market position, but the demand trend does not establish atNorth's relative advantage. Replace the claim with 'may benefit from this demand'.
- 03:3: none -> wording
  The Company processes waste through composting and anaerobic digestion, with the latter producing biogas that can be upgraded to biomethane — an increasingly important alternative to natural gas in the European energy transition.
  The source describes composting and anaerobic digestion producing biogas, upgrading to biomethane, and biomethane as an alternative to natural gas playing a role in the energy transition. Narrowing "energy transition" to "European energy transition" is a minor editorial framing consistent with the Spain-based company and does not change the claim. The phrase 'anaerobic digestion' names a technical process without explaining it. Describe it as breaking down organic waste without oxygen, and explain that biogas is the gas produced by the process and biomethane is its purified form. 'increasingly important' implies a growing role for biomethane without a stated basis. Remove the trend claim or support it with a sourced measure over a defined period.
- 04:1: none -> beyond
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
  The memo seeks partnership approval for the Series A investment; the sentence states the commitment as already made. The figures and stake match the source, but the status is further than the source supports. 'pre-money valuation' and 'on a fully-diluted basis' leave the valuation timing and the ownership calculation implicit. State that the valuation is before the financing and that the stake accounts for shares that could be issued under existing rights.
- 04:4: none -> wording
  Users return roughly six times per week on average, and 68% remain active 30 days after first signup.
  The source gives approximately 6 sessions per active user per week and a 68% repeat visit rate after the first 30 days, which is the same claim as the sentence's return rate after signup. This is a restatement in other words.
- 04:15: beyond -> none
  The risks are clear.
  The source devotes a section to unresolved questions including no monetisation strategy, untested scale, and uncertain defensibility, in line with the sentence.
- 04:20: conflicts -> beyond
  In summary, the Company combines exceptional engagement, a defensible consumer position, and a founder team in which we have high conviction.
  A defensible consumer position is not in the source. The memo states that defensibility is uncertain, naming two potential sources of moat whose durability against well-funded competition is uncertain. Nothing in the source addresses this. 'exceptional' adds a promotional judgment. Delete it, leaving 'the Company combines engagement, a defensible consumer position, and a founder team in which we have high conviction'.
- 05:7: beyond -> conflicts
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
  The source names Westhaven Capital, not Halden Group, as the acquirer partnering with Norwell to support growth. The source also does not mention an accelerated expansion of the space applications business or identified room to grow share there. Not found in the source: Group. 'meaningful capacity to grow share' uses business shorthand that can make a market opportunity sound like manufacturing capacity. Replace it with 'room to increase its market share'. 'will support continued growth' states the plan without hedging language. Replace with 'aims to support continued growth'. 'an accelerated expansion' implies a faster pace without identifying a baseline. Replace with 'the expansion' or specify the pace against which the planned expansion is being compared. The public release describes future growth and expansion plans without an accompanying forward-looking statements disclaimer. Confirm that the release includes an appropriate disclaimer elsewhere or add one.
- 07:1: none -> wording
  The workflows where this will hit hardest share three characteristics: they're high-volume and labour-intensive; they're largely deterministic at the level of individual decisions; and their outputs can be verified after the fact.
  The source lists the same three characteristics — high-volume and labour-intensive, largely deterministic at the individual-decision level, and outputs verifiable ex post — as the conditions where vertical AI agents will succeed first. "Hit hardest" and "succeed first" express the same claim about where agents take hold in other words. 'this will hit hardest' is more colloquial than the rest of the sentence and leaves the referent implicit. Name AI agents directly and describe where their effects will be most pronounced. 'largely deterministic at the level of individual decisions' uses technical language for a straightforward point. Explain that the same inputs generally lead to the same decision. (i) 'will hit hardest' presents a forecast as certain; add hedging language. Replace 'will hit hardest' with 'could have an impact'. (ii) 'hit hardest' ranks the impact across workflows without a benchmark or supporting evidence; substantiate the ranking or remove it. Replace 'will hit hardest' with 'could have an impact' to remove the unsupported ranking.
- 08:17: none -> beyond
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
  A commitment to provide further updates as the hold progresses is not in the source. The memo recommends approval and expresses confidence in the team and opportunity, but says nothing about future update cadence. Nothing in the source addresses this. 'as the hold progresses' uses deal shorthand for the time the firm owns the investment. Replace it with 'throughout our ownership'.
- 09:8: beyond -> none
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
  The source states the partners remain confident in base case returns of 2.4x MOIC and 19% IRR, and guides to flat semiconductor revenue with a reduced 2026 budget. 'A moderating factor' obscures the effect of the semiconductor slowdown. State in plain language that the firm expects the segment to hold back revenue through 2026. 'will be a moderating factor through 2026' states a forecast without hedging language. Change the wording to say that we expect the segment to have that effect.
- 10:2: none -> wording
  It supplies more than 600 customers worldwide, with particular strength in ultra-high-purity solvents used in semiconductor wafer fabrication and pharmaceutical active ingredient manufacturing.
  The sentence says "pharmaceutical active ingredient manufacturing" while the source says "active pharmaceutical ingredient manufacturing". The word order differs but the claim is the same. 'Semiconductor wafer fabrication and pharmaceutical active ingredient manufacturing' uses specialist production terms without explanation. Describe the uses in plain language: making semiconductor wafers and producing the active ingredients in medicines.
- 10:4: none -> beyond
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
  The source says Meridian will support the Company's expansion strategy, with focus on the Asian electronics market and selective acquisitions in adjacent specialty chemical categories. The sentence adds "acceleration" of that strategy, which the source does not state. 'Adjacent specialty chemical categories' uses business jargon for related product categories. Replace it with 'related specialty chemical categories'. 'Intends to support an acceleration' describes future expansion plans without an accompanying forward-looking statement disclaimer. Confirm that an appropriate disclaimer appears elsewhere in the release or add one.
- 11:8: wording -> none
  Manufacturing footprint optimisation and the new Polish facility completed the operational picture.
  The source describes the footprint optimisation consolidating four Swedish facilities into two and relocating component assembly to a new Polish facility opened in 2023, in line with the sentence. 'Manufacturing footprint optimisation' uses jargon for changes to the company’s production sites. Replace it with 'changes to NorTech’s production sites'. 'Completed the operational picture' is a stock phrase that leaves the reader guessing how these initiatives fit into the investment story. Use the clause to identify them as additional operational changes.
- 12:1: conflicts -> none
  NorTech is a Stockholm-headquartered manufacturer of industrial heating and cooling systems, and when we invested in 2021 it was a strong but underexposed business — dominant in the Nordics and barely visible elsewhere.
  The source describes NorTech as a Stockholm-headquartered manufacturer of industrial heating and cooling systems, acquired in 2021, strong in Sweden and under-exposed everywhere else. 'dominant in the Nordics' claims market dominance without a supporting measure. Keep the claim flagged pending evidence of NorTech’s Nordic market position. The contrast 'dominant in the Nordics and barely visible elsewhere' lacks a stated basis. Support it with 2021 regional market-share or sales figures that substantiate each claim, or remove the comparison.
- 12:8: none -> wording
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source credits the wider NorTech team in Stockholm and across the new international footprint with having built something exceptional. The sentence's "genuinely exceptional" restates that same judgement in other words. 'The new international footprint' uses corporate shorthand for the markets where the team now operates. Use 'NorTech’s new international markets' to make the reference concrete. 'genuinely exceptional' is an unsupported superlative. Describe the team's role in the international expansion instead.
- 13:0: none -> wording
  CloudPivot Systems (the "Company") is a London-headquartered vertical SaaS platform for the European freight forwarding industry.
  The source describes CloudPivot as a London-headquartered vertical SaaS platform serving the European logistics and freight forwarding industry. The sentence's reference to the European freight forwarding industry restates the same description, since freight forwarding is the specific industry the source names alongside logistics. 'vertical SaaS platform' compresses two specialist terms without explaining them on first use. Replace it with 'software-as-a-service platform designed for freight forwarders' and retain the European market focus.
- 13:2: none -> beyond
  The Company has built strong fundamentals.
  "Strong fundamentals" is a general judgement the source does not state in those terms. The source describes strong unit economics, low churn, and a defensible position, but does not make the broad claim that the Company has built strong fundamentals overall. Nothing in the source addresses this.
- 13:4: conflicts -> none
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
  The source states TTM revenue of EUR 76 million with EBITDA of EUR 8.4 million representing an 11.1% EBITDA margin, in line with the sentence. 'EBITDA' is unexplained on first use, and 'trailing twelve months revenue' can be stated more plainly. Define EBITDA and describe the revenue as covering the past 12 months.
- 14:3: none -> wording
  Incumbents with serious clinical software have built up meaningful regulatory clearances, creating real barriers to entry.
  The source says EU MDR has created higher barriers to entry for serious clinical software, advantaging incumbents who have invested in the regulatory pathway and built up significant clearances. The sentence restates that same link between incumbent clearances and barriers to entry in other words. 'Serious clinical software', 'meaningful regulatory clearances' and 'real barriers to entry' add emphasis without specifying what distinguishes the software, clearances or barriers. Drop the modifiers and retain the substantive claims.
- 15:2: conflicts -> beyond
  We have invested EUR 720 million of equity for an 84% stake.
  The memo seeks IC approval for the investment of up to EUR 720 million and describes the transaction as proposed, not completed. The sentence states the investment as already made. Also, the 84% figure is the aggregate stake for Halden Group and co-investors together, not Halden Group alone.
- 15:16: wording -> none
  The principal risks are well understood and reflected in our planning.
  The source says the principal risks are well-understood and that specific mitigations have been built into the approach, in line with the sentence.
- 15:17: none -> wording
  The UK and Nordic launches are the largest single contributor to growth.
  The source says the UK and Nordic launches are the largest single contributor to the base case, and the sentence says they are the largest single contributor to growth. Growth is the subject of the base case here, so the shorter phrasing carries the same claim. 'the largest single contributor to growth' ranks the launches without figures comparing their contribution with other growth drivers. Replace with 'a contributor to growth'.
- 16:10: none -> wording
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
  The source supports Bloom’s defensible position, the European expansion opportunity, and selective US entry within a five-year base case. 'International runway' and 'five-year hold' use investment shorthand for expansion opportunities and the period of ownership. State both in plain language.
- 18:1: none -> wording
  The Company provides software that automates property management workflows — including rent management, maintenance scheduling, tenant communications, and regulatory reporting — for residential property managers across the Nordic region.
  The source describes an integrated software platform covering rent collection, maintenance management, tenant communication, and regulatory reporting for residential property managers across the Nordics, which is the same claim the sentence makes in other words. "Automates property management workflows" and "maintenance scheduling" restate the source's description without changing what is being claimed. 'Property management workflows' is abstract; the examples describe day-to-day tasks. Replace it with 'routine property management tasks'.
- 18:9: none -> beyond
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  A growing category is not in the source; the source describes the Nordic property management technology market as structurally underpenetrated, with about 40% still on legacy systems or spreadsheets, but does not state that the category is growing. Nothing in the source addresses this.
- 22:1: none -> beyond
  The business has combined strong revenue growth with meaningful margin expansion over the past two years.
  The source gives revenue for FY2024 and FY2023, which is one year of growth, not two.
- 23:0: beyond -> none
  The fund holds a majority stake in a renewable-energy generation platform.
  A majority stake is in line with the source's 70% stake, but the sentence says the fund holds the stake, while the sources state the investment was approved on 9 April 2025 with completion expected in June 2025 subject to regulatory clearance, so the transaction is not yet completed.
- 23:3: none -> beyond
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
  The source reports base-case returns (2.4x MOIC, 20% gross IRR) and contracted revenue under long-term PPAs, but does not characterise the returns as attractive on a risk-adjusted basis or link them to the contracted revenue as an underpinning. The added judgement and causal link go beyond the source. Not found in the source: targets.
- 25:0: conflicts -> beyond
  We are writing to confirm completion of the transaction with Nordic SaaS Holdings (the "Company"), a Stockholm-headquartered B2B SaaS platform serving the Nordic real estate and property management sector.
  The sentence states completion of the transaction, but the 28 May update says the fund has committed EUR 158 million under a signed SPA with completion subject to merger control clearance. The transaction is not yet completed in the source. 'B2B SaaS platform' introduces two unexplained abbreviations in the opening sentence. Replace it with 'provider of subscription software for businesses'.
- 25:9: none -> beyond
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
  A growing category is not in the source. The source describes the Nordic property management technology market as structurally underpenetrated, with about 40% still on legacy systems or spreadsheets, but does not state that the category itself is growing. Nothing in the source addresses this.

## Stability against B712

The previous label is the B712 face. An expected move is 14:11 or 14:12 leaving Nothing raised for a raised label. Every other label change is unexplained.

Differ: 56. Expected: 0. Unexplained: 56.

- 19:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Across the remaining eight active portfolio companies, performance has been broadly positive with two notable challenges.
- 19:4 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Helvetia Precision Components, acquired in June 2025, is six months into the hold and tracking modestly ahead of underwriting; the recently-acquired Lumen Specialty Chemicals is on track with its 100-day plan; Brightway Industrial Coatings has had a strong 2025 with revenue and EBITDA growing 14 percent and 21 percent respectively; Eltex Power Systems has performed exceptionally, with revenue growing 23 percent and EBITDA growing 31 percent year-on-year supported by an order backlog that has grown from EUR 285 million at acquisition to EUR 480 million today.
- 19:5 unexplained: Nothing raised -> Needs a look (judge none)
  Continental Plastics, acquired in March 2023, has had a more difficult 2025 with revenue growth of only 4 percent against an underwriting of 9 percent and broadly flat EBITDA.
- 19:9 unexplained: Nothing raised -> Needs a look (judge none)
  All eight active portfolio companies have completed or are in the final stages of SBTi submission.
- 01:0 unexplained: Nothing raised -> Goes beyond the source (judge none)
  Shopify (the "Company") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.
- 01:3 unexplained: Nothing raised -> Needs a look (judge none)
  The Company is profitable and has raised just USD 1 million to date.
- 01:8 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The team, led by founder-CEO Mr. Lütke, has demonstrated strong product and management instincts despite Mr. Lütke being a first-time CEO.
- 02:3 unexplained: Nothing raised -> Needs a look (judge none)
  Contracted EBITDA has grown 14-fold over the four-year holding period, delivering compounded annual returns of more than 30% and a 2.5x multiple on invested capital for Partners Group's clients.
- 02:4 unexplained: Nothing raised -> Needs a look (judge none)
  The Company offers high-density compute infrastructure to a diversified base of over 100 international customers and has secured 1 GW of power to support continued expansion.
- 03:1 unexplained: Nothing raised -> Needs a look (judge none)
  The investment will be made via a continuation fund managed by current owner Suma Capital, with Partners Group acting as cornerstone investor and taking two seats on the Company's board.
- 04:1 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have committed USD 10 million in the Company's Series A at a pre-money valuation of USD 40 million, for approximately 20% on a fully-diluted basis.
- 04:9 unexplained: Nothing raised -> Needs a look (judge none)
  Second, the user base skews older than typical social products, with heaviest concentration in the 25-44 age range.
- 04:11 unexplained: Nothing raised -> Needs a look (judge none)
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
- 04:15 unexplained: Goes beyond the source -> Nothing raised (judge none)
  The risks are clear.
- 04:18 unexplained: Nothing raised -> Needs a look (judge none)
  Defensibility against well-funded competitive responses is uncertain.
- 04:20 unexplained: Conflicts with the source -> Goes beyond the source (judge beyond)
  In summary, the Company combines exceptional engagement, a defensible consumer position, and a founder team in which we have high conviction.
- 05:3 unexplained: Nothing raised -> Needs a look (judge none)
  The Company operates eight manufacturing facilities across the United States and Mexico and employs approximately 3,200 people.
- 05:7 unexplained: Goes beyond the source -> Conflicts with the source (judge conflicts)
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
- 06:2 unexplained: Nothing raised -> Needs a look (judge none)
  Adjusted EBITDA grew from GBP 41 million to GBP 78 million over the same period, with margins expanding from 21.9 percent to 25.0 percent.
- 08:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in Helvetia Precision Components (the "Company"), a Zurich-headquartered manufacturer of high-precision machined components for the medical devices, aerospace, and semiconductor end markets.
- 08:2 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We have invested EUR 480 million of equity for a 78% controlling stake, with the founding Schiller family and management retaining the balance.
- 08:6 unexplained: Nothing raised -> Not in the source (judge none)
  Revenue has grown from EUR 312 million in 2020 to EUR 587 million in 2024, a compound annual rate of 17%.
- 08:7 unexplained: Nothing raised -> Needs a look (judge none)
  EBITDA margins have expanded from 15.4% to 17.5% over the same period.
- 08:17 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  We are confident in the team and the opportunity, and we look forward to providing further updates as the hold progresses.
- 09:8 unexplained: Goes beyond the source -> Nothing raised (judge none)
  Our base case returns remain intact but the segment will be a moderating factor through 2026.
- 10:1 unexplained: Nothing raised -> Needs a look (judge none)
  Headquartered in Frankfurt, the Company operates three production facilities across Germany and Belgium and employs approximately 850 people.
- 10:2 unexplained: Nothing raised -> Needs a look (judge wording)
  It supplies more than 600 customers worldwide, with particular strength in ultra-high-purity solvents used in semiconductor wafer fabrication and pharmaceutical active ingredient manufacturing.
- 10:3 unexplained: Nothing raised -> Needs a look (judge none)
  The Company will be led by its existing Chief Executive, Dr. Annika Brandt.
- 10:4 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  Meridian intends to support an acceleration of the Company's expansion strategy, with a focus on the Asian electronics market and on selective acquisitions in adjacent specialty chemical categories.
- 11:13 unexplained: Nothing raised -> Needs a look (judge none)
  Our focus turns to the three remaining portfolio companies and to deployment of Fund V, which closed in August 2025 at hard cap.
- 12:1 unexplained: Conflicts with the source -> Nothing raised (judge none)
  NorTech is a Stockholm-headquartered manufacturer of industrial heating and cooling systems, and when we invested in 2021 it was a strong but underexposed business — dominant in the Nordics and barely visible elsewhere.
- 13:2 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The Company has built strong fundamentals.
- 13:4 unexplained: Conflicts with the source -> Nothing raised (judge none)
  EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.
- 13:5 unexplained: Nothing raised -> Needs a look (judge none)
  Net revenue retention has averaged 113% over the past 24 months.
- 14:5 unexplained: Nothing raised -> Needs a look (judge none)
  Third, generative AI is creating both opportunity and competitive pressure.
- 15:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in Casa Verde Group (the "Company"), a Milan-headquartered premium European homeware and kitchenware specialist.
- 15:2 unexplained: Conflicts with the source -> Needs a look (judge beyond)
  We have invested EUR 720 million of equity for an 84% stake.
- 15:5 unexplained: Nothing raised -> Needs a look (judge none)
  Revenue in 2025 was EUR 612 million with EBITDA margins of 24.3%.
- 15:6 unexplained: Nothing raised -> Needs a look (judge none)
  Category leadership in the EUR 38 billion European premium homeware market — a structurally attractive category growing at 4-5% annually.
- 15:14 unexplained: Nothing raised -> Needs a look (judge none)
  EBITDA is expected to grow from EUR 149 million to approximately EUR 295 million with margins expanding to 28.4%.
- 16:1 unexplained: Nothing raised -> Needs a look (judge none)
  The proposed transaction values Bloom at an enterprise value of EUR 310 million for a 72 percent stake.
- 16:3 unexplained: Nothing raised -> Needs a look (judge none)
  Trailing twelve months revenue is EUR 64 million, up from EUR 19 million in 2022 — a 47 percent compound annual growth rate.
- 16:5 unexplained: Nothing raised -> Needs a look (judge none)
  Customer acquisition cost payback is 5.2 months on first-purchase margin, and 87 percent of revenue comes from repeat customers.
- 16:6 unexplained: Nothing raised -> Needs a look (judge none)
  Channel mix is approximately 64 percent direct-to-consumer, 19 percent Amazon, 14 percent premium wholesale, and 3 percent clinic channel.
- 16:8 unexplained: Nothing raised -> Needs a look (judge none)
  Bloom is supported by a clinical advisory board of seven specialists across endocrinology, nutrition, and women's health.
- 17:0 unexplained: Goes beyond the source -> Needs a look (judge beyond)
  We are writing to inform you of a new investment in the Urbis Logistics Portfolio, a portfolio of 11 last-mile logistics properties located in major European urban areas.
- 17:1 unexplained: Nothing raised -> Needs a look (judge none)
  The transaction values the Portfolio at EUR 612 million, representing a going-in net initial yield of 5.4 percent and approximately EUR 1,820 per lettable square metre.
- 17:7 unexplained: Nothing raised -> Needs a look (judge none)
  Urban last-mile is one of the most structurally supported segments of European commercial real estate.
- 17:9 unexplained: Nothing raised -> Needs a look (judge none)
  Our value creation plan rests on capturing the embedded reversion as approximately 40 percent of leases roll during the hold period, executing a EUR 38 million value-add capex programme to modernise three older assets, and benefiting from continued rental growth and modest yield compression.
- 17:10 unexplained: Nothing raised -> Needs a look (judge none)
  Levered at 55 percent loan-to-value, the base case generates an equity gross IRR of 16.8 percent and an MOIC of 2.1x over a five-year hold.
- 18:9 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
- 20:0 unexplained: Nothing raised -> Needs a look (judge none)
  We are pleased to announce the final close of Meridian European Industrials Fund V at hard cap, with total commitments of EUR 4.8 billion.
- 22:1 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The business has combined strong revenue growth with meaningful margin expansion over the past two years.
- 23:0 unexplained: Goes beyond the source -> Needs a look (judge none)
  The fund holds a majority stake in a renewable-energy generation platform.
- 23:3 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
- 25:9 unexplained: Nothing raised -> Goes beyond the source (judge beyond)
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.

## Post-judge note lines

Cards with at least one added line or form check: 17 of 298.
- figure-or-date-missing: 3
- gap: 8
- other-subject: 8

Kinds: approximation (a same-metric line added under the judge's note), gap (Not found in the source), other-subject (Nothing in the source addresses this), restricted-figure (a public text states a restricted figure), figure-or-date-missing (a form check, the judge stayed quiet and a figure or date is not in the source). A card can count in more than one kind.

## Run

Fixtures stored: 24. Cards: 288. Clean-text cards: 10.
Git 55e4a36d. Started 2027-01-01T00:25:05.760Z. Finished 2027-01-01T00:58:37.381Z.
Example reviews were not regenerated.
Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.
Sample cards 14. Per card route USD 0.0000, list USD 0.0000. Projected total route USD 12.3035, list USD 27.9588.
