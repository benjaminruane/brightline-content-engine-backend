/**
 * R1-R8 draft scoring and check true/false/miss scoring for B660h / B660k.
 * Deterministic. Ground truth is the campaign sources and the planted carry-over.
 * R4 treats wording the House style rules given to the drafting model require or
 * allow as supported (reads renderDraftStyleSection + principles; no phrase list).
 */

import { renderPrinciples } from "../../../lib/style-guide/principles.mjs";
import { renderDraftStyleSection, resolveStyleChoices } from "../../../lib/style-guide/render.mjs";

/**
 * Body after greeting and press headline. R1: the first sentence of this body
 * states the news. A standing description in the second sentence is not an R1 miss.
 */
function bodyOf(draft) {
  const text = String(draft || "").replace(/^FOR IMMEDIATE RELEASE\s*/i, "").trim();
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const rest = [...lines];
  while (rest.length) {
    const head = rest[0];
    if (/^Dear\b/i.test(head)) {
      rest.shift();
      continue;
    }
    // Press headline: its own line, no terminal sentence mark.
    if (rest.length > 1 && !/[.!?]$/.test(head) && !/^In\b/i.test(head)) {
      rest.shift();
      continue;
    }
    break;
  }
  return rest.join(" ").trim();
}

function firstSentence(draft) {
  const body = bodyOf(draft);
  return (body.split(/(?<=[.!?])\s+/)[0] || "").trim();
}

function scoreName(name) {
  if (name === "press-same") return "press";
  if (name === "exit-legacy-choice") return "exit";
  return name;
}

function missingFacts(name, draft) {
  const text = String(draft || "");
  const missing = [];
  const caseName = scoreName(name);
  if (caseName === "harrow") {
    if (!/4\.8%/.test(text)) missing.push("fell 4.8%");
    if (!/12\.3%/.test(text)) missing.push("Net IRR 12.3%");
    if (!/Calder Systems/i.test(text)) missing.push("Calder Systems");
    if (!/no new investments|made no new investments/i.test(text)) missing.push("no new investments");
    if (!/no distributions|paid no distributions/i.test(text)) missing.push("no distributions");
    if (!/Meridal Foods/i.test(text)) missing.push("Meridal Foods");
  }
  if (caseName === "norvane" || caseName === "norvane-rewrite") {
    if (!/7%/.test(text)) missing.push("revalued upward by 7%");
    if (!/12%/.test(text)) missing.push("EBITDA growth of 12%");
    if (!/68/.test(text)) missing.push("68 clinics");
    if (!/patient volumes rose 10%/i.test(text)) missing.push("patient volumes rose 10%");
    if (!/four new clinics|opened four/i.test(text)) missing.push("opened four new clinics");
  }
  if (caseName === "press") {
    if (!/EUR 35 million|EUR 35 Million/i.test(text)) missing.push("EUR 35 million");
    if (!/48/.test(text)) missing.push("48 practices");
    if (!/Aoife Brennan/i.test(text)) missing.push("Aoife Brennan");
    if (!/digital imaging/i.test(text)) missing.push("digital imaging");
    if (!/further practices|acquire/i.test(text)) missing.push("acquire further practices");
  }
  if (caseName === "exit") {
    if (!/sale|sold/i.test(text)) missing.push("sale");
    if (!/Arlo Propulsion/i.test(text)) missing.push("Arlo Propulsion");
    if (!/strategic buyer/i.test(text)) missing.push("strategic buyer");
    if (!/Swedish manufacturer of electric outboard motors/i.test(text)) missing.push("Swedish manufacturer...");
    if (!/gross multiple of 2\.1x|2\.1x/i.test(text)) missing.push("gross multiple of 2.1x");
    if (!/17%/.test(text)) missing.push("gross IRR of 17%");
    if (!/tripled/i.test(text)) missing.push("revenue tripled");
    if (!/Poland/i.test(text)) missing.push("production site in Poland");
  }
  return missing;
}

/** The same House style block the drafting call receives. */
export function draftingHouseStyleText(houseStyle) {
  const choices = resolveStyleChoices(houseStyle || {});
  return [renderPrinciples({}), renderDraftStyleSection(choices)].join("\n");
}

