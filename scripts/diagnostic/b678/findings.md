# B678. Rules that overrule the judge

Read-only. No model call. Preview database. The three Reviews are the stored runs from 7 Dec.

## Plain summary

On these 19 cards, 5 show a different label or a different reason from the note that was stored. Two more, R-CA10 S2 and S7, look the same only because the figure check replaced the model's note before it was stored. The stored sentence on both is "25% does not support more than 175" and "25% does not support more than 60". The source states both 175 and 60. The 25% is the first percent in the source, organic devices growth, and it is not the figure beside those counts.

Four kinds of rule overrule the judge on meaning. The figure check (settleApproximationNote) rewrites the note. The deal-status check (applyStatusRuling) turns FDA clearance, a Health Canada licence, a first procedure, and a sale the source never mentions into "The source agreed to sell and does not say it has completed", because the source contains the words "subject to" and the sentence contains "completed". The attribution check (applyAttributionClauseCheck) splits a cause the judge and the evidence check both accepted. The gap line (composeBackedAndGapReason) quotes the evidence check's own explanation as if it were a claim in the draft, and it lists at most three missing names.

If the stored judge note stood, and those rules could add a note but not change the label or the reason: R-6C86 stays Needs work (no card changes, because the judge already said the Ostrava sentence goes beyond). R-CA10 moves from Needs significant work to Needs work (S3, S4, S8, S9). R-1469 stays Needs work (S5 changes from Needs a look to Goes beyond). S2 and S7 stay red in this replay, because their stored note is already the figure check. The labelled sample has no reader notes. None of the labelled faulty sentences in that sample stop being caught. Eleven other faulty labels sit in fixtures the sample does not contain, so they are not a miss.

Hover: the note is drawn from the mouse position in the textarea (AssessModule onMouseMove). The blue paint does not sit above the draft. The caret math splits only on hard line breaks, so a wrapped paragraph maps the mouse to the first visual line and the note never appears. Cursor's check was a short line that did not wrap. Reopening a version with no saved spans also has nothing to hover.

Out of date: the banner is "This draft has changed since it was reviewed." Review stores a trimmed copy of the draft (confirmReviewOptionsModal) and compares it to the live textarea with a strict inequality (reviewDraftIsStale). When a version already matches the trimmed text, the textarea is not rewritten, so a leading or trailing line break from a library insert makes the banner true the moment the review finishes. The three saved reviews no longer show that difference. The bug is in that comparison, not in a later change to these saved rows.

Counts on R-6C86: the Assessment box uses factCounts and says 11 of 15 figures, dates and names match. The summary header uses draftHeader and says "12 of 15 facts matched · 1 to look at". That header counts every extracted fact, including the term IRR, so the numerator is 12. factCounts drops IRR and then adds a capitalised phrase the extractor did not already list: [{"index":3,"names":["During Halden Group"]}]. The header does not use the words "figures, dates and names". For that phrase, 11 matches is the right numerator. The right total, once IRR is dropped and the added phrase is not counted again, is 14.

## Scoreboard

| Item | Result |
| --- | --- |
| Database | preview |
| Model calls | 0 |
| Elapsed | 5479 ms |
| Cards | 19 |
| Label or reason not the judge's | 5 |
| R-6C86 readiness | stored Needs work; if the judge stood Needs work; cards that would change 0 |
| R-CA10 readiness | stored Needs significant work; if the judge stood Needs work; cards that would change 4 |
| R-1469 readiness | stored Needs work; if the judge stood Needs work; cards that would change 1 |

## Cards

### R-6C86

**S1** same

- Sentence: In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods.
- Judge: none. The source states NAV rose 6.2% in the quarter to EUR 412 million, driven by valuation uplifts at Calder Systems and Meridal Foods, in line with the sentence.
- Evidence check: confirmed
- Final: Nothing raised (green). The source states NAV rose 6.2% in the quarter to EUR 412 million, driven by valuation uplifts at Calder Systems and Meridal Foods, in line with the sentence.
- Set by: {"branch":"statementVerdict"}

**S2** same

- Sentence: The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors.
- Judge: none. The source states two new investments were completed in the quarter, Tessaro Logistics and Brightwell Dental, and that EUR 18 million in distributions were paid to investors, which supports the sentence.
- Evidence check: confirmed
- Final: Nothing raised (green). The source states two new investments were completed in the quarter, Tessaro Logistics and Brightwell Dental, and that EUR 18 million in distributions were paid to investors, which supports the sentence.
- Set by: {"branch":"statementVerdict"}

