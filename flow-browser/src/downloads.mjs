// Flow Browser download plan queue (hour-77). Clean-room, zero deps,
// pure functions (input state never mutated), no network surface.
//
// This shell cannot download files (framed pages are sandboxed without
// allow-downloads, hour-73). A plan is only a local queue entry for a
// future native shell, which must re-confirm with the user before any
// fetch: status is "planned", never "downloaded", and nothing here
// fetches, probes or verifies the remote file. Only http/https URLs
// whose path ends in a known download extension (same heuristic as
// the hour-73 refusal) can be planned. Credentials, sensitive query
// parameters and fragments are stripped before storage; a remaining
// non-sensitive query is kept, like history/bookmarks, so the stored
// envelope must be treated as private.
import { sha256Hex } from "./sha256.mjs";
import { downloadRefusalFor, redactUrlSecrets } from "./urlpolicy.mjs";

export const DOWNLOADS_VERSION = 1;
export const MAX_DOWNLOAD_PLANS = 200;
const MAX_URL = 16384;
const PLAN_KEYS = ["createdAt", "extension", "host", "id", "status", "url"];

const fail = error => ({ ok: false, error });

// Canonical stored URL or null: redacted (credentials + sensitive
// params stripped by urlpolicy), fragment cut, download-extension
// path required. Re-canonicalizing a stored URL is a fixed point,
// which deserialize uses to refuse forged/non-redacted entries.
function canonicalPlanUrl(input) {
  if (typeof input !== "string" || !input.trim() || input.length > MAX_URL)
    return null;
  const redacted = redactUrlSecrets(input.trim());
  if (!redacted) return null;
  let u;
  try { u = new URL(redacted); } catch { return null; }
  u.hash = "";
  if (!downloadRefusalFor(u.href)) return null;
  return u.href;
}

export function createDownloadPlans() {
  return { version: DOWNLOADS_VERSION, plans: [] };
}

export function addDownloadPlan(state, input, now) {
  if (!state || !Array.isArray(state.plans)) return fail("invalid download plan state");
  if (!Number.isFinite(now) || now < 0) return fail("invalid time");
  const url = canonicalPlanUrl(input);
  if (!url) return fail("not a downloadable file address (http/https ending in a known download extension, e.g. .zip/.msi/.dmg)");
  const id = `d-${sha256Hex(url).slice(0, 16)}`;
  if (state.plans.some(p => p.id === id))
    return fail("already planned (duplicate refused, nothing merged)");
  if (state.plans.length >= MAX_DOWNLOAD_PLANS)
    return fail(`download plan limit reached (max ${MAX_DOWNLOAD_PLANS}); remove a plan first — nothing evicted`);
  const u = new URL(url);
  const plan = { id, url, host: u.hostname,
    extension: downloadRefusalFor(url).extension,
    status: "planned", createdAt: now };
  return { ok: true, plan,
    state: { version: DOWNLOADS_VERSION, plans: [...state.plans, plan] } };
}

export function removeDownloadPlan(state, id) {
  if (!state || !Array.isArray(state.plans)) return fail("invalid download plan state");
  if (!state.plans.some(p => p.id === id)) return fail("download plan not found");
  return { ok: true,
    state: { version: DOWNLOADS_VERSION,
      plans: state.plans.filter(p => p.id !== id) } };
}

export function serializeDownloadPlans(state) {
  const body = JSON.stringify({ version: DOWNLOADS_VERSION,
    plans: state.plans });
  return JSON.stringify({ version: DOWNLOADS_VERSION,
    hash: sha256Hex(body), body });
}

function validPlan(p) {
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  if (JSON.stringify(Object.keys(p).sort()) !== JSON.stringify(PLAN_KEYS))
    return false;
  if (p.status !== "planned") return false; // never "downloaded" here
  if (!Number.isFinite(p.createdAt) || p.createdAt < 0) return false;
  const url = canonicalPlanUrl(p.url);
  if (!url || url !== p.url) return false; // stored form must be redacted
  if (p.id !== `d-${sha256Hex(url).slice(0, 16)}`) return false;
  const u = new URL(url);
  return p.host === u.hostname
    && p.extension === downloadRefusalFor(url).extension;
}

// Strict, fail-closed: any hash/shape/forgery problem refuses the
// whole envelope (honest empty + note in the UI), never a partial load.
export function deserializeDownloadPlans(text) {
  let env;
  try { env = JSON.parse(String(text ?? "")); }
  catch { return fail("download plans refused: not valid JSON"); }
  if (!env || env.version !== DOWNLOADS_VERSION
      || typeof env.body !== "string" || typeof env.hash !== "string"
      || sha256Hex(env.body) !== env.hash)
    return fail("download plans refused: envelope hash/version mismatch");
  let body;
  try { body = JSON.parse(env.body); }
  catch { return fail("download plans refused: body not valid JSON"); }
  if (!body || body.version !== DOWNLOADS_VERSION
      || !Array.isArray(body.plans)
      || body.plans.length > MAX_DOWNLOAD_PLANS
      || !body.plans.every(validPlan)
      || new Set(body.plans.map(p => p.id)).size !== body.plans.length)
    return fail("download plans refused: invalid or forged plan records");
  return { ok: true,
    state: { version: DOWNLOADS_VERSION, plans: body.plans } };
}

