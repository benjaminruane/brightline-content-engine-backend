# B706. Number checks after the judge

Read-only. No product code was changed. No model call.

The judge is the reading note: a bucket and a note, stored before any of the checks below. Confirmed in `lib/qc/reading-review.mjs` around the comment that stores the judge's note first. A check is in this list only when it runs after that note and reads, compares, or rewrites a number, percentage, count, range, multiple, date, or band. Stage 2 magnitude matching and supersession run before the judge and are not in the list. `vaguePairs` in `lib/qc/figure-approximation.mjs` feeds the reader prompt before the judge. It is not in the list. Its `nearestPercent` takes the first percent in the source for vague words such as "strong growth".

Unit calls were plain function calls. No model. The probe sentences are invented. They are not a client text.

## How to read a rating

HIGH: the check can turn a correct sentence red or amber by pairing figures that nobody has shown are about the same thing.

MEDIUM: the check can mislabel a card or add a wrong note or a wrong proposed fix.

LOW: it does not do either of those.

## Evidence path

### 1. Percentage arithmetic. HIGH. Fired.

`percentageChangeFault` in `lib/qc/card-truth.mjs`. `applyCardTruth` calls it from `applyExitGate` after the judge's face is restored, and writes state `conflicts` plus a fix.

What it compares: the one percentage in the sentence with the one "from X to Y" pair in that same sentence. It does not read the source.

How it decides they are the same thing: it does not. One percentage and one from/to pair are enough. A second percentage inside the from/to span is ignored. A percentage about something else, outside that span, is treated as the change.

Colour, label, reason: yes. It sets Conflicts with the source and replaces the reason, including when the judge supported the sentence.

Word list: no. Currency tokens and the words from, to, percent.

Example: "Margins rose 4% and revenue grew from USD 10 million to USD 11 million."

Fired: yes. Reason returned: "USD 10 million to USD 11 million is a rise of 10%, not 4%."

A true arithmetic miss does not fire when the percentage matches. "Revenue rose from USD 100 million to USD 108.4 million, a rise of 8.4%." returned null.

### 2. Fixed approximations, bands and hedges. MEDIUM. Fired.

`settleApproximationNote` and `fixedClaims` in `lib/qc/figure-approximation.mjs`, called from `attachReadingView` after the judge note is stored. `elementFound` and `bandHolds` in `lib/qc/b394-elements.mjs` decide whether the wording holds. A failure adds one line. It does not change the judge's bucket, except the public-investment override in item 14.

What it compares: a hedged figure or a band phrase in the sentence with figures in the source.

How it decides they are the same thing:

- A band ("more than doubled", "double-digit", "a majority", and the other phrases in `bandElements`) holds if that phrase is in the source, or if any percent in the source is in the band. Any percent. No shared subject.
- The added line for a band cites a percent whose nearby words contain the noun after the phrase (`citeBand`). The first percent is not used when that noun is missing.
- "More than 175" and the other greater-than hedges hold against the nearest source figure of the same unit, with no subject test (`nearestFigure` inside `elementFound`).
- The added line for that hedge is written only when a source number is within 50 percent of the draft number and the two windows share a word of four letters or more (`citeSameFigure`).

Colour: the bucket stays. The line is appended to the note and the shown reason. A green judge stays green, with the line on the card, unless a later check (item 1, item 4, item 5, item 14) changes the colour.

Word list: yes. Band phrases. Hedge words (more than, over, less than, at least). A stop-word list for the subject test.

Example, band: "The company more than doubled revenue this year." Source: "The company reported revenue of 60% of target."

Fired: yes. `fixedClaims` returned "60% does not support more than doubled." `settleApproximationNote` set `addedLine` to that sentence. 60% is a share of target, not a growth rate. The noun "revenue" sits near it, so the line is written.

Example, hedge: "The firm employs more than 175 people." Source: "The firm employs 100 contractors in the warehouse."

Fired: yes. "100 does not support more than 175." The windows share "firm" and "employs". 100 is within 50 percent of 175. Nothing has shown that the contractors are the employee count.

