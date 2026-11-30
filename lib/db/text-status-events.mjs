import { asNamedDbError } from "./client.mjs";

async function exec(sql, text, params = []) {
  try {
    return await sql.query(text, params);
  } catch (err) {
    throw asNamedDbError(err);
  }
}

function mapEvent(row) {
  const payload = row?.payload && typeof row.payload === "object" ? row.payload : {};
  const created = row?.created_at ?? row?.createdAt ?? null;
  return {
    id: Number(row?.id),
    reviewId: row?.review_id ?? row?.reviewId ?? "",
    versionId: row?.version_id ?? row?.versionId ?? "",
    action: row?.action ?? "",
    actorId: row?.actor_id ?? row?.actorId ?? "",
    createdAt: created instanceof Date ? created.toISOString() : (created || null),
    reviewCode: row?.review_code ?? row?.reviewCode ?? "",
    redCount: row?.red_count == null ? null : Number(row.red_count),
    newReviewId: row?.new_review_id ?? row?.newReviewId ?? null,
    versionNumber: payload.versionNumber ?? null,
    sentence: typeof payload.sentence === "string" ? payload.sentence : "",
  };
}

export async function listTextStatusEvents(sql, { reviewId, accountId, ownerKey }) {
  const rows = accountId
    ? await exec(
      sql,
      `select id, review_id, version_id, action, actor_id, created_at, review_code, red_count, new_review_id, payload
         from text_status_events
        where review_id = $1 and account_id = $2
        order by id asc`,
      [reviewId, accountId]
    )
    : await exec(
      sql,
      `select id, review_id, version_id, action, actor_id, created_at, review_code, red_count, new_review_id, payload
         from text_status_events
        where review_id = $1 and owner_key = $2
        order by id asc`,
      [reviewId, ownerKey]
    );
  return (Array.isArray(rows) ? rows : []).map(mapEvent);
}

export async function listTextStatusEventsForAccount(sql, accountId) {
  const rows = await exec(
    sql,
    `select id, review_id, version_id, action, actor_id, created_at, review_code, red_count, new_review_id, payload
       from text_status_events
      where account_id = $1
      order by id asc`,
    [accountId]
  );
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    ...mapEvent(row),
    reviewId: row.review_id,
  }));
}

export async function insertTextStatusEvent(sql, event) {
  const payload = JSON.stringify({
    versionNumber: event.versionNumber ?? null,
    sentence: event.sentence || "",
  });
  const rows = await exec(
    sql,
    `insert into text_status_events
       (account_id, owner_key, review_id, version_id, action, actor_id, review_code, red_count, new_review_id, payload, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
     returning id, created_at`,
    [
      event.accountId,
      event.ownerKey,
      event.reviewId,
      event.versionId,
      event.action,
      event.actorId,
      event.reviewCode,
      event.redCount == null ? null : event.redCount,
      event.newReviewId || null,
      payload,
      event.createdAt,
    ]
  );
  const saved = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (!saved) throw new Error("text status event was not recorded");
  const created = saved.created_at instanceof Date ? saved.created_at.toISOString() : (saved.created_at || event.createdAt);
  return {
    id: Number(saved.id),
    reviewId: event.reviewId,
    versionId: event.versionId,
    action: event.action,
    actorId: event.actorId,
    createdAt: created,
    reviewCode: event.reviewCode,
    redCount: event.redCount ?? null,
    newReviewId: event.newReviewId || null,
    versionNumber: event.versionNumber ?? null,
    sentence: event.sentence || "",
  };
}

export async function deleteTextStatusEventsForReview(sql, reviewId) {
  await exec(sql, "delete from text_status_events where review_id = $1", [reviewId]);
}
