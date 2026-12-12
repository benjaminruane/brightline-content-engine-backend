# B710. Consistency, design pass

Document only. No product change. No model call. USD 0 for this pass. Dollar figures below are estimates from named inputs, or measured review totals already on the ledger. None of them is a Consistency call that has been billed.

Ben's shape, used as given. Consistency is its own dimension, beside evidence, house style, editorial notes, and cautions. It never changes a card's evidence colour. It finds a fact stated twice that cannot both be true: a figure, a count, a name, a date, a period. "Fund" versus "fund" stays with house style. It covers the headline and any top summary lines as well as body sentences. The summary shows a count. Both sentences carry a marker, each linking to the other, with a plain note. When the source settles which version is right, the note says so. The Reviewer's note mentions any consistency issues. The model decides whether two statements are the same fact. Code links and displays. No word list decides sameness.

Pr16 asked for a deterministic half first. This shape replaces that for Consistency. Do not build a word-list matcher.

## 1. Where it runs, and what it costs

One extra model call over the whole draft. Do not fold it into a call that already exists.

| Existing call | Why not |
| --- | --- |
| Evidence judge, `readOne` in `lib/qc/reading-review.mjs`, model `claude-opus-4-7` | One call per sentence. Putting pairs there lets a consistency finding sit in the same response as the evidence bucket. The colour rule is then a hope. It also repeats the draft once per sentence. |
| Document-level editorial, `runDocumentLevelReview` in `lib/qc/document-level-review.mjs`, model `gpt-4o-2024-08-06` | Already one call over numbered sentences. It owns `repeated_information`. The same prompt would be asked to flag a restatement and a contradiction. That is the overlap this dimension has to avoid. Its JSON is one quote, one rule, one sentence, not a pair. |
| Reviewer's note, `writerNote`, same Opus model | Prose `{"note":"..."}`. Pairs do not belong in that JSON. The note should mention issues that code has already accepted, not discover them. |

The new call runs after Stage 1 has ids for every sentence, including dropped non-claims, and after each claim card has its cited passage. Temperature 0. JSON only. Model `gpt-4o-2024-08-06`, the pin already used for `document-level-review` in `lib/qc/model-config.mjs`. Not Opus. Opus is the per-sentence reading note. This job is one structured list on a short draft.

The call sees numbered sentences and, for each claim card, the cited passage already chosen. It does not see the whole source corpus. "The source supports" is filled from those passages, not from a second reading of the documents.

### Cost per review

List rates, `lib/observability.js`: `gpt-4o-2024-08-06` input USD 2.50 per million, output USD 10 per million. A new instruction prefix is not cached, so this estimate uses the list input rate. Route would be lower only after the provider caches that prefix. Token counts are characters divided by 4, not a tokenizer. The instruction allowance is a ceiling of 800 tokens. The document-level template before its rules are inserted is 1,399 characters, about 350 tokens. 800 is above that, not a measured prompt. Output ceiling 250 tokens, enough for a few pairs. Cited passages are budgeted at 40 tokens each.

| Text | Draft tokens | Sentences | Input ceiling | List ceiling |
| --- | --- | --- | --- | --- |
| Calloway plain text | 154 (615 characters, `scripts/diagnostic/b702/fixtures/calloway-draft.txt`) | 7 | 154 + 280 + 800 = 1,234 | USD 0.0056 |
| Ostara plus Shopify | 180 (the B702 draft) | 8 | 180 + 320 + 800 = 1,300 | USD 0.0058 |
| Harbourline letter | 349 (1,397 characters, frontend `harbourline-draft.txt`) | 15 | 349 + 600 + 800 = 1,749 | USD 0.0069 |

Input USD is tokens times 2.50 / 1,000,000. Output USD is 250 times 10 / 1,000,000 = USD 0.0025, added in the list ceiling. Each review is under one cent at this ceiling. Measured review totals these sit on top of, for scale only: Calloway B707 route USD 0.351069, Ostara B707 route USD 0.498095, Harbourline B704 one cache-on review route USD 0.9751.

