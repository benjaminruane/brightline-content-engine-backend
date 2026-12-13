# B716 live checks

Shared cap USD 6. Step 2 already spent USD 0.794069.
Estimate before step 5 model calls: Harbourline two runs USD 2 (USD 1 each; B712 two-run route was USD 1.709592, B696 one run was USD 0.963841). GP USD 0.72 (B712 deployed route USD 0.655927, rounded up). Calloway consistency USD 0.45 (local runs USD 0.444068 and USD 0.350001).
This script route USD 2.734513. List USD 4.940242.
Health commit f974b94. Expected f974b94d9a6215ed24c9a568ae2f78ac872fc709.
Test user user_3NNKfbKM5XNd6JicZRhJE0H0BIq. Harbourline cache off, preview database. Deployed cache is the preview function's own cache.

## Cost by text

- harbourline-investor-letter: route USD 1.693322, list USD 3.188002, calls 238
- gp-industries-30th: route USD 0.649566, list USD 1.053435, calls 74
- calloway-consistency: route USD 0.391625, list USD 0.698805, calls 54

## Checks

- Harbourline has no comma note after 17 June 2026: PASS run 1 S3: (none) | run 2 S3: (none)
- Harbourline percentage-notation note on S13 is the same on both runs: PASS run 1 S13 "The fund reports an IRR of 15.9 percent.": The percentage is written '15.9 percent'. Write it with %. | run 2 S13 "The fund reports an IRR of 15.9 percent.": The percentage is written '15.9 percent'. Write it with %.
- GP S8 goes beyond on firmness: PASS S8 bucket beyond label Goes beyond the source. Expects card S8 bucket beyond. Chairman and CEO Victor Lo expects both companies to scale in Johor over the next five years.
- Calloway consistency pairs match the three expected pairs: PASS themes 12-vs-8.4, haldor-name, 412-vs-421. missing none. extra none. names Headline / S2
- Calloway numbering: cards S1 to Sn, headline named Headline: PASS cards 8. headline Headline. bad names none

## Present in one run only

None.