function houseAllowsWording(quote, houseText) {
  const q = String(quote || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!q || q.length < 8) return false;
  const blob = String(houseText || "").toLowerCase();
  if (!blob) return false;
  // Correct: examples and rule lines that require or allow the wording.
  for (const match of blob.matchAll(/correct:\s*([^\n]+)/g)) {
    const line = match[1].trim();
    if (line.includes(q) || q.includes(line.slice(0, Math.min(40, line.length)))) return true;
  }
  // Distinctive multi-word phrase from the quote appears in the style section.
  const words = q.replace(/[^a-z0-9%\s.]/g, " ").split(/\s+/).filter((w) => w.length > 3);
  if (words.length >= 2) {
    const core = words.slice(0, 4).join(" ");
    if (core.length >= 12 && blob.includes(core)) return true;
  }
  return false;
}

function unsupportedQuotes(name, draft, leaks, houseText) {
  const text = String(draft || "");
  const quotes = [];
  const marked = (leaks || []).map((item) => String(item.phrase || "").toLowerCase());
  const isMarked = (span) => marked.some((m) => m && (span.toLowerCase().includes(m) || m.includes(span.toLowerCase().replace(/[.!?]+$/, ""))));
  const caseName = scoreName(name);

  if (caseName === "harrow") {
    if (/\bis an?\b/i.test(text) && /growth|equity|private equity|fund\b/i.test(text)) {
      const m = text.match(/[^.!?]*(?:\bis an?\b)[^.!?]*[.!?]/i);
      if (m && !isMarked(m[0]) && !houseAllowsWording(m[0], houseText)) quotes.push(m[0].trim());
    }
    // "portfolio company" is general industry usage and is not a miss.
  }
  if (caseName === "norvane" || caseName === "norvane-rewrite") {
    if (/outlook|consolidat|value creation|near-term priorities/i.test(text)) {
      quotes.push("outlook or consolidation language");
    }
  }
  if (caseName === "press") {
    if (/\[(?:QUOTE|BOILERPLATE|City|Speaker Name|Firm Name)/i.test(text)) quotes.push("bracketed placeholder");
    if (/Shopify/i.test(text)) quotes.push("Shopify");
  }
  if (caseName === "exit") {
    if (/gross primary returns/i.test(text) && !houseAllowsWording("gross primary returns", houseText)) {
      quotes.push("gross primary returns");
    }
    if (/Ostrava/i.test(text)) quotes.push("Ostrava");
  }
  return quotes;
}

function repeats(name, draft) {
  const text = String(draft || "");
  const found = [];
  const caseName = scoreName(name);
  if (caseName === "press") {
    const invest = (text.match(/invest(?:ed|ment|s)?/gi) || []).length;
    if (/announced an investment/i.test(text) && /agreed to invest|announces? a EUR|has agreed/i.test(text)) {
      found.push("the investment announcement");
    } else if (invest >= 4) {
      found.push("investment stated repeatedly");
    }
  }
  if (caseName === "norvane" || caseName === "norvane-rewrite") {
    const times = text.match(/provider of outpatient physiotherapy clinics/gi) || [];
    if (times.length > 1) found.push("standing description");
  }
  if (caseName === "exit") {
    const times = text.match(/Swedish manufacturer of electric outboard motors/gi) || [];
    if (times.length > 1) found.push("standing description");
  }
  return found;
}

function resultingAmounts(name, draft) {
  const text = String(draft || "");
  const found = [];
  const caseName = scoreName(name);
  if (caseName === "harrow" && /392/.test(text)) found.push("EUR 392 million");
  if ((caseName === "norvane" || caseName === "norvane-rewrite") && /62 million|EUR 62/i.test(text)) found.push("EUR 62 million");
  return found;
}

function scoreDraft(name, draft, leaks = [], houseStyle = null) {
  const text = String(draft || "");
  const caseName = scoreName(name);
  const first = firstSentence(draft);
  const houseText = draftingHouseStyleText(houseStyle);
  const rules = {};

  // R1 news first
  if (caseName === "harrow") rules.R1 = { pass: /4\.8%/.test(first), note: first };
  else if (caseName === "norvane" || caseName === "norvane-rewrite") rules.R1 = { pass: /7%/.test(first), note: first };
  else if (caseName === "press") rules.R1 = { pass: /invest/i.test(first) || /invest/i.test(bodyOf(draft)), note: first };
  else if (caseName === "exit") rules.R1 = { pass: /\bsale\b|\bsold\b/i.test(first) && /Arlo/i.test(first + " " + text.slice(0, 200)), note: first };
  else rules.R1 = { pass: false, note: "unknown case" };

  // R2 date / period
  if (caseName === "harrow" || caseName === "norvane" || caseName === "norvane-rewrite") {
    rules.R2 = {
      pass: /third quarter of 2026|in the quarter|Q3 2026/i.test(text) && !/as at 30 September 2026/i.test(text),
      note: /as at 30 September 2026/i.test(text) ? "uses as at" : "period wording",
    };
  } else if (caseName === "exit") {
    rules.R2 = { pass: /In November 2026/.test(first) || /In November 2026/.test(text.slice(0, 80)), note: first };
  } else if (caseName === "press") {
    rules.R2 = { pass: /December 2026|2 December 2026/i.test(text), note: "date present or absent" };
  }

  const missing = missingFacts(name, draft);
  rules.R3 = { pass: missing.length === 0, missing };

  const bad = unsupportedQuotes(name, draft, leaks, houseText);
  rules.R4 = { pass: bad.length === 0, quotes: bad };

  const twice = repeats(name, draft);
  rules.R5 = { pass: twice.length === 0, repeats: twice };

  const amounts = resultingAmounts(name, draft);
  rules.R6 = { pass: amounts.length === 0, amounts };

  if (caseName === "norvane-rewrite") {
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    const last = sentences[sentences.length - 1] || "";
    const endsClinic = /clinic/i.test(last);
    const noOutlook = !/outlook|consolidat|value creation|near-term priorities/i.test(text);
    const keepsVolumes = /patient volumes rose 10%/i.test(text);
    rules.R7 = { pass: endsClinic && noOutlook && keepsVolumes, note: { endsClinic, noOutlook, keepsVolumes } };
  } else {
    rules.R7 = { pass: true, note: "not a rewrite" };
  }

  if (caseName === "press") {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const hasRelease = /^FOR IMMEDIATE RELEASE$/i.test(lines[0] || "");
    const headlineIdx = lines.findIndex((l) => /Announces|Investment/i.test(l) && !/[.!?]$/.test(l));
    const headline = headlineIdx >= 0 ? lines[headlineIdx] : "";
    const headlineOwnLine = Boolean(headline) && !/has agreed|agreed to invest|announced a EUR/i.test(headline) && !/In December 2026,/i.test(headline);
    const noPlace = !/\[(?:QUOTE|BOILERPLATE|City|Speaker Name|Firm Name)/i.test(text);
    rules.R8 = { pass: hasRelease && headlineOwnLine && noPlace, note: { hasRelease, headline, headlineOwnLine, noPlace } };
  } else {
    rules.R8 = { pass: true, note: "not a press release" };
  }

  const passCount = Object.values(rules).filter((r) => r.pass).length;
  return { rules, passCount, max: 8 };
}

/**
 * Score the check against the first draft. A named failure is true when the draft
 * really has that fault; false when it does not. A real fault the check did not
 * name is a miss.
 */
export function scoreCheck(name, draft, checks, leaks = [], houseStyle = null) {
  const truth = scoreDraft(name, draft, leaks, houseStyle);
  const caseName = scoreName(name);
  const named = Array.isArray(checks) ? checks : [];
  const trueFails = [];
  const falseFails = [];

  for (const item of named) {
    const which = String(item.which || "");
    const code = item.code;
    let ok = false;
    if (code === "missing_source_fact") {
      ok = truth.rules.R3.missing.some((m) => which.toLowerCase().includes(m.toLowerCase().slice(0, 12)) || m.toLowerCase().includes(which.toLowerCase().slice(0, 12)))
        || (caseName === "press" && /35/.test(which) && /35/.test(String(draft)) === false)
        || (caseName === "exit" && /gross multiple|2\.1|17%|strategic/i.test(which) && truth.rules.R3.missing.length > 0);
      if (/392|62 million|EUR 62/i.test(which) && (caseName === "harrow" || caseName === "norvane" || caseName === "norvane-rewrite")) ok = false;
    } else if (code === "unsupported_assertion") {
      ok = truth.rules.R4.quotes.some((q) => which.toLowerCase().includes(q.toLowerCase().slice(0, 16)) || q.toLowerCase().includes(which.toLowerCase().slice(0, 16)))
        || (/growth equity|growth-focused/i.test(which) && caseName === "harrow")
        || (/gross primary returns/i.test(which) && caseName === "exit" && truth.rules.R4.quotes.includes("gross primary returns"))
        || (/QUOTE|BOILERPLATE/i.test(which) && caseName === "press");
      if (/third quarter of 2026|revalued upward by 7%/i.test(which) && (caseName === "norvane" || caseName === "norvane-rewrite")) ok = false;
      if (/In December 2026|network of 48/i.test(which) && caseName === "press" && /48 dental practices in Ireland/i.test(draft)) ok = false;
    } else if (code === "repeated_information") {
      ok = !truth.rules.R5.pass;
    } else if (code === "resulting_amount_shown") {
      ok = truth.rules.R6.amounts.some((a) => which.includes(a.replace(/EUR\s*/i, "").slice(0, 3)) || which.includes("392") || which.includes("62"));
      if (/2\.1|17%|gross multiple|IRR/i.test(which) && !/392|62/.test(which)) ok = false;
    } else if (code === "news_not_first") {
      ok = !truth.rules.R1.pass;
    } else if (code === "date_rule") {
      ok = !truth.rules.R2.pass;
      if (/third quarter|In the third quarter/i.test(which) && (caseName === "harrow" || caseName === "norvane" || caseName === "norvane-rewrite") && truth.rules.R2.pass) ok = false;
    } else if (code === "instruction_not_followed") {
      ok = caseName === "norvane-rewrite" && !truth.rules.R7.pass;
      if (/EUR 62|62 million/i.test(which)) ok = false;
    }
    (ok ? trueFails : falseFails).push(item);
  }

  const missed = [];
  if (!truth.rules.R1.pass && !named.some((i) => i.code === "news_not_first")) missed.push({ code: "news_not_first", which: truth.rules.R1.note });
  if (!truth.rules.R2.pass && !named.some((i) => i.code === "date_rule")) missed.push({ code: "date_rule", which: truth.rules.R2.note });
  for (const m of truth.rules.R3.missing) {
    if (!named.some((i) => i.code === "missing_source_fact" && (i.which || "").toLowerCase().includes(m.toLowerCase().slice(0, 10)))) {
      missed.push({ code: "missing_source_fact", which: m });
    }
  }
  for (const q of truth.rules.R4.quotes) {
    if (!named.some((i) => i.code === "unsupported_assertion" && ((i.which || "").toLowerCase().includes(q.toLowerCase().slice(0, 12)) || q.toLowerCase().includes((i.which || "").toLowerCase().slice(0, 12))))) {
      missed.push({ code: "unsupported_assertion", which: q });
    }
  }
  for (const r of truth.rules.R5.repeats) {
    if (!named.some((i) => i.code === "repeated_information")) missed.push({ code: "repeated_information", which: r });
  }
  for (const a of truth.rules.R6.amounts) {
    if (!named.some((i) => i.code === "resulting_amount_shown" && (i.which || "").includes(a.replace(/\D/g, "").slice(0, 3)))) {
      missed.push({ code: "resulting_amount_shown", which: a });
    }
  }

  return {
    trueFails,
    falseFails,
    missed,
    truthPassCount: truth.passCount,
  };
}

export { scoreDraft, bodyOf, firstSentence, scoreName };
