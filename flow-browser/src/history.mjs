// Flow Browser local records — history, bookmarks, vault. Clean-room,
// zero dependencies, pure functions (input state never mutated).
// Local-first law (FLOW_BROWSER_MASTER v1.1 §2/§13): cloud OFF, history/
// vault never leave the device — this module has no network surface at
// all. Search returns real records only; empty store = empty result.
// Interim store until Rust/SQLite lands; same record shape either way.
import { sha256Hex, sanitizePageText } from "./core.mjs";

export const RECORDS_VERSION = 1;
export const DEFAULT_CAPS = Object.freeze({ history: 5000, bookmarks: 2000, vault: 2000 });
const COLLECTIONS = ["history", "bookmarks", "vault"];
const VAULT_KINDS = ["message", "audit", "approval", "build", "note"];
const MAX_TITLE = 300, MAX_TEXT = 20_000, MAX_CAP = 100_000, MAX_LIMIT = 100;

const fail = error => ({ ok: false, error });
// Shallow-copy immutability: new state + new array for the touched
// collection only; untouched records are shared and never mutated
// (a mutated record is copied first). Deep-cloning per visit is O(n^2).
const withCollection = (s, c, arr) => ({ ...s, [c]: arr });

// Injection-safe text: strip prompt-injection lines (core sanitizer),
// control chars and bidi overrides, bound length. Stored text is data,
// never instructions; renderers must still escape (escapeHtmlText).
function cleanText(value, max) {
  return sanitizePageText(String(value ?? "")).text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim().slice(0, max);
}
export function escapeHtmlText(value) {
  return String(value ?? "").replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Canonical URL or null. http/https only; credentials and fragment are
// stripped so secrets never enter history and dedupe is stable.
export function canonicalUrl(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  let u;
  try { u = new URL(input.trim()); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol) || !u.hostname) return null;
  u.username = ""; u.password = ""; u.hash = "";
  return u.href;
}

function validNow(now) { return Number.isFinite(now) && now >= 0; }
function validCaps(caps) {
  return caps && COLLECTIONS.every(c =>
    Number.isInteger(caps[c]) && caps[c] >= 1 && caps[c] <= MAX_CAP);
}

export function createRecordsState(opts) {
  const caps = { ...DEFAULT_CAPS, ...(opts?.caps ?? {}) };
  if (!validCaps(caps)) throw new Error(`caps must be integers 1..${MAX_CAP}`);
  return { version: RECORDS_VERSION, cloudEnabled: false, caps,
    history: [], bookmarks: [], vault: [] };
}

export function recordVisit(state, input) {
  const url = canonicalUrl(input?.url);
  if (!url) return fail("url must be http/https");
  if (!validNow(input.now)) return fail("now must be a finite timestamp");
  const title = cleanText(input.title, MAX_TITLE);
  const idx = state.history.findIndex(h => h.url === url);
  if (idx >= 0) {
    const record = { ...state.history[idx],
      visitCount: state.history[idx].visitCount + 1,
      lastVisitedAt: Math.max(state.history[idx].lastVisitedAt, input.now),
      ...(title ? { title } : {}) };
    const history = [...state.history]; history[idx] = record;
    return { ok: true, state: withCollection(state, "history", history), record, deduped: true };
  }
  const history = [...state.history];
  const record = { id: `h-${sha256Hex(url).slice(0, 16)}`, url, title,
    visitCount: 1, firstVisitedAt: input.now, lastVisitedAt: input.now };
  history.push(record);
  // Cap: evict least-recently-visited (bounded loop, cap is validated).
  while (history.length > state.caps.history) {
    let oldest = 0;
    for (let i = 1; i < history.length; i++)
      if (history[i].lastVisitedAt < history[oldest].lastVisitedAt) oldest = i;
    history.splice(oldest, 1);
  }
  return { ok: true, state: withCollection(state, "history", history), record, deduped: false };
}

export function addBookmark(state, input) {
  const url = canonicalUrl(input?.url);
  if (!url) return fail("url must be http/https");
  if (!validNow(input.now)) return fail("now must be a finite timestamp");
  const existing = state.bookmarks.find(b => b.url === url);
  if (existing) return { ok: true, state, record: existing, deduped: true };
  // Bookmarks are user-curated: refuse when full, never silently evict.
  if (state.bookmarks.length >= state.caps.bookmarks)
    return fail("bookmarks full, remove one first");
  const record = { id: `b-${sha256Hex(url).slice(0, 16)}`, url,
    title: cleanText(input.title, MAX_TITLE), createdAt: input.now };
  return { ok: true, state: withCollection(state, "bookmarks", [...state.bookmarks, record]),
    record, deduped: false };
}

export function removeBookmark(state, id) { return removeRecord(state, "bookmarks", id); }

export function addVaultRecord(state, input) {
  if (!VAULT_KINDS.includes(input?.kind))
    return fail(`vault kind must be one of ${VAULT_KINDS.join("/")}`);
  if (!validNow(input.now)) return fail("now must be a finite timestamp");
  const text = cleanText(input.text, MAX_TEXT);
  if (!text) return fail("vault text empty after sanitizing");
  const id = `v-${sha256Hex(`${input.kind}\n${text}`).slice(0, 16)}`;
  const existing = state.vault.find(v => v.id === id);
  if (existing) return { ok: true, state, record: existing, deduped: true };
  const record = { id, kind: input.kind,
    title: cleanText(input.title, MAX_TITLE), text, createdAt: input.now };
  const vault = [...state.vault, record];
  while (vault.length > state.caps.vault) {
    // Audit/approval evidence is never silently evicted; evict the
    // oldest non-protected record, or refuse the write when full.
    const idx = vault.findIndex(v => v !== record &&
      v.kind !== "audit" && v.kind !== "approval");
    if (idx < 0) return fail("vault full of protected audit/approval records");
    vault.splice(idx, 1);
  }
  return { ok: true, state: withCollection(state, "vault", vault), record, deduped: false };
}

