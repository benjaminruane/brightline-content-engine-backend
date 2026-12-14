# B720. Design that clears the Consistency bar

A, B1, and B2 failed. This file is the design tested after that, on the pairs gpt-4o-2024-08-06 had already proposed. No product code.

## What each failed approach got wrong

A, one call on claude-opus-4-7, did not hold a shape. Fixture 1 and ClearPoint and Lumio came back as `{}`. Fixture 5 came back with an empty pairs array, so the planted clash was missed. Fixture 5b was clean on one run and flagged on the other. Fixture 7, which must stay clean, was flagged both runs: "on track for its 2026 targets" against "Some targets may slip slightly". Harbourline nested the array, so the run was not reviewed.

B1's verifier, the question in the spec on gpt-4o-2024-08-06, treated real clashes as aspects the draft does not name. It dropped fixture 1 ("different aspects of the portfolio's performance"), fixture 2 ("on track in some areas but behind in others"), and fixture 5 ("different aspects of the quarter"). It did drop fixture 5b and ClearPoint, and it kept Calloway.

B2's verifier, the same question on claude-opus-4-7, held the bar except fixture 5. It dropped fixture 5b and ClearPoint for the right reason, and it kept planted 1, 2, 3 and Calloway. On fixture 5 it invented aspects the lines do not name. It called "It was a strong quarter for the portfolio" the operating performance, and "It was a difficult quarter for the portfolio after that write-down" the reported result. Those words are in the sentences around the pair. They are not in the two lines.

## First follow-up, C, failed

C told the verifier to use only the subject, period, and aspect the line itself names, and that a cause does not make both lines true while they still name that subject. It kept planted 1, 2, 3, and 5, dropped ClearPoint, and kept Calloway. It flagged fixture 5b on both runs.

On fixture 5b the lines do name the aspects: "Operationally" and "returns". Run 1 saw that and then decided "a difficult one" put the verdict back on the whole quarter. Run 2 started with False, then corrected itself to True. The scorer used the opening word, so the pair was kept. The model's own correction is in `probe.json`.

C cost USD 0.167280, 21 calls. Mean added cost with the find call USD 0.008511 per review, 3.8 seconds.

## Design D, tested, pass

Same find call as today: gpt-4o-2024-08-06, temperature 0, the B719 round 2 wording, one pair object with kind `fact` or `judgement`.

Then one verification call per bound pair, on claude-opus-4-7. Temperature omitted, because that model rejects it. The call gets the whole numbered draft and the two full lines.

The question:

Read the whole numbered draft. Judge only the two lines named below.

For each line, quote the subject, the period, and the aspect using only words from that line. If the line names an aspect, the judgement is about that aspect. A pronoun that points at the period does not cancel the aspect. Do not borrow an aspect from any other sentence. If the line names no aspect, the judgement is about the subject as a whole.

Can both lines be true at the same time?

Both can be true when the lines name a part and the whole, when the two lines name different aspects and the text says how those views fit together, when they name different periods, or when one is a more cautious view of the same thing.

Both cannot be true when both lines judge the same subject, the same period, and the same aspect in opposite ways. A cause that leaves both lines on that same subject and aspect does not make them both true.

Name each line's subject, period, and aspect, and give one sentence of reason. The last line of your answer must be only the word true or only the word false.

Keep the pair only when that last line is false. The model decides the meaning. The question contains no list of words or phrases for the code to match against the draft.

Why this should pass, and did: fixture 5's two lines both name the portfolio's quarter and name no narrower aspect, so the write-down is a cause and the pair stays. Fixture 5b's lines name "Operationally" and "returns", so both can be true. ClearPoint's lines name the company and a division. Calloway's three pairs name the same subject, period, and aspect with two versions. The finder already proposes those pairs, and it proposes nothing on the clean texts that must stay quiet, including the hedge.

### D, both runs

| Text | Expect | Run 1 | Run 2 |
|------|--------|-------|-------|
| 01 strong / difficult | flagged | flagged | flagged |
| 02 on track / behind plan | flagged | flagged | flagged |
| 03 execution | flagged | flagged, plus one further pair | flagged, plus two further pairs |
| 05 strong / difficult, write-down | flagged | flagged | flagged |
| 04 balanced margins | clean | clean | clean |
| 05b reconciled | clean | clean | clean |
| 06 two investments | clean | clean | clean |
| 07 hedge | clean | clean | clean |
| 08 outlook next year | clean | clean | clean |
| ClearPoint | clean | clean | clean |
| Ostara | clean | clean | clean |
| Harbourline | clean | clean | clean |
| Lumio | clean | clean | clean |
| Northwharf | clean | clean | clean |
| Calloway | three fact pairs | three fact pairs | three fact pairs |

Pass.

Fixture 3's further pairs are clashes in that planted paragraph: the depots finished on the timetable against slipped past it, and customer service held up against fell. Run 1 returned those two clauses as one pair. Run 2 returned them as two pairs. The required pair was there both runs.

Verifier reasons, last line true or false:

Fixture 5, both runs, kept. "Both lines judge the same subject (the portfolio) over the same period (the quarter) as a whole, in opposite directions; the write-down cause does not reconcile them since neither line restricts itself to an aspect." Last line false.

Fixture 5b, both runs, dropped. "The two lines name different aspects of the same period, operational performance versus returns, and the draft explains how they fit together." Last line true.

ClearPoint, both runs, dropped. "L2 describes total company revenue growth while L4 describes revenue growth of one division contributing to that total." Last line true.

Calloway, both runs, kept. 12% against 8.4% for the same quarter. EUR 412 million against EUR 421 million at the same quarter end. Haldor Wind against Haldor Energy. Last line false on each.

## Cost and seconds

D verifier route USD 0.151215, 21 calls. With the find call, mean on this set USD 0.007975 per review and 3.5 seconds.

A review that proposes no pairs stays at the find call, about USD 0.003 and about 1 second on these texts. Each pair adds one claude-opus-4-7 call of about USD 0.007 and about 3 seconds.

Cap at the start of D was USD 0.726797 remaining. Cushion before the calls USD 0.303660. Actual verifier USD 0.151215.

## What it would take to build

One find call, unchanged model and the B719 round 2 wording, still sets kind to fact or judgement.

For each pair the binder keeps, one claude-opus-4-7 call with the question above, the numbered draft, and the two lines. Omit temperature.

Keep the pair when the last line is the word false. Drop it when the last line is the word true. If the last line is anything else, the consistency check is not reviewed. Log that. Do not show the pair, and do not treat the draft as clean.

Fact pairs and judgement pairs take the same two steps. Kind stays whatever the find call set. The screen can keep a separate count for judgement pairs. This design does not choose that label.

Evidence colour does not change. The pairs still reach only the reviewer's note. The labelled-corpus re-score can be skipped.

## The test that proves it

The text set in this probe, two runs, temperature handled as above. The pass bar is the one in the B720 brief. D met it on 14 December 2026. A build is proved by the same set run through the product path, two runs, with the same bar. That is one find call per text plus one verify call per proposed pair. On this set that is about USD 0.24 for 30 reviews.
