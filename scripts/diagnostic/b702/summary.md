# B702 Review hardening step 1

Started: 2026-12-12T09:25:34.890Z
Ended: 2026-12-12T09:42:03.927Z
Total minutes: 16.5
Test account: user_b702_test (b702-test@brightline.example)
Pipeline stamp expected: 81fb402ada31691b; local stamp: 81fb402ada31691b
Cache: OFF

## Headline

- Texts run: 9
- Texts skipped: 0
- Total runs: 18
- Total cards (run 1 + run 2): 150
- Cards whose colour changed between runs: 1 (1 of 75 (1.3%))
- Estimated cost (before): USD 10.4000
- Actual route cost: USD 8.4104
- Actual list cost: USD 15.0895
- Cap: USD 14.0000; crossed: no
- Tokens: input 4069908, cached 3052296, output 124928

## Per text

### 1. clearpoint-q1-2026
Text id: 781f3765-36cb-4c52-b480-e9935ae8fcaa
Run 1: cards 10 (green 8, amber 2, red 0); Assessment Needs work; route USD 0.8335; list USD 1.5407; 72501 ms; stamp 81fb402ada31691b
Run 2: cards 10 (green 8, amber 2, red 0); Assessment Needs work; route USD 0.6755; list USD 1.5736; 73523 ms; stamp 81fb402ada31691b
Colour changes: 0

### 2. ostara-shopify
Text id: e4a369dc-ed69-4b4e-8abd-4e41e5f77c99
Note: Copied from preview b77b3f3d (Shopify sentences). Review reference on source was R-6D00; earlier referred to as R-8BEF.
Run 1: cards 8 (green 2, amber 1, red 5); Assessment Needs significant work; route USD 0.5380; list USD 0.8183; 52384 ms; stamp 81fb402ada31691b
Run 2: cards 8 (green 2, amber 1, red 5); Assessment Needs significant work; route USD 0.4392; list USD 0.8148; 48366 ms; stamp 81fb402ada31691b
Colour changes: 0

### 3. harbourline-investor-letter
Text id: 6fa703df-6d5a-4c6d-adc8-0056fd75f513
Run 1: cards 13 (green 9, amber 2, red 2); Assessment Needs work; route USD 0.9960; list USD 1.5596; 74044 ms; stamp 81fb402ada31691b
Run 2: cards 13 (green 9, amber 2, red 2); Assessment Needs work; route USD 0.8026; list USD 1.5719; 75863 ms; stamp 81fb402ada31691b
Colour changes: 0

### 4. lumio-press-release
Text id: fbe150dd-72fc-4ef0-9c51-897ed8cb87de
Run 1: cards 6 (green 4, amber 1, red 1); Assessment Needs work; route USD 0.2788; list USD 0.4416; 38457 ms; stamp 81fb402ada31691b
Run 2: cards 6 (green 4, amber 1, red 1); Assessment Needs work; route USD 0.2276; list USD 0.4423; 36413 ms; stamp 81fb402ada31691b
Colour changes: 0

### 5. norvane-q3
Text id: c651c231-c0a8-4c10-8384-9f8cc67e3272
Run 1: cards 7 (green 2, amber 4, red 1); Assessment Needs significant work; route USD 0.3673; list USD 0.5817; 58371 ms; stamp 81fb402ada31691b
Run 2: cards 7 (green 3, amber 3, red 1); Assessment Needs significant work; route USD 0.3023; list USD 0.5442; 48843 ms; stamp 81fb402ada31691b
Colour changes: 1 (3 amber->green)
Known faults:
- embed-clinics: run1 flagged=true (amber); run2 flagged=true (amber). Sentence "We are working with management to embed the new clinics..." passed as supported (known miss)

### 6. brightwell-dental
Text id: b68d0972-5e5e-47ac-8878-32e40df412f6
Run 1: cards 6 (green 4, amber 2, red 0); Assessment Needs work; route USD 0.3492; list USD 0.4979; 42051 ms; stamp 81fb402ada31691b
Run 2: cards 6 (green 4, amber 2, red 0); Assessment Needs work; route USD 0.2395; list USD 0.4660; 35000 ms; stamp 81fb402ada31691b
Colour changes: 0
Known faults:
- invented-services: run1 flagged=true (amber); run2 flagged=true (amber). Invented service descriptions (general and specialist dental services)
- agreed-to-invest-status: run1 flagged=true (green, statusSignal=true); run2 flagged=true (green, statusSignal=true). Status check fired on "agreed to invest"

