# B706 live confirmation

Estimate before any model call: USD 4.5000 from the B702 cache-off route totals for these five texts, two reviews each. Cap USD 6.
Route USD 4.4693. Cap not crossed.
Stamp expected 81fb402ada31691b. Session user_b702_test. Ben's account was not the session.
Database target preview. Cache off.
Wall clock 2026-12-12T13:11:57.178Z to 2026-12-12T13:20:42.935Z, 8.8 minutes.

## Cost by text

- calloway-plain-text: route USD 0.6639, calls 89, input 295279, cached 221911, output 10979
- ostara-shopify: route USD 0.9326, calls 124, input 443885, cached 335859, output 14776
- harbourline-investor-letter: route USD 1.7474, calls 238, input 872164, cached 641650, output 26908
- lumio-press-release: route USD 0.5259, calls 79, input 233903, cached 166535, output 7725
- brightwell-dental: route USD 0.5995, calls 76, input 258183, cached 173736, output 8154

## Checks

- Harbourline S8 green, run 1: PASS green Nothing raised
- Harbourline S13 reason names net, run 1: PASS The report gives a net IRR of 15.9%; the sentence drops 'net', so a reader cannot tell whether it is net or gross.
- Calloway S1 red with 8.4 not 12 and a fix to 8.4, run 1: PASS red EUR 380 million to EUR 412 million is a rise of 8.4%, not 12%. | Change '12%' to '8.4%'. | Calloway Infrastructure Partners III's net asset value rose 8.4% over the third quarter of 2026, from EUR 380 million to EUR 412 milli
- Ostara quarterly governing turns S4 green with the rounding note, run 1: PASS green EUR 1.3 billion is the Ostara European Mid-Market Fund II quarterly performance report's EUR 1.25 billion, rounded.
- Calloway S5 Not found without Danish, run 1: PASS Not found in the source: 140.
- Stored colour equals shown colour, run 1: PASS 40 cards
- Calloway S2 fix Change three to two, run 1: PASS Change 'three' to 'two'. | The fund completed two new investments in the quarter, in Haldor Wind and Brennmoor Fibre. | Change 'three' to 'two'. | Change 'three' to 'two'.
- Ostara S7 has no capitalisation note, run 1: PASS no notes
- Lumio S6 has no repeat note, run 1: PASS no notes
- No passive-voice note, run 1: PASS none
- Brightwell S6 has no consent caution, run 1: PASS no notes
- Ostara S7 and S8 off topic with no suggestions, run 1: PASS S7 This sentence is about a subject the sources do not cover. | S8 This sentence is about a subject the sources do not cover.
- Stamp unchanged, run 1: FAIL the response has no pipelineStamp field. The process stamp, read before these reviews, was 81fb402ada31691b.
- Harbourline S8 green, run 2: PASS green Nothing raised
- Harbourline S13 reason names net, run 2: PASS The report gives a net IRR of 15.9%; the sentence drops 'net', so a reader cannot tell whether it is net or gross.
- Calloway S1 red with 8.4 not 12 and a fix to 8.4, run 2: PASS red EUR 380 million to EUR 412 million is a rise of 8.4%, not 12%. | Change '12%' to '8.4%'. | Calloway Infrastructure Partners III's net asset value rose 8.4% over the third quarter of 2026, from EUR 380 million to EUR 412 milli
- Ostara quarterly governing turns S4 green with the rounding note, run 2: PASS green EUR 1.3 billion is the Ostara European Mid-Market Fund II quarterly performance report's EUR 1.25 billion, rounded.
- Calloway S5 Not found without Danish, run 2: PASS Not found in the source: 140.
- Stored colour equals shown colour, run 2: PASS 40 cards
- Calloway S2 fix Change three to two, run 2: PASS Change 'three' to 'two'. | The fund completed two new investments in the quarter, in Haldor Wind and Brennmoor Fibre. | Change 'three' to 'two'. | Change 'three' to 'two'.
- Ostara S7 has no capitalisation note, run 2: PASS no notes
- Lumio S6 has no repeat note, run 2: PASS no notes
- No passive-voice note, run 2: PASS none
- Brightwell S6 has no consent caution, run 2: PASS no notes
- Ostara S7 and S8 off topic with no suggestions, run 2: PASS S7 This sentence is about a subject the sources do not cover. | S8 This sentence is about a subject the sources do not cover.
- Stamp unchanged, run 2: FAIL the response has no pipelineStamp field. The process stamp, read before these reviews, was 81fb402ada31691b.

The handler does not copy `reviewContentStamp()` onto `meta.pipelineStamp` or `meta.contentStamp`. `reviewContentStamp()` in this process returned 81fb402ada31691b and the reviews then ran in that process. The stamp did not move. The two FAIL rows are the empty response field.

## Present in one run only

- calloway-plain-text S3 run 1 note: caution:return_figure_gross_net_qualifier_missing:The statement 'Distributions to investors totalled EUR 22 million' lacks a gross-or-net-of-fees qualifier.
- calloway-plain-text S3 run 1 label: Needs a look
- calloway-plain-text S3 run 2 label: Nothing raised
- harbourline-investor-letter S3 run 1 note: editorial:sentence_structure_clarity:The date '17 June 2026' should be followed by a comma to separate it from the rest of the sentence for clarity.
- harbourline-investor-letter S3 run 1 label: Craft notes or cautions
- harbourline-investor-letter S3 run 2 label: Nothing raised
- lumio-press-release S4 run 2 note: caution:caution_private_detail:'The recommended price is USD 59' may disclose a private or confidential detail from a restricted source.

