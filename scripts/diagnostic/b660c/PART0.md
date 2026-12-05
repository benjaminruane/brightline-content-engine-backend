# B660c Part 0

## Why ensureStandingDescription did not fire

CONFIRMED against preview (`PREVIEW_DATABASE_URL_UNPOOLED`), texts
`634ce4cd-5177-4671-ad9e-c50dc8732e0a` (Norvane) and
`c8796cb7-997a-4945-b233-e82272d4ce7e` (Harrow), and their marked Finals
`6a979129-9c56-429e-95cc-6b90ba14821a` / `b9910825-dd68-4244-9114-9fd4236906b7`.

1. Same route as fixtures: `api/generate.js` → `beginPastFinals` / `completePastFinals` → `ensureStandingDescription`. Panel line on Norvane v5 proves past finals ran.

2. Fixture past finals were one-sentence descriptions only (`Norvane Health runs…`, `Harrow Peak Growth Fund II is a European growth equity fund.`). Real stored Finals are full updates:
   - Norvane embeds the description as an appositive inside a news sentence with figures and a date: `Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026.`
   - Harrow's June Final has no company or fund description at all (CONFIRMED full marked text).

3. `ensureStandingDescription` only considers whole sentences. The Norvane sentence is skipped because it still carries dates/figures after figure drop. Harrow has nothing to restore. Reproduced locally: both return empty `sentence`.

4. Cache: `QC_LLM_CACHE` covers Review stages 1/1b/2 only, already keyed with `promptHash` and `cacheVersion`. Writing, suitability, and sense are not result-cached in process. Stale B660b draft reuse is not the cause. Still bump drafting prompt version into any future writing cache surface and keep promptHash behaviour.

## AGREE / AMEND / REJECT

| Item | Verdict | Reason |
|------|---------|--------|
| 1 Description on real texts | AMEND | Extract an embedded standing description from a past-final sentence (appositive naming what the company or fund is) when today's sources lack it, then mark it. Do not invent a description the past Final never stated (Harrow June Final). Live: Norvane must show a marked description; Harrow must not invent one. |
| 2 Period wording | AGREE | Principle in drafting instruction: since-inception / cumulative figures are not tied to the period. |

## NEW FILES

- `tests/b660c-drafting.test.mjs`
- `scripts/diagnostic/b660c/*`