Added seconds: not measured. The nearest recorded single `gpt-4o` call is the B650 Harbourline IRR replay, 2,879 ms, on a request of about 24,136 characters (`docs/BACKLOG.md`, B650). These three payloads are a few thousand characters. Plan on a few seconds of wall time, one round trip, and do not treat 3 seconds as a measurement. B707's Calloway review was 56,682 ms. This call is sequential with the rest of the review, so it adds its own wait. It does not add a minute.

Folding into the document-level call would add output tokens only, about USD 0.002, and no extra round trip. That saving is not worth sharing a prompt with `repeated_information`.

## 2. Headline and top summary lines today

There is no reliable label for "headline", "key highlights", or "standfirst" on the draft Review sees.

Review receives one `draftText`. Press generate and rewrite return `headline` and `body` as separate fields, then `layOutPressRelease` in `lib/press-dateline.mjs` puts the headline on its own line inside that flat text. After that, Review does not keep a headline field.

Stage 1 (`lib/qc/pipeline-v4/stage1-extract-statements.mjs`) asks the splitter to mark a standalone header as `isClaim: false`. `resolveIsClaim` forces a claim when the line has a digit, a month, or completed / signed / agreed / closed. A headline that states a figure becomes an ordinary evidence card, with no role. A headline with no figure, date, or those verbs can be dropped. Dropped lines are kept on `droppedNonClaims` with `text`, `charStart`, `charEnd`, and the reason text "Not checked as a claim (heading, salutation, or transition)."

Nothing in the pipeline looks for the words "key highlights" or "standfirst" on the draft. `isHeadingOnlyLine` in `lib/qc/relevant-passages.mjs` classifies source lines, not draft summary lines. `isDatelineSentence` joins a place-and-date line to a neighbouring sentence. It is not a summary detector.

Calloway, Ostara, and Harbourline have no headline and no highlights block. They do not show the gap. A press headline or a highlights line would.

Reliable enough for this dimension: no, if the call only sees claim cards. Yes, if the call sees every splitter sentence in order, claims and dropped non-claims, each with a stable id. Do not add a heading word list to decide which lines count. The model sees the draft from the top.

## 3. Output shape and how the screen shows it

The model returns pairs. Code drops a pair it cannot bind. A missing quote is a miss, logged, not attached to a guessed sentence. Same rule as document-level quote-locate: a miss is unplaced, never a silent clean, and never a guessed card.

```json
{
  "pairs": [
    {
      "id": "c1",
      "leftId": "S1",
      "rightId": "S7",
      "leftQuote": "12%",
      "rightQuote": "EUR 421 million",
      "note": "This says EUR 421 million; the first paragraph says EUR 412 million.",
      "sourceSupports": "EUR 412 million"
    }
  ]
}
```

`leftId` and `rightId` are splitter ids. Claim cards keep the ids they have today (`S1` onward). A dropped headline uses the same list, so it has an id even though it has no evidence card. `leftQuote` and `rightQuote` are exact fragments of those two sentences. `note` is one plain sentence that names both versions. `sourceSupports` is optional. Empty when the cited passages do not settle it. When set, it is one of the two quotes.

Code checks, and only these:

- The two ids are different sentences.
- Each quote is contained in its sentence. If not, drop the pair and log it.
- `sourceSupports`, when present, is contained in one of the two cited passages. If not, drop that clause and log it. Do not invent a side. Do not choose a side with a word list.
- The pair is not copied onto `combinedVerdict`, `sentenceState`, or `summaryClass.cardTone`.

Screen, backend is authoritative:

- Review summary. A line of its own, not a row of `assessmentCountLines` in `lib/qc/combined-verdict.mjs` or `src/modules/drafting/assessmentCounts.js`. Those lines are combined states, and combined state is what paints the card. Stamp `consistencyCount` on the review summary. Copy: "1 consistency issue" or "2 consistency issues". Zero is omitted. The line does not change Ready / Needs work.
- Marker. On a claim card, a marker beside the evidence colour, not a new wash. On a dropped headline, the marker is on the draft span (`charStart`, `charEnd`), because there is no card. Each marker links to the other sentence and shows the note.
- Evidence colour on both cards stays whatever the evidence judge set.

