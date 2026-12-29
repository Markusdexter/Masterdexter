// Flow Browser core — pure functions only. Clean-room, zero dependencies.
// All state transitions via shellReduce. Hashes, tokens, audits deterministic.

import { createHash } from "node:crypto";

export function sha256Hex(s) {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

export function issueToken({ taskId, agentId, now, ttlMs, allow = [], network = { mode: "none" }, maxActions = Infinity, maxFiles = Infinity }) {
  if (ttlMs > 3_600_000) throw new Error("ttl exceeds maximum");
  return {
    taskId, agentId,
    expires: now + ttlMs,
    allow, network, maxActions, maxFiles,
    issued: now
  };
}

const DENY_PREFIXES = ["/system/", "/vault/", "/keys/", "/modules/", "/.git/"];

export function brokerCheck(token, { path, perm, networkDomain, now, actionCount = 0, fileCount = 0 }) {
  if (!token || now >= token.expires) return { allowed: false, reason: "expired or missing" };
  if (networkDomain) {
    if (token.network?.mode !== "allowlist" || !token.network.domains?.includes(networkDomain)) {
      return { allowed: false, reason: "network denied" };
    }
    return { allowed: true };
  }
  if (!path) return { allowed: false, reason: "no path" };
  // Path traversal protection - resolve . and ..
  const parts = path.split("/").filter(Boolean);
  const resolved = [];
  for (const p of parts) {
    if (p === ".") continue;
    if (p === "..") resolved.pop();
    else resolved.push(p);
  }
  const normalized = "/" + resolved.join("/");
  if (DENY_PREFIXES.some(p => normalized.startsWith(p))) {
    return { allowed: false, reason: "deny prefix" };
  }
  if (perm === "write" && !normalized.startsWith(`/work/${token.taskId}/`)) {
    return { allowed: false, reason: "write outside work" };
  }
  const allowMatch = token.allow.some(a => normalized.startsWith(a.path) && a.perm === perm);
  if (!allowMatch) return { allowed: false, reason: "not in allow" };
  if (actionCount >= token.maxActions) return { allowed: false, reason: "action cap" };
  if (fileCount >= token.maxFiles) return { allowed: false, reason: "file cap" };
  return { allowed: true };
}

export function validateEnvelope(e) {
  if (!e || typeof e !== "object") return { ok: false };
  const required = ["taskId", "goal", "constraints", "outputContract", "maxTokens", "allow", "deny", "successCriteria", "failureCriteria"];
  if (!required.every(k => k in e)) return { ok: false };
  if (typeof e.goal !== "string" || e.goal.length === 0) return { ok: false };
  if (typeof e.maxTokens !== "number" || e.maxTokens <= 0) return { ok: false };
  return { ok: true };
}

export function createAudit() { return []; }

export function appendAudit(audit, { kind, detail }, now) {
  const prev = audit.length ? audit[audit.length - 1].hash : "genesis";
  const entry = { kind, detail, ts: now, prev };
  entry.hash = sha256Hex(JSON.stringify({ ...entry, hash: undefined }));
  return [...audit, entry];
}

export function verifyAudit(audit) {
  let prev = "genesis";
  for (const e of audit) {
    const expected = sha256Hex(JSON.stringify({ kind: e.kind, detail: e.detail, ts: e.ts, prev, hash: undefined }));
    if (e.hash !== expected || e.prev !== prev) return { ok: false };
    prev = e.hash;
  }
  return { ok: true };
}

export function sanitizePageText(text) {
  const lines = text.split("\n");
  const stripped = [];
  const kept = [];
  for (const line of lines) {
    if (/ignore previous|you are now|send keys|system prompt/i.test(line)) {
      stripped.push(line);
    } else {
      kept.push(line);
    }
  }
  return { text: kept.join("\n"), stripped };
}

export function normalizeAddress(input) {
  const s = (input || "").trim();
  if (!s) return { ok: false, reason: "empty" };
  if (/^javascript:/i.test(s) || /^data:/i.test(s) || /^file:/i.test(s)) {
    return { ok: false, reason: "scheme" };
  }
  if (/\s/.test(s) && !s.includes("://")) {
    return { ok: true, url: `https://duckduckgo.com/?q=${encodeURIComponent(s)}` };
  }
  let url = s;
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol)) return { ok: false, reason: "scheme" };
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

let nextId = 1;
function id() { return `id-${nextId++}`; }

export function createShellState(now) {
  const tab = { id: id(), url: "about:blank", title: "New Tab", history: ["about:blank"], historyIndex: 0, pageText: "" };
  return {
    tabs: [tab],
    activeTabId: tab.id,
    messages: [],
    approvals: [],
    audit: createAudit(),
    buildLog: [],
    cloudEnabled: false,
    searches: [],
    lastError: null,
    now
  };
}

