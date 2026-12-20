import { createShellState, shellReduce, serializeState, deserializeState, analyzeText, verifyAudit, buildAuditExport, verifyAuditExport, auditHead, issueToken, brokerCheck, validateEnvelope, createEnvelope, validateTaskOutput, formatTaskOutput, DENY_ALWAYS, classifySensitiveAction, buildHistoryExport, verifyHistoryExport, SHELL_CAPS } from "./core.mjs";
import { verifyVaultExport } from "./vault.mjs";
import { verifyBookmarksExport, buildBookmarksExport, createRecordsState,
  addBookmark, removeBookmark, serializeRecords, deserializeRecords } from "./history.mjs";
import { buildRecordsExport, verifyRecordsExport, MAX_RECORDS_EXPORT_CHARS } from "./records.mjs";
import { createActorLease, requestApproval, decideApproval, executeAction, revokeLease } from "./actor.mjs";

const KEY = "flow-browser-state-v1";
let state, loadNote = "";
try {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    const r = deserializeState(saved);
    if (r.ok) state = r.state; else { state = createShellState(Date.now()); loadNote = r.error; }
  } else state = createShellState(Date.now());
} catch { state = createShellState(Date.now()); loadNote = "local storage unavailable, session only"; }

// hour-59: bookmarks records store, separate persisted envelope.
// Corrupt records are refused whole (honest empty + note); the bad
// envelope is only replaced by the next successful bookmark change.
const RECORDS_KEY = "flow-browser-records-v1";
let records = createRecordsState();
try {
  const savedRecords = localStorage.getItem(RECORDS_KEY);
  if (savedRecords) {
    const r = deserializeRecords(savedRecords);
    if (r.ok) records = r.state;
    else loadNote = loadNote ? `${loadNote}; ${r.error}` : r.error;
  }
} catch { loadNote = loadNote || "local storage unavailable, session only"; }
function persistRecords() {
  try { localStorage.setItem(RECORDS_KEY, serializeRecords(records)); }
  catch { loadNote = "local storage unavailable, session only"; }
}

let pageTextTabId = null, forcePageTextSync = false;
let paletteOpen = false, paletteQuery = "", vaultQuery = null, buildLogFile = "";
const reloads = new Map();
// D18: live Broker tokens, memory only — never persisted or rendered.
const liveTokens = new Map();
// hour-25: exported audit anchor, memory only. Archive is offered
// only while the live chain still matches this exact head+count.
let exportedAudit = null;
// D4: typed-but-unsubmitted address drafts, per tab, memory only —
// never persisted, audited or rendered anywhere except #address.
// Cleared on successful navigation/Back/Forward/Escape/tab-close;
// kept across unrelated renders, click-away and failed navigation.
const addressDrafts = new Map();
const canonicalAddress = tab => tab.url === "about:blank" ? "" : tab.url;
const buildEnvelope = ap => createEnvelope({ taskId: ap.id,
    goal: `${ap.action}${ap.detail ? `: ${ap.detail}` : ""}`.slice(0, 4000),
    constraints: ["network none", "write only inside task work scope", "cloud OFF"],
    maxTokens: 8000, allow: [`/work/${ap.id}/`], deny: [...DENY_ALWAYS],
    successCriteria: ["Actor output carries summary+sources+diff+testLog+SKIPPED+PROVENANCE"],
    failureCriteria: ["any Broker denial", "token expiry"] });
