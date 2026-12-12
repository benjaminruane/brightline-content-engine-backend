# B710. Calloway S3 gross-or-net note

Read-only. No product change. No model call. USD 0.

| | |
| --- | --- |
| Card | Calloway S3, "Distributions to investors totalled EUR 22 million." |
| B707 live | `scripts/diagnostic/b707/live.json`, fixture calloway, sentenceId S3. Deployed commit d507698. Judge bucket `none`. Cited passage does not say net or gross. Shown reason is the generic line. Label Needs a look. Tone amber. |
| B706 | Same sentence. Run 1 amber with the generic line and a caution concern. Run 2 green, no concern. `scripts/diagnostic/b706/live.json` runs 0 and 1, cards[2]. |

## What produced the note and the amber

Post-judge code. Not the evidence judge. Not the caution model's own sentence.

The evidence judge left the card quiet. B707 stores `readingNote.bucket` `none` and the note "The source states distributions to investors totalled EUR 22 million in the quarter, in line with the sentence." B706 run 1 stores `sentenceState` `nothing_raised` on the same amber card.

The caution reviewer armed the code. It did not write the sentence on the card. B706 run 1 stores a compliance concern, recorded as `caution:return_figure_gross_net_qualifier_missing`, whose note is the model's words: "The statement 'Distributions to investors totalled EUR 22 million' lacks a gross-or-net-of-fees qualifier." B706 run 2 has no such concern and the card is green. `addedQualifierConcern` in `lib/qc/editorial-compliance-reviewer.mjs` cannot add this concern: `returnReads` only matches a percent IRR. `grossNetQualifierMissing` in `lib/qc/reading-review.mjs` requires the cited text to attach gross or net to a return word. The cited passage does not.

Two code steps then paint the card.

1. Amber. `combinedVerdict` in `lib/qc/combined-verdict.mjs` (lines 95-96) returns state `note_withheld`, tone amber, label "Needs a look", whenever a compliance concern has rule `return_figure_gross_net_qualifier_missing`. It does not look at the cited passage. The evidence state can stay `nothing_raised`. That is the B706 row: sentence state nothing raised, label Needs a look, colour amber.

2. The generic sentence. `applyCardTruth` in `lib/qc/exit-gate.mjs` calls `reasonForRaisedCard` in `lib/qc/card-truth.mjs`. The card is already amber, so `raisedFace` is true. The judge reason only supports the sentence. Line 232 then calls `grossNetSentence` if the concern is present or if `qualifierBeside` finds a word. `qualifierBeside` (lines 179-188) returns empty: the sentence has no IRR, and the cited passage has no net or gross. `grossNetSentence` (line 197) then returns the only copy of this sentence in the repo: "The sentence drops the gross or net qualifier, so a reader cannot tell whether the figure is net or gross." B707's live script copies `card.shownReason` unchanged (`scripts/live/preview-review.mjs`, `detailCards`).

Confirmed by calling `reasonForRaisedCard` locally on the B707 sentence, the B707 excerpt, and that concern code. With the concern, the return is the generic line. Without the concern, it is not.

## The instruction that invited the concern

The displayed sentence is not inside a reviewer prompt. The concern that armed the code is. Both of these texts are hashed into stamp `81fb402ada31691b`. `lib/examples/review-stamp.mjs` lists `complianceRules.js` and `editorial-compliance-reviewer.mjs` in `STAMP_ROOTS`. It does not list `card-truth.mjs`, `combined-verdict.mjs`, `exit-gate.mjs`, or `b602-card-rules.mjs`.

Rule description, `lib/rulebook/complianceRules.js` lines 19-24:

> Return figures (multiples such as '2.5x', IRRs such as '12% IRR', dollar-amount returns, realised returns) presented without a gross-or-net-of-fees qualifier.

That description is what invites a distributions total to be read as a dollar-amount return. The model's B706 note uses the rule's own phrase, "gross-or-net-of-fees qualifier."

The same stamp also tells the reviewer not to raise this case. Compliance meta-rule, `lib/qc/editorial-compliance-reviewer.mjs` line 136:

> Do not raise this when the statement and the source use the same qualifier, or when neither uses one.

Neither the sentence nor the cited passage uses gross or net. Run 1 of B706 raised it anyway. Run 2 did not. A further "do not" in the prompt is the instruction the model already failed once.

## Why B707 R1 did not stop it

R1 limits which net or gross word may be named. It does not refuse the concern, and it does not refuse the generic fallback.

`qualifierBeside` reads only the cited passage, not the rest of the source. The B707 test "net on another fund is not used when the cited passage does not say it of this figure" (`tests/qc/b707-figure-pairing.test.mjs`) asserts that the named form "net IRR of 18%" is absent. That fixture has no compliance concern. When `qualifierBeside` is empty and the concern is present, line 232 still calls `grossNetSentence`, and line 197 still returns the generic sentence.

`withoutStrayPairing` turns a card green only when the judge supported the sentence and the card state is `conflicts` or `not_in_source`. S3's sentence state stayed `nothing_raised`. R1 returns null and leaves the concern in place.

`clearFalseGrossNet` (`lib/qc/b602-card-rules.mjs` line 37) is the line that keeps the concern. If the sentence does not already say net or gross, it returns the card unchanged. A distributions sentence takes that path.

## One-line fix (not applied)

In `clearFalseGrossNet`, replace the early return that keeps the concern:

```javascript
if (!hasWord && !evidenceRaises) return card;
```

with a strip of `return_figure_gross_net_qualifier_missing` when `qualifierBeside(card)` is empty, and set `complianceVerdict` to `clean` when that was the only concern.

And in `reasonForRaisedCard`, do not call `grossNetSentence` unless `qualifierBeside(card)` is set:

```javascript
if (qualifierBeside(card)) return grossNetSentence(card);
```

The first line is what turns S3 green. `combinedVerdict` ambers the card from the concern alone. Drop the concern and the final restamp has nothing to amber, and `reasonForRaisedCard` no longer takes the generic branch. The second line stops the generic sentence if a concern is still present. Neither line is a reading-instruction change.

## Where the fix belongs

A code fix. Not the B709 batch.

B709 moves checks into the evidence judge's instructions. This card's judge bucket was already `none`. The judge did not write the line. The sentence and the amber are `card-truth.mjs` and `combined-verdict.mjs`, which are outside the stamp, so this fix does not by itself move stamp `81fb402ada31691b`. Changing the compliance rule text would move the stamp, and that text already says not to raise the case.
