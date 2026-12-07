# B682

Catch: 11 of 13 labelled faulty sentences. Group A: 11 of 11.
Clean-text false flags: 0. Corpus cards labelled confirmed that are now red or amber: 7.
Stability: 54 of 288 labels differ. Expected from B679 or B677: 49. Unexplained: 5. The previous identical-pass floor was 22 of 288.
Cost: route USD 16.4692, list USD 31.6214. Calls 1962. Unpriced 0.
Duration: 28.0 minutes.
Tokens: input 8619688, cached input 6732217, output 220477.
Pipeline stamp: 6ceab9e3db509787. Expected 6ceab9e3db509787. It matches.
Cache: on. Disk file /Users/benjaminruane/CE DEV (local)/GitHub/brightline-content-engine-backend/scripts/diagnostic/.llm-cache.json.

## Misses

- 14:11 Nothing raised
  We expect to bring a specific potential investment to consider over the coming months.
  The source says the team plans to return to the Committee within six months with either a specific transaction memo or a refreshed thesis, which is in line with the sentence.
- 14:12 Nothing raised
  We will provide further detail when the work is sufficiently advanced.
  The source states the team would return to the Committee within six months with either a specific transaction memo or a refreshed thesis, which is in line with the sentence's commitment to provide further detail when the work is sufficiently advanced.

## Group A misses

No group A sentence was left quiet.

## Clean-text false flags

ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber.

None.

## Corpus cards labelled confirmed, now red or amber

Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.

- 01:11 Not in the source (red)
  We recommend approval.
  The source memo opens by seeking approval for the investment and closes with "We recommend this investment," which is in line with the sentence.
- 04:7 Goes beyond the source (amber)
  The Company's user base is unusual in two respects.
  The source describes the user demographic as unusual in one respect - a combination of gender skew (approximately 82% women) and an older age weighting (25 to 44) - presented as a single demographic observation. The sentence's claim of "two respects" is not carried by the source. Nothing in the source addresses this.
- 04:19 Goes beyond the source (amber)
  We have stress-tested for total loss and consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team.
  The source says the downside case of total loss has been stress-tested and is tolerable given conviction in the engagement signal. The source does not frame this as a "risk-adjusted return profile" judgement, and it does not tie the tolerance to the founder team as the sentence does. The phrase 'consider the risk-adjusted return profile acceptable given the conviction we have in the engagement signal and the founder team' uses stacked hedging that weakens the statement. The conviction in the engagement signal and founder team should be stated more directly.
- 11:11 Needs a look (amber)
  CEO Magnus Karlsson and the management team supported the Brookfield offer at the indicative stage; Brookfield's commitment to retain the Stockholm headquarters was an additional factor in the Company's preference.
  The figures in this sentence match the source. The check that reads the whole claim did not finish, so read this sentence against the source yourself.
- 12:8 Caution (red)
  And the wider NorTech team across Stockholm and the new international footprint, who built something genuinely exceptional.
  The source credits the wider NorTech team in Stockholm and across the new international footprint for building something exceptional, in line with the sentence. 'Genuinely exceptional' is a superlative claim without substantiation. Remove or substantiate with specific achievements or metrics.
- 13:12 Conflicts with the source (red)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
  The memo gives ARR of EUR 84 million as of October 2025 in the Financial Profile section, while the Growth Outlook section states ARR of EUR 81 million today; the sentence uses EUR 81 million. The two figures in the same memo should be reconciled to determine which is final. The projected EUR 195 million, five-year hold and 19% CAGR match the Growth Outlook section.
- 18:2 Conflicts with the source (red)
  We have invested EUR 158 million for a 60% controlling stake.
  The 15 April memo recommends an investment of EUR 158 million for a 60% stake, and the 28 May post-signing diligence memo recommends completion on those terms but does not state the deal has closed. The sentence asserts the money has been invested, which is further than the sources state.

## Stability

The previous label is the sentence label stored on the B503 card. For 08:3, 12:1, 14:3, 14:8 and 24:6 the previous label is the B519 recompute, Needs a look. A move is expected when the new label is the judge's bucket, or when a period mismatch turned a conflict into Goes beyond the source.

Differ: 54. B679: 49. B677: 0. Unexplained: 5.

- 19:7 B679: Not in the source -> Nothing raised (judge none)
  Drift Logistics, our 2024 third-party logistics investment, faces a softer parcel volume environment (European parcel volumes down 3 percent year-on-year); the Company has nevertheless gained share, with revenue up 6 percent, but EBITDA margins have compressed from 14 to 12 percent.
- 01:0 B679: Not in the source -> Nothing raised (judge none)
  Shopify (the "Company") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.
- 01:8 B679: Needs a look -> Nothing raised (judge none)
  The team, led by founder-CEO Mr. Lütke, has demonstrated strong product and management instincts despite Mr. Lütke being a first-time CEO.
- 01:9 B679: Not in the source -> Nothing raised (judge none)
  Shopify's 24 employees are based in Ottawa, where the Company has recruited strong design and engineering talent at 60-70% of comparable Silicon Valley or New York costs.
