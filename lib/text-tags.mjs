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
const AS_AT_CUE = "(?:as at|as of|period ended|year ended|quarter ended|half-year ended|half year ended|six months ended|three months ended|months ended|at)";
const AS_AT_RE = new RegExp(`\\b${AS_AT_CUE}\\s+(${DATE_PATTERN})`, "gi");
const COLUMN_RE = new RegExp(`,\\s*(${DATE_PATTERN})\\s*:`, "gi");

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

function rememberDate(best, parsed) {
  if (!parsed) return best;
  if (!best || parsed.iso > best.iso) return parsed;
  return best;
}

function isMonthEnd(parsed) {
  return Boolean(parsed) && parsed.day === daysInMonth(parsed.year, parsed.month);
}

/**
 * Latest as-at date in the sources.
 * "at", "as at", "as of", and a period-end phrase count.
 * A spreadsheet column heading that is a month-end date counts.
 * An issue date, a "Dated" line, a "Report date", or a press-release dateline does not.
 */
export function latestAsAtDate(sources) {
  let best = null;
  for (const text of sourceBodies(sources)) {
    AS_AT_RE.lastIndex = 0;
    let match = AS_AT_RE.exec(text);
    while (match) {
      best = rememberDate(best, parseAsAtDate(match[1]));
      match = AS_AT_RE.exec(text);
    }
    COLUMN_RE.lastIndex = 0;
    match = COLUMN_RE.exec(text);
    while (match) {
      const parsed = parseAsAtDate(match[1]);
      if (isMonthEnd(parsed)) best = rememberDate(best, parsed);
      match = COLUMN_RE.exec(text);
    }
  }
  return best ? best.label : "";
}

const ANY_DATE_RE = new RegExp(DATE_PATTERN, "gi");

/** A full date, or a month and year. A month and year uses the first of that month. */
export function parseLooseDate(raw) {
  const full = parseAsAtDate(raw);
  if (full) return full;
  const text = collapse(raw).replace(/,/g, "");
  const isoMonth = /^((?:19|20)\d{2})-(\d{2})$/.exec(text);
  if (isoMonth) {
    const year = Number(isoMonth[1]);
    const month = Number(isoMonth[2]);
    if (month < 1 || month > 12) return null;
    return { year, month, day: 1, iso: `${year}-${String(month).padStart(2, "0")}-01`, label: `1 ${MONTH_NAMES[month - 1]} ${year}` };
  }
  const monthYear = new RegExp(`^(${MONTH_PATTERN})\\s+((?:19|20)\\d{2})$`, "i").exec(text);
  if (!monthYear) return null;
  const month = monthNumber(monthYear[1]);
  const year = Number(monthYear[2]);
  if (!month || year < 1900) return null;
  return {
    year,
    month,
    day: 1,
    iso: `${year}-${String(month).padStart(2, "0")}-01`,
    label: `1 ${MONTH_NAMES[month - 1]} ${year}`,
  };
}

/** The last day of the calendar quarter that contains this date. */
export function quarterEndLabel(parsed) {
  if (!parsed?.year || !parsed?.month) return "";
  const month = parsed.month <= 3 ? 3 : parsed.month <= 6 ? 6 : parsed.month <= 9 ? 9 : 12;
  const day = daysInMonth(parsed.year, month);
  return `${day} ${MONTH_NAMES[month - 1]} ${parsed.year}`;
}

/** Latest calendar date written in the sources, whatever the cue around it. */
export function latestSourceDate(sources) {
  let best = null;
  for (const text of sourceBodies(sources)) {
    ANY_DATE_RE.lastIndex = 0;
    let match = ANY_DATE_RE.exec(text);
    while (match) {
      best = rememberDate(best, parseAsAtDate(match[0]));
      match = ANY_DATE_RE.exec(text);
    }
  }
  return best ? best.label : "";
}

/**
 * Reference date proposal.
 * An as-at or period-end date wins. Otherwise the quarter-end of the
 * transaction date. Otherwise the latest date in the sources.
 */
export function proposeReferenceDate({ sources, transactionDate } = {}) {
  const stated = latestAsAtDate(sources);
  if (stated) return stated;
  const loose = parseLooseDate(transactionDate);
  if (loose) return quarterEndLabel(loose);
  return latestSourceDate(sources);
}

/** The date Generate and Rewrite speak as of. A writer value wins. */
export function referenceDateForDraft({ requested, sources, transactionDate } = {}) {
  const given = collapse(requested);
  if (given) return given;
  return proposeReferenceDate({ sources, transactionDate });
}

