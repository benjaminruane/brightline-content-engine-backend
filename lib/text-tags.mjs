/**
 * B655. Investment and portfolio-company names, and the as-at date.
 * Deterministic. No model call.
 * The first Investment tag is the old single name. Callers that already
 * read documentSubject keep reading it.
 */

const MONTHS = [
  ["january", "jan"],
  ["february", "feb"],
  ["march", "mar"],
  ["april", "apr"],
  ["may", "may"],
  ["june", "jun"],
  ["july", "jul"],
  ["august", "aug"],
  ["september", "sep", "sept"],
  ["october", "oct"],
  ["november", "nov"],
  ["december", "dec"],
];

const MONTH_NAMES = MONTHS.map(([full]) => full.charAt(0).toUpperCase() + full.slice(1));

const MONTH_PATTERN = MONTHS.flat().join("|");
const DATE_PATTERN = `(?:\\d{1,2}\\s+(?:${MONTH_PATTERN})\\s+(?:19|20)\\d{2}|(?:${MONTH_PATTERN})\\s+\\d{1,2},?\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2}-\\d{2}-\\d{2})`;
const AS_AT_CUE = "(?:as at|as of|period ended|year ended|quarter ended|half-year ended|half year ended|six months ended|three months ended|months ended)";
const AS_AT_RE = new RegExp(`\\b${AS_AT_CUE}\\s+(${DATE_PATTERN})`, "gi");

const NAME_MAX = 160;
const TAG_MAX = 20;

export function nameKey(value) {
  return collapse(value).toLowerCase();
}

