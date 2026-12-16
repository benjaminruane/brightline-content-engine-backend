# B723. Phrase guards on written review output

Audit only. Claude and Ben decide replacements later. The only guard changed in B723 is the findings text fed to the reviewer's note writer: `consistencyFindingsText` no longer appends "The source supports ...". The craft-note ban itself is unchanged. Export lines that say "The source supports" on a consistency card stay.

Window: `review_state.updated_at` in the 30 days before 16 Dec 2026. Counts are stored markers only. A trim that leaves no marker is marked "not recorded". No review text is quoted here.

Preview: 178 reviews. 74 have a reading object (shown 68, withheld 6).
Production: 67 reviews. 25 have a reading object (shown 25, withheld 0).

## 1. Craft-note ban

File: `lib/qc/craft-note-ban.mjs`. Header cites B444. `writerAttempt` in `lib/qc/reading-review.mjs` withholds the reviewer's note and retries once.

Matches: "the source confirms", "confirms the statement", "verified against the source", "verified by the source", "the figures are verified", "figures are verified", "supported by the source", "the source supports", "confirmed by the source", "confirmed against the source", "aligns with the source", "the source verifies", "evidence confirms", "the evidence check passed", "source confirms".

Protected against a note that asserts the evidence check passed. The file says a bare word such as confirmed, verified, correct, or supported is ordinary editorial English and is not on this list.

Stored firings, refusal field on the reading: preview "the source supports" 4, "supported by the source" 3, "the source confirms" 2. Production "the source supports" 1 (the note was still shown).
Attempt rows, including a first attempt that was retried: preview "the source supports" 16, "supported by the source" 7, "the source confirms" 4, attempts with no reason 9. Production "the source supports" 2, empty 1, no reason 1.
The other phrases on this list: 0 stored in this window.

Proposed replacement: retry the note when it claims the check itself passed. Do not match a fixed sentence. The cards already say what was found.

## 2. Reviewer's note form

File: `lib/qc/reading-review.mjs`, `reviewerNoteFormReason`. Commit d184442e, "B650 reviewer's note in plain words".

Matches: "To fix:" and "the brief". A hit is refused and the note is written again once.

Stored attempt reasons in this window: 0 on preview, 0 on production.

Proposed replacement: the instruction asks for prose. A refused shape is "this is a heading or a label", not those two strings.

## 3. Endorsement list on reader prose

File: `lib/qc/endorsement-phrases.mjs`. Header cites B462. `NOTE_BANNED_PHRASES` in `lib/qc/reading-contract.mjs` is this list. `releaseReaderProse` in `lib/qc/reader-prose-guard.mjs` (header B454) withholds the prose and records silence `reader_prose_withheld` with the phrase. `differenceClause` in `lib/qc/partial-reason.mjs` drops a clause when `endorsementHit` matches. `acceptNote` does not refuse for these words. The comment there is "Approving words are not a refusal."

Matches: confirmed, verified, correct, supported, "confirms the statement", "confirms that", "source confirms", "aligns with", "aligning with", "the draft does not establish", "the draft does not warrant", "the statement treats", "without supporting context", "the statement fails to", "the surrounding draft", "do or do not establish".

Stored `reader_prose_withheld` silences: preview "source confirms" 8, "confirms that" 6, "supported" 3, "correct" 1, "confirms the statement" 1. Production "confirms that" 7, "source confirms" 3, "confirmed" 2. The other phrases: 0 stored.

One preview silence is `note_refused` with reason `endorsing_language`. Current `acceptNote` does not return that reason. The row is a review saved by the older refusal. Production: 0.

Proposed replacement: withhold reader prose when it states a verdict the card does not already state. A word that also appears in the source quote stays. Do not scan for "supported" or "correct".

## 4. Header words

File: `lib/qc/reading-contract.mjs`, `HEADER_BANNED`, used by `headerCopyBanned` / `assertHeaderCopy`.

Matches: verified, confirmed, clean, checked-off, ready-to-send. A hit throws while the header is built.

Not recorded on stored reviews.