export function nextAsAt({ stored, sources, frozen, final, transactionDate } = {}) {
  const current = asAtFromState({ asAt: stored });
  if (frozen === true || final === true) return current;
  if (current.setBy === "writer") return current;
  const proposed = proposeReferenceDate({ sources, transactionDate });
  if (!proposed) return emptyAsAt();
  if (current.date === proposed && current.setBy === "proposed") return current;
  return { date: proposed, setBy: "proposed" };
}

/** mark_final then reopen, in id order. Same two actions as currentFinality. */
export function rowIsFinal(events) {
  let final = false;
  const ordered = (Array.isArray(events) ? events : []).slice().sort(
    (a, b) => (Number(a?.id) || 0) - (Number(b?.id) || 0)
  );
  for (const event of ordered) {
    if (event?.action === "mark_final") final = true;
    else if (event?.action === "reopen") final = false;
  }
  return final;
}

/**
 * Fill a blank as-at date from the sources.
 * A date set by hand stays. A Final text keeps a date it already has.
 * A Final text with no date can receive one. A second plan adds nothing.
 */
export function planAsAtBackfill(rows) {
  const writes = [];
  let given = 0;
  let leftBlank = 0;
  let kept = 0;
  let finalsFilled = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const current = asAtFromState({ asAt: row?.asAt });
    if (current.setBy === "writer" || current.date) {
      kept += 1;
      continue;
    }
    const date = proposeReferenceDate({ sources: row?.sources, transactionDate: row?.transactionDate });
    if (!date) {
      leftBlank += 1;
      continue;
    }
    writes.push({
      reviewId: row.reviewId,
      accountId: row.accountId,
      date,
    });
    given += 1;
    if (row?.final === true) finalsFilled += 1;
  }
  return { given, leftBlank, kept, finalsFilled, writes };
}

export const AS_AT_READ_SQL = `
select r.review_id,
       r.account_id,
       coalesce(r.state->'asAt', '{}'::jsonb) as as_at,
       coalesce(r.state->>'documentTransactionDate', '') as transaction_date,
       coalesce((
         select jsonb_agg(jsonb_build_object('text', coalesce(s->>'text', '')))
           from jsonb_array_elements(coalesce(r.state->'sources', '[]'::jsonb)) s
       ), '[]'::jsonb) as sources,
       coalesce((
         select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action) order by e.id)
           from text_status_events e
          where e.review_id = r.review_id
       ), '[]'::jsonb) as events
  from review_state r
 where r.account_id is not null
`.trim();

export const AS_AT_STATE_SQL = `
update review_state
   set state = jsonb_set(
         state,
         '{asAt}',
         jsonb_build_object('date', $3::text, 'setBy', 'proposed'),
         true
       )
 where review_id = $1
   and account_id = $2
   and coalesce(state->'asAt'->>'setBy', '') is distinct from 'writer'
   and btrim(coalesce(state->'asAt'->>'date', '')) = ''
`.trim();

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

export async function applyAsAtBackfill(sql, plan) {
  const writes = Array.isArray(plan?.writes) ? plan.writes : [];
  for (const write of writes) {
    await query(sql, AS_AT_STATE_SQL, [write.reviewId, write.accountId, write.date]);
  }
  return {
    given: writes.length,
    leftBlank: Number(plan?.leftBlank) || 0,
    kept: Number(plan?.kept) || 0,
    finalsFilled: Number(plan?.finalsFilled) || 0,
  };
}

export function asAtRowsFromDb(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    reviewId: row.review_id,
    accountId: row.account_id,
    asAt: row.as_at,
    transactionDate: typeof row.transaction_date === "string" ? row.transaction_date : "",
    sources: Array.isArray(row.sources) ? row.sources : [],
    final: rowIsFinal(row.events),
  }));
}

export async function backfillAsAtDates(sql) {
  const rows = await query(sql, AS_AT_READ_SQL, []);
  const plan = planAsAtBackfill(asAtRowsFromDb(rows));
  await applyAsAtBackfill(sql, plan);
  return {
    given: plan.given,
    leftBlank: plan.leftBlank,
    kept: plan.kept,
    finalsFilled: plan.finalsFilled,
    kpi: kpiAsAt(asAtRowsFromDb(rows), plan),
  };
}

function kpiAsAt(rows, plan) {
  const hit = rows.find((row) => (Array.isArray(row.sources) ? row.sources : []).some(
    (source) => String(source?.text || "").includes("Sheet: Fund KPIs")
  ));
  if (!hit) return null;
  const written = (plan.writes || []).find((write) => write.reviewId === hit.reviewId);
  const stored = asAtFromState({ asAt: hit.asAt });
  return {
    date: written?.date || stored.date || "",
    kept: !written,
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
