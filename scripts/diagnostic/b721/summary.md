# B721

The re-proof passed, including Haldor on both runs. The feature is on main. Name drift did not need the watch item.

## Scoreboard

| Repo | SHIPPED |
|------|---------|
| Backend | `c742f1d2` on `origin/main`. `SHIP VERIFIED  c742f1d2  main  501 files  3354 tests` |
| Frontend | `13418ef` on `origin/main`. `SHIP VERIFIED  13418ef  main  296 files  1141 tests` |

Health on the deployed checks was commit `9ff8802`, pipeline v4. The later backend commit only moved stamp pins in tests, and the deploy skip left `9ff8802` in service. That commit contains the consistency change.

## Name-pair question

The finder sets `subject` to `name` when the two fragments name an entity differently. Code does not decide that from a word list. A name pair is asked:

Reading the whole text, would a reader take these two names to refer to the same entity (shared details, or one line introducing a set the other appears to belong to)? Answer true or false, with one sentence of reason.

The last line must still be only true or only false. The pair is kept when that line is true. Every other pair keeps the design D question and is kept when the last line is false.

## Proof

Re-run of the B720 set, twice, product path, cache off. Route USD 0.236295. List equals route (cached input 0). 51 calls, 0 unpriced. Input 38000, output 6037. 12:22:23Z to 12:23:59Z.

| Text | Run 1 | Run 2 |
|------|-------|-------|
| 01 strong / difficult | flagged | flagged |
| 02 on track / behind | flagged | flagged |
| 03 execution | flagged, plus further | flagged, plus further |
| 05 write-down | flagged | flagged |
| 04, 05b, 06, 07, 08 | clean | clean |
| ClearPoint and the four examples | clean | clean |
| Calloway | three fact pairs | three fact pairs |

Haldor, both runs, subject `name`, question `name`, kept, last line true.

Run 1: "Haldor Wind" (S3) and "Haldor Energy" (S4). Verifier: L4 appears to describe one of the two new investments introduced in L3, and the timing ("July," within Q3) plus the context strongly suggest "Haldor Energy" refers to the same entity as "Haldor Wind."

Run 2: the same quotes. Verifier: L4 refers to "Haldor Energy" as acquired in July, which a reader would naturally link to "Haldor Wind" from L3 as the same investment, given the shared "Haldor" name and acquisition context.

The first proof, before this question, missed Haldor on run 1. Route USD 0.25599. That file is in commit `2e2b6ba0`.

## Held-out sweep

28 drafts, twice. Route USD 0.3196. List USD 0.33224 (every input token at the published input rate, every output token at the published output rate). 67 calls, 0 unpriced. Input 74543, cached 10112, output 5566. One pair was kept.

Fixture 93, both runs, kind fact. "Fund IV has returned 1.9 times gross MOIC" and "Fund IV has returned 2.6 times gross MOIC". Verifier, run 1: Both lines judge the same subject (Fund IV) over the same period on the same aspect (gross MOIC), but give contradictory figures (1.9x vs 2.6x). Run 2: Both lines judge the same subject (Fund IV), the same period (returns to date), and share the aspect gross MOIC, but give conflicting figures (1.9 times vs 2.6 times). Not scored.

Other proposals were dropped because the verifier said both lines can be true. Their sentences are in `sweep.json`.

## Deployed check

Health `9ff8802`, pipeline v4, test user `user_3NNKfbKM5XNd6JicZRhJE0H0BIq`.

Calloway consistency. 66659 ms. Route USD 0.463871. List USD 0.692822. 57 calls, 0 unpriced. Cards S1 to S8. Lines L1 Headline through L8. Three pairs: Headline "NAV up 12% in the third quarter" with S2 "NAV rose 8.4% in the quarter"; S3 "Haldor Wind" with S4 "Haldor Energy"; S2 "EUR 412 million at 30 September" with S8 "EUR 421 million at quarter end".

Calloway mixed. 80750 ms. Route USD 0.486214. List USD 0.901575. 74 calls, 0 unpriced. Cards S1 to S10. Three fact pairs, plus one judgement pair: S2 "a strong quarter for the fund" and S10 "a difficult quarter for the fund". Haldor is subject `name`.

## Frontend

Fact pairs use the Consistency marker and the count "N consistency issues". Judgement pairs use "Mixed message" on both lines, with their own count under that ("1 mixed message", "2 mixed messages"), and no "The source supports" line. The reviewer's note gets one sentence per kind when that kind is present.

In Your draft, a fact fragment has a wavy purple underline and a judgement fragment has a dotted amber underline. Hover shows the note. Click scrolls to the other fragment. Editing the fragment removes the underline. A quote that is not in the current draft gets no underline.

Export formats checked: the PDF findings sections (review summary, sentence review, reviewer's note) and a draft-only PDF section. Counts and notes are in the findings sections. The draft-only section is clean. No underline markup is in either.

The local app at localhost:5173 was open on Document setup (version 0.9.17). No reviewed draft was on screen, so the marker and underlines were not seen there. The component tests rendered them.

## Examples

Four reviews, preview database, cache off. Stamp `1c5dc55973cd77f7`. Route USD 1.8078995. List USD 2.930881. 225 calls, 0 unpriced. Input 806849, cached 514867, output 24391. Ostara 0.405203. Harbourline 0.948563. Lumio 0.313074. Northwharf 0.141060. Ceiling USD 2.00. Not crossed. Estimate USD 1.46.

## Cost

Shared cap USD 4. Route total USD 3.569869. Not crossed.

| Pass | Route USD |
|------|----------:|
| First proof | 0.25599 |
| Re-proof | 0.236295 |
| Sweep | 0.3196 |
| Calloway consistency | 0.463871 |
| Calloway mixed | 0.486214 |
| Examples | 1.807900 |

Billed window for the re-proof through the examples: 12:22:23Z to about 12:37:30Z.