Proposed replacement: the header is the card counts. It does not need a word list. A header that is not one of the count sentences is rebuilt from the counts.

## 5. Reassurance sentences

File: `lib/qc/reading-contract.mjs`, `suppressReassurance`. Comment cites B369.

Matches, and only when a fact is `not_found`: "does not change the claim", "does not change what is being claimed", "does not affect the claim", "no change to the claim", "same assertion". Those sentences are dropped. If every sentence matches, the note text is empty.

Not recorded as its own marker. A cleared note can show up only as a changed reading note, which this count did not separate.

Proposed replacement: a recorded miss is the fact row. A sentence that denies that miss is dropped because the fact status says so, which still needs a decision about the sentence. Leave that decision to the note writer, and retry when the note denies a `not_found` fact.

## 6. Internal voice

File: `lib/qc/exit-gate.mjs`, `INTERNAL_VOICE` inside `stripInternalVoice`. The latest git touch of the file is a8c03007, a B619 squash, not the commit that added the list.

Matches: the matcher, the reader, the second check, evidence check, matchExplanations, supportState, displayVerdict, stage N. A matching sentence is dropped. A clause beginning ", as the evidence check" is also dropped. The drop is logged as "[review] dropped a process sentence" or "process clause".

Not recorded on stored reviews.

Proposed replacement: drop a sentence whose subject is the pipeline. The current list is a stand-in for that. A retry that asks for a sentence about the draft or the source replaces the list.

## 7. Length claims in the note

File: `lib/qc/writer-note-length.mjs`, `stripLengthClaims`. Header cites B540. The latest git touch is the B619 squash.

Matches a sentence containing length, word count, word limit, word range, words, "within range", above/over/under/below a range, limit, allowance, or floor, or an "N-word floor".

Not recorded on stored reviews.

Proposed replacement: the length line already states the length. Drop a note sentence only when it states a word count. Leave the bare word "words".

## 8. Note sentences that contradict a card

File: `lib/qc/note-card-consistency.mjs`, `stripNoteCardContradictions`.

Drops a sentence that says overstat, overclaim, goes beyond, not supported, or unsupported when every card is quiet. Drops grounded, well supported, faithfully reflects, or matches the source wording when a card reason says the source does not use, state, or mention the point, or that it goes beyond. Drops "no conflicts", "nothing conflicts", or "sources agree throughout" when a conflict card exists. Drops "stays within the source" or "adds nothing beyond the source" when a beyond card exists.

Not recorded on stored reviews.

Proposed replacement: the note is retried with the card labels in front of it. The fallback lists the cards. Do not scan the finished note for those phrases.

## 9. Note sentences about a quiet card

File: `lib/qc/note-card-consistency.mjs`, `dropNoteSentencesAboutQuietCards`. Comment cites B604 F72.

Drops a sentence that quotes a quiet card and matches: match neither, does not match, mismatch, conflict, wrong, misstat, overstat, not supported, unsupported, use the final, which is final, check which, confirm which, goes beyond, not in the source, needs to be fixed or corrected or reconciled. A sentence that also quotes a raised card stays.

Not recorded on stored reviews.

Proposed replacement: same as item 8. The card state is the verdict. A sentence about a quiet card is the writer's problem to retry, not a phrase scan.

## 10. Opening sentence against the readiness label

File: `lib/qc/note-card-consistency.mjs`, `alignNoteOpenerWithLabel`. Comment cites B605.

When the readiness is "Needs significant work", drops an opener that matches close to final, nearly ready, almost ready, in good shape, ready to go, only minor, just a small. When the readiness is "Ready" or "Minor points to address", drops an opener that matches significant work, substantial rework, major revision, not ready, needs a rewrite, a pass is needed.

Not recorded on stored reviews.

Proposed replacement: the readiness label is computed from the cards. The opener is the writer's sentence. If it fights the label, retry the note. Do not keep a list of near-synonyms.

## 11. Methodology note mentions accuracy

