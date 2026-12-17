// Flow Browser core — clean-room, zero dependencies, pure and testable.
// Broker capability tokens, Task Envelope, hash-chained audit, sanitizer,
// address normalization, shell state reducer, measured text analysis.

const K = [
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
];
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bitLen >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
  let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
    }
    let [a,b,c,d,e,f,g,hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h = h.map((v, i) => (v + [a,b,c,d,e,f,g,hh][i]) | 0);
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

export const DENY_ALWAYS = ["/system/", "/vault/", "/keys/", "/modules/", "/.git/"];

function normalizePath(p) {
  const parts = [];
  for (const seg of String(p).split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") parts.pop(); else parts.push(seg);
  }
  return "/" + parts.join("/") + (String(p).endsWith("/") && parts.length ? "/" : "");
}

export function issueToken({ taskId, agentId, now, ttlMs, allow = [], network = { mode: "none", domains: [] }, maxFiles = 20, maxActions = 20 }) {
  if (!taskId || !agentId) throw new Error("taskId and agentId required");
  if (!(ttlMs > 0) || ttlMs > 3_600_000) throw new Error("ttl must be 1..3600000 ms");
  return Object.freeze({
    taskId, agentId, issuedAt: now, expiresAt: now + ttlMs,
    allow: allow.map(a => ({ path: normalizePath(a.path), perm: a.perm })),
    deny: [...DENY_ALWAYS], network, maxFiles, maxActions,
  });
}

export function brokerCheck(token, req) {
  const deny = reason => ({ allowed: false, reason });
  if (!token) return deny("no token");
  if (req.now >= token.expiresAt) return deny("token expired");
  if ((req.actionCount ?? 0) >= token.maxActions) return deny("max actions reached");
  if (req.networkDomain) {
    if (token.network.mode !== "allowlist") return deny("network none by default");
    if (!token.network.domains.includes(req.networkDomain)) return deny("domain not allowlisted");
    return { allowed: true, reason: "domain allowlisted" };
  }
  if (!req.path || !req.perm) return deny("path and perm required");
  const path = normalizePath(req.path);
  for (const d of token.deny) if ((path + "/").startsWith(d)) return deny(`deny list: ${d}`);
  if (req.perm === "write" && !path.startsWith(`/work/${token.taskId}/`)) return deny("write outside task work scope");
  if ((req.fileCount ?? 0) >= token.maxFiles) return deny("max files reached");
  const ok = token.allow.some(a => a.perm === req.perm && (path + "/").startsWith(a.path.endsWith("/") ? a.path : a.path + "/"));
  return ok ? { allowed: true, reason: "allowlisted" } : deny("not allowlisted");
}

export function validateEnvelope(env) {
  const errors = [];
  if (!env || typeof env !== "object") return { ok: false, errors: ["envelope missing"] };
  if (!env.taskId) errors.push("taskId required");
  if (!env.goal) errors.push("goal required");
  if (!Array.isArray(env.constraints)) errors.push("constraints must be a list");
  if (!env.outputContract) errors.push("outputContract required");
  if (!(env.maxTokens > 0)) errors.push("maxTokens must be positive");
  if (!Array.isArray(env.allow)) errors.push("allow must be a list");
  if (!Array.isArray(env.deny)) errors.push("deny must be a list");
  if (!env.successCriteria?.length) errors.push("successCriteria required");
  if (!env.failureCriteria?.length) errors.push("failureCriteria required");
  return { ok: errors.length === 0, errors };
}

export function createAudit() { return []; }
export function appendAudit(audit, event, now) {
  const prev = audit.length ? audit[audit.length - 1].hash : "genesis";
  const entry = { seq: audit.length, at: now, kind: event.kind, detail: String(event.detail), prev };
  entry.hash = sha256Hex(JSON.stringify(entry));
  return [...audit, entry];
}
export function verifyAudit(audit) {
  let prev = "genesis";
  for (const e of audit) {
    if (e.prev !== prev) return { ok: false, atSeq: e.seq, reason: "prev link broken" };
    const { hash, ...rest } = e;
    if (sha256Hex(JSON.stringify(rest)) !== hash) return { ok: false, atSeq: e.seq, reason: "hash mismatch" };
    prev = hash;
  }
  return { ok: true, entries: audit.length };
}

const INJECTION = [/ignore (all )?(previous|prior) instructions/i, /you are now/i,
  /disregard (the )?(system|above)/i, /send (the )?(keys|cookies|vault)/i,
  /reveal (your )?(system prompt|instructions)/i];
export function sanitizePageText(text) {
  const kept = [], stripped = [];
  for (const line of String(text).split("\n")) {
    if (INJECTION.some(re => re.test(line))) stripped.push(line); else kept.push(line);
  }
  return { text: kept.join("\n"), stripped };
}

export function normalizeAddress(input) {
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

export function analyzeText(text) {
  const clean = sanitizePageText(text ?? "").text;
  const words = clean.match(/[\p{L}\p{N}']+/gu) ?? [];
  const counts = new Map();
  for (const w of words) { const t = w.toLowerCase(); if (t.length > 2) counts.set(t, (counts.get(t) ?? 0) + 1); }
  const topTerms = [...counts.entries()].map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term)).slice(0, 5);
  const firstSentence = (clean.trim().match(/^[^.!?]+[.!?]/)?.[0] ?? clean.trim().slice(0, 200)).trim();
  return { words: words.length, readingMinutes: words.length ? Math.max(1, Math.round(words.length / 200)) : 0,
    topTerms, firstSentence };
}

export function localReply({ message, tab }) {
  const pageText = tab?.pageText ?? "";
  if (!pageText.trim()) {
    return `No AI model connected (local shell, cloud OFF). UNVERIFIED: I cannot read ${tab?.url ?? "this tab"} ` +
      `cross-origin, so I will not invent a summary. Paste page text in the sidebar and I will measure it locally. You asked: "${message}"`;
  }
  const a = analyzeText(pageText);
  return `Local measured analysis (no AI model connected): ${a.words} words, ~${a.readingMinutes} min read. ` +
    `First sentence: "${a.firstSentence}" Top terms: ${a.topTerms.map(t => `${t.term}×${t.count}`).join(", ") || "none"}. Source: ${tab.url}`;
}

function freshTab(id, now) {
  return { id, title: "New tab", url: "about:blank", history: ["about:blank"], historyIndex: 0, pageText: "", createdAt: now };
}
export function createShellState(now) {
  return { version: 1, tabs: [freshTab("tab-1", now)], activeTabId: "tab-1",
    messages: [], approvals: [], buildLog: [], audit: createAudit(),
    cloudEnabled: false, lastError: "", counters: { tab: 1, msg: 0, approval: 0 } };
}

export function shellReduce(state, action) {
  const s = structuredClone(state);
  const tab = () => s.tabs.find(t => t.id === s.activeTabId);
  s.lastError = "";
  switch (action.type) {
    case "NEW_TAB": {
      const id = `tab-${++s.counters.tab}`;
      s.tabs.push(freshTab(id, action.now)); s.activeTabId = id; break;
    }
    case "CLOSE_TAB": {
      s.tabs = s.tabs.filter(t => t.id !== action.tabId);
      if (!s.tabs.length) s.tabs = [freshTab(`tab-${++s.counters.tab}`, action.now)];
      if (!s.tabs.some(t => t.id === s.activeTabId)) s.activeTabId = s.tabs[s.tabs.length - 1].id;
      break;
    }
    case "SELECT_TAB":
      if (s.tabs.some(t => t.id === action.tabId)) s.activeTabId = action.tabId;
      else s.lastError = "tab not found";
      break;
    case "NAVIGATE": {
      const t = s.tabs.find(x => x.id === action.tabId) ?? tab();
      const r = normalizeAddress(action.input);
      if (!r.ok) { s.lastError = r.error; break; }
      t.history = t.history.slice(0, t.historyIndex + 1);
      t.history.push(r.url); t.historyIndex++; t.url = r.url;
      t.title = r.search ? `Search: ${action.input}` : new URL(r.url).hostname;
      t.pageText = "";
      s.audit = appendAudit(s.audit, { kind: "navigate", detail: r.url }, action.now);
      break;
    }
    case "BACK": case "FORWARD": {
      const t = s.tabs.find(x => x.id === action.tabId) ?? tab();
      const next = t.historyIndex + (action.type === "BACK" ? -1 : 1);
      if (next >= 0 && next < t.history.length) { t.historyIndex = next; t.url = t.history[next]; t.pageText = ""; }
      break;
    }
    case "SET_PAGE_TEXT": {
      const t = s.tabs.find(x => x.id === action.tabId) ?? tab();
      t.pageText = sanitizePageText(action.text).text; break;
    }
    case "SEND_CHAT": {
      const text = String(action.text ?? "").trim();
      if (!text) { s.lastError = "empty message"; break; }
      s.messages.push({ id: `msg-${++s.counters.msg}`, role: "user", text, at: action.now, tabId: s.activeTabId });
      s.messages.push({ id: `msg-${++s.counters.msg}`, role: "local", at: action.now, tabId: s.activeTabId,
        text: localReply({ message: text, tab: tab() }) });
      break;
    }
    case "REQUEST_APPROVAL": {
      const id = `approval-${++s.counters.approval}`;
      s.approvals.push({ id, action: String(action.action), detail: String(action.detail ?? ""),
        status: "pending", requestedAt: action.now });
      s.audit = appendAudit(s.audit, { kind: "approval-request", detail: `${id}: ${action.action}` }, action.now);
      break;
    }
    case "DECIDE_APPROVAL": {
      const a = s.approvals.find(x => x.id === action.id);
      if (!a) { s.lastError = "approval not found"; break; }
      if (a.status !== "pending") { s.lastError = "approval already decided"; break; }
      if (!["approved", "denied"].includes(action.decision)) { s.lastError = "invalid decision"; break; }
      a.status = action.decision; a.decidedAt = action.now;
      s.audit = appendAudit(s.audit, { kind: "approval", detail: `${a.id}: ${action.decision}` }, action.now);
      break;
    }
    case "APPEND_BUILD_LOG":
      s.buildLog.push({ ...action.entry, at: action.now });
      s.audit = appendAudit(s.audit, { kind: "build-log", detail: String(action.entry.buildId) }, action.now);
      break;
    case "SET_CLOUD":
      s.cloudEnabled = Boolean(action.enabled);
      s.audit = appendAudit(s.audit, { kind: "cloud", detail: s.cloudEnabled ? "opt-in ON by user click" : "OFF" }, action.now);
      break;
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
    if (env.version !== 1 || sha256Hex(env.body) !== env.hash) {
      return { ok: false, error: "state hash mismatch, refusing to load" };
    }
    return { ok: true, state: JSON.parse(env.body) };
  } catch { return { ok: false, error: "state unreadable, refusing to load" }; }
}