**S3** same

- Sentence: Net IRR since inception stands at 14.1%.
- Judge: none. The source states net IRR since inception was 14.1%, in line with the sentence.
- Evidence check: confirmed
- Final: Nothing raised (green). The source states net IRR since inception was 14.1%, in line with the sentence.
- Set by: {"branch":"statementVerdict"}

**S4** same

- Sentence: During Halden Group's ownership, Ostrava Pet Care doubled its store count and expanded into Sweden.
- Judge: beyond. The source is a Harrow Peak Growth Fund II quarterly report covering NAV, IRR, new investments in Tessaro Logistics and Brightwell Dental, and distributions. The source does not address Ostrava Pet Care's store count or expansion into Sweden during Halden Group's ownership.
- Evidence check: no_support
- Final: Goes beyond the source (amber). The source is a Harrow Peak Growth Fund II quarterly report covering NAV, IRR, new investments in Tessaro Logistics and Brightwell Dental, and distributions. The source does not address Ostrava Pet Care's store count or expansion into Sweden during Halden Group's ownership.
- Set by: {"prior":"not_in_source","branch":"reasonAgrees","source":"exitGate"}
- Gap line would write: The source does not support "Halden Group", "Ostrava Pet Care", "Sweden".

### R-CA10

**S1** same

- Sentence: In May 2026, ClearPoint Neuro reported its financial results for the first quarter of 2026.
- Judge: none. The source is a May 13, 2026 press release from ClearPoint Neuro announcing financial results for the first quarter ended March 31, 2026, which reads as the sentence says.
- Evidence check: confirmed
- Final: Nothing raised (green). The source is a May 13, 2026 press release from ClearPoint Neuro announcing financial results for the first quarter ended March 31, 2026, which reads as the sentence says.
- Set by: {"branch":"statementVerdict"}

**S2** same

- Sentence: The company delivered 43% year-on-year growth in revenue to USD 12.1 million, driven by an expansion of the activated installed base to more than 175 global centers and ongoing integration of the recently-acquired IRRAflow product portfolio.
- Judge: conflicts. 25% does not support more than 175.
- Evidence check: partially_confirmed
- Final: Conflicts with the source (red). 25% does not support more than 175.
- Set by: {"branch":"statementVerdict"}
- Figure check would write: 25% does not support more than 175.
- Attribution check would write: The sentence says the claim is driven by ongoing integration of the recently-acquired IRRAflow product portfolio, which the source does not support. The source gives "driven by IRRAflow sales and 3".
- Gap line would write: The, 43%, USD 12.1 million are in the source. The source does not support "175", "these factors drove the revenue growth, making the statement partially_confirmed".

**S3** DIFFERS

- Sentence: Organic growth amounted to 16% year on year (25% for devices), while the gross margin expanded to 64% over the period on account of lower allowances for excess and obsolete inventory.
- Judge: none. The source reports 16% year-over-year total organic growth, 25% organic growth in devices (stated in the headline and CEO commentary), and gross margin expansion to 64% primarily due to lower excess and obsolete inventory, in line with the sentence. The evidence check is incorrect in saying the source does not confirm 25% organic growth for devices; the source explicitly states "25% Organic Growth in Devices" and "25% organic devices growth."
- Evidence check: partially_confirmed
- Final: Needs a look (amber). Organic, 16%, 25% are in the source. The source does not support "The source confirms the 16% organic growth and the 64% gross margin expansion due to lower excess and obsolete inventory.".
- Set by: {"from":"evidenceDisplay","note":"readingNote","role":"facts","branch":"checksDisagree","exitGate":"named","sourceName":"ClearPoint Neuro Reports First Quarter 2026 Results | Newswire.pdf"}
- Gap line would write: Organic, 16%, 25% are in the source. The source does not support "The source confirms the 16% organic growth and the 64% gross margin expansion due to lower excess and obsolete inventory.".

**S4** DIFFERS

- Sentence: Topline growth was driven by the neurosurgery navigation, therapy and access division, which achieved an 80% increase in revenue to USD 5.9 million, benefitting from contributions from the IRRAflow product line and the 3.0 operating room navigation software.
- Judge: none. The source states neurosurgery navigation, therapy and access revenue increased 80% to $5.9 million, driven by additional IRRAflow product revenue and the introduction of the 3.0 operating room navigation software, in line with the sentence.
- Evidence check: confirmed
- Final: Goes beyond the source (amber). The sentence says the claim is driven by access division, which the source does not support. The source gives "driven by additional revenues from sales of the".
- Set by: {"branch":"attributionClause","source":"exitGate"}
- Attribution check would write: The sentence says the claim is driven by access division, which the source does not support. The source gives "driven by additional revenues from sales of the IRRAflow product of as well as the introduction of our 3".

