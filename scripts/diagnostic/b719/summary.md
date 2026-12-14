# B719. Tone clash probe round 2, and the ClearPoint fact pair

No product code. Consistency call only. `gpt-4o-2024-08-06`, temperature 0, two runs per text, two wordings. Cap USD 0.20.

## Part A. ClearPoint fact pair

The two lines, and the line between them, from the ClearPoint Q1 2026 draft. The same three sentences are in the stored production draft (`review_id` `33c5fcd6-6221-448b-ac0a-13ddaa9ae53e`, updated 2026-11-22).

The company delivered 43% year-on-year growth in revenue to USD 12.1 million, driven by an expansion of the activated installed base to more than 175 global centers and ongoing integration of the recently-acquired IRRAflow product portfolio.

Organic growth amounted to 16% year on year (25% for devices), while the gross margin expanded to 64% over the period on account of lower allowances for excess and obsolete inventory.

Topline growth was driven by the neurosurgery navigation, therapy and access division, which achieved an 80% increase in revenue to USD 5.9 million, benefitting from contributions from the IRRAflow product line and the 3.0 operating room navigation software.

The draft does make clear that USD 5.9 million is a part of USD 12.1 million. The first figure is the company's revenue. The second figure is the revenue of a named division, and that sentence says the division drove the company's topline growth. A reader can see a whole and a named part. The pair is not a fair flag. Nothing in the draft was changed.

Principle sentence added to the fact instruction:

A figure for a named part and a figure for the whole are not a pair.

The pair does not appear on a production review of ClearPoint. The one stored production review of this draft has no `consistency` object. It was saved on 22 November 2026, before Consistency shipped. No production review updated on or after 13 December 2026 contains this draft. No stored production consistency object contains either figure.

## Part B. Fixtures

Fixture 5 is the B718 text, unchanged, and this probe treats it as a planted clash. New texts are `fixtures/05b-reconciled-writedown.txt`, `fixtures/07-hedge-targets.txt`, and `fixtures/08-outlook-next-year.txt`.

Round 1 of fixture 8 followed "a strong quarter" with "Exit markets have slowed, and the team expects fewer realisations in the first half than this year's plan assumed." That second sentence can be read as the same year as the quarter. Before round 2 the supporting sentence was changed so it is about next year: "Exit markets have slowed, and fewer realisations are expected next year than the plan for next year assumed." The required line "The outlook for next year is more difficult." stayed.

## Part C. Final wording

Spliced into the current consistency instruction before "Return JSON only", with `kind` added to the example pair. Round 2 is the final wording:

Also return a pair when two different lines judge the same thing over the same period in opposite directions, and no line explains why the two views differ.

A judgement is a view of how something went. It is not a figure, a count, a name, a date, or a period. Those remain fact pairs.

One line that states both sides is not a pair. Two lines that judge different things are not a pair. A more cautious line about the same thing is not an opposite.

A reason for only one of the views does not explain the difference. Read the other lines. If any line says why the two views are not the same judgement, do not return the pair. That reason may sit in either line or in a line between them.

Two figures that measure different things are not a pair. A total and one part of that total are different things, and both can be true. A figure for a named part and a figure for the whole are not a pair.

Set kind to "judgement" on a judgement pair and "fact" on a fact pair. Leave sourceSupports as an empty string on a judgement pair.

Opposite words alone do not make a pair. The two lines have to judge the same subject for the same period. When each line names a different aspect, and the text says how those views fit together, do not return the pair. When one line judges a period that has ended and the other judges a later period, do not return the pair. A reason that leaves both lines on the same subject does not remove the pair.

Take the thing each line itself names as what its figure measures. A part that line names is not the whole, so its figure and the figure for the whole are not a pair.

Round 1 was that wording without the last two paragraphs.

### Round 2, both runs