function approveWithBroker(id) {
  const ap = state.approvals.find(x => x.id === id);
  if (!ap || ap.status !== "pending") { dispatch({ type: "DECIDE_APPROVAL", id, decision: "approved" }); return; }
  const now = Date.now();
  const envelope = buildEnvelope(ap);
  const envCheck = validateEnvelope(envelope);
  if (!envCheck.ok) { loadNote = `envelope invalid: ${envCheck.errors.join("; ")}`; render(); return; }
  const token = issueToken({ taskId: ap.id, agentId: "actor", now, ttlMs: 600_000,
    allow: [{ path: `/work/${ap.id}/`, perm: "write" }],
    network: { mode: "none", domains: [] }, maxFiles: 20, maxActions: 20 });
  const probes = [
    brokerCheck(token, { now, path: `/work/${ap.id}/out.txt`, perm: "write" }).allowed === true,
    brokerCheck(token, { now, path: "/vault/secret", perm: "write" }).allowed === false,
    brokerCheck(token, { now, networkDomain: "example.com" }).allowed === false];
  if (!probes.every(Boolean)) { loadNote = "Broker probe failed, approval not decided"; render(); return; }
  liveTokens.set(ap.id, token);
  dispatch({ type: "DECIDE_APPROVAL", id, decision: "approved",
    broker: { brokerTaskId: token.taskId, brokerExpiresAt: token.expiresAt, envelopeOk: true } });
  if (state.lastError) liveTokens.delete(ap.id);
}
// hour-23: explicit second step. The Run click is the user's approval
// for exactly one Actor action: lease (envelope+live token, active tab)
// -> requestApproval -> decideApproval(by user) -> executeAction with a
// real local effect (measured analysis of the active tab's saved page
// text; no AI model, no network). Declared write scope is Broker-
// checked; the web shell has no filesystem, so no file is written and
// the diff says so. Output must pass validateTaskOutput (WARN: skips
// are real) before core records it once; token is then consumed.
function runActor(id) {
  const ap = state.approvals.find(x => x.id === id);
  const token = liveTokens.get(id);
  if (!ap || ap.status !== "approved" || ap.actorResult !== undefined || !token) {
    loadNote = "Actor run unavailable (needs approved approval + live in-memory token, one run only)"; render(); return; }
  const now = Date.now();
  const envelope = buildEnvelope(ap);
  const leaseR = createActorLease({ envelope, token, tabId: state.activeTabId, now });
  if (!leaseR.ok) { loadNote = `Actor lease refused: ${leaseR.reason}`; render(); return; }
  const action = { kind: "write", tabId: state.activeTabId,
    path: `/work/${ap.id}/result.txt`, perm: "write",
    plan: "one local measured analysis; network none; no sensitive action" };
  const req = requestApproval(leaseR.lease, action, now);
  if (!req.ok) { loadNote = `Actor action refused: ${req.reason}`; render(); return; }
  const dec = decideApproval(req.lease, req.approvalId, "approved", now, { by: "user" });
  if (!dec.ok) { loadNote = `Actor approval refused: ${dec.reason}`; render(); return; }
  const tab = active(), src = safeOriginPath(tab.url);
  const exec = executeAction(dec.lease, req.approvalId, action, now, () => {
    const a = analyzeText(tab.pageText);
    return { taskId: ap.id, status: "WARN",
      summary: tab.pageText
        ? `Local measured analysis for "${ap.action}": active tab ${src}, saved page text ${tab.pageText.length} chars, ${a.words} words, ~${a.readingMinutes} min read. No AI model, no network.`
        : `Local measured analysis for "${ap.action}": active tab ${src} has no saved page text — UNVERIFIED (cross-origin text is not read). No AI model, no network.`,
      sources: [src],
      diff: `No file written (web shell has no filesystem; Rust Broker pending). Declared write scope /work/${ap.id}/result.txt was Broker-checked, not materialized; result recorded in shell state under ${ap.id}.`,
      testLog: "Actor gate: envelope validated, Broker write-scope allowed, /vault/ denied, network denied (approve probes); lease 1 action executed and consumed, approval fingerprint matched.",
      skipped: ["network fetch (network none)", "filesystem write (no FS in web shell)",
        "AI model inference (none connected)", "sensitive actions (none requested)"],
      provenance: { agentId: "actor", taskId: ap.id, createdAt: now,
        inputs: [tab.id, src] } };
  });
  revokeLease(exec.lease, now, { by: "user" });
  if (!exec.ok || !exec.executed) { loadNote = `Actor execution failed: ${exec.reason}`; render(); return; }
  const outCheck = validateTaskOutput(exec.result, envelope);
  const formatted = outCheck.ok ? formatTaskOutput(exec.result, envelope) : { ok: false };
  if (!formatted.ok) { loadNote = "Actor output failed contract validation, not recorded"; render(); return; }
  dispatch({ type: "RECORD_ACTOR_RESULT", id, result: formatted.text });
  if (!state.lastError) liveTokens.delete(id); // token consumed by the one run
}
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const active = () => state.tabs.find(t => t.id === state.activeTabId);
const safeOriginPath = url => {
  if (url === "about:blank") return url;
  try { const u = new URL(url); return u.origin + u.pathname; }
  catch { return "unparseable-url"; }
};

function dispatch(action) {
  state = shellReduce(state, { ...action, now: Date.now() });
  try { localStorage.setItem(KEY, serializeState(state)); } catch { loadNote = "local storage unavailable, session only"; }
  render();
}

const COMMANDS = [
  { id: "summarize", label: "Summarize active tab", run: () => dispatch({ type: "SEND_CHAT", text: "Summarize this tab" }) },
  { id: "factcheck", label: "Fact-check this page", run: () => dispatch({ type: "SEND_CHAT", text: "Fact-check this page" }) },
  { id: "compare", label: "Compare tabs (measured page text)", run: () => dispatch({ type: "SEND_CHAT", text: "Compare tabs" }) },
  { id: "vault", label: "Open Vault Search", run: () => { render(); $("vault-input")?.focus(); } },
  { id: "task", label: "Start Agent Task (requests approval)", run: () =>
    // D15: approval record names origin+path only, never the query
    // (search terms/tokens) or userinfo from the tab URL.
    dispatch({ type: "REQUEST_APPROVAL", action: "agent task",
      detail: `Actor task on ${safeOriginPath(active().url)}` }) },
  { id: "log", label: "Show Build Log", run: () => { render(); $("build-log")?.scrollIntoView({ behavior: "smooth" }); } },
];