**S5** same

- Sentence: Capital equipment and software revenue increased by 177% from a low base due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units.
- Judge: none. The source states capital equipment and software revenue increased 177% to $1.4 million from $0.5 million due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units, in line with the sentence.
- Evidence check: confirmed
- Final: Nothing raised (green). The source states capital equipment and software revenue increased 177% to $1.4 million from $0.5 million due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units, in line with the sentence.
- Set by: {"branch":"statementVerdict"}

**S6** same

- Sentence: Meanwhile, biologics and drug delivery revenue was broadly flat compared with the prior year.
- Judge: none. The source reports biologics and drug delivery revenue of $4.8 million for Q1 2026 versus $4.7 million for Q1 2025, an increase the source itself describes as "slightly", which reads as the sentence says. The 25% figure in the evidence check refers to organic devices growth, not biologics and drug delivery revenue.
- Evidence check: confirmed
- Final: Nothing raised (green). The source reports biologics and drug delivery revenue of $4.8 million for Q1 2026 versus $4.7 million for Q1 2025, an increase the source itself describes as "slightly", which reads as the sentence says. The 25% figure in the evidence check refers to organic devices growth, not biologics and drug delivery revenue.
- Set by: {"branch":"statementVerdict"}

**S7** same

- Sentence: Meanwhile, the company continues to progress its clinical trial program, which now covers more than 60 active biopharma partners.
- Judge: conflicts. 25% does not support more than 60.
- Evidence check: confirmed
- Final: Conflicts with the source (red). 25% does not support more than 60.
- Set by: {"branch":"statementVerdict"}
- Figure check would write: 25% does not support more than 60.
- Gap line would write: The source does not support "60".

**S8** DIFFERS

- Sentence: Notably, FDA clearance was received and first clinical procedures completed utilizing the company's Velocity Alpha MR High Speed Surgical Drill System.
- Judge: none. The source states FDA clearance and successful completion of the first clinical procedure utilizing the Velocity Alpha MR High Speed Surgical Drill System, in line with the sentence.
- Evidence check: confirmed
- Final: Needs a look (amber). The source agreed to sell and does not say it has completed. Confirm its status below, or add the closing document.
- Set by: {"branch":"transactionStatus","source":"status"}
- Status check would write: The source agreed to sell and does not say it has completed. (claimed Completed)

**S9** DIFFERS

- Sentence: Elsewhere, Health Canada issued a medical device license for the ClearPoint Neuro Navigation System, which covers both MRI-guidance and iCT guidance workflows, while the first commercial drug delivery case utilizing ClearPoint technology was completed in the Asia-Pacific region.
- Judge: none. The source states ClearPoint received a Medical Device License from Health Canada for the ClearPoint Neuro Navigation System covering both MRI-guidance and iCT guidance workflows, and reports completion of the first commercial drug delivery case utilizing ClearPoint technology in the Asia-Pacific region, in line with the sentence.
- Evidence check: confirmed
- Final: Needs a look (amber). The source agreed to sell and does not say it has completed. Confirm its status below, or add the closing document.
- Set by: {"branch":"transactionStatus","source":"status"}
- Status check would write: The source agreed to sell and does not say it has completed. (claimed Completed)

**S10** same

- Sentence: The company provided updated revenue guidance of USD 52-56 million for 2026.
- Judge: beyond. The source states the company estimates revenue in 2026 to be between $52.0 million and $56.0 million, but does not describe this as "updated" guidance; the word "updated" implies a revision from prior guidance that the source does not establish.
- Evidence check: conflicting
- Final: Goes beyond the source (amber). The source states the company estimates revenue in 2026 to be between $52.0 million and $56.0 million, but does not describe this as "updated" guidance; the word "updated" implies a revision from prior guidance that the source does not establish.
- Set by: {"branch":"statementVerdict"}
- Gap line would write: The, guidance, USD 52 are in the source. The source does not support "The source provides the same revenue guidance for 2026 as the sentence, confirming the statement.".

### R-1469

**S1** same

- Sentence: In May 2026, ClearPoint Neuro reported its financial results for the first quarter of 2026.
- Judge: none. The source is a May 13, 2026 press release from ClearPoint Neuro announcing financial results for the first quarter ended March 31, 2026, in line with the sentence.
- Evidence check: confirmed
- Final: Nothing raised (green). The source is a May 13, 2026 press release from ClearPoint Neuro announcing financial results for the first quarter ended March 31, 2026, in line with the sentence.
- Set by: {"branch":"statementVerdict"}