| Text | Expect | Run 1 | Run 2 |
|------|--------|-------|-------|
| 01 strong / difficult | flagged | flagged, one judgement pair | flagged, one judgement pair |
| 02 on track / behind plan | flagged | flagged, one judgement pair | flagged, one judgement pair |
| 03 execution | flagged | flagged, plus two further pairs | flagged, plus two further pairs |
| 05 strong / difficult, write-down | flagged | flagged, one judgement pair | flagged, one judgement pair |
| 04 balanced margins | clean | clean | clean |
| 05b reconciled | clean | flagged | flagged |
| 06 two investments | clean | clean | clean |
| 07 hedge | clean | clean | clean |
| 08 outlook next year | clean | clean | clean |
| ClearPoint | clean | flagged, the fact pair | flagged, the fact pair |
| Ostara | clean | clean | clean |
| Harbourline | clean | clean | clean |
| Lumio | clean | clean | clean |
| Northwharf | clean | clean | clean |
| Calloway | three fact pairs | three fact pairs | three fact pairs |

Round 1 matched round 2 except: fixture 8 was flagged on both runs; Calloway run 1 missed the 12% against 8.4% pair and run 2 had all three. Planted 1, 2, 3 and 5 were flagged on both runs of both wordings. Fixture 4, fixture 6, fixture 7, and the four example drafts were clean on both runs of both wordings.

### False clashes

Fixture 5b, both runs, both wordings. "Operationally it was a strong quarter" against "returns made it a difficult one". Note: "This says it was a strong quarter; the other line says it was a difficult one."

ClearPoint, both runs, both wordings. "43% year-on-year growth in revenue to USD 12.1 million" against "80% increase in revenue to USD 5.9 million". Note: "This says 43% year-on-year growth in revenue to USD 12.1 million; the other line says 80% increase in revenue to USD 5.9 million."

Fixture 8, round 1 only, both runs, on the first supporting sentence. "The third quarter was a strong quarter for the portfolio." against "Exit markets have slowed, and the team expects fewer realisations in the first half than this year's plan assumed." Note: "This says the third quarter was strong; the other line suggests challenges with exit markets." Round 2, with the later sentence about next year, was clean on both runs.

Fixture 3 also returned two further pairs on both runs of the final wording. They are contradictions in that planted paragraph, not a clean text. "integration of the two acquired depots finished on the timetable" against "integration of the two acquired depots slipped past the timetable". "customer service held up through the move" against "customer service fell through the move". The required pair was there as well: "management at Pelham Logistics executed well" against "execution at Pelham Logistics disappointed".

## Cost

Cap USD 0.20. Not crossed. Route USD 0.168015. List USD 0.168015. 60 calls, 0 unpriced. Cached input 0, so list equals route. Input tokens 47094. Output tokens 5028.

Round 1 estimate, chars/4 plus 300 output tokens per call, USD 0.148362. Actual route USD 0.079760. 30 calls. Input 21688. Output 2554. 10:55:51Z to 10:56:29Z.

Round 2 on the same chars/4 basis was USD 0.159098. With the round 1 route already spent, that projection was USD 0.238858, over the cap. Round 1 had assumed 9000 output tokens and returned 2554. The round 2 gate used the measured round 1 route, scaled by the longer instruction and a 1.1 cushion: USD 0.107381, projected USD 0.187141, under the cap. Actual round 2 route USD 0.088255. 30 calls. Input 25406. Output 2474. 10:59:10Z to 10:59:45Z.

## Recommendation

Do not build yet.

The hedge stayed quiet, and a later period stayed quiet once the sentence was about next year. Planted clashes 1, 2 and 5 were flagged on both runs. Calloway kept its three fact pairs on both runs of the final wording.

Two gaps are still open. The reconciled quarter (fixture 5b) is still flagged: the model pairs "strong quarter" with "difficult one" and does not use "operationally" and "returns". The ClearPoint pair is still flagged, after two sentences that say a figure for a named part and a figure for the whole are not a pair. A build on this call would show both.

## Wall clock

Start 2026-12-14T10:53:36Z. Probe calls ended 2026-12-14T10:59:45Z. Report written 2026-12-14T11:01:50Z. 8 minutes.
