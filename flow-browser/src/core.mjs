// Flow Browser core — clean-room, zero dependencies, pure and testable.
// Broker capability tokens, Task Envelope, hash-chained audit, sanitizer,
// address normalization, shell state reducer, measured text analysis.
export { validateEnvelope, validateTaskOutput, formatTaskOutput,
  createEnvelope, OUTPUT_CONTRACT, REQUIRED_OUTPUT_SECTIONS } from "./envelope.mjs";

import { sha256Hex } from "./sha256.mjs";
export { sha256Hex };

export const DENY_ALWAYS = ["/system/", "/vault/", "/keys/", "/modules/", "/.git/"];

function normalizePath(p) {
  let s = String(p).replace(/\\/g, "/");
  for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(s); if (d === s) break; s = d.replace(/\\/g, "/"); } catch { break; } }
  const parts = [];
  for (const seg of s.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") parts.pop(); else parts.push(seg);
  }
  return "/" + parts.join("/") + (s.endsWith("/") && parts.length ? "/" : "");
}
const PERMS = ["read", "write"];
const MAX_TTL = 3_600_000, MAX_CAP = 1000;

export function issueToken({ taskId, agentId, now, ttlMs, allow = [], network = { mode: "none", domains: [] }, maxFiles = 20, maxActions = 20 }) {
  if (!/^[A-Za-z0-9_-]+$/.test(taskId ?? "") || !agentId) throw new Error("taskId (safe charset) and agentId required");
  if (!Number.isFinite(now)) throw new Error("now must be finite");
  if (!(ttlMs > 0) || ttlMs > MAX_TTL) throw new Error("ttl must be 1..3600000 ms");
  for (const [n, v] of [["maxFiles", maxFiles], ["maxActions", maxActions]])
    if (!Number.isInteger(v) || v < 1 || v > MAX_CAP) throw new Error(`${n} must be 1..${MAX_CAP}`);
  for (const a of allow) if (!PERMS.includes(a.perm)) throw new Error(`perm not allowed: ${a.perm}`);
  return Object.freeze({
    taskId, agentId, issuedAt: now, expiresAt: now + ttlMs,
    allow: allow.map(a => ({ path: normalizePath(a.path), perm: a.perm })),
    deny: [...DENY_ALWAYS],
    network: { mode: network.mode, domains: (network.domains ?? []).map(d => String(d).toLowerCase()) },
    maxFiles, maxActions,
  });
}

export function brokerCheck(token, req = {}) {
  const deny = reason => ({ allowed: false, reason });
  // Shape/integrity every call: a forged or mutated token fails closed.
  // (Cryptographic signing arrives with the Rust Broker secret; until then
  // deny-superset + ttl/cap bounds are enforced here — see BUILD-LOG.)
  if (!token || typeof token !== "object") return deny("no token");
  if (!/^[A-Za-z0-9_-]+$/.test(token.taskId ?? "")) return deny("malformed token taskId");
  if (!Number.isFinite(token.issuedAt) || !Number.isFinite(token.expiresAt)
      || token.expiresAt - token.issuedAt <= 0 || token.expiresAt - token.issuedAt > MAX_TTL)
    return deny("malformed token lifetime");
  if (!Array.isArray(token.deny) || !DENY_ALWAYS.every(d => token.deny.includes(d)))
    return deny("deny list weakened");
  if (!Array.isArray(token.allow) || token.allow.some(a => !PERMS.includes(a?.perm) || typeof a?.path !== "string"))
    return deny("malformed allow list");
  for (const v of [token.maxFiles, token.maxActions])
    if (!Number.isInteger(v) || v < 1 || v > MAX_CAP) return deny("malformed caps");
  if (!token.network || !["none", "allowlist"].includes(token.network.mode) || !Array.isArray(token.network.domains))
    return deny("malformed network policy");
  // Expiry kills, every call; unmeasurable time fails closed.
  if (!Number.isFinite(req.now)) return deny("now required (finite)");
  if (req.now < token.issuedAt) return deny("token not yet valid");
  if (req.now >= token.expiresAt) return deny("token expired");
  for (const c of [req.actionCount ?? 0, req.fileCount ?? 0])
    if (!Number.isFinite(c) || c < 0) return deny("malformed counters");
  if ((req.actionCount ?? 0) >= token.maxActions) return deny("max actions reached");
  if ((req.fileCount ?? 0) >= token.maxFiles) return deny("max files reached");
  // Network and path are both checked when both present; deny wins.
  if (req.networkDomain) {
    if (token.network.mode !== "allowlist") return deny("network none by default");
    if (!token.network.domains.includes(String(req.networkDomain).toLowerCase()))
      return deny("domain not allowlisted");
    if (!req.path && !req.perm) return { allowed: true, reason: "domain allowlisted" };
  }
  if (!req.path || !PERMS.includes(req.perm)) return deny("path and valid perm required");
  const path = normalizePath(req.path), lower = path.toLowerCase();
  for (const d of token.deny) if ((lower + "/").startsWith(d.toLowerCase())) return deny(`deny list: ${d}`);
  if (req.perm === "write" && !path.startsWith(`/work/${token.taskId}/`)) return deny("write outside task work scope");
  const ok = token.allow.some(a => a.perm === req.perm && (path + "/").startsWith(a.path.endsWith("/") ? a.path : a.path + "/"));
  return ok ? { allowed: true, reason: "allowlisted" } : deny("not allowlisted");
}

export { createAudit, appendAudit, verifyAudit, auditHead, auditCategory,
  redactAuditText, AUDIT_CATEGORIES, buildAuditExport, verifyAuditExport } from "./audit.mjs";
import { createAudit, appendAudit, verifyAudit, auditHead } from "./audit.mjs";

export { sanitizePageText, MAX_PAGE_TEXT } from "./sanitizer.mjs";
import { sanitizePageText } from "./sanitizer.mjs";

import { classifyAddress, redactUrlSecrets, downloadRefusalFor } from "./urlpolicy.mjs";
export { downloadRefusalFor, DOWNLOAD_EXTENSIONS } from "./urlpolicy.mjs";
export function normalizeAddress(input) {
  const c=classifyAddress(input); if(c.ok) return {ok:true,url:c.url,search:c.action==="search",warnings:c.warnings,displayUrl:c.displayUrl}; return {ok:false,error:c.reason||"invalid address"};
}
function normalizeAddressLegacy(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { ok: false, error: "empty address" };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:/i.test(raw)) {
    return { ok: false, error: "scheme not allowed, http/https only" };
  }
  if (/\s/.test(raw) || !raw.includes(".")) {
    return { ok: true, url: `https://duckduckgo.com/?q=${encodeURIComponent(raw)}`, search: true };
  }
  try {
    const u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    if (!["http:", "https:"].includes(u.protocol)) return { ok: false, error: "scheme not allowed" };
    return { ok: true, url: u.href };
  } catch { return { ok: false, error: "invalid address" }; }
}