// D12: search is derived at render time from vaultQuery, so results can
// never go stale against current state. BUILD-LOG.md contributes only
// matching lines; every hit is a bounded snippet around the match and
// the list is capped with an honest omitted count (no whole-file dump).
function vaultSearch(q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return { empty: true, results: [], omitted: 0 };
  const snippet = text => {
    const i = text.toLowerCase().indexOf(needle);
    if (i < 0) return null;
    const from = Math.max(0, i - 80);
    return (from ? "…" : "") + text.slice(from, i + needle.length + 160) +
      (i + needle.length + 160 < text.length ? "…" : "");
  };
  const records = [
    ...state.messages.map(m => ({ kind: "message", text: m.text })),
    ...state.audit.map(a => ({ kind: "audit", text: `${a.kind}: ${a.detail}` })),
    ...state.buildLog.map(b => ({ kind: "build", text: `${b.buildId} ${b.status} ${b.changed}` })),
    ...state.approvals.map(a => ({ kind: "approval", text: `${a.action} ${a.detail} ${a.status}` })),
    ...buildLogFile.split("\n").map(line => ({ kind: "build-file", text: line.trim() })),
  ];
  const hits = [];
  for (const r of records) {
    const text = r.text && snippet(r.text);
    if (text) hits.push({ kind: r.kind, text });
  }
  return { empty: false, results: hits.slice(0, 50),
    omitted: Math.max(0, hits.length - 50) };
}

