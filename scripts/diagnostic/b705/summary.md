# B705 live check

The deployed preview was on commit 768c21a. The review request was refused with 401 before any model call. Preview AUTH_MODE is on. No Clerk session was available for the B702 test account, and Ben's session was not used. The card checks below were not run. Route USD 0.

Preview: https://brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app
Health commit: 768c21a
Stamp expected: 81fb402ada31691b
Test account named: user_b702_test. Ben's account was not the session: not signed in.
Route USD 0. Cap USD 8. Cap not crossed.
Wall clock 2026-12-12T12:47:09.513Z to 2026-12-12T12:47:49.333Z, 0.7 minutes.

## Cost by text

- calloway-plain-text: route USD 0, calls 0, input 0, cached 0, output 0
- ostara-shopify: route USD 0, calls 0, input 0, cached 0, output 0
- harbourline-investor-letter: route USD 0, calls 0, input 0, cached 0, output 0
- lumio-press-release: route USD 0, calls 0, input 0, cached 0, output 0
- brightwell-dental: route USD 0, calls 0, input 0, cached 0, output 0

## Checks

- Calloway S2 follows the source: FAIL card missing
- Listed notes absent: PASS none of the listed notes
- No note in one run only: PASS none
- Ostara Shopify run 1: FAIL no Shopify cards
- Ostara Shopify run 2: FAIL no Shopify cards
- Harbourline S8 green: FAIL card missing
- Harbourline S13 names net: FAIL card missing
- Calloway S1 red with 8.4 not 12: FAIL card missing
- Ostara quarterly governing turns S4 green with the rounding note: FAIL not run
- Stamp unchanged: FAIL no stamp

## Notes present in one run only

None.