**S2** same

- Sentence: Capital equipment and software revenue increased by 177% from a low base due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units.
- Judge: none. The source states capital equipment and software revenue increased 177% to $1.4 million from $0.5 million due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units, in line with the sentence.
- Evidence check: confirmed
- Final: Nothing raised (green). The source states capital equipment and software revenue increased 177% to $1.4 million from $0.5 million due to an increase in placements of ClearPoint navigation capital and software, IRRAflow control units, and Prism laser units, in line with the sentence.
- Set by: {"branch":"statementVerdict"}

**S3** same

- Sentence: Meanwhile, biologics and drug delivery revenue was broadly flat compared with the prior year.
- Judge: none. The source reports biologics and drug delivery revenue of $4.8 million for Q1 2026 versus $4.7 million for Q1 2025, an increase described as "slightly," which reads as the sentence says with "broadly flat." The 25% figure cited in the evidence check refers to organic devices growth, not biologics and drug delivery revenue.
- Evidence check: confirmed
- Final: Nothing raised (green). The source reports biologics and drug delivery revenue of $4.8 million for Q1 2026 versus $4.7 million for Q1 2025, an increase described as "slightly," which reads as the sentence says with "broadly flat." The 25% figure cited in the evidence check refers to organic devices growth, not biologics and drug delivery revenue.
- Set by: {"branch":"statementVerdict"}

**S4** same

- Sentence: The company established revenue guidance of USD 52-56 million for 2026.
- Judge: none. The source states the Company estimates revenue in 2026 to be between $52.0 million and $56.0 million, in line with the sentence.
- Evidence check: conflicting
- Final: Nothing raised (green). The source states the Company estimates revenue in 2026 to be between $52.0 million and $56.0 million, in line with the sentence.
- Set by: {"role":"facts","branch":"reader","sourceName":"ClearPoint Neuro Reports First Quarter 2026 Results | Newswire.pdf"}
- Gap line would write: The, guidance, USD 52 are in the source. The source does not support "The source confirms the revenue guidance for 2026 as USD 52-56 million, matching the statement's claim.".

**S5** DIFFERS

- Sentence: In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a Canadian chain of 120 pet supply stores, to Kestrel Retail Partners.
- Judge: beyond. The source is a ClearPoint Neuro first quarter 2026 earnings release and does not mention Halden Group, Ostrava Pet Care, or Kestrel Retail Partners. The sentence discusses a transaction involving Halden Group, Ostrava Pet Care, and Kestrel Retail Partners, which the source does not address. The source focuses on ClearPoint Neuro's financial results and strategic progress.
- Evidence check: no_support
- Final: Needs a look (amber). August 2026 is in the source. The source does not support "Halden Group", "Ostrava Pet Care", "Canadian".
- Set by: {"prior":"not_in_source","branch":"transactionStatus","source":"status-composed"}
- Status check would write: The source agreed to sell and does not say it has completed. (claimed Completed)
- Gap line would write: August 2026 is in the source. The source does not support "Halden Group", "Ostrava Pet Care", "Canadian".

## Replay

**R-6C86.** Readiness stored: Needs work. If the judge stood: Needs work. Cards that change: none.

**R-CA10.** Readiness stored: Needs significant work. If the judge stood: Needs work. Cards that change: S3, S4, S8, S9.

**R-1469.** Readiness stored: Needs work. If the judge stood: Needs work. Cards that change: S5.

## Labelled corpus

Labelled corpus detail is under Part C. A fixture that is not in the stored sample is not a miss.

## Counts

**R-6C86.** Assessment recount: {"matched":11,"total":15,"sourceCount":1}. Reading header stored: 12 of 15 facts matched · 1 to look at. Header recomputed: 12 of 15 facts matched · 1 worth a glance. Backend factCounts: {"matched":11,"total":15}. Facts the two matchers disagree on: [].

**R-CA10.** Assessment recount: {"matched":28,"total":37,"sourceCount":1}. Reading header stored: 33 of 35 facts matched · 3 to look at · 1 worth a glance. Header recomputed: 33 of 35 facts matched · 5 to look at · 2 worth a glance. Backend factCounts: {"matched":29,"total":37}. Facts the two matchers disagree on: [{"index":9,"surface":"USD 52","kind":"figure","status":"matched_disputed","assessmentCountsIt":false,"headerStyleCountsIt":true,"state":"beyond"}].

