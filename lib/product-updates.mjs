/**
 * B687. Product updates consent wording and helpers.
 * The frontend mirrors these strings. A change to the wording shown to
 * users must bump PRODUCT_UPDATES_WORDING_VERSION.
 */

export const PRODUCT_UPDATES_LABEL = "Get product updates";
export const PRODUCT_UPDATES_LINE =
  "Occasional emails from Ben about new features. Unsubscribe any time.";
export const PRODUCT_UPDATES_WORDING_VERSION = "1";
export const PRODUCT_UPDATES_WORDING_SHOWN =
  `${PRODUCT_UPDATES_LABEL}. ${PRODUCT_UPDATES_LINE}`;

export function presentConsent(row) {
  if (!row) {
    return {
      optedIn: false,
      optedInAt: null,
      optedOutAt: null,
      wordingVersion: null,
    };
  }
  const optedOutAt = row.opted_out_at ?? null;
  return {
    optedIn: optedOutAt == null,
    optedInAt: row.opted_in_at ?? null,
    optedOutAt,
    wordingVersion: row.wording_version ?? null,
  };
}

/** Current open subscription for an account, or null. */
export async function currentConsent(sql, accountId) {
  const rows = await sql.query(
    `select id, account_id, email, opted_in_at, wording_shown, wording_version, opted_out_at
       from product_updates_consent
      where account_id = $1 and opted_out_at is null
      order by opted_in_at desc
      limit 1`,
    [accountId]
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function optIn(sql, { accountId, email }) {
  if (!accountId) throw Object.assign(new Error("account_id_required"), { code: "account_id_required" });
  const address = typeof email === "string" ? email.trim() : "";
  if (!address) throw Object.assign(new Error("email_required"), { code: "email_required" });
  const open = await currentConsent(sql, accountId);
  if (open) return open;
  const rows = await sql.query(
    `insert into product_updates_consent
       (account_id, email, wording_shown, wording_version)
     values ($1, $2, $3, $4)
     returning id, account_id, email, opted_in_at, wording_shown, wording_version, opted_out_at`,
    [accountId, address, PRODUCT_UPDATES_WORDING_SHOWN, PRODUCT_UPDATES_WORDING_VERSION]
  );
  return rows[0];
}

export async function optOut(sql, accountId) {
  if (!accountId) throw Object.assign(new Error("account_id_required"), { code: "account_id_required" });
  const rows = await sql.query(
    `update product_updates_consent
        set opted_out_at = now()
      where account_id = $1 and opted_out_at is null
      returning id, account_id, email, opted_in_at, wording_shown, wording_version, opted_out_at`,
    [accountId]
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function listSubscribers(sql) {
  const rows = await sql.query(
    `select c.email,
            a.name as name,
            c.opted_in_at
       from product_updates_consent c
       left join accounts a on a.id = c.account_id
      where c.opted_out_at is null
      order by c.opted_in_at asc`
  );
  return Array.isArray(rows) ? rows : [];
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** CSV for newsletter import: email, name, opted_in_at. */
export function subscribersCsv(rows) {
  const lines = ["email,name,opted_in_at"];
  for (const row of Array.isArray(rows) ? rows : []) {
    const optedInAt = row.opted_in_at == null
      ? ""
      : (row.opted_in_at instanceof Date ? row.opted_in_at.toISOString() : String(row.opted_in_at));
    lines.push([
      csvEscape(row.email),
      csvEscape(row.name || ""),
      csvEscape(optedInAt),
    ].join(","));
  }
  return `${lines.join("\n")}\n`;
}