`withoutStrayPairing` drops a stored "25% does not support ..." line when `fixedClaims` would not write that same line. With the judge on none and the reason "The source supports the sentence. 25% does not support more than 175." against a source that only says "Revenue grew 25%.", the call returned green and kept the support sentence. When that pairing line is the whole reason, the same call kept state `conflicts` and cleared the reason. It does not restore green unless a support sentence remains.

### 3. Same-source money with a hyphenated label. HIGH. Fired.

`sameSourceDisagreement` in `lib/qc/same-source-figures.mjs`. The reading contract calls it after the judge and, when it returns, sets state `conflicts` and replaces the reason.

What it compares: money amounts in the source that sit on lines containing the same hyphenated word as the sentence, against the money amount in the sentence.

How it decides they are the same thing: the hyphenated word. The money must begin before the end of that word on the line. "year-end" pairs a year-end revenue with a year-end bonus.

Colour, label, reason: yes. Conflicts with the source.

Word list: no list of metrics. The hyphenated token is the key.

Example: "USD 10 million year-end revenue was recorded." Source lines: "USD 10 million year-end revenue was recorded." and "USD 2 million year-end bonus was paid."

Fired: yes. "The source gives two year-end figures: USD 10 m (line 1) and USD 2 m (line 2). The draft uses the earlier one. Check which is final."

### 4. Billion figures across documents. HIGH. Fired.

`applyMultiSourceFigures` in `lib/qc/b602-card-rules.mjs`, called from `applyB602CardRules` inside the exit gate.

What it compares: the first billion amount in the sentence with every other billion amount it can see in the reason, the source text, excerpts, and the source documents.

How it decides they are the same thing: it does not. Any two documents whose billion amounts differ are a disagreement. A canteen budget and a commitments figure are paired. Rounding (1.25 to 1.3) is recognised, and when the documents disagree the card stays a conflict and asks which source governs.

Colour, label, reason: yes, when this function's result is kept. From a green card with no judge bucket it returned conflicts, `askGoverningSource` true, and "The Quarterly report gives EUR 1.25 billion and the Canteen memo gives EUR 0.4 billion, while the sentence says EUR 1.3 billion."

When the judge bucket is none, beyond, conflicts, or wording, `applyB602CardRules` runs this function and then puts the judge's state and reason back. The colour and the reason stay the judge's. `askGoverningSource` is not put back. The same card with bucket none stayed green and still had `askGoverningSource` true. That is a governing question on a supported sentence, built from unrelated billions.

Word list: the word billion, and the currency tokens.

Example: "The fund is EUR 1.3 billion." Documents: "Commitments are EUR 1.25 billion." and "The canteen budget is EUR 0.4 billion."

Fired: yes, as above.

### 5. Table digit caution. HIGH. Fired.

`tableFigureVerdict` and `applyTableFigureCaution` in `lib/qc/table-figure-note.mjs`. The reading contract calls them after the judge. A judge bucket of none, with every extracted number sitting on a line that contains " | " and a digit, becomes state `note_withheld` and the amber note "This figure was found in a table. Check it is in the right row and column."

What it compares: each number token in the sentence (two digits or more, or a percent) with the text of table rows.

How it decides they are the same thing: the digit string occurs on a table row. A class letter in the sentence can prefer a row. It does not read the row label.

Colour, label, reason: yes. A supported sentence becomes Needs a look.

Word list: no.

Example: "Revenue rose 12% in 2024." Source row: "Headcount | 12% | 2024". Judge bucket none.

Fired: yes. State `note_withheld` and the table note. The row is headcount.

### 6. Dated figures that share a metric word. MEDIUM. Fired.

`laterDatedFigure` in `lib/qc/dated-figure.mjs`. `applyDatedFigureForm` in the exit gate runs only when the card is already a conflict (or beyond with a conflicts bucket), and not when a figure or date is marked not found.

What it compares: a money amount in the sentence with dated money amounts in the source.

How it decides they are the same thing: the nearest of four words in the same sentence: arr, ebitda, revenue, headcount. The date must be within 48 characters. "Store revenue" and "product revenue" are both revenue. A projection or a "versus" comparison is skipped.

Colour, label, reason: on a card that is already a conflict, yes. The latest dated amount makes the card green. An earlier amount makes the first card amber and names the later figure. A later card for the same pair becomes green with "The source supports the sentence." A green judge is not entered.