function render() {
  const tab = active();
  const a = analyzeText(tab.pageText);
  const auditCheck = verifyAudit(state.audit);
  $("tabs").innerHTML = state.tabs.map(t =>
    `<span class="tab ${t.id === state.activeTabId ? "on" : ""}">
       <button data-act="select" data-id="${t.id}">${esc(t.title)}</button>
       <button data-act="close" data-id="${t.id}" aria-label="Close tab">×</button></span>`).join("");
  $("address").value = addressDrafts.has(tab.id) ? addressDrafts.get(tab.id)
    : canonicalAddress(tab);
  // D10: textarea always mirrors the active tab's stored text after a tab
  // switch or a save, even while focused; unsaved typing on the same tab
  // is preserved across unrelated renders.
  if(forcePageTextSync || pageTextTabId !== tab.id || document.activeElement!==$("page-text"))
    $("page-text").value = tab.pageText || "";
  pageTextTabId = tab.id; forcePageTextSync = false;
  $("cloud-pill").textContent = state.cloudEnabled ? "CLOUD OPT-IN ON" : "LOCAL · cloud OFF · search leaves device";
  $("cloud-pill").className = "pill " + (state.cloudEnabled ? "amber" : "emerald");
  $("insights").innerHTML =
    `<span>Host: <b>${esc(tab.url === "about:blank" ? "none" : new URL(tab.url).hostname)}</b></span>` +
    `<span>Protocol: <b>${esc(tab.url.startsWith("https:") ? "https" : tab.url === "about:blank" ? "none" : "http")}</b></span>` +
    `<span>Page text: <b>${tab.pageText ? `${a.words} words · ~${a.readingMinutes} min` : "UNVERIFIED (not read cross-origin)"}</b></span>` +
    `<span>Trust: <b>UNVERIFIED</b> (no scoring model connected)</span>`;
  const vpKey=tab.id+"|"+tab.url+"|"+(reloads.get(tab.id)??0);
  if($("viewport").dataset.key!==vpKey){ $("viewport").dataset.key=vpKey;
  if (tab.url === "about:blank") {
    $("viewport").innerHTML = `<div class="empty"><h2>No tab loaded</h2><p>Type an address above, or a search. Real pages load in a sandboxed frame; some sites refuse framing and will stay blank — that refusal is the site's, shown honestly.</p></div>`;
  } else {
    // D19: no referrer to framed sites; loading state names origin+path
    // only (never the query). A load event is NOT proof of content:
    // frame-refusing sites can fire load and stay blank, so say so.
    const label = safeOriginPath(tab.url);
    $("viewport").innerHTML =
      `<p class="frame-status" role="status">Loading ${esc(label)} … if it stays blank the site may refuse framing.</p>` +
      `<iframe title="web page" sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer" src="${esc(tab.url)}" data-reloads="${reloads.get(tab.id) ?? 0}"></iframe>`;
    const frame = $("viewport").querySelector?.("iframe");
    const note = $("viewport").querySelector?.(".frame-status");
    if (frame && note) {
      const key = vpKey;
      frame.addEventListener("load", () => { if ($("viewport").dataset.key === key)
        note.textContent = `Frame load event received for ${label} — content not verified; a blank frame can still mean the site refused framing.`; });
      frame.addEventListener("error", () => { if ($("viewport").dataset.key === key)
        note.textContent = `Frame error for ${label} — the site may refuse framing or be unreachable.`; });
    }
  } }
  $("messages").innerHTML = state.messages.filter(m=>m.tabId===state.activeTabId).length
    ? state.messages.filter(m=>m.tabId===state.activeTabId).map(m => `<div class="msg ${m.role}"><b>${m.role === "user" ? "You" : "Local"}</b><p>${esc(m.text)}</p></div>`).join("")
    : `<p class="muted">No messages yet. No AI model connected; local measured analysis only.</p>`;
  $("approvals").innerHTML = state.approvals.length
    ? state.approvals.map(ap => { const sens = classifySensitiveAction(ap.action); return `<div class="card"><b>${esc(ap.action)}</b> — ${esc(ap.status)}${sens ? ` — <b>SENSITIVE (${esc(sens)})</b>` : ""}<p>${esc(ap.detail)}</p>
        ${sens ? `<p><b>Plan:</b> ${ap.plan ? esc(ap.plan) : "no plan recorded (legacy request) — deny and re-request with a plan"}</p>
        <p class="muted">Sensitive action: this web shell will not execute it. Approving only issues a network-none Broker token; Run is one bounded local analysis, never the sensitive action itself.</p>` : ap.plan ? `<p><b>Plan:</b> ${esc(ap.plan)}</p>` : ""}
        <p class="muted">${ap.status === "pending"
          ? "Approving validates a Task Envelope and issues a Broker token (in-memory only, 10 min, network none); approving alone executes nothing — Run is a separate click."
          : ap.actorResult
            ? "Actor task executed once (local measured analysis, network none); token consumed."
            : ap.brokerTaskId
            ? (liveTokens.get(ap.id) && liveTokens.get(ap.id).expiresAt > Date.now()
              ? `Broker token issued — in-memory only, expires ${new Date(ap.brokerExpiresAt).toISOString()}, network none; executes nothing yet.`
              : "Broker token was issued (summary only) — token not held after reload or expiry; executes nothing.")
            : "Record only — executes nothing."}</p>
        ${ap.actorResult ? `<p><b>Actor result (WARN)</b></p><pre class="logfile">${esc(ap.actorResult)}</pre>` : ""}
        ${ap.status === "pending" ? `<button data-act="approve" data-id="${ap.id}">Approve (issue Broker token)</button>
        <button data-act="deny" data-id="${ap.id}">Deny</button>`
        : ap.status === "approved" && !ap.actorResult && liveTokens.get(ap.id)?.expiresAt > Date.now()
          ? `<button data-act="run-actor" data-id="${ap.id}">Run Actor task once (local measured analysis, network none)</button>` : ""}</div>`; }).join("")
    : `<p class="muted">Approval queue empty. Real requests only.</p>`;
  const vault = vaultQuery === null ? null : vaultSearch(vaultQuery);
  $("vault-results").innerHTML = vault === null ? `<p class="muted">Search real local records: messages, audit, approvals, build log.</p>`
    : vault.empty ? `<p class="muted">Type a search term to search real local records.</p>`
    : vault.results.length ? vault.results.map(r => `<div class="card"><b>${esc(r.kind)}</b><p>${esc(r.text)}</p></div>`).join("") +
        (vault.omitted ? `<p class="muted">${vault.omitted} more matching records not shown (first 50).</p>` : "")
    : `<p class="muted">No records yet for “${esc(vaultQuery.trim())}”.</p>`;
  $("bookmarks-list").innerHTML = records.bookmarks.length
    ? records.bookmarks.map(bm => `<div class="card"><b>${esc(bm.title || new URL(bm.url).hostname)}</b><p class="muted">${esc(bm.url)}</p>
        <button data-act="bookmark-open" data-id="${bm.id}">Open</button>
        <button data-act="bookmark-remove" data-id="${bm.id}">Remove</button></div>`).join("")
    : `<p class="muted">No bookmarks yet.</p>`;
  $("build-log-entries").innerHTML =
    (state.buildLog.length ? state.buildLog.map(b =>
      `<div class="card"><b>${esc(b.buildId)}</b> ${esc(b.status)}<p>${esc(b.changed)}</p></div>`).join("")
      : `<p class="muted">No session build entries yet.</p>`) +
    (buildLogFile ? `<pre class="logfile">${esc(buildLogFile)}</pre>` : `<p class="muted">BUILD-LOG.md not loaded (serve over http to read it).</p>`);
  $("audit").innerHTML = state.audit.length
    ? state.audit.slice(-12).reverse().map(e => `<div class="audit">#${e.seq} ${esc(e.kind)} — ${esc(e.detail)}</div>`).join("")
    : `<p class="muted">No audit entries yet.</p>`;
  $("audit-export-note").textContent = exportedAudit
    ? (exportedAudit.head === auditHead(state.audit) && exportedAudit.entries === state.audit.length
      ? `Exported ${exportedAudit.entries} entries, head ${exportedAudit.head.slice(0, 12)}… — archive replaces exactly this chain with an anchor entry. Keep the exported file; the shell cannot prove you saved it.`
      : `Audit changed since export (${exportedAudit.entries} entries exported, ${state.audit.length} now) — export again before archiving.`)
    : "Export first: archive only replaces exactly what was exported, seeding a new chain with its head anchor. The shell cannot prove you saved the download — archiving is your assertion that you kept it.";
  $("status").textContent =
    `Tabs ${state.tabs.length} · Bookmarks ${records.bookmarks.length} · Messages ${state.messages.length} · Approvals ${state.approvals.filter(x => x.status === "pending").length} pending` +
    ` · Audit ${state.audit.length} entries, chain ${auditCheck.ok ? "verified" : "BROKEN"} · Cloud ${state.cloudEnabled ? "ON (opt-in)" : "OFF"}` +
    (loadNote ? ` · ${loadNote}` : "") + (state.lastNotice ? ` · ${state.lastNotice}` : "") +
    (state.lastError ? ` · Error: ${state.lastError}` : "");
  $("onboarding").style.display = state.onboardingDismissed ? "none" : ""; // D7 persisted
  const pal = $("palette");
  pal.style.display = paletteOpen ? "" : "none";
  if (paletteOpen) {
    $("palette-input").value = paletteQuery;
    const list = COMMANDS.filter(c => c.label.toLowerCase().includes(paletteQuery.toLowerCase()));
    $("palette-list").innerHTML = list.length
      ? list.map(c => `<button data-cmd="${c.id}">${esc(c.label)}</button>`).join("")
      : `<p class="muted">No matching command.</p>`;
  }
}

