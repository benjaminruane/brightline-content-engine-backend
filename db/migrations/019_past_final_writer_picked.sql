-- B660k. A past-text selection is the writer's choice only when Choose other
-- texts set writerPicked. Every stored "chosen" without that flag was an
-- automatic pick (including pre-B660f cross-company selections) and is reset
-- to default so Generate/Rewrite re-run the same-investment rule.
-- Safe to run more than once: rows already default, or already writerPicked,
-- are left alone.

update review_state
set state = jsonb_set(
      state,
      '{pastFinalChoice}',
      jsonb_build_object(
        'mode', 'default',
        'reviewIds', '[]'::jsonb,
        'writerPicked', false
      ),
      true
    ),
    updated_at = now()
where coalesce(state->'pastFinalChoice'->>'mode', '') = 'chosen'
  and coalesce(state->'pastFinalChoice'->>'writerPicked', '') is distinct from 'true';