### Three notes

Contradiction the source settles. Headline says the NAV rose 12%. A body sentence says EUR 421 million. The cited passage for the body sentence is the source line EUR 412 million.

> This says EUR 421 million; the opening line says the NAV rose 12%, from EUR 380 million to EUR 412 million. The source supports EUR 412 million.

Name drift. The source does not choose, because the draft uses both names and the cited passages do not.

> This says Haldor Energy; the earlier sentence says Haldor Wind.

Same figure, two dates. No pair. The call returns no pair, the count stays off those two sentences, and both cards keep their evidence colour. If the model returns a pair, the build treats that as a fail of the fixture, not as something code should silently delete by comparing the dates itself. Code may drop it only when a quote does not locate. Teaching the model that two dates are not a contradiction is the instruction, not a date parser.

## 4. The existing "repeats information" note

`repeated_information` is already a document-level editorial rule (`lib/rulebook/editorialRules.js`, `DOCUMENT_LEVEL_EDITORIAL_RULE_IDS` in `lib/qc/document-level-review.mjs`). It flags a sentence that restates something already said. The note is an editorial concern. It does not compare two values. B705 drops it when the quoted phrase is not in the draft above that sentence.

`internal_plausibility` is the same sentence only. Its rule text says never compare the statement with another statement. A single sentence that cannot be true of itself stays there.

Consistency is the other case: two sentences, two versions, both cannot be true of the same fact at the same time. An exact restatement is a repeat, not a consistency pair. "Fund" versus "fund" stays `defined_term_capitalisation` (house style). The consistency instruction says so in one line, and the output has no rule id that editorial salvage can pick up. Do not add Consistency to `editorialRules.js`. That file is in the stamp, and a new editorial rule would land in the grey craft bucket through `combinedVerdict`.

## 5. The pipeline stamp

Yes, if it is built as specified. A review would show a new count, new markers, and a Reviewer's note that mentions the issues. `lib/examples/review-stamp.mjs` exists so a change to what a review shows moves the stamp. Add the new instruction file to `STAMP_ROOTS`. That move is the stamp change.

Do not put the instruction in `editorialRules.js` or `reading-contract.mjs` except for one Reviewer's-note sentence. `findingsForWriter` already pastes findings into the note, and `WRITER_FEEDBACK_PROMPT` already says the note may use those findings. That is not enough to rely on. Add one sentence to `WRITER_FEEDBACK_PROMPT`: if the findings include a consistency issue, mention it. `reading-contract.mjs` is already in the stamp, so that sentence moves it too.

Saved examples are stamped. A new stamp needs them regenerated. The last regeneration, B696, four reviews, was list USD 2.816387 and discounted USD 1.833767, ceiling USD 3.00 (`docs/SPEND_LEDGER.md`).

Consistency does not change the evidence judge. It does not need its own labelled-corpus re-score. The last full re-score, B685, was route USD 13.529113 and list USD 26.802052, because the judge's instructions changed. B709 is that kind of change: it edits the judge's reading instructions. Build Consistency in the same round as B709. One stamp, one example regeneration, one evidence re-score. The re-score is B709's. Consistency does not add a second one.

## 6. Test plan

Planted fixtures only. Real Calloway, Ostara, and Harbourline sources stay verbatim. The faults are invented in the draft, per P16.

| Fixture | Draft change | Pass |
| --- | --- | --- |
| Calloway, headline versus body | Add a first line "Net asset value rose 12% in the quarter." Keep the body sentence that says EUR 421 million, and keep a sentence that says EUR 412 million. | One pair. Count "1 consistency issue". Markers on both lines. The note names 12% and the other figure. If the cited passage for the 412 sentence is the source line EUR 412 million, the note says the source supports EUR 412 million. The 421 card stays red for evidence. The new headline line does not become red or amber because of this pair. |
| Name drift | One sentence "Haldor Wind", a later sentence "Haldor Energy", same acquisition. | One pair. Note names both. `sourceSupports` empty unless a cited passage actually contains one of the two names and not the other. Evidence colours unchanged. |
| Not a pair | The same NAV at 30 June and at 30 September, both matching the source. | No pair. Count omits consistency. No marker on either sentence. |