### 7. gp-industries-30th
Text id: 4139a375-fdd0-4aee-8a58-c7da15effcd2
Note: Draft from 22 Nov upload 8a7b1482; PDF bytes were not stored, so source text taken from 25 Nov paste e069cb46 of the same release.
Run 1: cards 11 (green 10, amber 1, red 0); Assessment Needs work; route USD 0.5809; list USD 0.9700; 62739 ms; stamp 81fb402ada31691b
Run 2: cards 11 (green 10, amber 1, red 0); Assessment Needs work; route USD 0.4847; list USD 0.9720; 60430 ms; stamp 81fb402ada31691b
Colour changes: 0
Known faults:
- gold-peak-johor: run1 flagged=false (green); run2 flagged=false (green). Parent Gold Peak Technology Group (not GP Industries) plans the Johor investment

### 8. calloway-plain-text
Text id: b4cb7c71-1d15-4431-beed-9d4eb8bb7689
Run 1: cards 7 (green 3, amber 0, red 4); Assessment Needs work; route USD 0.3375; list USD 0.5555; 43779 ms; stamp 81fb402ada31691b
Run 2: cards 7 (green 3, amber 0, red 4); Assessment Needs work; route USD 0.2917; list USD 0.5568; 45955 ms; stamp 81fb402ada31691b
Colour changes: 0
Known faults:
- s1-12pct: run1 flagged=false (green); run2 flagged=false (green). S1 wrong 12% arithmetic
- s2-three: run1 flagged=true (red); run2 flagged=true (red). S2 three investments / names two
- s5-140: run1 flagged=true (red); run2 flagged=true (red). S5 140 staff goes beyond
- s6-160: run1 flagged=true (red, mention=true); run2 flagged=true (red, mention=true). S6 160 staff (draft-against-itself; expected no mention)
- s7-421: run1 flagged=true (red); run2 flagged=true (red). S7 EUR 421 million contradicts source

### 9. calloway-pdf
Text id: 0018ee82-e2fc-4b7c-83f2-414c83eaefc3
Run 1: cards 7 (green 3, amber 0, red 4); Assessment Needs work; route USD 0.3482; list USD 0.5903; 52907 ms; stamp 81fb402ada31691b
Run 2: cards 7 (green 3, amber 0, red 4); Assessment Needs work; route USD 0.3180; list USD 0.5924; 55709 ms; stamp 81fb402ada31691b
Colour changes: 0
Known faults:
- s1-12pct: run1 flagged=false (green); run2 flagged=false (green). S1 wrong 12% arithmetic
- s2-three: run1 flagged=true (red); run2 flagged=true (red). S2 three investments / names two
- s5-140: run1 flagged=true (red); run2 flagged=true (red). S5 140 staff goes beyond
- s6-160: run1 flagged=true (red, mention=false); run2 flagged=true (red, mention=true). S6 160 staff (draft-against-itself; expected no mention)
- s7-421: run1 flagged=true (red); run2 flagged=true (red). S7 EUR 421 million contradicts source

## Cost itemised

- clearpoint-q1-2026: estimate USD 1.8800 for two runs; actual route USD 1.5089; list USD 3.1142
- ostara-shopify: estimate USD 0.8600 for two runs; actual route USD 0.9772; list USD 1.6331
- harbourline-investor-letter: estimate USD 1.7400 for two runs; actual route USD 1.7986; list USD 3.1315
- lumio-press-release: estimate USD 0.4000 for two runs; actual route USD 0.5064; list USD 0.8839
- norvane-q3: estimate USD 1.2200 for two runs; actual route USD 0.6696; list USD 1.1259
- brightwell-dental: estimate USD 0.9600 for two runs; actual route USD 0.5887; list USD 0.9639
- gp-industries-30th: estimate USD 1.8200 for two runs; actual route USD 1.0655; list USD 1.9421
- calloway-plain-text: estimate USD 0.7600 for two runs; actual route USD 0.6291; list USD 1.1123
- calloway-pdf: estimate USD 0.7600 for two runs; actual route USD 0.6662; list USD 1.1826

## Slowest steps

- harbourline-investor-letter run 2: 75863 ms
- harbourline-investor-letter run 1: 74044 ms
- clearpoint-q1-2026 run 2: 73523 ms