export { analyzeText, localReply, MAX_COMPARE_TABS } from "./localai.mjs";
import { localReply } from "./localai.mjs";

// D15: audit detail for a navigation is origin+path only — never the
// query string (search terms, tokens) and never userinfo. The full URL
// stays in tab history, disclosed by the pill/search notice.
function auditUrl(url) {
  if (url === "about:blank") return url;
  try { const u = new URL(url); return u.origin + u.pathname; }
  catch { return "unparseable-url"; }
}
function freshTab(id, now) {
  return { id, title: "New tab", url: "about:blank", history: ["about:blank"], historyIndex: 0, pageText: "", createdAt: now, pinned: false };
}
// hour-24: live caps = deserialize caps, single source. The reducer
// refuses (honest lastError, no mutation, no audit entry) rather than
// silently evicting — audit/approval evidence is never dropped, and a
// state the shell itself produced must always reload.
export const SHELL_CAPS = Object.freeze({ tabs: 200, messages: 20000,
  approvals: 20000, buildLog: 20000, audit: 20000, history: 1000,
  messageChars: 100000, approvalChars: 2000, urlChars: 16384, titleChars: 1000 });

// hour-27: sensitive kinds single source (Actor imports this list).
// classifySensitiveAction is a word-boundary heuristic over free-text
// requests so the queue can demand a written plan up front; the real
// gate remains the Actor lease (kind + plan + fingerprint + Broker).
export const SENSITIVE_ACTION_KINDS = Object.freeze(
  ["fill-form", "buy", "sign-in", "send", "delete", "download", "upload"]);
const SENSITIVE_PATTERNS = [
  ["fill-form", /\bfill[ -]?form\b/], ["buy", /\b(buy|purchase|checkout)\b/],
  ["sign-in", /\b(sign[ -]?in|log[ -]?in|login)\b/], ["send", /\bsend\b/],
  ["delete", /\bdelete\b/], ["download", /\bdownload\b/],
  ["upload", /\bupload\b/]];
export function classifySensitiveAction(text) {
  const t = String(text ?? "").toLowerCase();
  for (const [kind, re] of SENSITIVE_PATTERNS) if (re.test(t)) return kind;
  return null;
}

export function createShellState(now) {
  return { version: 1, tabs: [freshTab("tab-1", now)], activeTabId: "tab-1",
    messages: [], approvals: [], buildLog: [], audit: createAudit(),
    cloudEnabled: false, onboardingDismissed: false, lastError: "", lastNotice: "", counters: { tab: 1, msg: 0, approval: 0 } };
}