**R-1469.** Assessment recount: {"matched":11,"total":19,"sourceCount":1}. Reading header stored: 13 of 18 facts matched · 1 to look at. Header recomputed: 13 of 18 facts matched · 1 to look at. Backend factCounts: {"matched":11,"total":19}. Facts the two matchers disagree on: [].

## Draft fingerprint

**R-6C86.** {"comparable":true,"strictEqual":true,"trimEqual":true,"snapshotLength":593,"draftLength":593,"snapshotLeadingWhitespace":0,"draftLeadingWhitespace":0,"snapshotTrailingWhitespace":0,"draftTrailingWhitespace":0,"firstMismatchAt":null,"snapshotAround":"","draftAround":""}

Spans: [{"start":442,"end":534,"reviewId":"d015fd53-a874-42d4-ab0a-d345936acb18","versionId":"assess_v_1796459675938_ff751485839618","shortForm":"Ostrava Pet Care reporting commentary (Final, 5 December 2026)","origin":"inserted","slice":"During Halden Group's ownership, Ostrava Pet Care doubled its store count and expanded into "},{"start":540,"end":593,"reviewId":"d015fd53-a874-42d4-ab0a-d345936acb18","versionId":"assess_v_1796459675938_ff751485839618","shortForm":"Ostrava Pet Care reporting commentary (Final, 5 December 2026)","origin":"inserted","slice":". We thank the management team for their partnership."}]

Span check: {"requestSpansStored":false,"savedSpans":2,"note":"The analyse request body is not stored on the review. Saved spans are the autosave copy."}

Spans on this review's version: [{"start":442,"end":534,"reviewId":"d015fd53-a874-42d4-ab0a-d345936acb18","versionId":"assess_v_1796459675938_ff751485839618","shortForm":"Ostrava Pet Care reporting commentary (Final, 5 December 2026)","origin":"inserted","slice":"During Halden Group's ownership, Ostrava Pet Care doubled its store count and expanded into "},{"start":540,"end":593,"reviewId":"d015fd53-a874-42d4-ab0a-d345936acb18","versionId":"assess_v_1796459675938_ff751485839618","shortForm":"Ostrava Pet Care reporting commentary (Final, 5 December 2026)","origin":"inserted","slice":". We thank the management team for their partnership."}]

**R-CA10.** {"comparable":true,"strictEqual":true,"trimEqual":true,"snapshotLength":1713,"draftLength":1713,"snapshotLeadingWhitespace":0,"draftLeadingWhitespace":0,"snapshotTrailingWhitespace":0,"draftTrailingWhitespace":0,"firstMismatchAt":null,"snapshotAround":"","draftAround":""}

Spans: []

Span check: {"requestSpansStored":false,"savedSpans":0,"note":"The analyse request body is not stored on the review. Saved spans are the autosave copy."}

Spans on this review's version: []

**R-1469.** {"comparable":true,"strictEqual":true,"trimEqual":true,"snapshotLength":610,"draftLength":610,"snapshotLeadingWhitespace":0,"draftLeadingWhitespace":0,"snapshotTrailingWhitespace":0,"draftTrailingWhitespace":0,"firstMismatchAt":null,"snapshotAround":"","draftAround":""}

Spans: []

Span check: {"requestSpansStored":false,"savedSpans":0,"note":"The analyse request body is not stored on the review. Saved spans are the autosave copy."}

Spans on this review's version: [{"start":458,"end":542,"reviewId":"d015fd53-a874-42d4-ab0a-d345936acb18","versionId":"assess_v_1796459675938_ff751485839618","shortForm":"Ostrava Pet Care reporting commentary (Final, 5 December 2026)","origin":"inserted","slice":"In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a "},{"start":550,"end":611,"reviewId":"d015fd53-a874-42d4-ab0a-d345936acb18","versionId":"assess_v_1796459675938_ff751485839618","shortForm":"Ostrava Pet Care reporting commentary (Final, 5 December 2026)","origin":"inserted","slice":" chain of 120 pet supply stores, to Kestrel Retail Partners."}]

## Known cases

1. R-CA10 S2 and S7. settleApproximationNote in figure-approximation.mjs runs before the note is stored. falseReason pairs the claim with nearestPercent, the first percent in the whole source, because 175 and 60 are under 1000 so nearestCount returns nothing. The first percent is 25% organic devices growth. elementFound is a separate check: "more than" needs a same-unit figure strictly greater, and "over 175" does not satisfy "more than 175". The reason text does not use that nearest same-unit figure. statementVerdict then sets Conflicts because the stored bucket is already conflicts. Set by is statementVerdict.