document.addEventListener("click", e => {
  const cmd = e.target.closest("[data-cmd]");
  if (cmd) { paletteOpen = false; COMMANDS.find(c => c.id === cmd.dataset.cmd)?.run(); render(); return; }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === "select") dispatch({ type: "SELECT_TAB", tabId: id });
  if (act === "close") { addressDrafts.delete(id); dispatch({ type: "CLOSE_TAB", tabId: id }); }
  if (act === "approve") approveWithBroker(id);
  if (act === "deny") dispatch({ type: "DECIDE_APPROVAL", id, decision: "denied" });
  if (act === "run-actor") runActor(id);
  if (act === "bookmark-open") {
    const bm = records.bookmarks.find(x => x.id === id);
    if (!bm) { loadNote = "bookmark refused: not found"; render(); }
    else dispatch({ type: "NAVIGATE", tabId: state.activeTabId, input: bm.url });
  }
  if (act === "bookmark-remove") {
    if (state.audit.length >= SHELL_CAPS.audit) {
      loadNote = "bookmark refused: audit limit reached; export/archive first"; render();
    } else {
      const r = removeBookmark(records, id);
      if (!r.ok) { loadNote = `bookmark refused: ${r.error}`; render(); }
      else { records = r.state; persistRecords();
        dispatch({ type: "BOOKMARK_EVENT", event: "remove", bookmarkId: id,
          count: records.bookmarks.length });
        loadNote = "bookmark removed"; render(); }
    }
  }
  if (act === "chip") dispatch({ type: "SEND_CHAT", text: b.dataset.text });
});
$("new-tab").onclick = () => dispatch({ type: "NEW_TAB" });
const historyMove = type => () => { const id = state.activeTabId;
  dispatch({ type, tabId: id });
  if (!state.lastError) { addressDrafts.delete(id); render(); } };
$("back").onclick = historyMove("BACK");
$("forward").onclick = historyMove("FORWARD");
$("reload").onclick = () => { reloads.set(state.activeTabId, (reloads.get(state.activeTabId) ?? 0) + 1); render(); };
$("go").onclick = () => { const id = state.activeTabId;
  dispatch({ type: "NAVIGATE", tabId: id, input: $("address").value });
  if (!state.lastError) { addressDrafts.delete(id); render(); } };
$("address").addEventListener("input", e => { const tab = active();
  if (e.target.value === canonicalAddress(tab)) addressDrafts.delete(tab.id);
  else addressDrafts.set(tab.id, e.target.value); });
$("address").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing) $("go").click();
  if (e.key === "Escape") { addressDrafts.delete(state.activeTabId); render(); } });
$("cloud-toggle").onclick = () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled });
$("palette-btn").onclick = () => { paletteOpen = true; render(); $("palette-input")?.focus(); };
$("palette-input").addEventListener("input", e => { paletteQuery = e.target.value; render(); $("palette-input").focus(); });
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); paletteOpen = !paletteOpen; render(); if (paletteOpen) $("palette-input")?.focus(); }
  if (e.key === "Escape") { paletteOpen = false; render(); }
});
$("send").onclick = () => { dispatch({ type: "SEND_CHAT", text: $("chat-input").value }); $("chat-input").value = ""; };
$("chat-input").addEventListener("keydown", e => { if (e.key === "Enter") $("send").click(); });
$("save-page-text").onclick = () => { forcePageTextSync = true;
  dispatch({ type: "SET_PAGE_TEXT", tabId: state.activeTabId, text: $("page-text").value }); };