File: `lib/past-finals.mjs`, `mentionsAccuracy`. Commit 5047246a, "B656b: past finals judgement by a capable model".

Matches: inaccuracies, inaccuracy, accuracy, accurate, accurately. The methodology section is replaced with the fallback. Logged as "[past-finals] methodology section mentioned accuracy".

Not recorded on stored reviews.

Proposed replacement: this section says which past texts were used. A judgement of the draft belongs in the reviewer's note. Retry the section when it evaluates the draft, instead of matching those words.

## 12. Methodology note claims the draft used only the source

File: `lib/past-finals.mjs`, `assertsSourceOnly` / `withoutFalseSourceClaim`. Commit 24be7d04, "B657: public texts approximate restricted figures". The function comment says the test is meaning. The test is still three word patterns: a source word, an exclusive word (only, solely, nothing beyond, and similar), and a topic word (figures, facts, draft, and similar). A hit drops the sentence and logs "[past-finals] methodology note claimed only source facts".

Not recorded on stored reviews.

Proposed replacement: the inputs are known. When a public text or a past final was used, a section that claims the draft came only from the source is false because of those inputs. Ask the writer for a flag, or drop the section when those inputs exist and the section says they were not used, without a general word list.

## 13. Action-list and proposal copy

File: `lib/revise-actions/user-copy.mjs`, `findUnshippableUserCopy`. `sweepPublicText` in `lib/revise-actions/run.mjs` replaces the text with a fallback. The latest git touch is the B619 squash.

Matches internal phrases (silent card, the policy, the rule, carve-out, the reviser, the directive, and several rule ids), ticket-shaped ids (B123, PR, R), and hedges (may be, could be, please check, please verify, might, possibly, likely, and similar).

Not recorded on stored reviews. These strings are action-list copy, not the reviewer's note.

Proposed replacement: a proposal without a resulting sentence is withheld. System tokens and ticket ids are a form check and can stay. Hedges are the model declining to decide. Do not scan the explanation for "might" or "please check".

## 14. Claim-verifier explanation

File: `lib/qc/llm-claim-verifier.mjs`, `BANNED_EXPLANATION_SUBSTRINGS`.

Matches: entity, corpus, canonical claim, claim type, pipeline. A hit rejects the explanation. No caller outside that file. Not on the review path that stores `review_state`.

Stored firings: none.

Proposed replacement: keep an explanation only when it talks about the excerpt. Rejecting the words "entity" or "pipeline" is the stand-in. A missing excerpt citation is the check.

## 15. Account banned words on a proposal

File: `lib/qc/proposal-check.mjs`, `introducedBannedWords`. Rejects a proposal that introduces a word the account banned.

`bannedWordHits` on the analysis, reviews with a non-empty list: preview 0, production 0. That field is the draft, not the reviewer's note.

Proposed replacement: keep this. The words are the account's list, not a judgement of meaning.

## 16. Same quoted phrase on two concerns

File: `lib/qc/same-phrase.mjs`, `dropSharedPhrase`. Header cites B498.

An editorial concern that quotes a phrase a compliance concern already quotes is not shown. Silence id `same_phrase`, reason "the same phrase is already on the compliance note".

Stored: preview 7, production 2.

Proposed replacement: this is a form check (the same quoted span twice). It can stay. It does not decide what the sentence means.

## Not phrase guards, counted so they are not mistaken for one

These withholds are stored and are not a word list on the written output.

- `wording_note_withheld`, "a wording note is recorded and not shown": preview 26, production 24.
- `note_rejections`, "disputes were dropped": preview 44, production 18.
- `label_override`: preview 61, production 20.
- `editorial_duplication`, "the duplication judge removed it": preview 7, production 1.
- `source_awareness`, "dropped": preview 2, production 2.

## What B723 changed

`consistencyFindingsText` no longer adds "The source supports" to the text given to the note writer. That sentence was tripping item 1. Item 1 is still in force for anything the writer produces on its own. If both attempts are withheld, the fallback lists each consistency and mixed-message pair (line names and quotes) and the counts. That fallback is not a phrase guard.
