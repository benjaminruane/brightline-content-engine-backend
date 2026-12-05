# B660g Part 0

The check is `past-final-sense` on `gpt-5.1-2025-11-13` (`writing-generate`), temperature 0. `senseMessages` in `lib/past-finals-draft.mjs`. It receives the draft, today's sources, and any past text in use. It did not receive the movement-only choice, the word limit, or a rewrite instruction. B660f returned no failures for two different reasons.

Press and exit had no same-investment past text. `completePastFinals` returned before the call, with an empty failure list. Harrow did have a past text. The call ran. The prompt said that if the model could not name a borrowed fact, pass was true and the failure list was empty. It did not have to list each source fact and each sentence first. The Harrow draft's "The fund is a growth equity fund." was not named.

`separatePressReleaseHeadline` flattens the draft, then splits at the first `In` or `On` plus a month and year. "In December 2026" inside the headline matched, so the headline kept that date and a trailing comma and the body started on the next sentence. The live path no longer calls that splitter. A press release returns headline and body, and `layOutPressRelease` places them.

The press brief in `outputTypeGuidance.js` still asks for `[City], [Date]`, `[QUOTE: Insert quote from [Speaker Name], [Title]]`, and `[BOILERPLATE: About [Firm Name]]`. That file is part of the Review stamp, so the sentences stay there. Generate and Rewrite strip them before the drafting model sees the brief. The placeholder guard treats those three as expected, which is why B660f let them through. A bracket of that form is now a check failure.

Items 1 to 4: AGREE. Item 1 is amended in one place: the same check also runs when no past text was selected, which is the call B660f skipped. One call, then one redraft if the list is not empty.

# B660f Part 0

Every step below runs after the drafting model returns, on Generate and on Rewrite, unless noted.

| Step | What it does | Decision |
|---|---|---|
| separatePressReleaseHeadline | Puts the release line, the headline, and the body on separate lines. | KEEP. Mechanical. |
| omitDatelineWhenSourceHasBoth | Removes a `[City], [Date]` placeholder when the source already has both. Generate, press releases. | KEEP. Mechanical. |
| applyStandingDescriptions | Marks a carried passage. It used to also rewrite the sentence. | KEEP the mark. The wording rewrite is removed. |
| draftHouseStyleReport | Spelling, numbers, and house-style substitutions the account chose. | KEEP. House style choices stay. |
| settlePublicDraft | Confidential-figure handling. | KEEP. Out of scope. |
| applyPlaceholderGuard | Refuses a draft that still contains a placeholder. It does not rewrite. | KEEP. |
| ensureStandingDescription | Inserts a description sentence from a past final. | REMOVE. The description is an input to the model. |
| standingDescriptionFromPastSentence | Reads a description out of a past final. It does not edit the draft. | KEEP as an input to the prompt. Not a draft edit. |
| ensureNewsFirst | Moves or inserts a news sentence. | REMOVE. |
| dropInventedDescriptions | Deletes an "is a" sentence the sources do not state. | REMOVE. |
| restoreUnnamedSourceFacts | Puts a source sentence back into a rewrite. | REMOVE. |
| dropCrossCompanySentences | Deletes a sentence about another company, or a currency unit with no figure. | REMOVE. |
| dropUnsupportedFigureSentences | Deletes a sentence whose figures are all absent from the sources. | REMOVE. |
| dropNamedInventions | Deletes a sentence the check named. | REMOVE. |
| fillPastBlank | Replaces a square-bracket blank with a past-final sentence. | REMOVE. |
| speakUpdatePeriod | Rewrites "as at" the reference date into period wording. | REMOVE. |
| omitResultingAmounts | Deletes the landing amount from a percentage sentence, and joins sentences. | REMOVE. |

Items 1 to 4: AGREE.

The removed steps' intent is in the drafting line and in one check. A non-empty failure list runs one redraft. Marks are applied after that. There is no second check.
