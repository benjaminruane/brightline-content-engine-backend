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