Word list: yes. The four metric words, plus the skip phrases (up from, versus, by 2026, and the rest in `skipped`).

Example: "Store revenue was EUR 10 million." Source: "Store revenue was EUR 10 million as of January 2024." and "Product revenue was EUR 40 million as of June 2026."

Fired: yes. Metric revenue, later figure EUR 40 million as of June 2026, draft is not the latest. The two revenues are different lines of business.

### 7. Differing figures promoted to red. HIGH when the judge left no bucket. Fired on that path. Did not fire when the judge had a bucket.

`promoteFigureDiffToRed` in `lib/qc/exit-gate.mjs`. It returns immediately when the judge bucket is none, wording, beyond, or conflicts.

What it compares: numbers already written in the reason. It does not read the source.

How it decides they are the same thing: the reason contains two numbers and a word such as differ, more than, less than, instead of, versus, or "not" plus a digit. Or the judge bucket is already conflicts and a disputed element contains a digit. The second case does not run when the judge owns the card, because of the guard above.

Colour, label, reason: yes, on an amber card with no judge bucket. It sets Conflicts with the source.

Word list: yes. The difference words above.

Example, no judge note: sentence "The fund holds more than 20 stores." Reason: "The source gives more than 20 stores and the sentence says 2019." State was note_withheld.

Fired: yes. State became conflicts, branch figureDiff. 20 and 2019 are not the same thing.

The same card with judge bucket beyond did not take figureDiff. State stayed the judge's (beyond).

### 8. Figure correction proposal. MEDIUM. Fired.

`attachFigureCorrection` in `lib/qc/exit-gate.mjs`, then `guardCardProposals`. It runs on a conflict or a not-in-source card that has a figure. It calls `applyConflictProposal` in `lib/revise-actions/conflict-engagement.mjs`. If that returns nothing, a fallback replaces the first million amount in the sentence with the first million amount in the reason, whenever those strings differ and the reason contains the source amount.

What `applyConflictProposal` compares: draft quantities with quantities in the excerpt.

How it decides they are the same thing: same kind of quantity, and name words overlapping by at least 60 percent (`namesMatch`), plus qualifier families (net, gross, inception, and the list in `extractQualifiers`). Two source figures for one draft name produce no pair.

The fallback does not use that test. The first million amount in the reason wins.

Colour: no. It writes the proposed fix.

Word list: the qualifier families, on the main proposer. The fallback has none.

Example, fallback, via `applyExitGate`: sentence "Revenue was EUR 10 million." Reason: "The source says EUR 4 million for the canteen, while revenue was EUR 10 million."

Fired: yes. Proposed change: "Replace 'EUR 10 million' with 'EUR 4 million'." The 4 million is the canteen.

A second call, "Harbourline revenue was USD 10 million in 2024" against an excerpt that states both Harbourline costs of USD 4 million and Harbourline revenue of USD 10 million, returned no pairs.

### 9. Dropped net or gross, using the sentence's IRR number. MEDIUM. Fired.

`reasonForRaisedCard` and `qualifierBeside` in `lib/qc/card-truth.mjs`. On an amber or red card whose reason only says the sentence is supported, it looks for that IRR number near the words net IRR or gross IRR in the excerpt, the source, or the note.

What it compares: the first percentage in the sentence with the same digits near "net IRR" or "gross IRR".

How it decides they are the same thing: the digits occur within about 40 characters of those words. It does not check the fund or the date. If the digits are missing, the first "net IRR" or "gross IRR" in the blob wins.

Colour: no, the card is already amber or red. It replaces the reason.

Word list: net, gross, irr.

Example: "The IRR was 18%." on an amber card whose reason is "The source supports the sentence." Source: "Net IRR was 18% in the other fund. Gross IRR was 12% here."

Fired: yes. "The report gives a net IRR of 18%; the sentence drops 'net'..." The 18% it used is the other fund.

### 10. Growth period note. MEDIUM. Fired.

`findGrowthPeriodNotes` in `lib/qc/growth-period-check.mjs`, applied from the exit gate. House-style note only.

What it compares: a percentage or a multiple in the sentence with a period word in a window around it. It does not read the source.