- 02:5 B679: Goes beyond the source -> Nothing raised (judge none)
  As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.
- 02:6 B679: Goes beyond the source -> Nothing raised (judge none)
  Partners Group will reinvest alongside CPP Investments and Equinix and retain up to 10% of the Company going forward.
- 03:7 B679: Goes beyond the source -> Conflicts with the source (judge conflicts)
  This is Partners Group's tenth continuation vehicle investment in the past three years and the firm's second investment in Spain since 2023.
- 04:0 B679: Conflicts with the source -> Nothing raised (judge none)
  We are writing to inform you of a new investment in Pinterest (the "Company"), a visual discovery and bookmarking platform that lets users organize images they find interesting onto themed boards.
- 04:11 B679: Goes beyond the source -> Nothing raised (judge none)
  The founders, Mr. Ben Silbermann and Mr. Evan Sharp, are first-time founders but our diligence has been deeply positive.
- 04:12 B679: Goes beyond the source -> Nothing raised (judge none)
  Mr. Silbermann in particular has built a reputation at Google for being unusually focused on users and product.
- 04:15 B679: Goes beyond the source -> Nothing raised (judge wording)
  The risks are clear.
- 05:7 B679: Not in the source -> Conflicts with the source (judge conflicts)
  Halden Group will support continued growth in commercial aerospace and an accelerated expansion of Norwell's space applications business, where the Company has identified meaningful capacity to grow share.
- 06:1 B679: Conflicts with the source -> Nothing raised (judge none)
  Revenue grew to GBP 312 million for the year, up from GBP 187 million at the time of our investment in March 2022 — a compound annual growth rate of approximately 19 percent.
- 06:3 unexplained: Nothing raised -> Needs a look (judge none)
  We see continued strong demand for managed IT services in the UK and Irish mid-market and view Cirrus as well positioned to keep gaining share.
- 07:1 unexplained: Nothing raised -> Needs a look (judge none)
  The workflows where this will hit hardest share three characteristics: they're high-volume and labour-intensive; they're largely deterministic at the level of individual decisions; and their outputs can be verified after the fact.
- 08:3 B679: Needs a look -> Nothing raised (judge wording)
  The Company's competitive position is exceptional.
- 08:9 B679: Goes beyond the source -> Nothing raised (judge wording)
  - International margin expansion — footprint consolidation in Switzerland and procurement programs are expected to deliver 300-400 basis points of EBITDA margin uplift.
- 08:12 B679: Goes beyond the source -> Conflicts with the source (judge conflicts)
  - Operating leverage — the balance of EBITDA growth comes from operating leverage on the broader cost base.
- 08:13 B679: Goes beyond the source -> Nothing raised (judge wording)
  The base case generates 2.4x MOIC and 19% gross IRR.
- 09:2 B679: Goes beyond the source -> Nothing raised (judge none)
  Strong demand in medical implants, particularly from our largest orthopaedic customer, has been the principal driver of the upside.
- 11:7 B679: Conflicts with the source -> Nothing raised (judge none)
  Four bolt-on acquisitions, anchored by HeatTech GmbH for SEK 1.1 billion, added meaningful scale.
- 11:9 B679: Needs a look -> Nothing raised (judge none)
  Total Company revenue grew from SEK 4.2 billion at entry to SEK 11.4 billion at exit, with EBITDA expanding from SEK 480 million to SEK 2.08 billion and margins from 11.4 percent to 18.2 percent.
- 11:11 unexplained: Nothing raised -> Needs a look (judge none)
  CEO Magnus Karlsson and the management team supported the Brookfield offer at the indicative stage; Brookfield's commitment to retain the Stockholm headquarters was an additional factor in the Company's preference.
- 11:12 B679: Nothing raised -> Goes beyond the source (judge beyond)
  With this realisation Fund IV becomes one of our strongest vintages.
- 12:0 B679: Conflicts with the source -> Not in the source (judge none)
  After more than four years of partnership, Meridian Capital has completed the sale of NorTech Industries to Brookfield this week.
- 12:1 B679: Needs a look -> Conflicts with the source (judge conflicts)
  NorTech is a Stockholm-headquartered manufacturer of industrial heating and cooling systems, and when we invested in 2021 it was a strong but underexposed business — dominant in the Nordics and barely visible elsewhere.
- 12:3 B679: Not in the source -> Goes beyond the source (judge beyond)
  NorTech today operates across the Nordic region, Germany, France, the UK, and Poland, with international revenue having grown from a fifth of total revenue at entry to more than 40 percent at exit.
- 12:4 B679: Not in the source -> Goes beyond the source (judge beyond)
  Total revenue grew nearly threefold over the hold period and EBITDA margins moved from 11 to 18 percent.
- 13:2 B679: Goes beyond the source -> Nothing raised (judge none)
  The Company has built strong fundamentals.