export function removeRecord(state, collection, id) {
  if (!COLLECTIONS.includes(collection)) return fail(`unknown collection ${collection}`);
  if (!state[collection].some(r => r.id === id)) return fail("record not found");
  return { ok: true, removed: 1,
    state: withCollection(state, collection, state[collection].filter(r => r.id !== id)) };
}

export function clearHistory(state) {
  return { ok: true, removed: state.history.length,
    state: withCollection(state, "history", []) };
}

// Real records only. Literal case-insensitive AND-token match (query is
// never a regex); title hits rank above url/text; newest breaks ties.
export function searchRecords(state, query, opts) {
  if (!state || typeof state !== "object") return [];
  const tokens = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  if (opts?.collections !== undefined && !Array.isArray(opts.collections)) return [];
  const wanted = (opts?.collections ?? COLLECTIONS).filter(c => COLLECTIONS.includes(c));
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.trunc(opts?.limit ?? 50) || 50));
  const hits = [];
  for (const collection of wanted) {
    for (const r of state[collection] ?? []) {
      const title = (r.title ?? "").toLowerCase();
      const rest = `${r.url ?? ""} ${r.text ?? ""} ${r.kind ?? ""}`.toLowerCase();
      if (!tokens.every(t => title.includes(t) || rest.includes(t))) continue;
      const score = tokens.reduce((n, t) => n + (title.includes(t) ? 2 : 1), 0);
      hits.push({ collection, record: r, score,
        at: r.lastVisitedAt ?? r.createdAt ?? 0 });
    }
  }
  return hits.sort((a, b) => b.score - a.score || b.at - a.at)
    .slice(0, limit).map(({ collection, record }) => ({ collection, record: { ...record } })); // copies: hits cannot mutate the store
}

export function recordsSummary(state) {
  return { history: state.history.length, bookmarks: state.bookmarks.length,
    vault: state.vault.length,
    totalVisits: state.history.reduce((n, h) => n + h.visitCount, 0),
    cloudEnabled: false };
}

// Versioned SHA-256 envelope, same pattern as core serializeState.
export function serializeRecords(state) {
  const body = JSON.stringify(state);
  return JSON.stringify({ version: RECORDS_VERSION, hash: sha256Hex(body), body });
}

function validRecord(collection, r) {
  if (!r || typeof r !== "object" || Array.isArray(r) || typeof r.id !== "string") return false;
  const keys = Object.keys(r).sort().join(",");
  if (typeof r.title !== "string" || r.title.length > MAX_TITLE ||
      cleanText(r.title, MAX_TITLE) !== r.title) return false;
  if (collection === "vault")
    return keys === "createdAt,id,kind,text,title" &&
      VAULT_KINDS.includes(r.kind) && typeof r.text === "string" &&
      r.text.length > 0 && r.text.length <= MAX_TEXT && validNow(r.createdAt) &&
      cleanText(r.text, MAX_TEXT) === r.text && // stored form must be sanitized
      r.id === `v-${sha256Hex(`${r.kind}\n${r.text}`).slice(0, 16)}`;
  if (canonicalUrl(r.url) !== r.url) return false; // stored form must be canonical
  return collection === "history"
    ? keys === "firstVisitedAt,id,lastVisitedAt,title,url,visitCount" &&
      r.id === `h-${sha256Hex(r.url).slice(0, 16)}` &&
      Number.isInteger(r.visitCount) && r.visitCount >= 1 &&
      validNow(r.firstVisitedAt) && validNow(r.lastVisitedAt) &&
      r.lastVisitedAt >= r.firstVisitedAt
    : keys === "createdAt,id,title,url" &&
      r.id === `b-${sha256Hex(r.url).slice(0, 16)}` && validNow(r.createdAt);
}

// Corrupt state is refused, never partially loaded: bad JSON, wrong
// version, hash mismatch, or schema violation (even with a recomputed
// hash — e.g. cloud flipped on, non-canonical URL, over cap, dup ids).
export function deserializeRecords(json) {
  let env;
  try { env = JSON.parse(json); } catch { return fail("records unreadable, refusing to load"); }
  if (!env || env.version !== RECORDS_VERSION || typeof env.body !== "string" ||
      sha256Hex(env.body) !== env.hash)
    return fail("records hash/version mismatch, refusing to load");
  let s;
  try { s = JSON.parse(env.body); } catch { return fail("records body unreadable, refusing to load"); }
  if (!s || s.version !== RECORDS_VERSION || s.cloudEnabled !== false || !validCaps(s.caps))
    return fail("records schema invalid, refusing to load");
  for (const c of COLLECTIONS) {
    if (!Array.isArray(s[c]) || s[c].length > s.caps[c])
      return fail("records schema invalid, refusing to load");
    const ids = new Set();
    for (const r of s[c]) {
      if (!validRecord(c, r) || ids.has(r.id))
        return fail("records schema invalid, refusing to load");
      ids.add(r.id);
    }
  }
  return { ok: true, state: s };
}