How it decides this is a growth figure: a cue word in the sentence (grew, growth, revenue, sales, arr, ebitda, profit, earnings, and the rest of `GROWTH_CUE`). "Revenue" is enough. A share that is not a growth rate still matches.

Colour: no.

Word list: yes. The cue list and the period list.

Example: "The fund's revenue share is 12%."

Fired: yes. "Name the period for this growth figure (12%), for example "in the 12 months to October 2010"."

### 11. Numeric range style. MEDIUM. Fired.

`findRangeStyleNotes` in `lib/qc/range-style-check.mjs`, applied from the exit gate. House-style note only.

What it compares: "X to Y" in the sentence with the hyphenated form. It does not read the source.

How it decides this is a range rather than a movement: a verb list (rose, fell, increased, and the rest of `CHANGE_VERBS`) in the preceding words, or "from" immediately before a number. A movement verb that is not in the list is treated as a range.

Colour: no.

Word list: yes. The verb list and the month names.

Example: "Revenue advanced 12 to 15 percent."

Fired: yes. "Write numeric ranges with a hyphen and state the unit once: 12-15 percent." "advanced" is not in the verb list.

"Revenue rose from 12 to 15 percent." did not fire.

### 12. Not-found line for a figure or a date. LOW.

`missingItemsLine` in `lib/qc/exit-gate.mjs`, and `composeBackedAndGapReason` in `lib/qc/b595-card-rules.mjs`. After the judge, a figure, date, or name the reader marked not found is listed when that exact surface is absent from the source. A fuller date is not treated as the short date. A name can be dropped when `nameAppearsInAnotherForm` matches another spelling. That name test is not a number test.

It does not pair two different numbers. "12%" stays not found when the source says "8.4%". The unit call returned "Not found in the source: 12%." That is the surface the reader marked, not a substitute figure.

Colour: no. It adds a line under the judge's reason.

Word list: no, for numbers.

### 13. Public proposal approximation. LOW.

`guardPublicProposal` in `lib/qc/figure-approximation.mjs`, via `guardCardProposals` in the exit gate. On a public card it rewrites an exact million or billion amount in a proposal to the house approximation of that same amount. A figure that already has a hedge is left. It does not look up a different number.

Colour: no.

Word list: the hedge words, used only to skip a figure that already has one.

### 14. Restricted investment wording on a public sentence. HIGH. Fired.

`publicInvestmentProblem` in `lib/qc/figure-approximation.mjs`. `attachReadingView` copies it over the judge note, bucket conflicts, before the reading contract. `settleApproximationNote` does the same again.

What it compares: a word in the sentence with the same word in a restricted source, and the absence of that pattern in a published source.

How it decides they are the same thing: the word. IRR, DPI, TVPI, MOIC, or RVPI, with no figure required. "valuation" plus any digit. "invested" plus a currency amount.

Colour, label, reason: yes. The judge's bucket is replaced with conflicts and the note becomes "A public text includes a restricted investment term."

Word list: yes. Those terms.

Example: "The IRR committee met on Tuesday." Restricted source: "Net IRR was 18%." Published source: "The sale completed." Visibility public.

Fired: yes. The committee sentence contains the letters IRR. It states no figure.

### 15. Magnitude, number spelling, bare currency. LOW.

`scanMagnitude` and `scanBareCurrency` in `lib/qc/magnitude-scan.mjs`, and `scanNumberForm` in `lib/qc/number-form-scan.mjs`. The editorial review adds them as notes after the editorial model. They read the sentence only.

Magnitude: an amount of 1,000 million or more, when the account did not choose millions. Note only. The call on "The fund is USD 1,500 million." fired the intended note. It does not compare the amount with a source figure.

Number spelling: a numeral from 0 to the house ceiling, written as the word for that same number. Note only.

Bare currency: a currency word and no digit. Note only.

Colour: no.

### 16. Proposal check on Implement Changes. LOW for colour.

`verifiedProposalEntries` in `lib/qc/proposal-check.mjs` is called from the revise action, not from the exit gate. It accepts a replacement when `elementFound` says that figure is in the source. That is the same nearest-figure test as item 2. It can accept or refuse a fix. It does not set the card colour. The false "100 does not support more than 175" result in item 2 is the same matcher.