// hour-79: download plan export/verify, same pure pattern as
// bookmarks (hour-45). Export re-redacts every URL (defense in depth:
// stored plans are already redacted), discloses redactedUrls inside
// the digest, recomputes id/host/extension from the exported URL,
// and refuses whole on collision after redaction. Status stays
// "planned" — an export never claims anything was downloaded.
// Verify is standalone tamper-evidence (digest, not a signature):
// secret/fragment URLs, extra fields, duplicates and any status
// other than "planned" are refused even with a recomputed digest,
// because every record must pass validPlan (redacted fixed point).
export const MAX_DOWNLOAD_PLANS_EXPORT_CHARS = 8_000_000;
const plansDigest = (records, redactedUrls) =>
  sha256Hex(JSON.stringify({ records, redactedUrls }));

export function buildDownloadPlansExport(state, now) {
  if (!state || typeof state !== "object" || !Array.isArray(state.plans)
      || state.plans.length > MAX_DOWNLOAD_PLANS)
    return { ok: false, reason: "download plans state invalid, refusing export" };
  if (!Number.isFinite(now) || now < 0)
    return { ok: false, reason: "export timestamp must be finite" };
  let redactedUrls = 0;
  const records = [];
  for (const p of state.plans) {
    if (!p || typeof p !== "object" || Array.isArray(p)
        || JSON.stringify(Object.keys(p).sort()) !== JSON.stringify(PLAN_KEYS)
        || p.status !== "planned"
        || !Number.isFinite(p.createdAt) || p.createdAt < 0
        || typeof p.url !== "string")
      return { ok: false, reason: "download plan record invalid, refusing export" };
    const url = canonicalPlanUrl(p.url);
    if (!url)
      return { ok: false, reason: "download plan url invalid, refusing export" };
    if (url !== p.url) redactedUrls++;
    records.push({ id: `d-${sha256Hex(url).slice(0, 16)}`, url,
      host: new URL(url).hostname,
      extension: downloadRefusalFor(url).extension,
      status: "planned", createdAt: p.createdAt });
  }
  if (new Set(records.map(r => r.id)).size !== records.length)
    return { ok: false, reason: "download plans collide after redaction, refusing export" };
  const body = { format: "flow-browser-download-plans-export", version: 1,
    exportedAt: now, entries: records.length, redactedUrls,
    digest: plansDigest(records, redactedUrls), records };
  return { ok: true, entries: records.length, redactedUrls,
    digest: body.digest, text: JSON.stringify(body, null, 2) };
}

export function verifyDownloadPlansExport(text) {
  if (typeof text !== "string" || !text
      || text.length > MAX_DOWNLOAD_PLANS_EXPORT_CHARS)
    return { ok: false, reason: "export missing or too large" };
  let body;
  try { body = JSON.parse(text); }
  catch { return { ok: false, reason: "export is not JSON" }; }
  if (!body || typeof body !== "object" || Array.isArray(body)
      || body.format !== "flow-browser-download-plans-export"
      || body.version !== 1
      || !Number.isFinite(body.exportedAt) || body.exportedAt < 0
      || !Number.isInteger(body.entries) || body.entries < 0
      || !Number.isInteger(body.redactedUrls)
      || body.redactedUrls < 0 || body.redactedUrls > body.entries
      || typeof body.digest !== "string" || !Array.isArray(body.records)
      || body.records.length > MAX_DOWNLOAD_PLANS
      || Object.keys(body).sort().join(",") !==
        "digest,entries,exportedAt,format,records,redactedUrls,version")
    return { ok: false, reason: "export shape malformed" };
  const ids = new Set();
  for (const r of body.records) {
    if (!validPlan(r) || ids.has(r.id))
      return { ok: false, reason: "download plan record malformed (secret/non-canonical url, status not planned, extra field, or duplicate)" };
    ids.add(r.id);
  }
  if (body.records.length !== body.entries)
    return { ok: false, reason: `entries ${body.records.length} != expected ${body.entries} (truncated or extended)` };
  if (plansDigest(body.records, body.redactedUrls) !== body.digest)
    return { ok: false, reason: "export digest mismatch (tampered)" };
  return { ok: true, entries: body.entries,
    redactedUrls: body.redactedUrls, digest: body.digest };
}
