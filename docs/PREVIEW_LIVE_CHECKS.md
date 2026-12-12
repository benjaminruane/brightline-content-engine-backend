# Preview live checks

One dedicated Clerk user runs Reviews on the deployed preview. The user id is `user_3NNKfbKM5XNd6JicZRhJE0H0BIq` (`brightline-test+clerk_test@example.com`), in the development Clerk instance. Production is a different instance. The secret is `PREVIEW_CLERK_SECRET_KEY` in backend `.env.local`. It must start with `sk_test_`. It is not committed.

A future spec calls it like this:

```
node scripts/live/preview-review.mjs calloway
```

`scripts/live/preview-session.mjs` exports `getPreviewAuthHeaders()`. The id is a constant in that file. Do not pass another user id, and do not point the request at a production host. The helper mints a sign-in token and exchanges it at the development Clerk frontend API, with the preview frontend as Origin, because a backend-only session has no authorized party and the preview rejects it. Add a fixture by name in `scripts/live/preview-review.mjs` when a later spec needs a different text. The script creates that text through the app as this user, then runs Review. Session tokens stay in memory.

The deployed preview keeps its own `QC_LLM_CACHE`. This script cannot turn that off.