## Note and proposal path added in B704 and B705

### 17. B705 number swap in a proposed fix. MEDIUM. Fired.

`sourceSettledSwap` in `lib/qc/note-grounding.mjs`. `groundNotesAndFixes` calls it from the exit gate after `applyCardTruth`. When the editorial fix is not already a phrase from the source, the swap replaces it.

What it compares: a number or a number-word (one through twelve) in the sentence with a different number in the source.

How it decides they are the same thing: at least two shared neighbour words of four letters or more, from the three words before and the three after each number. The highest overlap wins. Equal values are skipped.

Colour: no. It rewrites the suggested fix and can set `evidenceProposal.resultingSentence`.

Word list: the number-words one through twelve.

Example: "The firm opened three shops in Leeds after the review." Source: "The firm opened two shops in Leeds before the review."

Fired: yes. "Change 'three' to 'two'." If three were a different count that happens to sit near the same words, the fix would still be offered.

"Three directors joined the board." against "The firm opened two shops in Leeds." did not fire.

### 18. B704 stray-pairing cleanup. See item 2.

`withoutStrayPairing` removes a pairing line the same-figure check would not write. It is the repair for item 2, not a second pairing. Covered above.

## Word lists that decide meaning after the judge

These are not all number checks. They use a list of words or phrases to decide what a sentence means.

### 19. Consent, keyed on "chief executive". MEDIUM. Fired.

`chiefExecutiveAlreadyInSource` in `lib/qc/note-grounding.mjs`. A caution whose rule is `named_individual_attribution_in_public_content` is dropped when the sentence contains "chief executive" and a two-word capitalised name, and some source sentence contains that name and the phrase "chief executive". The name does not have to be the chief executive.

Colour: no. The caution note is removed. `groundNotesAndFixes` then sets the caution verdict clean when that was the only caution.

Example: sentence "Ann Lee, the chief executive, approved the plan." Source: "Ann Lee met the chief executive." Concern: "Confirm consent has been obtained before naming Ann Lee."

Fired: yes. The function returned true, and `groundNotesAndFixes` dropped the concern. Ann Lee met the chief executive. She is not identified as one.

### 20. A step stated as decided. HIGH. Fired.

`decisionStatedAsMade` in `lib/qc/decision-as-made.mjs`. The reading contract, after the judge, sets state `note_withheld` and the reason "The source recommends this transaction; confirm the decision was taken." when this returns true, unless a figure is already disputed, a table note owns the card, or the gross/net rule owns it. Confirmed at the call site in `lib/qc/reading-contract.mjs`.

What it compares: decision words in the sentence with recommendation words in the source.

How it decides they are the same step: the word lists. Fund numerals must overlap when both sides have one. When either side has no fund numeral, any recommend-word and any committed-word match.

Colour, label, reason: yes. Needs a look, including over a judge who supported the sentence, when the guards above are clear.

Word list: yes. Draft: committed, agreed to invest, agreed to acquire, agreed to commit. Source: recommends, proposes, plans to, seek approval.

Example: "The firm committed to the lease." Source: "The committee recommends the sale of the warehouse."

Fired: yes. The function returned true. The lease and the sale are different steps.

### 21. Transaction-status words. LOW as a meaning override.

`decideTransactionStatus` in `lib/qc/transaction-status.mjs`, called from `applyStatusRuling`. The status question is asked only when the judge's completion word is pending (`judgeLaterStage`). When that flag is false the function returns no status and no fact conflict. The word list does not start the question.

### 22. Passive-voice preference. LOW.

`dropRule` in `lib/qc/note-grounding.mjs` drops a note whose rule id is `active_voice_preference`, with no reading of the sentence. It removes a note. It does not decide what the sentence means, and it does not change the evidence colour.

## What did not fire

- Correct 8.4% from 100 to 108.4. `percentageChangeFault` returned null.
- "Revenue rose from 12 to 15 percent." Range note returned none.
- Unrelated "three" and "two" with no shared neighbours. `sourceSettledSwap` returned null.
- Figure promotion when the judge bucket was beyond. Branch stayed the judge's.
- Two Harbourline amounts in one excerpt, revenue and costs. `applyConflictProposal` returned no pairs.
