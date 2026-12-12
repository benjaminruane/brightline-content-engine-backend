# B706. Live checks on the deployed preview

Proposal only. Nothing in this file is built.

## What failed

B705 sent the review to the deployed preview. Preview `AUTH_MODE` is on. The route reads an `Authorization: Bearer` token and checks it with Clerk (`lib/auth/require-account.mjs`, `bearerToken` and `readVerifiedSession`). There was no session for `user_b702_test`. The request returned 401 before a model call. Ben's session was not used.

The local handler used by B704 and by Part B of this spec is not that path. It installs a test session in the process. A pass there does not show that the deployed preview accepted a signed-in review.

A local load of `.env.local` and `.env` set no `CLERK_` variable. The preview's Clerk secret is on the deployment, not in the repo.

## Recommendation

Keep preview sign-in on. Do not use Ben's account. Do not put a token or a Clerk secret in git.

Ben creates one Clerk user in the Clerk instance the preview deployment uses, and no other instance. The email should be obvious as a test account, for example `b702-test@brightline.example` if that instance accepts it. The user id will not be the string `user_b702_test` unless Ben sets it that way. Record the real Clerk user id in the spec that uses it. The diagnostic script must refuse every other id, and must refuse Ben's id `user_3MEXd29Q5DiKgX1ExsWZy0HcYtW`.

The session token is a Clerk session JWT. The preview accepts it as `Authorization: Bearer`, and the request `Origin` must be the preview frontend (`partiesForOrigin` in `lib/http/frontend-origins.mjs` allows this frontend on vercel.app). A cookie alone is not read.

How to obtain it, in the order I would use:

1. Ben signs in as that test user on the preview frontend, in a private window.
2. Clerk's frontend SDK can return a session token (`getToken()`). A short script Ben runs locally, with the preview publishable key only, signs in with a sign-in token and prints the session JWT.
3. The sign-in token is minted by the Clerk Backend API for that user id only. The secret that mints it is a preview Clerk secret key.

Where the secret lives: `.env.local` in the backend repo, under a new name `PREVIEW_CLERK_SECRET_KEY`. `.env*` is gitignored. It is not `CLERK_SECRET_KEY` on the production deployment, and it is not committed. The script reads that name, checks the key starts with `sk_test_`, and stops if it does not. A live key must not mint preview sessions from a laptop.

The session JWT is not stored. The script mints a sign-in token, exchanges it for a session JWT, sends the review, and drops the JWT when the process exits. Clerk session tokens last about a minute, which is long enough for one review and too short to keep in a file. Minting again for the next review avoids a stale bearer.

The script's allow-list is the test user id. If the verified `sub` is anything else, it stops before `analyse-statements`.

## What Ben would do

1. In the Clerk instance that the preview deployment uses, create the test user. Do not create it in production.
2. Copy that instance's secret key into backend `.env.local` as `PREVIEW_CLERK_SECRET_KEY`. Confirm the prefix is `sk_test_`.
3. Tell the next spec the Clerk user id.
4. Leave preview `AUTH_MODE` on.

Ben does not paste his own session, and he does not turn preview auth off.

## Risks

- If preview and production share one Clerk instance, the test user is a real user who can sign in to production. The secret-key prefix check does not detect that. Ben should confirm the preview deployment's Clerk instance is not the production instance before creating the user.
- A secret in `.env.local` can mint a session for any user in that instance. The script's allow-list is what stops it being used for Ben. A script that takes the user id from the command line would defeat that. The id stays in the script.
- The publishable key is not a secret. The secret key is. Neither belongs in a diagnostic json or a commit.
- A review on the deployed preview bills the same way as a product review. The cost cap still applies.
- A stolen `sk_test_` key is limited to that Clerk instance. It is still enough to sign in as the test user and, if the script were careless, as any user in that instance.

## What I would not do

- Disable `AUTH_MODE` on preview.
- Reuse Ben's browser session.
- Commit a bearer token, a cookie, or a secret key.
- Call the production host.
