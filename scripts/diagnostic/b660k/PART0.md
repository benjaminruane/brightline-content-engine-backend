# B660k Part 0

Stamp before: `15bdc8f6610b659e`.

## Past-text selection storage

CONFIRMED. Per text, `pastFinalChoice` is stored in the assess / `review_state` blob (`mode`, `reviewIds`). Modes are `default`, `none`, and `chosen`.

- Generate and Rewrite send `payload.pastFinals = pastFinalChoice` (`useAssessState.jsx`).
- Backend `choiceFromBody` / `resolveSelection` (`lib/past-finals.mjs`): `none` uses nothing; `chosen` uses the listed finals; otherwise `selectPastFinals` (same investment only, B660f).
- After a draft, `reportOf` in `lib/past-finals-draft.mjs` previously promoted an automatic selection to `mode: "chosen"` whenever anything was selected. The frontend then stored that as the writer's choice (`applyPastFinalResult`), so a later Generate/Rewrite reused Ostrava for Lindqvist as if Choose other texts had been used.

## Why press layout was skipped with a past text

CONFIRMED. Layout is mechanical via `pressModelFields` / `layOutPressRelease` when the model returns `headline` and `body`. With past-text guidance in the prompt, the model often returns a single `draftText` line instead. Generate/Rewrite logged the miss and fell back to that flat string, and nothing re-laid it out after past-final completion or house style. That matches the Brightwell one-line draft when Shopify past texts were in use.

## Optional source facts in outlines / examples

CONFIRMED.

- `coverBlock` in `lib/prompt-library/compose.mjs` put every `mustCover` item not in `essential` under "Where space allows. These points are optional." For exit, `buyer`, returns, holding period, status, and reinvestment were optional. That matches the 3/3 drop of "a strategic buyer".
- The same optional framing applied to every non-priorities text type with a longer `mustCover` than `essential` (revaluation, call, distribution, commitment, secondary, other update).
- Principle `intelligent_outsider` example modeled "The fund is a European mid-market buyout fund." `lead_with_what_happened` example modeled a physiotherapy description.

## Conventions inventory (defaults applied to all accounts)

| Rule | Where | User-changeable House style? | Firm-specific or general? |
|---|---|---|---|
| Em/en dash to hyphen | `guide.mjs` em_dash | No | General writing |
| % sign | percentage_notation | No | General |
| Oxford comma | oxford_comma | No | House style choice (fixed on) |
| Quote marks single/double | smart_quotes | Yes | House style |
| Number spelling ceiling | number_spelling | Yes | House style |
| ISO currency codes | currency_format | No | General / house |
| Thousands separator | thousand_separator | Yes | House style |
| Billions vs millions | magnitude | Yes | House style |
| Date form | date_format | Yes | House style |
| Period form | period_form | Yes | House style |
| Pence form | pence_form | Yes | House style |
| Period after the noun | period_placement | No | General |
| Derived figure link | derived_figure | No | General |
| Year / numeric ranges | year_range, numeric_range | numeric_range on/off | General / house |
| US/UK spelling | english_variant | Yes | House style |
| US/UK abbreviation dots | country_abbreviation | No | House style |
| Legal identifiers | legal_identifiers | Yes | House style |
| Official name first | names | No | General |
| Job title case | job_titles | No | General |
| Defined-term capitalisation | defined_term_capitalisation | No | General |
| year on year | year_on_year | No | House style |
| manager not GP | general_partner | No | House / PE practice |
| public market comparables | public_market_comparables | No | House / PE practice |
| returns_form (gross primary returns...) | guide.mjs (removed in B660k) | No | Firm-specific |
| No "deal" | deal_word | No | House style |
| Voice by output type | voice | No (tied to type) | House style |
| Active voice, hype, register, clarity, jargon | craft rules | No | General |
| Confidential figures / resulting values | draftingOnly choices | Yes | House style |
| Banned words | banned_words | Yes | Account list |
| Writing principles (13) | `principles.mjs` | No | Mix: general writing + PE drafting practice |
| Event-type framing | `event-type.js` getEventTypeFraming | No | PE drafting practice |
| Text-type outlines | `prompt-library/text-types/*` | No | PE drafting practice |
| Output-type structure/tone | `outputTypeGuidance.js` | No | House / general |
| FOR IMMEDIATE RELEASE layout | `press-dateline.mjs` | No | House / press convention |
| Same-investment past texts | `past-finals.mjs` | Writer may Choose other texts | Product rule |

## AGREE / AMEND / REJECT

1. AGREE. Add `writerPicked === true` for Choose other texts. Migration 019 resets legacy `chosen` without the flag to `default`. `reportOf` never promotes automatic to chosen.
2. AGREE. `ensurePressLayout` on every Generate/Rewrite path, with or without a past text.
3. AGREE. Outlines order topics only; fix exit buyer path via that change. Replace description-modeling examples.
4. AGREE. Scorer R4 reads `renderPrinciples` + `renderDraftStyleSection`. Portfolio company is not a miss.
5. AGREE. Remove `returns_form` from guide, reader-copy, note-style-block. Stamp changes (expected). Labelled-corpus evidence labels do not depend on it; harbourline dumps may still name the old concernCode historically, no label moves.
