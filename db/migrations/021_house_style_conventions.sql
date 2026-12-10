-- B691. Existing accounts keep today's fixed house-style conventions, and
-- gain "deal" on the Banned words list. New accounts use the code defaults
-- (General partner, Listed comparables, year form from spelling, Oxford on,
-- US/UK plain, empty Banned words). Safe to run more than once.

update accounts
set style_choices = coalesce(style_choices, '{}'::jsonb)
  || jsonb_build_object(
    'managerTerm', coalesce(style_choices->>'managerTerm', 'manager'),
    'comparables', coalesce(style_choices->>'comparables', 'public_market'),
    'yearOnYear', coalesce(style_choices->>'yearOnYear', 'on'),
    'oxfordComma', coalesce(style_choices->>'oxfordComma', 'on'),
    'countryAbbrev', coalesce(style_choices->>'countryAbbrev', 'plain')
  )
where
  style_choices is null
  or style_choices->>'managerTerm' is null
  or style_choices->>'comparables' is null
  or style_choices->>'yearOnYear' is null
  or style_choices->>'oxfordComma' is null
  or style_choices->>'countryAbbrev' is null;

update accounts
set style_choices = jsonb_set(
  coalesce(style_choices, '{}'::jsonb),
  '{bannedWords}',
  (
    select coalesce(jsonb_agg(to_jsonb(word) order by word), '[]'::jsonb)
    from (
      select distinct lower(trim(word)) as word
      from (
        select jsonb_array_elements_text(
          case
            when jsonb_typeof(coalesce(style_choices->'bannedWords', '[]'::jsonb)) = 'array'
              then coalesce(style_choices->'bannedWords', '[]'::jsonb)
            else '[]'::jsonb
          end
        ) as word
        union all
        select 'deal'
      ) as words
      where trim(word) <> ''
    ) as normalised
  ),
  true
)
where not (
  jsonb_typeof(coalesce(style_choices->'bannedWords', '[]'::jsonb)) = 'array'
  and exists (
    select 1
    from jsonb_array_elements_text(coalesce(style_choices->'bannedWords', '[]'::jsonb)) as word
    where lower(trim(word)) = 'deal'
  )
);