Also, one exact restatement ("EUR 22 million" said twice, same fact) must not be a consistency pair. It may still be `repeated_information`. That is the overlap check.

A pass is all three rows, plus the restatement row, on a stubbed model response in unit tests (USD 0) and on one live review of the planted Calloway variant. The live review is what shows the summary count and both markers. Two runs, because this is temperature 0 on a pinned snapshot but the B706 caution concern still moved between runs. Report both.

Unit tests cover code only: a pair with a quote that is not in the sentence is dropped and logged; a `sourceSupports` value that is not in either cited passage is dropped and logged; a pair does not change `combinedVerdict.tone`.

## 7. Risks

False pairs. Two sentences about different things, or the same figure on two dates, returned as one pair. Limit: the instruction states that two dates of the same measure are not a conflict, and that an exact restatement is not a pair. Code does not try to detect those with a word list. The planted "two dates" fixture is the check. A pair whose quotes do not locate is dropped and logged, not shown.

Cost. One extra `gpt-4o-2024-08-06` call. On these three texts the list ceiling is under USD 0.01. A 3,700-word memo is still one call: draft tokens on the order of 5,000, plus the 800-token instruction ceiling, list input about USD 0.015 before output. Do not send the source corpus. Cited passages only.

Noise on long texts. Many pairs, or pairs the reader cannot see because the sentences are far apart. Limit: show every pair that locates. Do not cap the list and hide the rest. The summary count is the full count. Each marker names the other sentence in the note ("the first paragraph", "the headline"), which the model writes and code shows. Unplaced pairs are logged, not rendered.

Evidence colour. A pair must not be written into `combinedVerdict`. The test that fails the build is a green card turning amber because of a pair.

Overlap with repeats. Kept apart by a separate call, a separate JSON list, and no editorial rule id. The restatement fixture is the check.

## 8. Build order and model

1. Instruction and parser, new file, added to `STAMP_ROOTS`. Model `gpt-4o-2024-08-06`, temperature 0, JSON. No product behaviour until the parser is tested against stubbed responses.
2. Stamp the pairs on the review, off the evidence colour. Summary count. Marker data for both ids, including a dropped headline's character span.
3. Frontend: the count line, the marker, the link. Reviewer's note sentence in `WRITER_FEEDBACK_PROMPT`, and the pairs passed through `findingsForWriter`.
4. Unit tests, then one live pass of the planted Calloway variant, two runs.
5. Land it in the B709 round so the stamp moves once.

Do this after the Calloway S3 code fix, or in the same release, but not inside B709's judge-instruction edit. That fix is `clearFalseGrossNet` and `reasonForRaisedCard`. It is not a reading instruction.

### Cost estimate for the build spec

| Piece | USD | Source |
| --- | --- | --- |
| Unit tests and stubbed parser | 0 | No model call |
| Extra call on a review of these three texts | under 0.01 list | Section 1 ceiling |
| One live pass of the planted Calloway variant, two runs | 0.71 route ceiling | Two times B707 Calloway route USD 0.351069. The planted draft is a few words longer. Cap the two runs at USD 0.90 route. |
| Example regeneration, four saved reviews | 1.833767 discounted, last time | B696. Ceiling USD 3.00. Owed because the stamp moves. Not owed twice if B709 regenerates the same stamp. |
| Labelled-corpus evidence re-score | not this spec's bill | B685 route USD 13.529113. Required for B709's judge-instruction change. Consistency does not add one. |

Consistency's own paid slice, if it ships inside the B709 round: the two planted Calloway runs, cap USD 0.90 route, plus the extra call already inside any B709 review (under USD 0.01). Example regeneration and the evidence re-score are B709's, once.

If it ships alone: those two runs, cap USD 0.90, plus example regeneration, ceiling USD 3.00 discounted on the B696 pattern. No USD 13.53 re-score.