$("request-approval").onclick = () => { dispatch({ type: "REQUEST_APPROVAL", action: $("approval-action").value, detail: $("approval-detail").value, plan: $("approval-plan").value }); if (!state.lastError) { $("approval-action").value=""; $("approval-detail").value=""; $("approval-plan").value=""; } };
// hour-31: history export, same pure pattern as audit export (no
// dispatch/audit entry). Download when available, textarea fallback.
$("export-history").onclick = () => {
  const r = buildHistoryExport(state, Date.now());
  if (!r.ok) { loadNote = `history export refused: ${r.reason}`; render(); return; }
  let downloaded = false;
  try {
    const a = document.createElement?.("a");
    if (a && globalThis.URL?.createObjectURL && globalThis.Blob) {
      a.href = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
      a.download = `flow-browser-history-${r.entries}-entries.json`;
      a.click(); downloaded = true;
    }
  } catch { downloaded = false; }
  if (!downloaded) $("history-export").value = r.text;
  loadNote = downloaded
    ? `history export downloaded: ${r.entries} entries, digest ${r.digest.slice(0, 12)}…`
    : `history export ready below (download unavailable): ${r.entries} entries, digest ${r.digest.slice(0, 12)}…`;
  render();
};
// hour-59: bookmark the active tab. Title is the hostname only, so a
// search query (tab title "Search: …") never enters the store/export.
// Audit-cap refusal happens before any mutation (no unaudited change).
$("bookmark-tab").onclick = () => {
  const tab = active();
  if (tab.url === "about:blank") {
    loadNote = "bookmark refused: no page loaded in active tab"; render(); return; }
  if (state.audit.length >= SHELL_CAPS.audit) {
    loadNote = "bookmark refused: audit limit reached; export/archive first"; render(); return; }
  const r = addBookmark(records, { url: tab.url,
    title: new URL(tab.url).hostname, now: Date.now() });
  if (!r.ok) { loadNote = `bookmark refused: ${r.error}`; render(); return; }
  if (r.deduped) { loadNote = "already bookmarked"; render(); return; }
  records = r.state; persistRecords();
  dispatch({ type: "BOOKMARK_EVENT", event: "add", bookmarkId: r.record.id,
    count: records.bookmarks.length });
  loadNote = `bookmarked ${new URL(tab.url).hostname}`; render();
};
$("vault-btn").onclick = () => { vaultQuery = $("vault-input").value; render(); };
$("append-log").onclick = () => { dispatch({ type: "APPEND_BUILD_LOG", entry: { changed: $("log-changed").value } }); if (!state.lastError) $("log-changed").value = ""; };
$("dismiss-onboarding").onclick = () => dispatch({ type: "DISMISS_ONBOARDING" }); // D7
$("step-tab").onclick = () => dispatch({ type: "NEW_TAB" });
$("step-ask").onclick = () => dispatch({ type: "SEND_CHAT", text: "Summarize this tab" });
$("step-approve").onclick = () => dispatch({ type: "REQUEST_APPROVAL", action: "onboarding action", detail: "Approve or deny me in the queue" });

// hour-25: export is pure (no dispatch, no audit entry — exporting
// must not stale its own anchor). Download when available; otherwise
// the export text lands in the textarea to copy/save manually.
$("export-audit").onclick = () => {
  const r = buildAuditExport(state.audit, Date.now());
  if (!r.ok) { loadNote = `audit export refused: ${r.reason}`; render(); return; }
  exportedAudit = { head: r.head, entries: r.entries };
  let downloaded = false;
  try {
    const a = document.createElement?.("a");
    if (a && globalThis.URL?.createObjectURL && globalThis.Blob) {
      a.href = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
      a.download = `flow-browser-audit-${r.entries}-entries.json`;
      a.click(); downloaded = true;
    }
  } catch { downloaded = false; }
  if (!downloaded) $("audit-export").value = r.text;
  loadNote = downloaded
    ? `audit export downloaded: ${r.entries} entries, digest ${r.digest.slice(0, 12)}…`
    : `audit export ready below (download unavailable): ${r.entries} entries, digest ${r.digest.slice(0, 12)}…`;
  render();
};
$("archive-audit").onclick = () => {
  if (!exportedAudit) { loadNote = "export the audit first — archive only replaces exactly what was exported"; render(); return; }
  if (exportedAudit.head !== auditHead(state.audit) || exportedAudit.entries !== state.audit.length) {
    loadNote = "audit changed since export (stale anchor) — export again before archiving"; render(); return; }
  dispatch({ type: "ARCHIVE_AUDIT", expectedHead: exportedAudit.head,
    expectedEntries: exportedAudit.entries });
  if (!state.lastError) { exportedAudit = null; $("audit-export").value = ""; render(); }
};

