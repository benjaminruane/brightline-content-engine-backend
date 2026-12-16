# B722 diagnosis

Read only. No verdict logic was changed.

One Review on the deployed preview, fixture `calloway-mixed`, test user `user_3NNKfbKM5XNd6JicZRhJE0H0BIq`. Review id `8f58265e-71de-4802-be82-ad42990e6aee`. Health `5d4fb23`, version 0.9.17, pipeline v4. Estimate USD 0.50. Cap USD 0.80. Not crossed. Route USD 0.548366. List USD 0.902562. 74 calls, 0 unpriced. Input tokens 229014, cached 161448, output 9167. Wall clock of the call 2026-12-16T12:58:21.753Z to 2026-12-16T13:00:11.346Z (1.8 minutes). Stored as `scripts/diagnostic/b722/live.json`.

A local extract of the same draft and source, with no model call, is cited below where the live card and the matcher agree.

## A1. Headline 12% stayed green, and the summary says Wording: 1 note

What the run did. S1 sentence state is `nothing_raised`. The card label is Craft notes or cautions, from an editorial `growth_period` note, not from the evidence colour. The judge's bucket is `wording`. The note text is: "The source gives NAV of EUR 412 million at 30 September 2026 against EUR 380 million at 30 June 2026, which is an increase of about 8.4%, not 12%. This is a different quantity for the same period." Silences: `label_override` from applyReaderDecides, Conflicts with the source to Nothing raised; `note_rejections` reason `wording_never_disputes`; `wording_note_withheld`. The cited passage is the NAV sentence with EUR 412 million and EUR 380 million. The fact row says `12%` matched and `Calloway NAV` not found.

Why the percentage check did not fire. `percentageChangeFault` in `lib/qc/card-truth.mjs` returns null unless the statement itself contains exactly one "from X to Y" pair. The headline has a percent and no from/to, so the function returns null before it reads the cited passage. `applyCardTruth` in `lib/qc/exit-gate.mjs` writes a conflicts face only when that function returns a fault. A local call with the headline and the cited passage returns null. The endpoints in the passage are never consulted.

Why the card was free to go green. The fact matcher marked `12%` matched. A local `buildFacts` on the headline finds that match on the source line "Net IRR since inception was 11.6% at 30 September 2026." `valuesTie` in `lib/qc/b394-elements.mjs` treats a whole-number percent as tied when the source percent, rounded to the draft's zero decimal places, equals the draft number. 11.6 rounded to 0 places is 12. So 12% is "found" against a different quantity. `Calloway NAV` is a name and is not found. `statementVerdict` does not set `not_in_source` for a missing name when the bucket is wording. `figureOrDateMiss` is false because the only figure is matched. `applyReaderDecides` in `lib/qc/shown-verdict.mjs` may then move a conflicts label to Nothing raised. `acceptNote` in `lib/qc/reading-contract.mjs` rejects every dispute on a wording bucket as `wording_never_disputes` and keeps the note. `applyReadingContract` stores it as `wordingNoteWithheld` and does not put that bucket on the reading note used for the verdict.

Why the summary says "Wording: 1 note". `heldBackItems` in `src/modules/reading/heldBackLine.js` lists every quiet card (`nothing_raised`) that carries `wordingNoteWithheld`. The summary labels that list with `wordingGroupLabel`, which is "Wording: N note(s)". The withhold is what puts the note in that field. The summary is a second reader of the same field. On this run the card reason also still contains the sentence, because `evidenceLine` is built from the note text before the wording blank. The summary line is not a leak past a filter. It is the held-back list doing what it was written to do, on a disagreement that should not have been filed as wording.

Proposed fix. When the sentence states one percent and does not itself contain from/to, `percentageChangeFault` may use the single from/to pair in the cited passage, and only when both endpoints are in that passage. A mismatch writes conflicts, as B704 already does when the from/to is in the sentence. Separately, a whole-number percent must not tie to a finer source percent merely because rounding to zero decimals collides. 11.6 is not 12. That is a comparison rule, not a word list. The arithmetic result is the one that names the 8.4% disagreement. The tie fix stops the fact row calling 12% found.