export function collapse(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

export function emptyTags() {
  return { investments: [], portfolioCompanies: [] };
}

export function emptyAsAt() {
  return { date: "", setBy: "" };
}

export function cleanNameList(value) {
  const list = Array.isArray(value) ? value : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const name = collapse(item);
    const key = nameKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function normaliseTags(value) {
  const raw = value && typeof value === "object" ? value : {};
  return {
    investments: cleanNameList(raw.investments),
    portfolioCompanies: cleanNameList(raw.portfolioCompanies),
  };
}

export function tagsFromState(state) {
  if (state && Object.prototype.hasOwnProperty.call(state, "textTags") && state.textTags && typeof state.textTags === "object") {
    return normaliseTags(state.textTags);
  }
  const subject = collapse(state?.documentSubject);
  return {
    investments: subject ? [subject] : [],
    portfolioCompanies: [],
  };
}

export function firstInvestmentName(tags) {
  const list = cleanNameList(tags?.investments);
  return list[0] || "";
}

/** The old single name. Present tags win. A snapshot with no tags keeps documentSubject. */
export function withFirstInvestment(state) {
  const base = state && typeof state === "object" ? state : {};
  if (!(base.textTags && typeof base.textTags === "object")) {
    return {
      ...base,
      documentSubject: typeof base.documentSubject === "string" ? base.documentSubject : "",
    };
  }
  const tags = normaliseTags(base.textTags);
  return {
    ...base,
    textTags: tags,
    documentSubject: firstInvestmentName(tags),
  };
}

export function asAtFromState(state) {
  const raw = state?.asAt && typeof state.asAt === "object" ? state.asAt : state;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyAsAt();
  const date = collapse(raw.date);
  const setBy = raw.setBy === "writer" || raw.setBy === "proposed" ? raw.setBy : "";
  if (!date) return setBy === "writer" ? { date: "", setBy: "writer" } : emptyAsAt();
  return { date, setBy: setBy || "proposed" };
}

export function checkTagLists(tags) {
  const investments = cleanNameList(tags?.investments);
  const portfolioCompanies = cleanNameList(tags?.portfolioCompanies);
  for (const name of [...investments, ...portfolioCompanies]) {
    if (name.length > NAME_MAX) return { ok: false, reason: "name_too_long" };
  }
  if (investments.length > TAG_MAX || portfolioCompanies.length > TAG_MAX) {
    return { ok: false, reason: "too_many_names" };
  }
  return { ok: true, tags: { investments, portfolioCompanies } };
}

export function nameMatchesQuery(name, query) {
  const key = nameKey(name);
  const needle = nameKey(query);
  if (!key || !needle) return false;
  if (key.startsWith(needle)) return true;
  return key.split(" ").some((word) => word.startsWith(needle));
}

export function namesMatching(catalogue, query) {
  const needle = nameKey(query);
  if (!needle) return [];
  const out = [];
  const seen = new Set();
  for (const name of Array.isArray(catalogue) ? catalogue : []) {
    const key = nameKey(name);
    if (!key || seen.has(key) || !nameMatchesQuery(name, query)) continue;
    seen.add(key);
    out.push(collapse(name));
  }
  return out;
}

/** Picking an existing name reuses its spelling. A new name is added once. */
export function resolveName(catalogue, typed) {
  const name = collapse(typed);
  const key = nameKey(name);
  if (!key) return { ok: false, reason: "empty" };
  if (name.length > NAME_MAX) return { ok: false, reason: "name_too_long" };
  for (const existing of Array.isArray(catalogue) ? catalogue : []) {
    if (nameKey(existing) === key) return { ok: true, name: collapse(existing), created: false };
  }
  return { ok: true, name, created: true };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function nameAppearsIn(haystack, name) {
  const words = collapse(name).split(" ").filter(Boolean);
  if (!words.length) return false;
  const pattern = words.map(escapeRegExp).join("\\s+");
  const re = new RegExp(`(?:^|[^A-Za-z0-9])${pattern}(?=$|[^A-Za-z0-9])`, "i");
  return re.test(String(haystack || ""));
}

export function sourceBodies(sources) {
  return (Array.isArray(sources) ? sources : []).map((source) => {
    if (typeof source === "string") return source;
    return typeof source?.text === "string" ? source.text : "";
  }).filter((text) => text.trim());
}

/**
 * Names already in the account list that appear in the sources or the draft.
 * Names already tagged are left out. Nothing here is applied.
 */
export function suggestNames({ catalogue, sources, draft, tagged } = {}) {
  const taggedKeys = new Set(cleanNameList(tagged).map(nameKey));
  const hay = [...sourceBodies(sources), typeof draft === "string" ? draft : ""].join("\n");
  const out = [];
  const seen = new Set();
  for (const name of Array.isArray(catalogue) ? catalogue : []) {
    const key = nameKey(name);
    if (!key || seen.has(key) || taggedKeys.has(key)) continue;
    if (!nameAppearsIn(hay, name)) continue;
    seen.add(key);
    out.push(collapse(name));
  }
  return out;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function monthNumber(name) {
  const key = String(name || "").toLowerCase();
  const index = MONTHS.findIndex((forms) => forms.includes(key));
  return index < 0 ? 0 : index + 1;
}

export function parseAsAtDate(raw) {
  const text = collapse(raw).replace(/,/g, "");
  if (!text) return null;
  const iso = /^((?:19|20)\d{2})-(\d{2})-(\d{2})$/.exec(text);
  let year = 0;
  let month = 0;
  let day = 0;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    const dmy = /^(\d{1,2})\s+([A-Za-z]+)\s+((?:19|20)\d{2})$/.exec(text);
    const mdy = /^([A-Za-z]+)\s+(\d{1,2})\s+((?:19|20)\d{2})$/.exec(text);
    if (dmy) {
      day = Number(dmy[1]);
      month = monthNumber(dmy[2]);
      year = Number(dmy[3]);
    } else if (mdy) {
      month = monthNumber(mdy[1]);
      day = Number(mdy[2]);
      year = Number(mdy[3]);
    } else {
      return null;
    }
  }
  if (!month || day < 1 || day > daysInMonth(year, month)) return null;
  return {
    year,
    month,
    day,
    iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    label: `${day} ${MONTH_NAMES[month - 1]} ${year}`,
  };
}

/**
 * Latest period-end or "as at" / "as of" date in the sources.
 * An issue date, a "Dated" line, or a press-release dateline does not count.
 */
export function latestAsAtDate(sources) {
  let best = null;
  for (const text of sourceBodies(sources)) {
    AS_AT_RE.lastIndex = 0;
    let match = AS_AT_RE.exec(text);
    while (match) {
      const parsed = parseAsAtDate(match[1]);
      if (parsed && (!best || parsed.iso > best.iso)) best = parsed;
      match = AS_AT_RE.exec(text);
    }
  }
  return best ? best.label : "";
}

export function nextAsAt({ stored, sources, frozen, final } = {}) {
  const current = asAtFromState({ asAt: stored });
  if (frozen === true || final === true) return current;
  if (current.setBy === "writer") return current;
  const proposed = latestAsAtDate(sources);
  if (!proposed) return emptyAsAt();
  if (current.date === proposed && current.setBy === "proposed") return current;
  return { date: proposed, setBy: "proposed" };
}

/**
 * Existing investment name becomes the first tag. An empty name adds nothing.
 * A row that already has tags is left for the caller to skip.
 */
export function planBackfill(rows) {
  const names = new Map();
  const tags = [];
  const writes = [];
  let backfilled = 0;
  let skippedEmpty = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.hasTags === true) continue;
    const subject = collapse(row?.subject);
    if (!subject) {
      skippedEmpty += 1;
      continue;
    }
    const key = nameKey(subject);
    const nameId = `${row.accountId}\0${key}`;
    if (!names.has(nameId)) {
      names.set(nameId, { accountId: row.accountId, name: subject, nameKey: key });
    }
    tags.push({
      reviewId: row.reviewId,
      accountId: row.accountId,
      kind: "investment",
      position: 0,
      name: subject,
      nameKey: key,
    });
    writes.push({ reviewId: row.reviewId, accountId: row.accountId, name: subject });
    backfilled += 1;
  }
  return {
    backfilled,
    skippedEmpty,
    names: [...names.values()],
    tags,
    writes,
  };
}

export const BACKFILL_READ_SQL = `
select review_id,
       account_id,
       btrim(regexp_replace(coalesce(state->>'documentSubject', ''), '\\s+', ' ', 'g')) as subject,
       case
         when jsonb_typeof(state->'textTags') = 'object' then true
         else false
       end as has_tags
  from review_state
 where account_id is not null
   and ($1::text is null or account_id = $1)
`.trim();

export const TAG_STATE_SQL = `
update review_state
   set state = jsonb_set(
         jsonb_set(
           state,
           '{textTags}',
           jsonb_build_object(
             'investments', jsonb_build_array($3::text),
             'portfolioCompanies', '[]'::jsonb
           ),
           true
         ),
         '{documentSubject}',
         to_jsonb($3::text),
         true
       )
 where review_id = $1
   and account_id = $2
   and jsonb_typeof(state->'textTags') is distinct from 'object'
`.trim();

async function query(sql, text, params) {
  return sql.query(text, params);
}

export async function applyBackfill(sql, plan) {
  const names = Array.isArray(plan?.names) ? plan.names : [];
  const tags = Array.isArray(plan?.tags) ? plan.tags : [];
  const writes = Array.isArray(plan?.writes) ? plan.writes : [];
  for (const name of names) {
    await query(
      sql,
      `insert into account_names (account_id, name, name_key)
       values ($1, $2, $3)
       on conflict (account_id, name_key) do nothing`,
      [name.accountId, name.name, name.nameKey]
    );
  }
  for (const tag of tags) {
    await query(
      sql,
      `insert into text_tags (review_id, account_id, kind, position, name, name_key)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (review_id, kind, name_key) do nothing`,
      [tag.reviewId, tag.accountId, tag.kind, tag.position, tag.name, tag.nameKey]
    );
  }
  for (const write of writes) {
    await query(sql, TAG_STATE_SQL, [write.reviewId, write.accountId, write.name]);
  }
  return {
    backfilled: Number(plan?.backfilled) || 0,
    skippedEmpty: Number(plan?.skippedEmpty) || 0,
  };
}

export async function backfillAccountTags(sql, accountId = null) {
  const id = typeof accountId === "string" && accountId.trim() ? accountId.trim() : null;
  const rows = await query(sql, BACKFILL_READ_SQL, [id]);
  const plan = planBackfill((Array.isArray(rows) ? rows : []).map((row) => ({
    reviewId: row.review_id,
    accountId: row.account_id,
    subject: row.subject,
    hasTags: row.has_tags === true,
  })));
  await applyBackfill(sql, plan);
  return { backfilled: plan.backfilled, skippedEmpty: plan.skippedEmpty };
}

export async function listAccountNames(sql, accountId) {
  const rows = await query(
    sql,
    `select name from account_names where account_id = $1 order by lower(name), name`,
    [accountId]
  );
  return (Array.isArray(rows) ? rows : []).map((row) => collapse(row.name)).filter(Boolean);
}

export async function syncTextTags(sql, { reviewId, accountId, tags }) {
  const checked = checkTagLists(tags);
  if (!checked.ok) return checked;
  const next = checked.tags;
  await query(sql, `delete from text_tags where review_id = $1 and account_id = $2`, [reviewId, accountId]);
  const groups = [
    ["investment", next.investments],
    ["portfolio", next.portfolioCompanies],
  ];
  for (const [kind, list] of groups) {
    for (let position = 0; position < list.length; position += 1) {
      const name = list[position];
      const key = nameKey(name);
      await query(
        sql,
        `insert into account_names (account_id, name, name_key)
         values ($1, $2, $3)
         on conflict (account_id, name_key) do nothing`,
        [accountId, name, key]
      );
      await query(
        sql,
        `insert into text_tags (review_id, account_id, kind, position, name, name_key)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (review_id, kind, name_key) do update
           set position = excluded.position,
               name = excluded.name`,
        [reviewId, accountId, kind, position, name, key]
      );
    }
  }
  return { ok: true, tags: next };
}

export function tagsFromTableRows(raw) {
  let rows = raw;
  if (typeof raw === "string") {
    try {
      rows = JSON.parse(raw);
    } catch {
      rows = [];
    }
  }
  if (!Array.isArray(rows)) return emptyTags();
  const investments = [];
  const portfolioCompanies = [];
  const sorted = rows.slice().sort((a, b) => (Number(a?.position) || 0) - (Number(b?.position) || 0));
  for (const row of sorted) {
    const name = collapse(row?.name);
    if (!name) continue;
    if (row?.kind === "portfolio") portfolioCompanies.push(name);
    else if (row?.kind === "investment") investments.push(name);
  }
  return { investments, portfolioCompanies };
}

/** While a text is Final, a later save cannot move the as-at date. */
export function frozenAsAt(storedState, incomingState) {
  const kept = asAtFromState(storedState);
  if (kept.date) return kept;
  const incoming = asAtFromState(incomingState);
  if (incoming.setBy === "writer" && incoming.date) return incoming;
  return kept;
}