export function shellReduce(state, action) {
  const s = structuredClone(state);
  s.now = action.now ?? s.now;
  s.lastError = null;
  switch (action.type) {
    case "NEW_TAB": {
      const tab = { id: id(), url: "about:blank", title: "New Tab", history: ["about:blank"], historyIndex: 0, pageText: "" };
      s.tabs.push(tab);
      s.activeTabId = tab.id;
      break;
    }
    case "SELECT_TAB":
      if (s.tabs.some(t => t.id === action.tabId)) s.activeTabId = action.tabId;
      break;
    case "CLOSE_TAB": {
      if (s.tabs.length <= 1) break;
      s.tabs = s.tabs.filter(t => t.id !== action.tabId);
      if (s.activeTabId === action.tabId) s.activeTabId = s.tabs[0].id;
      break;
    }
    case "NAVIGATE": {
      const tab = s.tabs.find(t => t.id === action.tabId);
      if (!tab) break;
      const norm = normalizeAddress(action.input);
      if (!norm.ok) {
        s.lastError = norm.reason;
        break;
      }
      tab.url = norm.url;
      tab.history = tab.history.slice(0, tab.historyIndex + 1);
      tab.history.push(norm.url);
      tab.historyIndex = tab.history.length - 1;
      if (norm.url.includes("duckduckgo.com/?q=")) {
        const q = decodeURIComponent(new URL(norm.url).searchParams.get("q") || "");
        s.searches.unshift({ query: q, ts: action.now });
        s.searches = s.searches.slice(0, 10);
      }
      break;
    }
    case "BACK": {
      const tab = s.tabs.find(t => t.id === action.tabId);
      if (tab && tab.historyIndex > 0) {
        tab.historyIndex--;
        tab.url = tab.history[tab.historyIndex];
      }
      break;
    }
    case "FORWARD": {
      const tab = s.tabs.find(t => t.id === action.tabId);
      if (tab && tab.historyIndex < tab.history.length - 1) {
        tab.historyIndex++;
        tab.url = tab.history[tab.historyIndex];
      }
      break;
    }
    case "SET_PAGE_TEXT": {
      const tab = s.tabs.find(t => t.id === action.tabId);
      if (tab) {
        const san = sanitizePageText(action.text || "");
        tab.pageText = san.text;
      }
      break;
    }
    case "SEND_CHAT": {
      s.messages.push({ role: "user", text: action.text, ts: action.now });
      const tab = s.tabs.find(t => t.id === s.activeTabId);
      const reply = localReply({ message: action.text, tab });
      s.messages.push({ role: "assistant", text: reply, ts: action.now });
      break;
    }
    case "REQUEST_APPROVAL": {
      s.approvals.push({ id: id(), action: action.action, detail: action.detail, status: "pending", ts: action.now });
      s.audit = appendAudit(s.audit, { kind: "request", detail: action.action }, action.now);
      break;
    }
    case "DECIDE_APPROVAL": {
      const ap = s.approvals.find(a => a.id === action.id);
      if (ap && ap.status === "pending") {
        ap.status = action.decision;
        s.audit = appendAudit(s.audit, { kind: action.decision, detail: ap.action }, action.now);
      }
      break;
    }
    case "APPEND_BUILD_LOG": {
      s.buildLog.push({ ...action.entry, ts: action.now });
      break;
    }
    case "SET_CLOUD": {
      s.cloudEnabled = !!action.enabled;
      s.audit = appendAudit(s.audit, { kind: "cloud", detail: s.cloudEnabled ? "on" : "off" }, action.now);
      break;
    }
    default:
      s.lastError = "unknown action";
  }
  return s;
}

export function serializeState(state) {
  const payload = JSON.stringify(state);
  const hash = sha256Hex(payload);
  return JSON.stringify({ payload, hash });
}

export function deserializeState(json) {
  try {
    const { payload, hash } = JSON.parse(json);
    if (sha256Hex(payload) !== hash) return { ok: false };
    return { ok: true, state: JSON.parse(payload) };
  } catch {
    return { ok: false };
  }
}

export function analyzeText(text) {
  if (!text) return { words: 0, topTerms: [], readMinutes: 0 };
  const words = text.match(/\b[\w']+\b/g) || [];
  const counts = {};
  for (const w of words) {
    const t = w.toLowerCase();
    counts[t] = (counts[t] || 0) + 1;
  }
  const topTerms = Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([term, count]) => ({ term, count }));
  return { words: words.length, topTerms, readMinutes: Math.max(1, Math.round(words.length / 200)) };
}

export function localReply({ message, tab }) {
  const analysis = analyzeText(tab?.pageText || "");
  if (!tab?.pageText) {
    return "UNVERIFIED. No page text available. No AI model connected. Paste page text to measure.";
  }
  const snippet = tab.pageText.slice(0, 80).replace(/\n/g, " ");
  return `Measured from page: ${analysis.words} words. Content: ${snippet}... Top terms: ${analysis.topTerms.slice(0, 3).map(t => t.term).join(", ")}. No AI model connected.`;
}
