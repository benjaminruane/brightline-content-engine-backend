# B715 tuning

Stamp 6f5d49fb967125ef. Previous stamp 55409a797234566f.
The paid runs used the same reviewer sentences while those sentences still sat in the style-guide rule text. That text is locked, so the sentences now sit in the reviewer rule text. The style-guide model text and the house-style page are unchanged. Drafting briefs stay as they were. The paid runs were not repeated.
Branch b715-tuning. Not merged. No labelled re-score.
Local handler, preview database, cache off, test user user_3NNKfbKM5XNd6JicZRhJE0H0BIq.
Full two-run estimate before round 1: USD 6.48. Cap USD 4. The round started only the texts whose two-run estimate still fit.
Route USD 3.567737. List was not on the response and was not stored.
Wall clock 2026-12-13T07:12:40.030Z to 2026-12-13T07:21:04.783Z, 8.4 minutes.
Calls 475. Input tokens 1694162, cached 1313120, output 53014.
Round 2 was not started. Two more Norvane runs would be about the round 1 Norvane pair, USD 0.707988, and USD 0.432263 remained under the cap.

## Cost

- Round 1 route USD 3.567737. Total route USD 3.567737.
- gp-industries-30th USD 1.093794
- norvane-q3 USD 0.707988
- brightwell-dental USD 0.5813
- lumio-press-release USD 0.508993
- calloway-plain-text USD 0.675662
- harbourline-investor-letter not started. Two-run estimate USD 2.00 would have passed the cap after USD 3.567737.

## Targets

T1 PASS on both runs. One round. GP S8 bucket beyond. Run 1: "The source says Mr Lo sees potential for both GP Industries and its parent to scale significantly in Johor in the next five years, while the sentence says he expects them to scale. Expects is firmer than sees potential." Run 2: "The source says Mr Lo sees potential for both GP Industries and its parent to scale significantly in Johor in the next five years. The sentence states this as an expectation, which is firmer than the source's potential."

Instruction: "A sentence that states as expected, planned, or certain what the source states as possible, potential, or still under consideration goes beyond the source. The bucket is beyond. It is not none. The note names that difference. For example, a sentence that says a chairman expects the companies to scale, where the source says he sees potential for them to scale, is beyond, and the note names expects against potential."

T2 FAIL on Norvane S5 to S7, both runs. Brightwell S6 passed both runs. The reason names only that founder Aoife Brennan remains chief executive. One round. A second round was not started because it would cross the cap.

Instruction: "In every bucket, including when something is not found or unsupported, the note says only what is wrong or missing. Do not recite a source fact that is not part of that problem. When the source does not address the sentence, the bucket is beyond, not none. The note names the missing claim and does not say the source supports the sentence. When the bucket is none, the note names only the source fact that supports this sentence. For example, a sentence about a founder remaining chief executive is supported by the source naming her in that role, and the note does not also say what the capital will fund."

Closest Norvane wording is that sentence. The model still opens with the memo's other figures, then names the gap.

- Run 1 S5: "The source reports the revaluation, EBITDA growth, new clinics, total clinic count, and patient volumes, but says nothing about working with management on integration, utilization, staffing efficiency, or quality of care."
- Run 1 S6: "The source gives valuation, EBITDA growth, clinic count and patient volumes as at 30 September 2026, but says nothing about near-term priorities, ramping volumes at recently opened sites, or standardizing operating processes."
- Run 1 S7: "The source is a valuation memo covering revaluation, EBITDA growth, clinic count and patient volumes, and does not describe Norvane Health as an outpatient physiotherapy business or mention structural demand for such services. The forward expectation of further value creation from organic expansion and operational improvement is also not stated in the source. Nothing in the source addresses this."
- Run 2 S5: "The source reports the revaluation, EBITDA growth, new clinic openings and patient volumes, but does not speak to working with management on embedding new clinics, utilization, staffing efficiency, or maintaining quality of care."
- Run 2 S6: "The sentence names near-term priorities of ramping patient volumes at recently opened sites and standardizing operating processes across the estate. The source speaks only to the revaluation, EBITDA growth, new clinic openings, clinic count, and patient volume growth, and says nothing about these priorities."
- Run 2 S7: "The source gives a revaluation, EBITDA growth, clinic openings and patient volumes, but does not speak to structural demand for outpatient physiotherapy services or to expected further value creation from organic expansion and operational improvement. Nothing in the source addresses this."

T3 not run live. Trace: the B712 note "The date '17 June 2026' should be followed by a comma to separate it from the rest of the sentence" was an editorial concern with rule id job_titles, on both runs. It is not an account House style choice. The date choice is day-month or month-day. It does not ask for a comma after "17 June 2026". The reviewer filed a comma note under the job-title rule. The instruction now says a comma after a date is not a job title. Two Harbourline reviews were not started.

Instruction: "Do not raise a note whose only point is a comma, including a comma after a date, under any rule id. For example, \"On 17 June 2026 Kestrel agreed\" needs no comma after the year. A comma note is warranted only when the missing or extra comma changes who did what." The job-title rule adds: "A comma after a date is not a job title, and it is not a note."

T4 PASS on both runs. One round. Calloway S7 has no growth_period note. Calloway S1 has no numeric_range note.

Instructions: "growth_period applies only to a rate of change. A level is not a growth figure. For example, net asset value of EUR 421 million at quarter end is not a growth_period note. A rate of change names the period it covers. When it does not, raise a style note under growth_period that asks for the period. That missing period is not an evidence conflict." And: "Follow the numeric range rule in the list. A change from one figure to another is not a static range, and it is not a note. For example, net asset value rose from EUR 380 million to EUR 412 million is a change, not a range."

T5 not run live. Trace: the note text is the percentage scan, "The percentage is written '15.9 percent'. Write it with %." The scan matches that sentence every time. On the B712 run that lacked the note, the caution quoted the same short figure, and the shared-phrase drop removed the editorial note. A percentage-notation note is now kept when a caution quotes the same figure. A unit test scans "The fund reports an IRR of 15.9 percent." and keeps the note beside a caution that quotes '15.9 percent'. Two Harbourline reviews were not started, so this was not confirmed on two live runs.

T6 PASS on both runs. One round. Lumio S4 has no privacy caution.

Instruction: "A private detail about an individual in a text anyone may read. A privacy caution is for personal details about an individual, for example a private person's contact details or pay. A source marked restricted or confidential is the writer's normal material. That marking is not a reason to caution against using a figure the source states. A business figure the source itself states is not private. For example, a recommended price of USD 59 from a source marked restricted is not a privacy caution. This rule applies to Public texts only."

## Holds

- Calloway S1 red "a rise of 8.4%, not 12%": PASS both runs.
- Calloway S2 names three against two: PASS both runs. The shown reason is "the sentence says three" against "two new investments". The proposal string "Change 'three' to 'two'." is still produced by sourceSettledSwap. That unit test passed. The live card's proposal field was not stored.
- Calloway S3 no gross-or-net caution: PASS.
- Brightwell S6 no consent caution: PASS.
- No style remark in any evidence reason: PASS.
- Passive-voice notes the same on both runs: PASS. None on either run of the texts that ran.