- 13:9 B679: Not in the source -> Goes beyond the source (judge beyond)
  First, the European freight forwarding software market remains structurally underpenetrated, with approximately 40% of forwarders still on legacy systems or spreadsheets.
- 13:12 B679: Nothing raised -> Conflicts with the source (judge conflicts)
  We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.
- 14:2 B679: Goes beyond the source -> Nothing raised (judge none)
  First, the regulatory pathway under the EU Medical Device Regulation (MDR) has matured.
- 14:3 B679: Needs a look -> Nothing raised (judge none)
  Incumbents with serious clinical software have built up meaningful regulatory clearances, creating real barriers to entry.
- 14:4 B679: Goes beyond the source -> Nothing raised (judge wording)
  Second, payer willingness to reimburse digital health products has improved markedly across the major European markets.
- 14:8 B679: Needs a look -> Goes beyond the source (judge beyond)
  The European market is structurally distinct from the US in ways that favour a thoughtful financial sponsor.
- 14:11 B679: Conflicts with the source -> Nothing raised (judge none)
  We expect to bring a specific potential investment to consider over the coming months.
- 14:12 B679: Not in the source -> Nothing raised (judge none)
  We will provide further detail when the work is sufficiently advanced.
- 15:0 B679: Conflicts with the source -> Goes beyond the source (judge beyond)
  We are writing to inform you of a new investment in Casa Verde Group (the "Company"), a Milan-headquartered premium European homeware and kitchenware specialist.
- 15:9 B679: Goes beyond the source -> Nothing raised (judge none)
  Continued own-brand penetration uplift — own-brand share has grown from 38% in 2020 to 54% in 2025, with continued runway to 70% contributing material gross margin expansion.
- 15:11 B679: Conflicts with the source -> Nothing raised (judge none)
  The format currently operates 18 stores and represents a fifth value driver alongside the four pillars above.
- 15:30 B679: Goes beyond the source -> Nothing raised (judge none)
  We have completed comprehensive diligence covering commercial, financial, legal, and ESG dimensions; the conclusions are circulated separately.
- 16:10 B679: Goes beyond the source -> Nothing raised (judge none)
  Our investment thesis rests on the structural attractiveness of premium women's health (a EUR-denominated category growing at approximately 14 percent annually), Bloom's defensible product credibility and brand position, and a clear international runway in France, Italy, Spain, and selectively in the US over a five-year hold.
- 17:0 B679: Conflicts with the source -> Nothing raised (judge none)
  We are writing to inform you of a new investment in the Urbis Logistics Portfolio, a portfolio of 11 last-mile logistics properties located in major European urban areas.
- 17:7 unexplained: Nothing raised -> Needs a look (judge none)
  Urban last-mile is one of the most structurally supported segments of European commercial real estate.
- 18:9 B679: Goes beyond the source -> Nothing raised (judge none)
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.
- 20:8 B679: Not in the source -> Goes beyond the source (judge beyond)
  Our investment team has been preparing Fund V's pipeline for many months and we expect first capital calls in the second quarter of 2026.
- 22:3 B679: Not in the source -> Goes beyond the source (judge beyond)
  Veneto Freight is one of the fund's existing portfolio companies.
- 23:0 B679: Conflicts with the source -> Goes beyond the source (judge beyond)
  The fund holds a majority stake in a renewable-energy generation platform.
- 23:3 B679: Not in the source -> Goes beyond the source (judge beyond)
  The fund targets attractive risk-adjusted returns underpinned by contracted revenue.
- 23:4 B679: Conflicts with the source -> Goes beyond the source (judge beyond)
  Aldous Renewables is the fund's largest limited partner.
- 24:6 B679: Needs a look -> Nothing raised (judge none)
  We remain constructive on the remaining portfolio.
- 25:4 unexplained: Conflicts with the source -> Needs a look (judge none)
  It generates annual recurring revenue (ARR) of EUR 38 million as of March 2025, representing strong growth from EUR 28 million the prior year.
- 25:8 B679: Conflicts with the source -> Goes beyond the source (judge beyond)
  The base case generates 2.8x MOIC and 23% gross IRR.
- 25:9 B679: Goes beyond the source -> Nothing raised (judge none)
  In summary, the Company combines a defensible competitive position in a growing category and a credible operational team.

## Post-judge note lines

Cards with at least one added line or form check: 12 of 298.
- figure-or-date-missing: 2
- gap: 10
- other-subject: 2

Kinds: approximation (a same-metric line added under the judge's note), gap (Not found in the source), other-subject (Nothing in the source addresses this), restricted-figure (a public text states a restricted figure), figure-or-date-missing (a form check, the judge stayed quiet and a figure or date is not in the source). A card can count in more than one kind.

## Run

Fixtures stored: 24. Cards: 288. Clean-text cards: 10.
Git dd346ebc. Started 2026-12-07T12:40:00.192Z. Finished 2026-12-07T13:07:59.499Z.
Example reviews were not regenerated.
Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.
Sample cards 14. Per card route USD 0.0576, list USD 0.1072. Projected total route USD 17.4007, list USD 32.5713.