What it would move. S1 leaves the quiet wording path. The card becomes a conflict on the percentage, and it drops out of "Wording: 1 note" because a loud card is not held back. No other sentence in this draft states a bare percent against a from/to that lives only in the passage, so this run's other cards do not move from the arithmetic change. The tie rule can move any whole-number percent that today matches a source percent within half a point. That is a wider fact-status change and should be measured on the replay set before it ships.

Replay gate. Yes for both parts. The shown verdict and the fact status change. Paid re-score. No, if the cited passage is already on the card, which it is on this run. The judge prompt does not change.

## A2. The correct NAV sentence is red

What the run did. S3, "NAV rose 8.4% in the quarter, from EUR 380 million at 30 June to EUR 412 million at 30 September." Bucket `none`. Sentence state `not_in_source`. Label Not in the source. Reason begins with the judge's support and ends "Not found in the source: 8.4%." Facts: `8.4%` not_found, `EUR 380 million` matched, `30` not_found, `June` matched, `EUR 412 million` matched, `30` not_found, `September` matched. A local `buildFacts` on the same sentence against the fixture source returns the same seven rows.

Which code sets `not_in_source`. `statementVerdict` in `lib/qc/statement-verdict.mjs` returns `not_in_source` on the first figure or date whose status is `not_found`, whatever the note says. `8.4%` is that figure. The two bare `30` facts would keep the card red even if `8.4%` were cleared. `applyReaderDecides` keeps `not_in_source` when `literalNotFound` is true, so a clean bucket cannot turn this card green.

Why the dates split. `collectDates` accepts "30 June" only when a four-digit year follows (`lib/qc/b394-elements.mjs`, the day-month-year pattern). "30 June" and "30 September" have no year in the sentence, so they are not dates. `30` is then a figure and is not in the source. `June` and `September` are names. `NOT_A_NAME` is built by splitting `MONTH` on spaces, and `MONTH` is one pipe-separated string, so the month names are not in the set. The words occur in the source, so the names match. The day is left behind as a missing figure.

How this squares with B707 R2. R2 says a clean reading is not turned red, except wrong percentage arithmetic when both endpoints are in the cited passage. That exception is `percentageChangeFault`. On this sentence the percent is right: 380 to 412 is 8.421..., which rounds to 8.4 at one decimal place, so the function returns null and writes nothing. It never marks a derived percent as found, and it never clears `not_in_source`. `withoutStrayPairing` will not clear the card either, because `realMiss` is true while any figure, date, or name is not found. R2 paints red for a wrong percent. It does not paint green for a right percent the matcher missed.

Proposed fix. Treat "30 June" and "30 September" as one date when the day and the month are present, including when the year is only in the source. The date parser already knows the month names. The year requirement is what splits them. And do not set `not_in_source` for a percent that `percentageChangeFault` accepts when both endpoints are in the cited passage. The judge still decides every other missing figure. No word list.

What it would move. S3 from red Not in the source to the clean reading (bucket none). A sentence whose percent does not match the endpoints stays red by the arithmetic check. A "30 June" with no year becomes a date lookup instead of a missing figure `30` plus a name. Other day-month phrases in the corpus move the same way and belong on the replay gate.

Replay gate. Yes. The shown verdict moves. Paid re-score. No, if both parts stay deterministic and the prompt is unchanged.

## A3. Oxford comma on a two-name apposition

What the run did. S4 is green, bucket `none`, label Nothing raised. House note `oxford_comma`: "Oxford comma: add a comma before \"and\" in this list (two new investments, Haldor Wind, and Brennmoor Fibre). Finding the right spot needs judgement, so there is no automatic fix." A local `scanListCommas` on the sentence returns that note. The quote it captured is "two new investments, Haldor Wind and Brennmoor Fibre".

