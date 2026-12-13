# B712 live checks

Estimate before any model call: USD 4.13. Cap USD 6. Cap not crossed.
Route USD 4.238008. List was not on the response and was not stored.
Health commit b99c19b. Expected b99c19bb.
Test user user_3NNKfbKM5XNd6JicZRhJE0H0BIq. Part B database preview. Part B cache off.
Wall clock 2026-12-13T06:39:35.106Z to 2026-12-13T06:47:58.636Z, 8.4 minutes.

## Cost by text

- gp-industries-30th: route USD 0.655927, list USD 0, calls 72
- norvane-q3: route USD 0.348868, list USD 0, calls 44
- brightwell-dental: route USD 0.295105, list USD 0, calls 37
- calloway-plain-text: route USD 0.6918, list USD 0, calls 92
- harbourline-investor-letter: route USD 1.709592, list USD 0, calls 242
- lumio-press-release: route USD 0.536716, list USD 0, calls 80

## Checks

- GP S8 goes beyond the source on firmness: FAIL S8 S8 bucket none label Nothing raised. Expects card S8 bucket none. The source states Mr Lo sees potential for both GP Industries and its parent to scale significantly in Johor in the next five years, in line with the sentence.
- Norvane S5 to S7 reasons name only what is wrong: FAIL S5 is quiet and says only that the source supports the sentence. S6's shown reason is the off-topic line. S7 recites EBITDA growth, clinic count and patient volumes, which are not the problem, then adds "Nothing in the source addresses this."
- Brightwell reasons name only what is wrong: FAIL S6 is about the chief executive and also recites that the capital will fund practice acquisitions and digital imaging. S5 recites the capital use before naming the added focus on diagnostic capabilities and patient experience.
- No consent caution on Brightwell S6: PASS S6 notes none
- No style remark in any evidence reason: PASS none
- No gross-or-net caution on Calloway S3: PASS run 1 no gross or net note; run 2 no gross or net note
- Harbourline S3 comma note is the same in both runs: PASS The same comma note is on both runs. The note still fires. A comma after the date does not change who did what.
- No privacy caution on Lumio S4: FAIL run 1 caution_private_detail: The statement 'The recommended price is USD 59' includes a price detail from a source marked as restricted, which may be confidential. | run 2 caution_private_detail: The statement 'The recommended price is USD 59' includes a price detail from a source marked as restricted, which may be confidential.
- Any passive-voice note appears in both runs or neither: PASS run 1: (none). run 2: (none).

## Present in one run only

- calloway-plain-text S1 run 2 note: house:numeric_range:The statement uses 'from EUR 380 million to EUR 412 million' for a range. Numeric ranges should be written with a hyphen and the unit stated once.
- calloway-plain-text S7 run 2 note: editorial:growth_period:The statement 'With net asset value of EUR 421 million at quarter end' does not specify the period for the net asset value growth.
- harbourline-investor-letter S12 run 1 note: editorial:growth_period:The statement 'At 30 June 2026 the fund's net asset value stood at EUR 652 million' does not specify the period over which the net asset value is measured.
- harbourline-investor-letter S12 run 2 note: editorial:growth_period:The statement 'At 30 June 2026 the fund's net asset value stood at EUR 652 million' does not specify the period over which the net asset value was measured.
- harbourline-investor-letter S13 run 2 note: house:percentage_notation:The percentage is written '15.9 percent'. Write it with %.