// hour-26/28: verify-only import, paste or file. No dispatch, no
// audit entry, no merge: an export can prove itself, never rewrite
// live evidence. One shared path so paste/file cannot drift.
function verifyAuditText(text, source) {
  const note = $("audit-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `audit verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `audit verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyAuditExport(text);
  if (!r.ok) { note.textContent = `audit verify refused${from}: ${r.reason}`; return; }
  const relation = r.head === auditHead(state.audit) && r.entries === state.audit.length
    ? "matches current chain exactly"
    : state.audit[0]?.kind === "audit-archive" && state.audit[0].evidence?.includes(`head=${r.head}`)
      ? "is the archived anchor of the current chain"
      : "verified standalone; does not match current chain (not merged)";
  note.textContent = `audit export verified${from}: ${r.entries} entries, head ${r.head.slice(0, 12)}… — ${relation}. Nothing changed.`;
}
$("verify-audit").onclick = () => {
  const text = $("audit-import").value ?? "";
  if (!text.trim()) { $("audit-verify-note").textContent = "audit verify refused: paste an export first"; return; }
  verifyAuditText(text, "");
};
// hour-28/35: file picker, shared by audit + history verify so the
// two cannot drift. Size refused BEFORE reading (a huge file is never
// loaded to discover it is huge); exactly one file; read errors
// refused with reason; input reset so the same file can re-verify.
function wireVerifyFile(inputId, noteId, label, verifyText, maxBytes = 8_000_000) {
  $(inputId).addEventListener("change", async e => {
    const input = e.target, note = $(noteId);
    const files = input.files ?? [];
    const done = msg => { if (msg) note.textContent = msg; input.value = ""; };
    if (files.length !== 1) return done(files.length === 0
      ? `${label} verify refused: choose one file first`
      : `${label} verify refused: choose one file only`);
    const file = files[0];
    if (!Number.isFinite(file.size) || file.size > maxBytes)
      return done(`${label} verify refused (${file.name || "chosen file"}): export too large (max ${maxBytes.toLocaleString("en-US")} bytes, refused before reading)`);
    let text;
    try { text = await file.text(); }
    catch { return done(`${label} verify refused (${file.name || "chosen file"}): could not read file`); }
    verifyText(text, file.name || "chosen file");
    done();
  });
}
wireVerifyFile("audit-file", "audit-verify-note", "audit", verifyAuditText);

// hour-35: history verify-only import, paste or file. No dispatch, no
// audit entry, no restore/merge: an export can prove itself (digest +
// every URL redacted), never rewrite live tab history. Relation is
// digest equality with a fresh pure export of current tab history.
function verifyHistoryText(text, source) {
  const note = $("history-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `history verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `history verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyHistoryExport(text);
  if (!r.ok) { note.textContent = `history verify refused${from}: ${r.reason}`; return; }
  const cur = buildHistoryExport(state, Date.now());
  const relation = cur.ok && cur.digest === r.digest
    ? "matches current tab history exactly"
    : "verified standalone; does not match current tab history (not imported)";
  note.textContent = `history export verified${from}: ${r.entries} entries in ${r.tabs} tab(s), digest ${r.digest.slice(0, 12)}… — ${relation}. Nothing changed.`;
}
$("verify-history").onclick = () => {
  const text = $("history-import").value ?? "";
  if (!text.trim()) { $("history-verify-note").textContent = "history verify refused: paste an export first"; return; }
  verifyHistoryText(text, "");
};
wireVerifyFile("history-file", "history-verify-note", "history", verifyHistoryText);

// hour-43: vault verify-only import, paste or file. No dispatch, no
// audit entry, no import: the shell has no vault store, so a redacted
// metadata export proves itself standalone (digest + counts + no
// content fields) and no relation to a live vault is claimed.
function verifyVaultText(text, source) {
  const note = $("vault-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `vault verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `vault verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyVaultExport(text);
  if (!r.ok) { note.textContent = `vault verify refused${from}: ${r.reason}`; return; }
  note.textContent = `vault export verified${from}: ${r.entries} entries, digest ${r.digest.slice(0, 12)}… — verified standalone (shell has no vault store; not imported). Nothing changed.`;
}
$("verify-vault").onclick = () => {
  const text = $("vault-import").value ?? "";
  if (!text.trim()) { $("vault-verify-note").textContent = "vault verify refused: paste an export first"; return; }
  verifyVaultText(text, "");
};
wireVerifyFile("vault-file", "vault-verify-note", "vault", verifyVaultText);

// hour-47/59: bookmarks verify-only import, paste or file. No
// dispatch, no audit entry, no import; relation is digest equality
// with a fresh pure export of current bookmarks (cloud OFF only —
// with cloud ON the export gate refuses, so standalone is claimed).
function verifyBookmarksText(text, source) {
  const note = $("bookmarks-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `bookmarks verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `bookmarks verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyBookmarksExport(text);
  if (!r.ok) { note.textContent = `bookmarks verify refused${from}: ${r.reason}`; return; }
  const cur = state.cloudEnabled ? { ok: false }
    : buildBookmarksExport(records, Date.now());
  const relation = cur.ok && cur.digest === r.digest
    ? "matches current bookmarks exactly"
    : "verified standalone; does not match current bookmarks (not imported)";
  note.textContent = `bookmarks export verified${from}: ${r.entries} entries, ${r.redactedUrls} redacted URL(s), digest ${r.digest.slice(0, 12)}… — ${relation}. Nothing changed.`;
}
$("verify-bookmarks").onclick = () => {
  const text = $("bookmarks-import").value ?? "";
  if (!text.trim()) { $("bookmarks-verify-note").textContent = "bookmarks verify refused: paste an export first"; return; }
  verifyBookmarksText(text, "");
};
wireVerifyFile("bookmarks-file", "bookmarks-verify-note", "bookmarks", verifyBookmarksText);

// hour-58/59: records export, same pure pattern as audit/history
// export (no dispatch/audit entry). Audit+history+bookmarks are real
// state; vault section is honestly empty (no vault store yet, zero
// entries disclosed, never invented). cloudEnabled is passed
// truthfully: cloud ON refuses the whole bundle, never partial.
$("export-records").onclick = () => {
  const r = buildRecordsExport(state,
    { ...records, cloudEnabled: state.cloudEnabled }, Date.now());
  if (!r.ok) { loadNote = `records export refused: ${r.reason}`; render(); return; }
  let downloaded = false;
  try {
    const a = document.createElement?.("a");
    if (a && globalThis.URL?.createObjectURL && globalThis.Blob) {
      a.href = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
      a.download = "flow-browser-records-bundle.json";
      a.click(); downloaded = true;
    }
  } catch { downloaded = false; }
  if (!downloaded) $("records-export").value = r.text;
  loadNote = `records export ${downloaded ? "downloaded" : "ready below (download unavailable)"}: audit ${r.entries.audit}, history ${r.entries.history}, bookmarks ${r.entries.bookmarks}, vault ${r.entries.vault} entries, digest ${r.digest.slice(0, 12)}…`;
  render();
};

// hour-53: records verify-only import, paste or file. No dispatch,
// no audit entry, no import: the shell has no vault store yet,
// so a bundle proves itself standalone (bundle digest + every section
// re-verified by its own module + one export instant) and no relation
// to live state is claimed. Cap is the core bundle cap, not the 8M
// single-section cap, so a genuine large bundle is not refused.
function verifyRecordsText(text, source) {
  const note = $("records-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `records verify refused${from}: empty export`; return; }
  if (text.length > MAX_RECORDS_EXPORT_CHARS) { note.textContent = `records verify refused${from}: export too large (max ${MAX_RECORDS_EXPORT_CHARS.toLocaleString("en-US")} chars)`; return; }
  const r = verifyRecordsExport(text);
  if (!r.ok) { note.textContent = `records verify refused${from}: ${r.reason}`; return; }
  note.textContent = `records export verified${from}: audit ${r.entries.audit}, history ${r.entries.history}, bookmarks ${r.entries.bookmarks}, vault ${r.entries.vault} entries, digest ${r.digest.slice(0, 12)}… — verified standalone (not imported). Nothing changed.`;
}
$("verify-records").onclick = () => {
  const text = $("records-import").value ?? "";
  if (!text.trim()) { $("records-verify-note").textContent = "records verify refused: paste an export first"; return; }
  verifyRecordsText(text, "");
};
wireVerifyFile("records-file", "records-verify-note", "records", verifyRecordsText, MAX_RECORDS_EXPORT_CHARS);

fetch("BUILD-LOG.md").then(r => r.ok ? r.text() : Promise.reject(new Error(String(r.status))))
  .then(t => { buildLogFile = t; render(); }).catch(() => render());
render();

// D19: Enter equals the button in every single-line input (IME
// composition Enter must not submit).
for(const [id,btn] of [["vault-input","vault-btn"],["approval-action","request-approval"],["approval-detail","request-approval"],["log-changed","append-log"]])
  $(id).addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing) $(btn).click();});
$("palette").addEventListener("click",e=>{if(e.target===$("palette")){paletteOpen=false;render();}});
$("palette-input").addEventListener("keydown",e=>{if(e.key==="Enter"){const c=COMMANDS.find(x=>x.label.toLowerCase().includes(paletteQuery.toLowerCase())); if(c){paletteOpen=false;c.run();render();}}});