Which check, and why it misreads. `scanListCommas` in `lib/qc/list-comma-scan.mjs` matches `left, mid and right` and treats the three groups as a list that is missing the comma before "and". Here left is "two new investments", mid is "Haldor Wind", right is "Brennmoor Fibre". `notAList` does not reject a descriptive lead. The sentence is a count and two names, not three items. The style guide's own rule is that two items are not a list.

Why no fix is offered. `withOxfordJudgement` in `lib/qc/convention-scan.mjs` appends "Finding the right spot needs judgement, so there is no automatic fix." and sets `judgement`. The frontend `JUDGEMENT_ONLY_CODES` is only `oxford_comma`, so Fix all and Accept do not apply it. The scan already knows where the comma would go. The note even writes the rewritten list. The judgement flag is what blocks the button, not a missing span.

Proposed fix. Do not raise this pattern from the deterministic scan. Three parallel items (the same shape on left, mid, and right) can still be a missing serial comma. A lowercase lead followed by two capitalised names is an apposition of two items, and the scan stays quiet. Whether some other lead is really a third item is meaning, so the judge decides. No new word list.

What it would move. This house note on S4 goes away. Card colour does not move. Other "lead, Name and Name" sentences lose the automatic Oxford note. "red, white and blue" and "London, Paris and Berlin" still match, because the three parts are the same shape.

Replay gate. No card-colour gate. Unit tests on the scan. Paid re-score. No.

## A4. The reviewer's note fell back to a count

What the run did. Both writer attempts were refused. `writerFeedbackRefusal` is "the source supports". `writerFeedbackStatus` on the finished reading is `shown`. The shown note is "There are 3 consistency issues in the draft. There is 1 mixed message in the draft."

Attempt 1 says the headline should follow 8.4%, that EUR 421 million should be EUR 412 million, and that the source supports Haldor Wind, and it uses the phrase "the source supports" for the percent and for the NAV figure. Attempt 2 uses "the source supports Haldor Wind". The refused text is stored on `writerFeedbackRefused`. The shown text is only the two count sentences.

What the guard checks. `writerAttempt` in `lib/qc/reading-review.mjs` refuses a note when `reviewerNoteFormReason` or `craftNoteEndorsement` returns a phrase. `craftNoteEndorsement` in `lib/qc/craft-note-ban.mjs` matches the literal `/the source supports/i`. It does not read the rest of the sentence. `settleWriterNote` keeps the first reply only when that reply has no phrase. Both replies had the phrase, so the status is `withheld` and the reason is the second reply's phrase.

Why the fallback is only the count. `applyConsistencyToNote` in `lib/qc/consistency.mjs` runs after the writer settles. When the status is `withheld` and any pair exists, it replaces the note with `consistencyNoteSentence` and `mixedMessageNoteSentence` and sets the status to `shown`. Those sentences name a count and nothing else. The pair notes (which line, which quote) are dropped.

The writer is also handed the banned phrase. `consistencyFindingsText` appends "The source supports ${sourceSupports}." on a fact pair that has `sourceSupports`. On this run the 421/412 pair's support is "EUR 412 million at 30 September". The findings text teaches the words the guard then refuses.

Proposed fallback. If the writer note is still withheld, show each pair from this draft: the two line names and the two quotes. Never only the count sentence. Stop putting "the source supports" into `consistencyFindingsText`, so a later writer call is not trained on the banned phrase. The fallback itself does not call a model.

What it would move. The reviewer's note on a withheld writer reply. Evidence colours do not move. A new writer call would be needed only to see whether the model then writes an acceptable full note. That call is not required to ship the fallback.

Replay gate. No, for evidence verdicts. The note text changes. Paid re-score. No for the deterministic fallback. A paid writer call is a separate check, not this diagnosis.

## Not done in this spec

The four fixes above are not applied. Part B changes how Consistency is shown and how lines are named. It does not change `percentageChangeFault`, `statementVerdict`, `valuesTie`, `scanListCommas`, the writer ban, or the writer prompt.
