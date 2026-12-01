import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { emailIsAdmin, rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { exampleReviewId, exampleReviewResponse, readSavedExampleReview } from "../lib/examples/saved-review.mjs";

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const url = new URL(req.url || "/", "http://localhost");
  const id = exampleReviewId(url.searchParams.get("id"));
  const record = id ? readSavedExampleReview(id) : null;
  const result = exampleReviewResponse({
    isAdmin: emailIsAdmin(account.email),
    record,
  });
  return res.status(result.status).json(result.body);
}

export default withCors(handler, {});