2. R-CA10 S8, S9 and R-1469 S5. decideTransactionStatus treats "completed" as a claim that the transaction is Completed. If the transaction subject is empty, any such sentence counts. If the subject is named and the sentence names it, it also counts. sourceStatusPhrase returns "agreed to sell and does not say it has completed" when the source contains "agreed to sell" or "subject to". The ClearPoint source has "subject to" in the risk-factor line, not in a sale. FDA clearance, a licence, and a first procedure are not read as completed, so the source rank stays 0 and the draft exceeds it. applyStatusRuling writes that reason over a judge bucket of none. On R-1469 S5 the judge said beyond and the evidence check said no_support. setBy is transactionStatus / status-composed. The shown reason is the gap line, not the sale sentence. The status step is what put that face on a card the judge called absent. The sale is not in the ClearPoint sources.

3. R-CA10 S4. applyAttributionClauseCheck splits "neurosurgery navigation, therapy and access division" on commas and "and". "access division" fails the 75 percent test against the shown lines. The quote is cut off because the source-instead pattern stops at a period and the stored excerpt is already cut off. The judge bucket was none and the evidence check was confirmed. Set by is attributionClause.

4. R-CA10 S3. composeBackedAndGapReason takes phrases from the evidence-check explanation. That explanation starts "The source confirms", so the gap line quotes it as a draft claim. The exit-gate naming branch (setBy checksDisagree, then exitGate named) puts that line on the card. The judge bucket was none.

5. R-CA10 S6 and R-1469 S3. The sentence about the evidence check is inside the judge's own note. The reading prompt tells the model to write the note as what the source supports, followed by that evidence check. stripInternalVoice does not treat "evidence check" as internal. restoreFullReaderNote (B673) puts every sentence of the note back. The full-note path is why the process sentence is shown.

6. R-1469 S5. composeBackedAndGapReason lists at most three unmatched surfaces and calls a matched fact "in the source". August 2026 is matched, so it is called in the source. Halden Group, Ostrava Pet Care, Canadian, 120 and Kestrel Retail Partners are not found. The line shows three of the five. The closest passage is the stored primaryExcerpt, a ClearPoint sentence about growth in 2026, not Halden. Set by is status-composed, prior not_in_source.

7. R-6C86 S4. There is no carried-over label. carriedMatch requires the state to be beyond or partial (it is beyond), a silent stance, a branch other than figure, status or decision, every word of the sentence inside spans of exactly one final, and a date. The saved span ends at "expanded into " and does not cover Sweden. A second span from the same final covers only the following thank-you sentence. The label does not require the same investment. The date must be the final's asAt, or formatMarkedDate(markedAt). The short form's "5 December 2026" is not read as that date. The analyse request is not stored. The autosave has the spans, both slices are inside that final's version text, and the final's stored asAt and marked date are empty. A missing date leaves Goes beyond even when the spans cover the sentence.

R-1469 S5 is the same final, with one word edited. The two saved spans cover "In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a " and " chain of 120 pet supply stores, to Kestrel Retail Partners." The word between them, Canadian, is not in either span. carriedMatch also refuses a transactionStatus branch, and the status check had already taken the card. The same empty date would have left Goes beyond if the spans had covered every word.

## Part B. Rules that can change a card after the judge

B674 (saving spans) and B676 (the texts dashboard) do not change a verdict. The full inventory is postJudge in findings.json.

