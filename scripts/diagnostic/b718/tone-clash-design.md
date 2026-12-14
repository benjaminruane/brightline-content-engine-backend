# B718. Tone and judgement clashes

Design only. No product code changed. The probe did not pass the bar for a build.

The check would be an extension of Consistency (`lib/qc/consistency.mjs`), on the same call. Flag only when two lines judge the same thing over the same period in opposite directions and no line explains the difference. A balanced line, two different subjects, and an explained shift stay quiet. The screen label is Mixed message. It does not change evidence colour.

## 1. Same call or a separate call

Same call. Consistency is already one `gpt-4o-2024-08-06` request over the whole draft, temperature 0, model key `document-level-review` (`lib/qc/consistency.mjs` lines 11 and 363-407, `lib/qc/model-config.mjs` line 26). The pipeline calls it once from `reviewConsistency` (`lib/qc/pipeline-v4/index.mjs` lines 163-167). Document-level editorial review is a different call on the same model pin (`lib/qc/document-level-review.mjs`). It is not this check.

On the texts in this probe the extended call cost about USD 0.0027 and took about 1.1 to 1.4 seconds (round 1 mean 1428 ms, round 2 mean 1139 ms). The fact-only calls measured on 13 December were in the same band: about USD 0.002 to USD 0.004 and 0.7 to 1.6 seconds (`docs/SPEND_LEDGER.md`, B713). A second call would add that cost and that second again. The three Calloway fact pairs still came back on the extended call, both runs, both wordings. The misses below are precision, not a reason to split the call.

## 2. Output shape

A pair gains `kind`. `fact` is the pair Consistency already returns. `judgement` is the tone clash. The candidate JSON is in `scripts/diagnostic/b718/probe.json` under `addition` (round 1) and `round2.addition` (round 2).

`bindConsistencyPairs` does not read `kind` today. A build would keep a pair only when `kind` is `fact` or `judgement`, and would log and drop anything else. A missing `kind` on a new answer is a drop, not a fact. Pairs already saved have no `kind`. The screen shows those as Consistency, because they were written by the fact-only instruction. That is a read of old snapshots. It is not a default for a new answer.

`sourceSupports` does not apply to a judgement. The instruction tells the model to leave it empty. A build would drop it on `kind: "judgement"` even when the fragment sits in a cited passage, and would log that drop. The marker would not add "The source supports". The clash is between two lines of the draft. A source can agree with either line and still not explain the clash. The probe sent no cited passages, so that drop was not exercised on a real excerpt. Judgement pairs in the probe had an empty `sourceSupports`.

## 3. Screen

The marker uses the same link as Consistency (`src/modules/drafting/ConsistencyMarker.jsx` lines 65-83). The link text is Mixed message. It sits on both lines. The note is the model's own note. No source sentence is added. Evidence colour is not read from the pairs (`lib/qc/consistency.mjs` lines 1-4). The only readers today are the pipeline payload, the summary count, and the reviewer's note.

The count is separate from the consistency count. A shared count would give a tone clash the same weight as a figure clash. Copy: "1 mixed message", or "2 mixed messages". It sits under the consistency count in the summary.

The reviewer's note gets its own sentence, appended the way the consistency sentence is appended (`consistencyNoteSentence` in `lib/qc/consistency.mjs` lines 305-309). "There is 1 mixed message in the draft." "There are 2 mixed messages in the draft."

Notes the probe actually returned, which is the wording to keep:

- Strong quarter against difficult quarter: "This says the third quarter was strong; the other line says the third quarter was difficult."
- On track against behind plan: "This says Northbridge Fund remains on track for 2026; the other line says it is behind plan for 2026."
- Executed well against disappointed: "This says management executed well; the other line says execution disappointed."

## 4. Stamp and re-score

An edit to `lib/qc/consistency.mjs` moves the review stamp. The file is in `STAMP_ROOTS` (`lib/examples/review-stamp.mjs` lines 26-43). Evidence colour does not read the pairs, so a labelled-corpus re-score can be skipped. The corpus score is about evidence labels, not this call.

Saved examples would need regenerating only if the instruction shipped, because the stamp would no longer match. The four example drafts stayed clean of judgement pairs in this probe, so a regenerate would be for the stamp, not because those drafts gained a mixed message. The last regenerate (B716) was list USD 2.931072 and discounted USD 1.671665. Do not spend that on this result.

## 5. Risks

Balanced writing. Fixture 4, one sentence that holds strong revenue and weaker margins, was clean on both runs of both wordings. Fixture 6, praise for one company and criticism of another, was clean on both runs of both wordings. Fixture 5 was not. The closing line says the quarter was difficult after a late write-down, and the lines between them say the write-down took the result the other way. Both wordings still returned a judgement pair, and the unchanged fact instruction returned the same pair with no `kind`. The model is matching the two judgements and not the explanation. No phrase list belongs in code. The limit is the instruction, and two wordings were not enough.

Long texts. The call already reads the whole draft. These texts finished in under 3 seconds. Splitting a long memo would add a call and would create clashes at the split. The ClearPoint miss is not a length miss. It paired "43% year-on-year growth in revenue to USD 12.1 million" with "80% increase in revenue to USD 5.9 million". One figure is the company, the other is one division. The unchanged instruction returned that pair on both runs as well. The tone wording did not create it. A tone build on this call would show that false fact clash on a text the product already treats as clean of evidence flags.

A hedge. The instruction says a more cautious line about the same thing is not an opposite. This probe did not plant a hedge. The four example drafts and the balanced paragraph stayed free of judgement pairs. That does not prove a hedge would stay quiet. A later probe needs one hedge fixture before any build.

## 6. Recommended build

Do not build yet.

The ship bar was that well-written balanced commentary comes back clean, that planted clashes 1 to 3 are flagged on both runs, and that Calloway still returns its three fact pairs. Planted 1 to 3 were flagged on both runs of both wordings. Calloway returned the 12% against 8.4% pair, the Haldor Wind against Haldor Energy pair, and the EUR 412 million against EUR 421 million pair, on both runs of both wordings. The EUR 22 million restatement and the dated NAV figures were not extra pairs. Fixture 4, fixture 6, and the four example drafts were clean. Fixture 5 was not, on either wording, and the current instruction flags it too. ClearPoint was not clean, and the current instruction flags the same two growth rates.

A later probe can start a build only if fixture 5 is clean on both runs and the ClearPoint pair is either gone or written down as the existing fact check, with planted 1 to 3 still flagged and Calloway unchanged. One wording round was used here. A third wording was not run.

When that probe passes, the build is small. Add `kind` to the instruction and the binder in `lib/qc/consistency.mjs`. Drop `sourceSupports` on a judgement and log the drop. Append the mixed-message sentence in the same place as `applyConsistencyToNote` (`lib/qc/reading-review.mjs`). Pass a separate count through `api/analyse-statements.js`, next to `reviewSummary.consistencyCount`. On the screen, `ConsistencyMarker.jsx` and `AssessmentPane.jsx` show Mixed message and the separate count. Callers of the consistency helpers, for that spec: `reviewConsistency` in the pipeline, `applyConsistencyToNote` and `consistencyFindingsText` in the reading review, the summary count in `analyse-statements.js`, and the marker in the frontend. Tests stub `complete` and cover a judgement pair, an explained shift, a balanced line, and a missing `kind` dropped out loud. No labelled-corpus re-score. Live check is this probe's call list, not a full Review. Example reviews are regenerated only after that, because the stamp moves. This probe's round cost about USD 0.065. An example regenerate is about USD 1.67 discounted, from the B716 row, and waits.