export function shellReduce(state, action) {
  const s = structuredClone(state);
  const auditNow = s.audit.length && Number.isFinite(action.now)
    ? Math.max(action.now, s.audit[s.audit.length - 1].at) : action.now;
  const tab = () => s.tabs.find(t => t.id === s.activeTabId);
  // Returns true (and sets lastError) when an audited mutation would
  // exceed a cap. Audit cap blocks every audited change: the hash
  // chain is append-only, eviction would destroy evidence.
  const capped = (name, wouldBe, cap) => {
    if (s.audit.length >= SHELL_CAPS.audit) {
      s.lastError = `audit limit reached (${SHELL_CAPS.audit} entries); export/archive before more changes`;
      return true;
    }
    if (wouldBe > cap) { s.lastError = `${name} limit reached (max ${cap})`; return true; }
    return false;
  };
  s.lastError = ""; s.lastNotice = "";
  switch (action.type) {
    case "NEW_TAB": {
      if (capped("tab", s.tabs.length + 1, SHELL_CAPS.tabs)) break;
      const id = `tab-${++s.counters.tab}`;
      s.tabs.push(freshTab(id, action.now)); s.activeTabId = id;
      // D14: audit every successful state change exactly once; ids/counts
      // only, never tab URL/title or user payload.
      s.audit = appendAudit(s.audit, { kind: "tab-new", detail: id,
        evidence: `tab=${id} tabs=${s.tabs.length}` }, auditNow);
      break;
    }
    case "CLOSE_TAB": {
      if (!s.tabs.some(t => t.id === action.tabId)) { s.lastError = "tab not found"; break; }
      // hour-89: a pinned tab is close-protected until unpinned.
      if (s.tabs.find(t => t.id === action.tabId).pinned === true)
        { s.lastError = "close refused: tab is pinned; unpin it first"; break; }
      if (capped("tab", 0, SHELL_CAPS.tabs)) break;
      s.tabs = s.tabs.filter(t => t.id !== action.tabId);
      let replacement = "";
      if (!s.tabs.length) {
        replacement = `tab-${++s.counters.tab}`;
        s.tabs = [freshTab(replacement, action.now)];
      }
      if (!s.tabs.some(t => t.id === s.activeTabId)) s.activeTabId = s.tabs[s.tabs.length - 1].id;
      s.audit = appendAudit(s.audit, { kind: "tab-close", detail: action.tabId,
        evidence: `tab=${action.tabId} tabs=${s.tabs.length} active=${s.activeTabId}${replacement ? ` replacement=${replacement}` : ""}` }, auditNow);
      break;
    }
    case "RESTORE_TAB": {
      // hour-85: reopen a closed tab from the shell's memory-only
      // stack. Strict shape: exact fields only (page text/title/id
      // can never be smuggled back), url must be the history entry
      // at historyIndex, and every entry must already be redacted
      // http/https or about:blank — a credential/sensitive-param or
      // download entry refuses the whole restore, no mutation/audit.
      const t = action.tab;
      const bad = msg => { s.lastError = `restore refused: ${msg}`; };
      if (!t || typeof t !== "object" || Array.isArray(t)
          || Object.keys(t).sort().join(",") !== "history,historyIndex,url")
        { bad("malformed closed tab"); break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { bad("invalid time"); break; }
      if (!Array.isArray(t.history) || t.history.length < 1
          || t.history.length > SHELL_CAPS.history
          || !t.history.every(h => typeof h === "string"
               && h.length <= SHELL_CAPS.urlChars)
          || !Number.isInteger(t.historyIndex)
          || t.historyIndex < 0 || t.historyIndex >= t.history.length
          || t.history[t.historyIndex] !== t.url)
        { bad("malformed tab history"); break; }
      if (t.history.some(h => redactUrlSecrets(h) !== h
          || downloadRefusalFor(h)))
        { bad("history entry is not a redacted page address"); break; }
      if (capped("tab", s.tabs.length + 1, SHELL_CAPS.tabs)) break;
      const id = `tab-${++s.counters.tab}`;
      // Title recomputed, never restored: hostname, or query-free
      // "Search" for a search tab. Page text is never restored.
      const title = t.url === "about:blank" ? "New tab"
        : t.url.startsWith("https://duckduckgo.com/?q=") ? "Search"
        : new URL(t.url).hostname;
      s.tabs.push({ id, title, url: t.url, history: [...t.history],
        historyIndex: t.historyIndex, pageText: "",
        createdAt: action.now, pinned: false });
      s.activeTabId = id;
      s.audit = appendAudit(s.audit, { kind: "tab-restore", detail: id,
        evidence: `tab=${id} tabs=${s.tabs.length} history=${t.history.length}` }, auditNow);
      break;
    }
    case "DUPLICATE_TAB": {
      // hour-87: copy url+back/forward history only, inserted after
      // the source. Page text is never copied and the title is
      // recomputed (search query-free), so duplicating cannot widen
      // what is stored. Forged/unknown tabId or invalid time refuses
      // whole, no mutation/audit.
      const srcIdx = typeof action.tabId === "string"
        ? s.tabs.findIndex(t => t.id === action.tabId) : -1;
      if (srcIdx < 0) { s.lastError = "duplicate refused: tab not found"; break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { s.lastError = "duplicate refused: invalid time"; break; }
      if (capped("tab", s.tabs.length + 1, SHELL_CAPS.tabs)) break;
      const src = s.tabs[srcIdx];
      const id = `tab-${++s.counters.tab}`;
      const title = src.url === "about:blank" ? "New tab"
        : src.url.startsWith("https://duckduckgo.com/?q=") ? "Search"
        : new URL(src.url).hostname;
      // hour-89: a duplicate is never pinned; duplicating a pinned
      // tab inserts after the pinned group, keeping pinned-first.
      const insertAt = src.pinned === true
        ? s.tabs.filter(x => x.pinned === true).length : srcIdx + 1;
      s.tabs.splice(insertAt, 0, { id, title, url: src.url,
        history: [...src.history], historyIndex: src.historyIndex,
        pageText: "", createdAt: action.now, pinned: false });
      s.activeTabId = id;
      s.audit = appendAudit(s.audit, { kind: "tab-duplicate", detail: id,
        evidence: `from=${src.id} tab=${id} tabs=${s.tabs.length}` }, auditNow);
      break;
    }
    case "MOVE_TAB": {
      // hour-88: reorder only — swap with the neighbour; url/history/
      // pageText/title and activeTabId untouched. Forged tabId/
      // direction/time refuses whole; at an edge, honest lastError
      // with NO mutation and NO audit entry (no fabricated change).
      const idx = typeof action.tabId === "string"
        ? s.tabs.findIndex(t => t.id === action.tabId) : -1;
      if (idx < 0) { s.lastError = "move refused: tab not found"; break; }
      if (action.direction !== -1 && action.direction !== 1)
        { s.lastError = "move refused: invalid direction"; break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { s.lastError = "move refused: invalid time"; break; }
      const to = idx + action.direction;
      // hour-89: moves never cross the pinned/unpinned boundary.
      if (to >= 0 && to < s.tabs.length
          && (s.tabs[idx].pinned === true) !== (s.tabs[to].pinned === true))
        { s.lastError = "move refused: pinned tabs stay in the pinned group; unpin to move it out"; break; }
      if (to < 0 || to >= s.tabs.length) {
        s.lastError = `move refused: tab already at the ${action.direction < 0 ? "left" : "right"} edge`;
        break; }
      if (capped("tab", 0, SHELL_CAPS.tabs)) break;
      [s.tabs[idx], s.tabs[to]] = [s.tabs[to], s.tabs[idx]];
      s.audit = appendAudit(s.audit, { kind: "tab-move",
        detail: action.tabId,
        evidence: `tab=${action.tabId} from=${idx} to=${to} tabs=${s.tabs.length}` }, auditNow);
      break;
    }
    case "SET_TAB_PINNED": {
      // hour-89: pin/unpin. Pinned group stays first: pinning moves
      // the tab to the end of the pinned group, unpinning to the
      // start of the unpinned group. Forged tabId/pinned/time and
      // no-op state changes refuse whole, no mutation/audit.
      const idx = typeof action.tabId === "string"
        ? s.tabs.findIndex(t => t.id === action.tabId) : -1;
      if (idx < 0) { s.lastError = "pin refused: tab not found"; break; }
      if (typeof action.pinned !== "boolean")
        { s.lastError = "pin refused: pinned must be true or false"; break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { s.lastError = "pin refused: invalid time"; break; }
      if ((s.tabs[idx].pinned === true) === action.pinned) {
        s.lastError = `pin refused: tab already ${action.pinned ? "pinned" : "unpinned"}`;
        break; }
      if (capped("tab", 0, SHELL_CAPS.tabs)) break;
      const [moved] = s.tabs.splice(idx, 1);
      moved.pinned = action.pinned;
      const pinnedCount = s.tabs.filter(x => x.pinned === true).length;
      s.tabs.splice(pinnedCount, 0, moved);
      s.audit = appendAudit(s.audit,
        { kind: action.pinned ? "tab-pin" : "tab-unpin",
          detail: action.tabId,
          evidence: `tab=${action.tabId} pinned=${pinnedCount + (action.pinned ? 1 : 0)} tabs=${s.tabs.length}` },
        auditNow);
      break;
    }
    case "CLOSE_OTHER_TABS": {
      // hour-90: close every tab except the named tab and pinned
      // tabs (pinned are close-protected, hour-89). Forged tabId/
      // time and a no-op (nothing closable) refuse whole, no
      // mutation/audit — no fabricated change.
      const idx = typeof action.tabId === "string"
        ? s.tabs.findIndex(t => t.id === action.tabId) : -1;
      if (idx < 0) { s.lastError = "close refused: tab not found"; break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { s.lastError = "close refused: invalid time"; break; }
      const closing = s.tabs.filter(t => t.id !== action.tabId
        && t.pinned !== true);
      if (!closing.length) {
        s.lastError = "close refused: no other closable tabs (pinned tabs are kept)";
        break; }
      if (capped("tab", 0, SHELL_CAPS.tabs)) break;
      s.tabs = s.tabs.filter(t => t.id === action.tabId
        || t.pinned === true);
      if (!s.tabs.some(t => t.id === s.activeTabId))
        s.activeTabId = action.tabId;
      s.audit = appendAudit(s.audit, { kind: "tab-close-others",
        detail: action.tabId,
        evidence: `tab=${action.tabId} closed=${closing.map(t => t.id).join(",")} tabs=${s.tabs.length}` },
        auditNow);
      break;
    }
    case "CLOSE_TABS_TO_RIGHT": {
      // hour-91: close unpinned tabs after the named tab only;
      // left tabs and pinned tabs (close-protected, hour-89) are
      // kept. Forged tabId/time and a no-op refuse whole.
      const idx = typeof action.tabId === "string"
        ? s.tabs.findIndex(t => t.id === action.tabId) : -1;
      if (idx < 0) { s.lastError = "close refused: tab not found"; break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { s.lastError = "close refused: invalid time"; break; }
      const closing = s.tabs.slice(idx + 1).filter(t => t.pinned !== true);
      if (!closing.length) {
        s.lastError = "close refused: no closable tabs to the right (pinned tabs are kept)";
        break; }
      if (capped("tab", 0, SHELL_CAPS.tabs)) break;
      const closingIds = new Set(closing.map(t => t.id));
      s.tabs = s.tabs.filter(t => !closingIds.has(t.id));
      if (!s.tabs.some(t => t.id === s.activeTabId))
        s.activeTabId = action.tabId;
      s.audit = appendAudit(s.audit, { kind: "tab-close-right",
        detail: action.tabId,
        evidence: `tab=${action.tabId} closed=${closing.map(t => t.id).join(",")} tabs=${s.tabs.length}` },
        auditNow);
      break;
    }
    case "CLOSE_TABS_TO_LEFT": {
      // hour-93: close unpinned tabs before the named tab only;
      // right tabs and pinned tabs (close-protected, hour-89) are
      // kept. Forged tabId/time and a no-op refuse whole.
      const idx = typeof action.tabId === "string"
        ? s.tabs.findIndex(t => t.id === action.tabId) : -1;
      if (idx < 0) { s.lastError = "close refused: tab not found"; break; }
      if (!Number.isFinite(action.now) || action.now < 0)
        { s.lastError = "close refused: invalid time"; break; }
      const closing = s.tabs.slice(0, idx).filter(t => t.pinned !== true);
      if (!closing.length) {
        s.lastError = "close refused: no closable tabs to the left (pinned tabs are kept)";
        break; }
      if (capped("tab", 0, SHELL_CAPS.tabs)) break;
      const closingIds = new Set(closing.map(t => t.id));
      s.tabs = s.tabs.filter(t => !closingIds.has(t.id));
      if (!s.tabs.some(t => t.id === s.activeTabId))
        s.activeTabId = action.tabId;
      s.audit = appendAudit(s.audit, { kind: "tab-close-left",
        detail: action.tabId,
        evidence: `tab=${action.tabId} closed=${closing.map(t => t.id).join(",")} tabs=${s.tabs.length}` },
        auditNow);
      break;
    }
    case "SELECT_TAB":
      if (!s.tabs.some(t => t.id === action.tabId)) s.lastError = "tab not found";
      else if (s.activeTabId !== action.tabId) {
        if (capped("tab", 0, SHELL_CAPS.tabs)) break;
        const from = s.activeTabId; s.activeTabId = action.tabId;
        s.audit = appendAudit(s.audit, { kind: "tab-select", detail: action.tabId,
          evidence: `from=${from} to=${action.tabId}` }, auditNow);
      } // already active: no state change, no fabricated audit entry
      break;
    case "NAVIGATE": {
      const t = s.tabs.find(x => x.id === action.tabId) ?? tab();
      const r = normalizeAddress(action.input);
      if (!r.ok) { s.lastError = r.error; break; }
      if (r.url.length > SHELL_CAPS.urlChars) { s.lastError = `address too long (max ${SHELL_CAPS.urlChars} chars)`; break; }
      // hour-73: direct download navigation refused honestly, no
      // mutation/audit/history (sandbox has no allow-downloads, so it
      // would otherwise fail silently as a blank frame).
      const dl = r.search ? null : downloadRefusalFor(r.url);
      if (dl) { s.lastError = dl.reason; break; }
      if (capped("history", t.historyIndex + 2, SHELL_CAPS.history)) break;
      t.history = t.history.slice(0, t.historyIndex + 1);
      t.history.push(r.url); t.historyIndex++; t.url = r.url;
      t.title = (r.search ? `Search: ${action.input}` : new URL(r.url).hostname).slice(0, SHELL_CAPS.titleChars);
      t.pageText = "";
      // D15: a search leaves the device even with cloud OFF — say so at
      // send time, every time; audit stores host/path, not the query.
      // D16: credential/sensitive-param stripping is disclosed, not silent.
      const notices = [];
      if (r.search) notices.push("search sent to DuckDuckGo — query leaves this device (cloud toggle does not change this)");
      if (r.warnings?.includes("credentials-in-url"))
        notices.push("credentials in URL stripped — not stored or sent");
      if (r.warnings?.includes("sensitive-params-stripped"))
        notices.push("sensitive URL parameters stripped — not stored (signed links may not work)");
      s.lastNotice = notices.join("; ");
      s.audit = appendAudit(s.audit, { kind: "navigate", detail: auditUrl(r.url), evidence: `tab=${t.id} search=${r.search}` }, auditNow);
      break;
    }
    case "BACK": case "FORWARD": {
      const t = s.tabs.find(x => x.id === action.tabId) ?? tab();
      const next = t.historyIndex + (action.type === "BACK" ? -1 : 1);
      // hour-73: legacy history may hold a download URL from before
      // this refusal existed; moving onto it is refused, position kept.
      const dlNext = next >= 0 && next < t.history.length
        ? downloadRefusalFor(t.history[next]) : null;
      if (dlNext) { s.lastError = dlNext.reason; break; }
      if (next >= 0 && next < t.history.length && capped("history", 0, SHELL_CAPS.history)) { /* refused, error set */ }
      else if (next >= 0 && next < t.history.length) { t.historyIndex = next; t.url = t.history[next]; t.pageText = ""; t.title=t.url==="about:blank"?"New tab":new URL(t.url).hostname; s.audit=appendAudit(s.audit,{kind:action.type.toLowerCase(),detail:auditUrl(t.url),evidence:`tab=${t.id} historyIndex=${t.historyIndex}`},auditNow); } else s.lastError=action.type==="BACK"?"no earlier page":"no later page";
      break;
    }
    case "SET_PAGE_TEXT": {
      if (capped("page text", 0, SHELL_CAPS.history)) break;
      const t = s.tabs.find(x => x.id === action.tabId) ?? tab();
      const clean = sanitizePageText(action.text);
      t.pageText = clean.text;
      if (clean.stripped.length || clean.truncated) {
        const where = clean.stripped.slice(0, 5).map(x => `line ${x.line}: ${x.reason}`).join(", ");
        s.lastNotice = `page text saved: ${clean.stripped.length} line(s) stripped (${where}${clean.stripped.length > 5 ? ", …" : ""})${clean.truncated ? "; input truncated at size limit" : ""}`;
      }
      s.audit=appendAudit(s.audit,{kind:"page-text",detail:`${t.id}: ${t.pageText.length} chars`,evidence:`chars=${t.pageText.length} stripped=${clean.stripped.length} truncated=${clean.truncated}`},auditNow); break;
    }
    case "SEND_CHAT": {
      const text = String(action.text ?? "").trim();
      if (!text) { s.lastError = "empty message"; break; }
      if (text.length > SHELL_CAPS.messageChars) { s.lastError = `message too long (max ${SHELL_CAPS.messageChars} chars)`; break; }
      if (capped("message", s.messages.length + 2, SHELL_CAPS.messages)) break;
      const userMsgId = `msg-${++s.counters.msg}`;
      s.messages.push({ id: userMsgId, role: "user", text, at: action.now, tabId: s.activeTabId });
      const replyId = `msg-${++s.counters.msg}`;
      s.messages.push({ id: replyId, role: "local", at: action.now, tabId: s.activeTabId,
        text: localReply({ message: text, tab: tab(), tabs: s.tabs, cloudEnabled: s.cloudEnabled }) });
      // D14: chat audited by ids/counts only — message text never in audit.
      s.audit = appendAudit(s.audit, { kind: "chat", detail: userMsgId,
        evidence: `tab=${s.activeTabId} chars=${text.length} reply=${replyId}` }, auditNow);
      break;
    }
    case "REQUEST_APPROVAL": {
      // D11: fail closed at core for every caller — no fabricated default
      // action, no identical still-pending duplicate.
      const act = typeof action.action === "string" ? action.action.trim() : "";
      const det = typeof action.detail === "string" ? action.detail.trim() : "";
      const plan = typeof action.plan === "string" ? action.plan.trim() : "";
      if (!act) { s.lastError = "approval action required"; break; }
      if (act.length > SHELL_CAPS.approvalChars || det.length > SHELL_CAPS.approvalChars
          || plan.length > SHELL_CAPS.approvalChars) {
        s.lastError = `approval action/detail/plan too long (max ${SHELL_CAPS.approvalChars} chars)`; break; }
      // hour-27: sensitive requests need a written plan before they
      // enter the queue (Actor law: plan + one-action approval).
      const sensitive = classifySensitiveAction(act);
      if (sensitive && !plan) {
        s.lastError = `sensitive action (${sensitive}) requires a plan: what, where, and how to undo`; break; }
      if (capped("approval", s.approvals.length + 1, SHELL_CAPS.approvals)) break;
      if (s.approvals.some(a => a.status === "pending" && a.action === act && a.detail === det
          && (a.plan ?? "") === plan)) {
        s.lastError = "identical approval already pending"; break;
      }
      const id = `approval-${++s.counters.approval}`;
      s.approvals.push({ id, action: act, detail: det,
        ...(plan ? { plan } : {}),
        status: "pending", requestedAt: action.now });
      // Plan text never enters the audit log (Actor law): kind + size only.
      s.audit = appendAudit(s.audit, { kind: "approval-request", detail: `${id}: ${act}`, evidence: `approval=${id} status=pending sensitive=${sensitive ?? "none"} planChars=${plan.length}` }, auditNow);
      break;
    }
    case "DECIDE_APPROVAL": {
      const a = s.approvals.find(x => x.id === action.id);
      if (!a) { s.lastError = "approval not found"; break; }
      if (a.status !== "pending") { s.lastError = "approval already decided"; break; }
      if (capped("approval", 0, SHELL_CAPS.approvals)) break;
      if (!["approved", "denied"].includes(action.decision)) { s.lastError = "invalid decision"; break; }
      // D18: approved may carry a Broker summary; token itself is
      // capability data, app-memory only, never persisted here.
      // Malformed/over-long summary fails closed, not decided.
      let broker = null;
      if (action.decision === "approved" && action.broker !== undefined) {
        const b = action.broker;
        if (!b || b.brokerTaskId !== a.id || b.envelopeOk !== true
            || !Number.isFinite(b.brokerExpiresAt) || !Number.isFinite(action.now)
            || b.brokerExpiresAt <= action.now
            || b.brokerExpiresAt - action.now > 600_000) {
          s.lastError = "invalid broker summary, approval not decided"; break;
        }
        broker = b;
      }
      a.status = action.decision; a.decidedAt = action.now;
      if (broker) { a.brokerTaskId = broker.brokerTaskId;
        a.brokerExpiresAt = broker.brokerExpiresAt; a.envelopeOk = true; }
      s.lastNotice = broker
        ? `approval ${a.id} approved: Broker token issued (in-memory only, network none), envelope validated; executes nothing until Actor runs`
        : `approval ${a.id} ${action.decision}: recorded only, executes nothing`;
      s.audit = appendAudit(s.audit, { kind: `approval-${action.decision}`, detail: `${a.id}: ${action.decision}`, evidence: `approval=${a.id} decision=${action.decision} tokenIssued=${Boolean(broker)} executed=false` }, auditNow);
      break;
    }
    case "RECORD_ACTOR_RESULT": {
      // hour-23: one bounded Actor run per approved+Broker approval.
      // Core re-validates the output contract (all six sections, WARN
      // only — UI runs always skip network/FS/model, so PASS here
      // would be fake) and refuses duplicates/forgeries fail-closed.
      const a = s.approvals.find(x => x.id === action.id);
      if (!a) { s.lastError = "approval not found"; break; }
      if (a.actorResult !== undefined) { s.lastError = "actor result already recorded (one run only)"; break; }
      if (capped("approval", 0, SHELL_CAPS.approvals)) break;
      if (a.status !== "approved" || a.brokerTaskId !== a.id || a.envelopeOk !== true) {
        s.lastError = "actor result requires approved approval with broker token"; break; }
      const r = typeof action.result === "string" ? action.result : "";
      const sections = ["## Summary", "## Sources", "## Diff", "## Test log", "## SKIPPED", "## PROVENANCE"];
      if (!r || r.length > 8000 || !sections.every(h => r.includes(h))
          || !/status: WARN\s*$/.test(r.trim())) {
        s.lastError = "invalid actor result (six sections + status WARN required)"; break; }
      a.actorResult = r; a.actorExecutedAt = action.now;
      s.lastNotice = `actor task ${a.id} executed once (local measured analysis, network none); result WARN recorded`;
      s.audit = appendAudit(s.audit, { kind: "actor-result", detail: a.id,
        evidence: `approval=${a.id} executed=true actions=1 status=WARN chars=${r.length}` }, auditNow);
      break;
    }
    case "APPEND_BUILD_LOG": {
      // D13: fail closed for every caller. A session note is not a build
      // verdict: status forced INFO (never forged PASS/WARN), id generated
      // collision-free, extra fields stripped so nothing else persists.
      const changed = typeof action.entry?.changed === "string"
        ? action.entry.changed.trim() : "";
      if (!changed) { s.lastError = "build log entry required"; break; }
      if (changed.length > 500) { s.lastError = "build log entry too long (max 500 chars)"; break; }
      if (capped("build log", s.buildLog.length + 1, SHELL_CAPS.buildLog)) break;
      const n = s.buildLog.reduce((m, b) => {
        const k = /^session-(\d+)$/.exec(b?.buildId ?? "");
        return k ? Math.max(m, Number(k[1])) : m;
      }, 0) + 1;
      const buildId = `session-${n}`;
      s.buildLog.push({ buildId, status: "INFO", changed, at: action.now });
      s.lastNotice = `session entry ${buildId} saved locally; BUILD-LOG.md file not written`;
      s.audit = appendAudit(s.audit, { kind: "build-log", detail: buildId,
        evidence: `buildId=${buildId} chars=${changed.length} fileWritten=false` }, auditNow);
      break;
    }
    case "DISMISS_ONBOARDING": {
      // D7: persisted dismissal, audited once; repeat is a no-op and
      // fabricates no audit entry (same law as SET_CLOUD no-change).
      if (!s.onboardingDismissed && capped("onboarding", 0, SHELL_CAPS.tabs)) break;
      if (!s.onboardingDismissed) {
        s.onboardingDismissed = true;
        s.audit = appendAudit(s.audit, { kind: "onboarding-dismiss",
          detail: "dismissed", evidence: "onboardingDismissed=true" }, auditNow);
      }
      break;
    }
    case "SET_CLOUD": {
      const enabled = Boolean(action.enabled);
      if (enabled !== s.cloudEnabled && capped("cloud", 0, SHELL_CAPS.tabs)) break;
      if (enabled !== s.cloudEnabled) { // no-change set fabricates no entry
        s.cloudEnabled = enabled;
        s.audit = appendAudit(s.audit, { kind: "cloud", detail: s.cloudEnabled ? "opt-in ON by user click" : "OFF", evidence: `cloudEnabled=${s.cloudEnabled}` }, auditNow);
      }
      break;
    }
    case "BOOKMARK_EVENT": {
      // hour-59: bookmarks live in the records store (history.mjs);
      // the shell audit records the event by bookmark id only — URL
      // and title never enter the audit log. Fail closed on shape.
      if (!["add", "remove"].includes(action.event)
          || !/^b-[0-9a-f]{16}$/.test(action.bookmarkId ?? "")
          || !Number.isInteger(action.count) || action.count < 0
          || action.count > 2000) {
        s.lastError = "invalid bookmark event"; break; }
      if (capped("bookmark", 0, SHELL_CAPS.tabs)) break;
      s.audit = appendAudit(s.audit, { kind: `bookmark-${action.event}`,
        detail: action.bookmarkId,
        evidence: `bookmark=${action.bookmarkId} bookmarks=${action.count}` }, auditNow);
      break;
    }
    case "VAULT_EVENT": {
      // hour-60: vault notes live in the records store (history.mjs);
      // audit records the event by vault id only — title/text never
      // enter the audit log. Fail closed on shape.
      if (!["add", "remove"].includes(action.event)
          || !/^v-[0-9a-f]{16}$/.test(action.vaultId ?? "")
          || !Number.isInteger(action.count) || action.count < 0
          || action.count > 2000) {
        s.lastError = "invalid vault event"; break; }
      if (capped("vault", 0, SHELL_CAPS.tabs)) break;
      s.audit = appendAudit(s.audit, { kind: `vault-${action.event}`,
        detail: action.vaultId,
        evidence: `vault=${action.vaultId} vaultRecords=${action.count}` }, auditNow);
      break;
    }
    case "HISTORY_EVENT": {
      // hour-63: visits live in the records store (history.mjs) and
      // are already audited as navigate (origin+path); only the
      // destructive remove/clear events audit here, by id only —
      // URL/title never enter the audit log. Fail closed on shape.
      if (!["remove", "clear"].includes(action.event)
          || (action.event === "remove"
            ? !/^h-[0-9a-f]{16}$/.test(action.historyId ?? "")
            : action.historyId !== "all")
          || !Number.isInteger(action.count) || action.count < 0
          || action.count > 5000) {
        s.lastError = "invalid history event"; break; }
      if (capped("history", 0, SHELL_CAPS.tabs)) break;
      s.audit = appendAudit(s.audit, { kind: `history-${action.event}`,
        detail: action.historyId,
        evidence: `history=${action.historyId} historyRecords=${action.count}` }, auditNow);
      break;
    }
    case "DOWNLOAD_EVENT": {
      // hour-77: download plans live in their own store
      // (downloads.mjs); audit records the event by plan id only —
      // URL/filename/query never enter the audit log, and a plan is
      // never evidence anything was downloaded. Fail closed on shape.
      if (!["add", "remove"].includes(action.event)
          || !/^d-[0-9a-f]{16}$/.test(action.downloadId ?? "")
          || !Number.isInteger(action.count) || action.count < 0
          || action.count > 200) {
        s.lastError = "invalid download event"; break; }
      if (capped("download plan", 0, SHELL_CAPS.tabs)) break;
      s.audit = appendAudit(s.audit, { kind: `download-plan-${action.event}`,
        detail: action.downloadId,
        evidence: `downloadPlan=${action.downloadId} downloadPlans=${action.count} downloaded=false` }, auditNow);
      break;
    }
    case "ARCHIVE_AUDIT": {
      // hour-25: replace the chain only against the exact exported
      // anchor (head+count). Bypasses capped() deliberately: archive is
      // the remedy at the audit cap. New chain seeds with the anchor,
      // so the archived evidence stays referenced, never evicted.
      if (!s.audit.length) { s.lastError = "audit empty, nothing to archive"; break; }
      const check = verifyAudit(s.audit);
      if (!check.ok) { s.lastError = `audit chain broken (${check.reason}), archive refused`; break; }
      if (action.expectedHead !== check.head || action.expectedEntries !== s.audit.length) {
        s.lastError = "archive anchor does not match current audit; export again first"; break; }
      const n = s.audit.length, head = check.head;
      s.audit = appendAudit([], { kind: "audit-archive",
        detail: `archived ${n} entries to exported file`,
        evidence: `entries=${n} head=${head}` }, auditNow);
      s.lastNotice = `audit archived: ${n} entries replaced by anchor entry; keep the exported file as the evidence`;
      break;
    }
    default: s.lastError = `unknown action ${action.type}`;
  }
  return s;
}

export function serializeState(state) {
  const body = JSON.stringify(state);
  return JSON.stringify({ version: 1, hash: sha256Hex(body), body });
}
export function deserializeState(json) {
  try {
    const env = JSON.parse(json);
    if (!env || typeof env !== "object" || typeof env.body !== "string"
        || env.version !== 1 || sha256Hex(env.body) !== env.hash) {
      return { ok: false, error: "state hash mismatch, refusing to load" };
    }
    const st = JSON.parse(env.body);
    // D17: hash proves integrity against accidental corruption, not shape.
    // A valid-hash but shape-invalid state is refused whole (fresh state
    // boots with the refusal shown) instead of crashing render/reduce.
    // Every field render/reduce touches is type/enum/range checked, ids
    // are charset-bound (tab/approval ids and message role render
    // unescaped), counters must not collide with existing ids, and the
    // audit chain must verify. Unknown extra fields are dropped by
    // rebuilding a clean state, never carried into storage/render.
    const bad = { ok: false, error: "state shape invalid, refusing to load" };
    const isObj = v => v && typeof v === "object" && !Array.isArray(v);
    const isStr = (v, max) => typeof v === "string" && v.length <= max;
    const isTime = v => Number.isFinite(v) && v >= 0;
    const idNum = (v, prefix) => {
      const m = new RegExp(`^${prefix}-(\\d{1,9})$`).exec(v ?? "");
      return m ? Number(m[1]) : null;
    };
    if (!isObj(st) || st.version !== 1 || typeof st.cloudEnabled !== "boolean"
        || (st.onboardingDismissed !== undefined && typeof st.onboardingDismissed !== "boolean")
        || !isStr(st.lastError, 10000) || !isStr(st.lastNotice, 10000)
        || !isObj(st.counters)
        || !["tab", "msg", "approval"].every(k =>
             Number.isInteger(st.counters[k]) && st.counters[k] >= 0 && st.counters[k] <= 1e9)
        || !Array.isArray(st.tabs) || st.tabs.length < 1 || st.tabs.length > SHELL_CAPS.tabs
        || !Array.isArray(st.messages) || st.messages.length > SHELL_CAPS.messages
        || !Array.isArray(st.approvals) || st.approvals.length > SHELL_CAPS.approvals
        || !Array.isArray(st.buildLog) || st.buildLog.length > SHELL_CAPS.buildLog
        || !Array.isArray(st.audit) || st.audit.length > SHELL_CAPS.audit)
      return bad;
    const tabIds = new Set(); let maxTab = 0;
    for (const t of st.tabs) {
      const n = isObj(t) ? idNum(t.id, "tab") : null;
      if (n === null || tabIds.has(t.id) || !isStr(t.title, 1000)
          || !isStr(t.url, 16384) || !isStr(t.pageText, 200000)
          || !isTime(t.createdAt)
          || (t.pinned !== undefined && typeof t.pinned !== "boolean")
          || !Array.isArray(t.history) || t.history.length < 1 || t.history.length > SHELL_CAPS.history
          || !t.history.every(h => isStr(h, 16384))
          || !Number.isInteger(t.historyIndex)
          || t.historyIndex < 0 || t.historyIndex >= t.history.length
          || t.history[t.historyIndex] !== t.url)
        return bad;
      tabIds.add(t.id); maxTab = Math.max(maxTab, n);
    }
    // hour-89: pinned-first invariant; a pinned tab after an
    // unpinned one is shape-invalid, refused whole.
    let seenUnpinned = false;
    for (const t of st.tabs) {
      if (t.pinned === true && seenUnpinned) return bad;
      if (t.pinned !== true) seenUnpinned = true;
    }
    if (!tabIds.has(st.activeTabId) || st.counters.tab < maxTab) return bad;
    const msgIds = new Set(); let maxMsg = 0;
    for (const m of st.messages) {
      const n = isObj(m) ? idNum(m.id, "msg") : null;
      if (n === null || msgIds.has(m.id) || !["user", "local"].includes(m.role)
          || !isStr(m.text, 100000) || !isTime(m.at) || idNum(m.tabId, "tab") === null)
        return bad;
      msgIds.add(m.id); maxMsg = Math.max(maxMsg, n);
    }
    if (st.counters.msg < maxMsg) return bad;
    const apIds = new Set(); let maxAp = 0;
    for (const a of st.approvals) {
      const n = isObj(a) ? idNum(a.id, "approval") : null;
      if (n === null || apIds.has(a.id) || !isStr(a.action, 100000)
          || !isStr(a.detail, 100000) || !isTime(a.requestedAt)
          || (a.plan !== undefined && !(isStr(a.plan, SHELL_CAPS.approvalChars) && a.plan.length > 0))
          || !["pending", "approved", "denied"].includes(a.status)
          || (a.decidedAt !== undefined && !isTime(a.decidedAt))
          || ((a.brokerTaskId !== undefined || a.brokerExpiresAt !== undefined
               || a.envelopeOk !== undefined)
              && !(a.status === "approved" && a.brokerTaskId === a.id
                   && a.envelopeOk === true && isTime(a.brokerExpiresAt)))
          || ((a.actorResult !== undefined || a.actorExecutedAt !== undefined)
              && !(a.status === "approved" && a.brokerTaskId === a.id
                   && a.envelopeOk === true && isStr(a.actorResult, 8000)
                   && a.actorResult.length > 0 && isTime(a.actorExecutedAt))))
        return bad;
      apIds.add(a.id); maxAp = Math.max(maxAp, n);
    }
    if (st.counters.approval < maxAp) return bad;
    for (const b of st.buildLog) {
      if (!isObj(b) || !/^[A-Za-z0-9_-]{1,64}$/.test(b.buildId ?? "")
          || !["INFO", "WARN", "PASS", "FAIL"].includes(b.status)
          || !isStr(b.changed, 100000)
          || (b.at !== undefined && !isTime(b.at)))
        return bad;
    }
    if (!verifyAudit(st.audit).ok) return bad;
    // Clean rebuild: only known fields survive (extra fields dropped).
    // D16: legacy persisted URLs may carry credentials/tokens from
    // before stripping existed — sanitize on load, fail closed to
    // about:blank for anything not http/https, never re-persist secrets.
    const cleanUrl = u => redactUrlSecrets(u) ?? "about:blank";
    const tabs = st.tabs.map(t => {
      const url = cleanUrl(t.url);
      return { id: t.id,
        title: t.title.includes("://")
          ? (url === "about:blank" ? "New tab" : new URL(url).hostname) : t.title,
        url, history: t.history.map(cleanUrl), historyIndex: t.historyIndex,
        pageText: t.pageText, createdAt: t.createdAt,
        pinned: t.pinned === true };
    });
    return { ok: true, state: { version: 1, tabs, activeTabId: st.activeTabId,
      messages: st.messages.map(m => ({ id: m.id, role: m.role, text: m.text, at: m.at, tabId: m.tabId })),
      approvals: st.approvals.map(a => ({ id: a.id, action: a.action, detail: a.detail,
        ...(a.plan !== undefined ? { plan: a.plan } : {}),
        status: a.status, requestedAt: a.requestedAt,
        ...(a.decidedAt !== undefined ? { decidedAt: a.decidedAt } : {}),
        ...(a.brokerTaskId !== undefined ? { brokerTaskId: a.brokerTaskId,
          brokerExpiresAt: a.brokerExpiresAt, envelopeOk: true } : {}),
        ...(a.actorResult !== undefined ? { actorResult: a.actorResult,
          actorExecutedAt: a.actorExecutedAt } : {}) })),
      buildLog: st.buildLog.map(b => ({ buildId: b.buildId, status: b.status,
        changed: b.changed, at: b.at ?? 0 })),
      audit: st.audit, cloudEnabled: st.cloudEnabled,
      onboardingDismissed: st.onboardingDismissed === true,
      lastError: st.lastError, lastNotice: st.lastNotice,
      counters: { tab: st.counters.tab, msg: st.counters.msg, approval: st.counters.approval } } };
  } catch { return { ok: false, error: "state unreadable, refusing to load" }; }
}

// hour-31: history export — user-initiated, pure (no dispatch/audit/
// mutation, so exporting cannot stale anything). Only tab history is
// exported: page text, messages, approvals and audit are never
// included. Every URL is re-redacted at export (userinfo + sensitive
// params stripped, non-http(s) -> about:blank) so legacy/forged
// in-memory state cannot leak secrets into the file. Full URLs are
// exported, which includes search-query URLs (q=...) — labelled in
// the UI, since history without queries would be silently incomplete.
// Digest makes tamper/truncation detectable; verify also refuses any
// URL that is not already redacted, even with a recomputed digest.
// Honest limit: digest is tamper-evidence, not a signature.
export function buildHistoryExport(state, now) {
  if (!state || typeof state !== "object" || !Array.isArray(state.tabs)
      || state.tabs.length < 1 || state.tabs.length > SHELL_CAPS.tabs)
    return { ok: false, reason: "shell state invalid, refusing export" };
  if (!Number.isFinite(now)) return { ok: false, reason: "export timestamp must be finite" };
  const tabs = [];
  for (const t of state.tabs) {
    if (!t || typeof t !== "object" || !Array.isArray(t.history)
        || t.history.length < 1 || t.history.length > SHELL_CAPS.history
        || !t.history.every(h => typeof h === "string" && h.length <= SHELL_CAPS.urlChars)
        || !Number.isInteger(t.historyIndex)
        || t.historyIndex < 0 || t.historyIndex >= t.history.length
        || typeof t.title !== "string" || t.title.length > SHELL_CAPS.titleChars
        || !Number.isFinite(t.createdAt))
      return { ok: false, reason: "tab history shape invalid, refusing export" };
    const history = t.history.map(h => redactUrlSecrets(h) ?? "about:blank");
    tabs.push({ title: t.title.includes("://")
        ? (history[t.historyIndex] === "about:blank" ? "New tab"
           : new URL(history[t.historyIndex]).hostname) : t.title,
      createdAt: t.createdAt, historyIndex: t.historyIndex, history });
  }
  const entries = tabs.reduce((n, t) => n + t.history.length, 0);
  const body = { format: "flow-browser-history-export", version: 1,
    exportedAt: now, entries, digest: sha256Hex(JSON.stringify(tabs)), tabs };
  return { ok: true, entries, digest: body.digest,
    text: JSON.stringify(body, null, 2) };
}
export function verifyHistoryExport(text) {
  let body;
  try { body = JSON.parse(text); } catch { return { ok: false, reason: "export is not JSON" }; }
  if (!body || body.format !== "flow-browser-history-export" || body.version !== 1
      || !Number.isInteger(body.entries) || typeof body.digest !== "string"
      || !Array.isArray(body.tabs) || body.tabs.length < 1
      || body.tabs.length > SHELL_CAPS.tabs)
    return { ok: false, reason: "export shape malformed" };
  let entries = 0;
  for (const t of body.tabs) {
    if (!t || typeof t !== "object" || !Array.isArray(t.history)
        || t.history.length < 1 || t.history.length > SHELL_CAPS.history
        || !Number.isInteger(t.historyIndex)
        || t.historyIndex < 0 || t.historyIndex >= t.history.length
        || typeof t.title !== "string" || t.title.length > SHELL_CAPS.titleChars
        || !Number.isFinite(t.createdAt))
      return { ok: false, reason: "tab history shape malformed" };
    for (const h of t.history)
      if (typeof h !== "string" || h.length > SHELL_CAPS.urlChars
          || redactUrlSecrets(h) !== h)
        return { ok: false, reason: "history URL not redacted (secret or scheme leak)" };
    entries += t.history.length;
  }
  if (entries !== body.entries)
    return { ok: false, reason: `entries ${entries} != expected ${body.entries} (truncated or extended)` };
  if (sha256Hex(JSON.stringify(body.tabs)) !== body.digest)
    return { ok: false, reason: "export digest mismatch (tampered)" };
  return { ok: true, entries: body.entries, tabs: body.tabs.length, digest: body.digest };
}