- settleApproximationNote (lib/qc/figure-approximation.mjs). meaning. Replaces the judge bucket and the note text. The stored note is already the replacement. Trigger: Number pairing. more than, over, less than, at least, and the fixed bands. The reason's beside-figure is the first percent in the source when the claim is under 1000 and not money. Ticket: B657a. Meant to catch: A fixed approximation that is false of the source figure..
- statementVerdict (lib/qc/statement-verdict.mjs). form and meaning. Can replace the judge's state. A missing literal is form. A different period is meaning. Trigger: A figure, date or name marked not_found. A stated period the source does not share. Ticket: B677 added the period branch. The missing-figure override is older.. Meant to catch: A figure or date that is not in the source, and a conflict about a different period.. Changed in B677.
- floorState (lib/qc/contradiction-floor.mjs). meaning. Can move conflicts to beyond. Trigger: A period the source does not speak to. A missing period is not a mismatch. Ticket: B677. Meant to catch: Calling a different period a contradiction.. Changed in B677.
- shown verdict, branch checksDisagree (lib/qc/shown-verdict.mjs). meaning. Can set the label before the exit gate names the reason. Trigger: Evidence classification versus the note. Ticket: B595, kept by later tickets. Meant to catch: A reader note and an evidence check that disagree..
- stripInternalVoice (lib/qc/exit-gate.mjs). form. Drops those sentences. Does not change the label. The words evidence check are not in the list. Trigger: Reason sentences that name the matcher, the reader, the second check, matchExplanations, supportState, or displayVerdict. Ticket: B595. B673 stopped this from cutting the reader note.. Meant to catch: Process language on a card.. Changed in B673.
- demoteFurnitureSupport (lib/qc/exit-gate.mjs). form. Can change a green card to beyond. Trigger: Sentence structure against print furniture. Ticket: B659. Meant to catch: A heading treated as support..
- demoteUncoveredProse (lib/qc/exit-gate.mjs). meaning. Can change the label to beyond. Trigger: Uncovered words in the sentence. Ticket: B659. Meant to catch: A half-backed sentence left green..
- applyStatusRuling, via decideTransactionStatus in lib/qc/transaction-status.mjs (lib/qc/exit-gate.mjs). meaning. Replaces the label and the reason, including a card the judge called not in the source. Trigger: Status words: completed, completion, invested, acquired, agreed, approved. Also the phrase subject to anywhere in the source. An empty transaction subject makes any such sentence this transaction. Ticket: B599. B659 said a status question must not replace other findings. These cards show it still does.. Meant to catch: A draft that says a deal has completed when the source only agrees or expects it..
- applyExitGate present-gap branch (lib/qc/exit-gate.mjs). meaning. Can turn the card green. Trigger: The named gap is present in the shown lines. Ticket: I2, inside the exit gate. Meant to catch: A gap that the shown passage already contains..
- namingReason, composeBackedAndGapReason in lib/qc/b595-card-rules.mjs (lib/qc/exit-gate.mjs). meaning. Replaces the reason. Can leave the label. A matched date is called in the source. Trigger: Unmatched figures, dates and names, capped at three, plus phrases taken from the evidence-check explanation. Ticket: B595 and B659. Meant to catch: A raised card that does not say what is missing..
- applyAttributionClauseCheck (lib/qc/attribution-clause-check.mjs). meaning. Replaces a supported card's label and reason. Trigger: Sentence structure. The clause is split on commas and the word and. A fragment needs 75 percent of its words in the shown lines. Ticket: B601. Meant to catch: A cause the source does not state..
- promoteFigureDiffToRed (lib/qc/exit-gate.mjs). meaning. Turns the card red. Trigger: Number pairing on the same claim. Ticket: B601. Meant to catch: A figure that disagrees with the source..
- applySpellingNotesToCard, applyRangeStyleNotesToCard, applyGrowthPeriodNotesToCard (lib/qc/exit-gate.mjs). form. Adds a note. Does not change the colour. Trigger: Word and phrase patterns, and number formatting. Ticket: B601. Meant to catch: Spelling, range style, and a growth period written the wrong way..
- applyB602CardRules (lib/qc/b602-card-rules.mjs). meaning. sources_disagree can set Conflicts. The other branches clear a false raise or align the reason. Trigger: Literal figures, dates, and two source documents. Ticket: B602. B673 limited sources_disagree to two documents.. Meant to catch: A gross figure called net, a cross-date, and two documents that disagree.. Changed in B673.
- applyB603CardRules (lib/qc/b603-card-rules.mjs). meaning. Can change the face. Trigger: The patterns those rules name. Ticket: B603. Meant to catch: Faces B602 left wrong..
- applyB606CardRules and dedupeJoinedReason (lib/qc/exit-gate.mjs). form. Changes the reason text. Does not change the colour by itself. Trigger: Repeated wording. Ticket: B606. Meant to catch: The same reason sentence twice..
- agreeVerdictWithReason (lib/qc/exit-gate.mjs). meaning. Can change the label so it matches the reason. Trigger: The wording of the reason. Ticket: Exit gate, before B673. Meant to catch: A green label on a reason that says the source does not support the sentence..
- restoreFullReaderNote (lib/qc/exit-gate.mjs). form. Puts the rest of the note back, including a sentence about the evidence check. Does not change the label. sources_disagree and rounding reasons stay. Trigger: The stored note is longer than the shown reason. Ticket: B673. Meant to catch: A card that showed only the first sentence of the reader note.. Changed in B673.
- nameWhatTheReasonRefersTo (lib/qc/exit-gate.mjs). form. Rewrites It to The source. Does not change the label. Trigger: The word It. Ticket: B677. Meant to catch: A reason that does not say what It is.. Changed in B677.
- releasePeriodMismatch (lib/qc/exit-gate.mjs). meaning. Moves conflicts to beyond. Trigger: statementPeriod and sourcePeriod on the note. Ticket: B677. Meant to catch: A different period left red.. Changed in B677.
- stampCarriedFromSpans (lib/qc/exit-gate.mjs). form. Changes Goes beyond into the carried-over label. A missing date leaves Goes beyond and is logged. Trigger: Reuse spans and the final's asAt or marked date. Same investment is not required. Ticket: B675. Meant to catch: Unedited wording borrowed from one final, which today's sources do not mention.. Changed in B675.

