/**
 * B643. Admin reads of the spend ledger. Per-text sums join the texts list.
 * Panel totals cover this UTC month and the one before it.
 */
import { draftTitle } from "../db/accounts.mjs";
import { money } from "./allowance.mjs";
import { pendingTextCostUsd } from "./ledger.mjs";

export const COST_AREAS = Object.freeze([
  ["Reviews", ["analyse-statements"]],
  ["Proposals", ["revise-actions"]],
  ["Drafting", ["generate", "rewrite", "adapt", "suggest-revision"]],
  ["Sources", ["suggest-roles", "summarize-source", "summarize-rewrite-label", "summarize-source-usage"]],
]);

export const TEXT_COST_JOIN = `
left join (
  select review_id, sum(cost_usd) as cost_usd
    from spend_events
   where account_id = $1
     and review_id is not null
   group by review_id
) spend on spend.review_id = r.review_id`.trim();

export function areaName(route) {
  const name = typeof route === "string" ? route : "";
  for (const [area, routes] of COST_AREAS) {
    if (routes.includes(name)) return area;
  }
  return "Other";
}

export function utcMonthWindows(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  const prev = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
  return {
    thisMonth: { start: start.toISOString(), end: next.toISOString() },
    lastMonth: { start: prev.toISOString(), end: start.toISOString() },
  };
}

export function summariseSpend(rows) {
  const totals = { Reviews: 0, Proposals: 0, Drafting: 0, Sources: 0, Other: 0 };
  const otherRoutes = new Map();
  const people = new Map();
  let totalUsd = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const usd = money(row?.usd ?? row?.cost_usd);
    const route = typeof row?.route === "string" ? row.route : "";
    const area = areaName(route);
    totals[area] = money(totals[area] + usd);
    totalUsd = money(totalUsd + usd);
    if (area === "Other" && route) {
      otherRoutes.set(route, money((otherRoutes.get(route) || 0) + usd));
    }
    const email = typeof row?.email === "string" ? row.email : "";
    people.set(email, money((people.get(email) || 0) + usd));
  }
  const byArea = [
    ...COST_AREAS.map(([area]) => ({ area, usd: totals[area] })),
    {
      area: "Other",
      usd: totals.Other,
      routes: [...otherRoutes.entries()]
        .map(([route, usd]) => ({ route, usd }))
        .sort((a, b) => b.usd - a.usd || a.route.localeCompare(b.route)),
    },
  ];
  const byPerson = [...people.entries()]
    .map(([email, usd]) => ({
      email,
      usd,
      share: totalUsd > 0 ? Math.round((usd / totalUsd) * 10000) / 10000 : 0,
    }))
    .sort((a, b) => b.usd - a.usd || a.email.localeCompare(b.email));
  return { totalUsd, byArea, byPerson };
}

function textTitle(row) {
  const name = typeof row?.text_name === "string" ? row.text_name.trim() : "";
  if (name) return name;
  const head = typeof row?.draft_head === "string" ? row.draft_head : "";
  if (head.trim()) return draftTitle(head);
  return "Untitled text";
}

export function topTexts(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    title: textTitle(row),
    person: typeof row?.person === "string" ? row.person : (typeof row?.email === "string" ? row.email : ""),
    usd: money(row?.usd ?? row?.cost_usd),
  }));
}

const MONTH_SQL = `
select s.route, coalesce(a.email, '') as email, sum(s.cost_usd) as usd
  from spend_events s
  left join accounts a on a.id = s.account_id
 where s.created_at >= $1 and s.created_at < $2
 group by s.route, a.email
`.trim();

const TOP_SQL = `
select s.review_id,
       coalesce(a.email, '') as person,
       coalesce(r.text_name, '') as text_name,
       coalesce(l.draft_head, '') as draft_head,
       sum(s.cost_usd) as usd
  from spend_events s
  left join accounts a on a.id = s.account_id
  left join review_state r on r.review_id = s.review_id
  left join text_list l on l.review_id = s.review_id
 where s.created_at >= $1 and s.created_at < $2
   and s.review_id is not null
 group by s.review_id, a.email, r.text_name, l.draft_head
 order by usd desc
 limit 10
`.trim();

async function query(sql, text, params) {
  const rows = await sql.query(text, params);
  return Array.isArray(rows) ? rows : [];
}

/**
 * The same sum as the Texts Cost column. Null when this text has no linked
 * rows. Undefined when the account or the text id is missing: the caller
 * omits the field and the line does not invent a zero.
 * Pending rows that failed to insert are included so the sum is not lost.
 */
export async function textCostUsd(sql, accountId, reviewId) {
  if (!accountId || !reviewId) {
    console.error("[spend] the text cost was not read: the account or the text id is missing");
    return undefined;
  }
  const rows = await query(
    sql,
    `select sum(cost_usd) as spent
       from spend_events
      where account_id = $1 and review_id = $2`,
    [accountId, reviewId]
  );
  const spent = rows[0]?.spent;
  const pending = pendingTextCostUsd(accountId, reviewId);
  if ((spent == null || spent === "") && !(pending > 0)) return null;
  return money(money(spent) + pending);
}

/** Created time of the text, ISO, or null when the row has none. */
export async function textCreatedAt(sql, reviewId) {
  if (!reviewId) return null;
  const rows = await query(
    sql,
    "select created_at from review_state where review_id = $1",
    [reviewId]
  );
  const value = rows[0]?.created_at ?? rows[0]?.createdAt;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim()) return value.trim();
  console.error("[spend] the text cost was not read: the text has no created date");
  return null;
}

export async function adminCostReport(sql, now = new Date()) {
  const windows = utcMonthWindows(now);
  const [thisRows, lastRows, texts] = await Promise.all([
    query(sql, MONTH_SQL, [windows.thisMonth.start, windows.thisMonth.end]),
    query(sql, MONTH_SQL, [windows.lastMonth.start, windows.lastMonth.end]),
    query(sql, TOP_SQL, [windows.thisMonth.start, windows.thisMonth.end]),
  ]);
  return {
    thisMonth: { ...windows.thisMonth, ...summariseSpend(thisRows), topTexts: topTexts(texts) },
    lastMonth: { ...windows.lastMonth, ...summariseSpend(lastRows) },
  };
}
