/**
 * B670 / B740. Local runs default to the Neon preview branch. Production only when
 * USE_PRODUCTION_DB=1. Deployed Vercel (production or preview) keeps DATABASE_URL.
 *
 * Local `.env.local` from `vercel env pull` can set VERCEL=1 and VERCEL_ENV=production.
 * Those names must not select production. A real deployment also sets VERCEL_REGION
 * at runtime; env pull does not.
 *
 * Callers: getSql, scripts/db/migrate.mjs, scripts/diagnostic/lib/env.mjs,
 * scripts/db/backfill-*.mjs that print a database label.
 */

export const USE_PRODUCTION_DB_ENV = "USE_PRODUCTION_DB";

/** Neon production compute for this project. Local refuses this host unless USE_PRODUCTION_DB=1. */
export const PRODUCTION_DB_HOST_MARK = "ep-patient-butterfly-b2ux6fp3";

export function hostnameOfDatabaseUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const normalised = raw.replace(/^postgres(ql)?:/i, "http:");
    return new URL(normalised).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isProductionConnectionString(url) {
  return hostnameOfDatabaseUrl(url).includes(PRODUCTION_DB_HOST_MARK);
}

export function refuseLocalProductionDatabase(resolved, env = process.env) {
  if (isDeployedVercel(env)) return;
  if (!isProductionConnectionString(resolved?.url)) return;
  if (wantsProductionDb(env)) return;
  const err = new Error(
    "Local backend refused the production database. Set USE_PRODUCTION_DB=1 to use it."
  );
  err.name = "LocalProductionDatabaseRefused";
  err.code = "LOCAL_PRODUCTION_DB_REFUSED";
  throw err;
}

export function isDeployedVercel(env = process.env) {
  const vercelEnv = String(env.VERCEL_ENV || "");
  if (vercelEnv !== "production" && vercelEnv !== "preview") return false;
  return String(env.VERCEL_REGION || "").trim().length > 0;
}

export function wantsProductionDb(env = process.env) {
  return String(env[USE_PRODUCTION_DB_ENV] || "") === "1";
}

/**
 * Route / serverless client URL. Local default is preview (pooled if set, else unpooled).
 * Falls back to DATABASE_URL when no preview URL is configured (tests, older .env).
 * Returns { url, label } where label is production | preview | vercel | unset.
 */
export function resolveRouteDatabaseUrl(env = process.env) {
  if (isDeployedVercel(env)) {
    const url = env.DATABASE_URL || "";
    return { url, label: url ? (env.VERCEL_ENV || "vercel") : "unset" };
  }
  if (wantsProductionDb(env)) {
    const url = env.DATABASE_URL || "";
    return { url, label: url ? "production" : "unset" };
  }
  const preview =
    env.PREVIEW_DATABASE_URL ||
    env.PREVIEW_DATABASE_URL_UNPOOLED ||
    "";
  if (preview) return { url: preview, label: "preview" };
  const url = env.DATABASE_URL || "";
  return { url, label: url ? "production" : "unset" };
}

/**
 * Unpooled URL for migrations and one-shot scripts.
 * Local default is preview. USE_PRODUCTION_DB=1 selects production.
 */
export function resolveScriptDatabaseUrl(env = process.env, { fileText = "" } = {}) {
  const fromFile = (key) => {
    for (const line of String(fileText || "").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      if (trimmed.slice(0, eq).trim() !== key) continue;
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      return value;
    }
    return "";
  };
  const pick = (key) => fromFile(key) || env[key] || "";
  if (wantsProductionDb(env) || isDeployedVercel(env)) {
    const url = pick("DATABASE_URL_UNPOOLED") || pick("DATABASE_URL");
    return { url, label: url ? "production" : "unset" };
  }
  const url = pick("PREVIEW_DATABASE_URL_UNPOOLED") || pick("PREVIEW_DATABASE_URL");
  return { url, label: url ? "preview" : "unset" };
}

export function printDatabaseTarget(label, { log = console.log } = {}) {
  const text = String(label || "");
  if (text === "production" || text === "PRODUCTION" || text.startsWith("production")) {
    const line = "Database: PRODUCTION";
    if (log === console.log) log(`\x1b[31m${line}\x1b[0m`);
    else log(line);
    return;
  }
  if (text === "preview") {
    log("Database: preview");
    return;
  }
  if (text === "unset") {
    log("Database: unset");
    return;
  }
  log(`Database: ${text}`);
}