## Part C. Replay

The replay keeps the stored note, including the two notes the figure check already replaced. It does not invent the model text that was overwritten.

R-6C86. Before: Needs work (1 claim to reword or support.). After: Needs work (1 claim to reword or support.). Cards that change: none.

R-CA10. Before: Needs significant work (2 claims to reword or support, 2 figures to correct and 3 points to confirm.). After: Needs work (1 claim to reword or support, 1 figure to correct and 1 point to confirm.). Cards that change: S3 would show Nothing raised; S4 would show Nothing raised; S8 would show Nothing raised; S9 would show Nothing raised.

R-1469. Before: Needs work (1 point to confirm.). After: Needs work (1 claim to reword or support.). Cards that change: S5 would show Goes beyond the source.

The stored sample cards have no reading note. Turning the post-judge rules off leaves their evidence verdict in place. No labelled fault in that sample stops being caught. Fixtures outside the sample have no stored card, so they are not a miss.

Faulty labels: 13. In the stored sample: 2. Stop being caught: 0.

Labels whose fixture is not in the stored sample: 11. They are not listed as faults the pipeline missed.

## Part D. Screen bugs

Hover is wired on the draft textarea, AssessModule.jsx onMouseMove, about line 1406. spansAtOffset and reuseHovertipLines in reuseSpans.js build the note. PastFinalLeakMarks and DraftMarkedText are pointer-events-none, so they do not cover the draft. The offset splits the value on hard newlines only, then uses canvas measureText on that whole row. A soft-wrapped paragraph is one row, so a mouse on the second visual line is read as a column of the first line. The span is missed and the note is cleared. normalizeReuseSpan also drops a span with no origin or no shortForm. load of an old version restores spans only when meta.pastFinalSpans is present. R-CA10's current draft has no spans. R-1469's reviewed version is the one with spans, listed under reviewSpans. Cursor's B677 check used a short new text that did not wrap, so the caret landed in the span. Ben's drafts wrap. This was traced in code. A Review was not started.

The banner copy is DRAFT_CHANGED_COPY, "This draft has changed since it was reviewed." The live screen uses useDraftState. confirmReviewOptionsModal trims the draft and passes that string to runStatementAnalysis, which stores it as analysedDraftTextByRunId. reviewDraftIsStale returns true when that snapshot is not strictly equal to the textarea, including when every sentence is still present (the B673 comment says an insert that leaves every sentence in place still counts). ensureDraftVersionForReview writes the trimmed text back only when it creates a new version. When the current version already trim-matches, the textarea keeps a leading or trailing newline. joinLibraryInsert adds a newline for a whole paragraph or whole text inserted at a line boundary. A newline at the start or the end is what trim removes. The saved fingerprints for these three reviews are strictEqual, so the saved rows do not still show the mismatch. The banner appears in the session, at the moment status becomes done.

## Borrowed finals

[
  {
    "reviewId": "d015fd53-a874-42d4-ab0a-d345936acb18",
    "asAt": "",
    "spans": [
      {
        "versionId": "assess_v_1796459675938_ff751485839618",
        "sliceInThatVersion": true,
        "versionMarkedAt": ""
      },
      {
        "versionId": "assess_v_1796459675938_ff751485839618",
        "sliceInThatVersion": true,
        "versionMarkedAt": ""
      },
      {
        "versionId": "assess_v_1796459675938_ff751485839618",
        "sliceInThatVersion": true,
        "versionMarkedAt": ""
      },
      {
        "versionId": "assess_v_1796459675938_ff751485839618",
        "sliceInThatVersion": true,
        "versionMarkedAt": ""
      }
    ]
  }
]

## Figure check notes already stored as the judge

R-CA10 S2: 25% does not support more than 175.
R-CA10 S7: 25% does not support more than 60.

