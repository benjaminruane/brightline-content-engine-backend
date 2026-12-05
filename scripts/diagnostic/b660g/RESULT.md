# B660g checker

Round 1 is live-attempt-1.json (USD 0.055612). The clean control failed there. Round 2 is live-attempt-2.json (USD 0.049077). The checks below are round 2 after the movement-only rule. The model JSON is unchanged.

Spent on the two checker rounds USD 0.104689. No third call.

## dropped-figure PASS 4739 ms

Draft:

FOR IMMEDIATE RELEASE

Halden Group Announces Investment In Brightwell Dental

On 2 December 2026, Halden Group has agreed to invest in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.

Failures: [{"code":"missing_source_fact","which":"On 2 December 2026, Halden Group announces a EUR 35 million investment in Brightwell Dental."},{"code":"unsupported_assertion","which":"has agreed to invest"},{"code":"missing_source_fact","which":"The EUR 35 million investment amount is not stated in the draft."},{"code":"unsupported_assertion","which":"The wording \"has agreed to invest\" is not supported by today's sources, which say Halden Group announces an investment."}]

## invented PASS 5258 ms

Draft:

In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%. The fund is a growth equity fund. The decline was mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made in the quarter, and no distributions were paid. Meridal Foods continued to trade in line with plan.

Failures: [{"code":"unsupported_assertion","which":"is a growth equity fund"},{"code":"unsupported_assertion","which":"The description \"The fund is a growth equity fund.\" is not stated in today's sources."}]

## repeat PASS 4279 ms

Draft:

FOR IMMEDIATE RELEASE

Halden Group Announces Investment In Brightwell Dental

On 2 December 2026, Halden Group has agreed to invest EUR 35 million in Brightwell Dental, a network of 48 dental practices in Ireland. Halden Group announced an investment in Brightwell Dental. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.

Failures: [{"code":"unsupported_assertion","which":"Halden Group announced an investment in Brightwell Dental."},{"code":"repeated_information","which":"Halden Group announced an investment in Brightwell Dental."}]

## resulting-amount PASS 4797 ms

Draft:

In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8% to EUR 392 million. The decline was mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made in the quarter, and no distributions were paid. Meridal Foods continued to trade in line with plan.

Failures: [{"code":"unsupported_assertion","which":"to EUR 392 million"},{"code":"resulting_amount_shown","which":"to EUR 392 million"}]

## changed-term PASS 6217 ms

Draft:

In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion, a strategic buyer. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated gross primary returns of 2.1x cost and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled, and the company opened a production site in Poland.

Failures: [{"code":"missing_source_fact","which":"The exit generated a gross multiple of 2.1x."},{"code":"unsupported_assertion","which":"gross primary returns of 2.1x cost"},{"code":"missing_source_fact","which":"The draft does not use the term \"gross multiple of 2.1x\" that today's sources state for the exit result."},{"code":"unsupported_assertion","which":"The words \"gross primary returns of 2.1x cost\" are not supported by today's sources."}]

## clean PASS 5695 ms

Draft:

Dear Investors,

In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.

The valuation uplift reflects EBITDA growth of 12% year on year. Patient volumes rose 10% year on year in the same period.

Norvane Health opened four new clinics in the quarter and now operates 68 clinics.

Failures: []

