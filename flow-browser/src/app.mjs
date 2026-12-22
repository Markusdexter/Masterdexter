import { createShellState, shellReduce, serializeState, deserializeState, analyzeText, verifyAudit, buildAuditExport, verifyAuditExport, auditHead, issueToken, brokerCheck, validateEnvelope, createEnvelope, validateTaskOutput, formatTaskOutput, DENY_ALWAYS, classifySensitiveAction, SHELL_CAPS, downloadRefusalFor, normalizeAddress } from "./core.mjs";
import { verifyVaultExport, buildVaultExport } from "./vault.mjs";
import { verifyBookmarksExport, buildBookmarksExport, createRecordsState,
  addBookmark, removeBookmark, addVaultRecord, removeRecord,
  recordVisit, clearHistory, buildHistoryRecordsExport,
  verifyHistoryRecordsExport,
  serializeRecords, deserializeRecords } from "./history.mjs";
import { buildRecordsExport, verifyRecordsExport, MAX_RECORDS_EXPORT_CHARS } from "./records.mjs";
import { createActorLease, requestApproval, decideApproval, executeAction, revokeLease } from "./actor.mjs";
import { createDownloadPlans, addDownloadPlan, removeDownloadPlan,
  serializeDownloadPlans, deserializeDownloadPlans,
  buildDownloadPlansExport, verifyDownloadPlansExport } from "./downloads.mjs";

const KEY = "flow-browser-state-v1";
let state, loadNote = "";
try {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    const r = deserializeState(saved);
    if (r.ok) state = r.state; else { state = createShellState(Date.now()); loadNote = r.error; }
  } else state = createShellState(Date.now());
} catch { state = createShellState(Date.now()); loadNote = "local storage unavailable, session only"; }

// hour-59/60: bookmarks+vault records store, separate persisted envelope.
// Corrupt records are refused whole (honest empty + note); the bad
// envelope is only replaced by the next successful records change.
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
// hour-77: download plan queue, separate persisted envelope, strict
// load (corrupt/forged refused whole, honest empty + note). Plans are
// queue entries only — nothing is fetched or downloaded by this shell.
const DOWNLOADS_KEY = "flow-browser-downloads-v1";
let downloadPlans = createDownloadPlans();
try {
  const savedPlans = localStorage.getItem(DOWNLOADS_KEY);
  if (savedPlans) {
    const r = deserializeDownloadPlans(savedPlans);
    if (r.ok) downloadPlans = r.state;
    else loadNote = loadNote ? `${loadNote}; ${r.error}` : r.error;
  }
} catch { loadNote = loadNote || "local storage unavailable, session only"; }
function persistDownloadPlans() {
  if (privateMode) return; // hour-69/77: nothing persists while private
  try { localStorage.setItem(DOWNLOADS_KEY, serializeDownloadPlans(downloadPlans)); }
  catch { loadNote = "local storage unavailable, session only"; }
}
function persistRecords() {
  if (privateMode) return; // hour-69: nothing persists while private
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
// hour-69: private/no-history mode, memory only — the flag and the
// pre-private snapshot are never persisted, so reloading while ON
// returns to the pre-private persisted state and the private session
// is gone. While ON, dispatch persists no shell state and navigate
// records no history visit; saved-records mutations and exports are
// refused. Exiting restores the snapshot whole (private tabs, audit,
// messages, approvals discarded) so no later persist can leak them.
// Searches still leave the device; the pill/status say so.
let privateMode = false, privateSnapshot = null;
// hour-83: per-tab private tabs, memory-only overlay beside normal
// tabs. They never enter core state, so no dispatch/persist/audit/
// history/export path can carry them; closing, reloading, or toggling
// global private discards them whole. Normal tabs keep recording.
// While a private tab is active, saved-record and active-tab surfaces
// are refused (they would act on the hidden normal tab or could carry
// private content into records). Searches still leave the device.
const privateTabs = new Map(); let activePrivateId = null, privateSeq = 0;
const activePrivate = () => activePrivateId ? privateTabs.get(activePrivateId) ?? null : null;
const privateRefusal = label => {
  loadNote = privateMode
    ? `${label} refused: private mode is ON — saved records and exports are untouched in private mode; exit private first`
    : `${label} refused: private tab active — saved records and exports are untouched from a private tab; switch to a normal tab first`;
  render(); };
const recordsBlocked = () => privateMode || !!activePrivate();
// hour-85: reopen-closed-tab stack, memory only (reload loses it).
// Normal tabs only: private-tab close and tabs closed while global
// Private is ON never enter it, and restore is refused while a
// private tab is active or Private is ON. Cap 10; discarding the
// oldest is disclosed in the status line, never silent. Only
// url+history+historyIndex are kept — page text/title never are.
const closedTabs = [];
const CLOSED_TABS_CAP = 10;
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
  if (!privateMode) { // hour-69: private session is memory only
    try { localStorage.setItem(KEY, serializeState(state)); } catch { loadNote = "local storage unavailable, session only"; }
  }
  render();
}

// hour-63: one navigate path for Go / bookmark-open / history-open.
// Only a successful NAVIGATE to http/https records a visit (title =
// hostname, so a search query never becomes the title; the URL is the
// already credential/sensitive-param-stripped tab URL, fragment cut by
// canonicalUrl). Back/forward do not count as new visits. The visit
// adds no audit entry — navigate already audited origin+path.
function navigate(tabId, input) {
  dispatch({ type: "NAVIGATE", tabId, input });
  if (state.lastError) return;
  const tab = state.tabs.find(t => t.id === tabId);
  if (!tab || !/^https?:/.test(tab.url)) return;
  if (privateMode) return; // hour-69: no history visit recorded
  const r = recordVisit(records, { url: tab.url,
    title: new URL(tab.url).hostname, now: Date.now() });
  if (r.ok) { records = r.state; persistRecords(); render(); }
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
  const sources = [
    ...records.vault.map(r => ({ kind: `vault:${r.kind}`, text: `${r.title} ${r.text}` })),
    ...records.history.map(r => ({ kind: "history", text: `${r.title} ${r.url}` })),
    ...downloadPlans.plans.map(p => ({ kind: "download-plan",
      text: `${p.host} .${p.extension} planned not downloaded` })),
    ...state.messages.map(m => ({ kind: "message", text: m.text })),
    ...state.audit.map(a => ({ kind: "audit", text: `${a.kind}: ${a.detail}` })),
    ...state.buildLog.map(b => ({ kind: "build", text: `${b.buildId} ${b.status} ${b.changed}` })),
    ...state.approvals.map(a => ({ kind: "approval", text: `${a.action} ${a.detail} ${a.status}` })),
    ...buildLogFile.split("\n").map(line => ({ kind: "build-file", text: line.trim() })),
  ];
  const hits = [];
  for (const r of sources) {
    const text = r.text && snippet(r.text);
    if (text) hits.push({ kind: r.kind, text });
  }
  return { empty: false, results: hits.slice(0, 50),
    omitted: Math.max(0, hits.length - 50) };
}

function render() {
  const priv = activePrivate();
  const tab = priv ?? active();
  const a = analyzeText(tab.pageText);
  const auditCheck = verifyAudit(state.audit);
  $("tabs").innerHTML = state.tabs.map(t =>
    `<span class="tab ${!priv && t.id === state.activeTabId ? "on" : ""}">
       <button data-act="select" data-id="${t.id}">${t.pinned ? "Pinned tab: " : ""}${esc(t.title)}</button>
       <button data-act="close" data-id="${t.id}" aria-label="Close tab">×</button></span>`).join("") +
    [...privateTabs.values()].map(t =>
    `<span class="tab ${priv && t.id === priv.id ? "on" : ""}">
       <button data-act="select-private" data-id="${t.id}">${t.pinned ? "Pinned private tab: " : "Private tab: "}${esc(t.title)}</button>
       <button data-act="close-private" data-id="${t.id}" aria-label="Close private tab">×</button></span>`).join("");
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
  $("private-pill").textContent = privateMode
    ? "PRIVATE · no-history · session only · search leaves device"
    : priv ? "PRIVATE TAB · no-history · session only · search leaves device"
    : privateTabs.size ? `History ON · recorded locally · ${privateTabs.size} private tab(s) in memory`
    : "History ON · recorded locally";
  $("private-pill").className = "pill " + (privateMode || priv ? "amber" : "emerald");
  $("private-toggle").textContent = privateMode
    ? "Exit private (discard session)" : "Private (no-history)";
  $("reopen-tab").textContent =
    `Reopen closed tab (${closedTabs.length})`;
  $("pin-tab").textContent = tab.pinned ? "Unpin tab" : "Pin tab";
  $("insights").innerHTML =
    `<span>Host: <b>${esc(tab.url === "about:blank" ? "none" : new URL(tab.url).hostname)}</b></span>` +
    `<span>Protocol: <b>${esc(tab.url.startsWith("https:") ? "https" : tab.url === "about:blank" ? "none" : "http")}</b></span>` +
    `<span>Page text: <b>${tab.pageText ? `${a.words} words · ~${a.readingMinutes} min` : "UNVERIFIED (not read cross-origin)"}</b></span>` +
    `<span>Trust: <b>UNVERIFIED</b> (no scoring model connected)</span>`;
  const vpKey=tab.id+"|"+tab.url+"|"+(reloads.get(tab.id)??0);
  if($("viewport").dataset.key!==vpKey){ $("viewport").dataset.key=vpKey;
  const dlTab = downloadRefusalFor(tab.url);
  if (dlTab) {
    // hour-73: legacy tab on a download URL renders the refusal, never
    // an iframe pointed at the file.
    $("viewport").innerHTML = `<div class="empty"><h2>Download refused</h2><p>${esc(dlTab.reason)}</p></div>`;
  } else if (tab.url === "about:blank") {
    $("viewport").innerHTML = `<div class="empty"><h2>No tab loaded</h2><p>Type an address above, or a search. Real pages load in a sandboxed frame; some sites refuse framing and will stay blank — that refusal is the site's, shown honestly.</p></div>`;
  } else {
    // D19: no referrer to framed sites; loading state names origin+path
    // only (never the query). A load event is NOT proof of content:
    // frame-refusing sites can fire load and stay blank, so say so.
    const label = safeOriginPath(tab.url);
    $("viewport").innerHTML =
      `<p class="frame-status" role="status">Loading ${esc(label)} … if it stays blank the site may refuse framing. Downloads from framed pages are blocked (sandboxed without downloads); only this shell\u2019s own exports download.</p>` +
      `<iframe title="web page" sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer" src="${esc(tab.url)}" data-reloads="${reloads.get(tab.id) ?? 0}"></iframe>`;
    const frame = $("viewport").querySelector?.("iframe");
    const note = $("viewport").querySelector?.(".frame-status");
    if (frame && note) {
      const key = vpKey;
      frame.addEventListener("load", () => { if ($("viewport").dataset.key === key)
        note.textContent = `Frame load event received for ${label} — content not verified; a blank frame can still mean the site refused framing. Downloads from framed pages are blocked.`; });
      frame.addEventListener("error", () => { if ($("viewport").dataset.key === key)
        note.textContent = `Frame error for ${label} — the site may refuse framing or be unreachable.`; });
    }
  } }
  $("messages").innerHTML = priv
    ? `<p class="muted">Private tab: chat is refused here so nothing private is recorded. Switch to a normal tab to chat.</p>`
    : state.messages.filter(m=>m.tabId===state.activeTabId).length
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
  const histSorted = records.history.map((r, i) => [r, i])
    .sort((a, b) => b[0].lastVisitedAt - a[0].lastVisitedAt || b[1] - a[1])
    .map(([r]) => r);
  $("history-list").innerHTML = histSorted.length
    ? histSorted.slice(0, 50).map(h => `<div class="card"><b>${esc(h.title || new URL(h.url).hostname)}</b><p class="muted">${esc(h.url)} · ${h.visitCount} visit(s)</p>
        <button data-act="history-open" data-id="${h.id}">Open</button>
        <button data-act="history-remove" data-id="${h.id}">Remove</button></div>`).join("") +
        (histSorted.length > 50 ? `<p class="muted">${histSorted.length - 50} older history record(s) not shown (first 50).</p>` : "")
    : `<p class="muted">No history yet.</p>`;
  $("vault-list").innerHTML = records.vault.length
    ? records.vault.map(r => `<div class="card"><b>${esc(r.title || r.kind)}</b><p>${esc(r.text)}</p>
        <button data-act="vault-remove" data-id="${r.id}">Remove</button></div>`).join("")
    : `<p class="muted">No vault notes yet.</p>`;
  $("downloads-list").innerHTML = downloadPlans.plans.length
    ? downloadPlans.plans.map(p => `<div class="card"><b>${esc(new URL(p.url).pathname.split("/").pop())}</b>
        <p class="muted">${esc(p.url)} · planned — not downloaded (native shell must re-confirm before fetching)</p>
        <button data-act="download-remove" data-id="${p.id}">Remove plan</button></div>`).join("")
    : `<p class="muted">No download plans yet.</p>`;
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
    `Tabs ${state.tabs.length} · History ${records.history.length} · Bookmarks ${records.bookmarks.length} · Vault ${records.vault.length} · Download plans ${downloadPlans.plans.length} · Messages ${state.messages.length} · Approvals ${state.approvals.filter(x => x.status === "pending").length} pending` +
    ` · Audit ${state.audit.length} entries, chain ${auditCheck.ok ? "verified" : "BROKEN"} · Cloud ${state.cloudEnabled ? "ON (opt-in)" : "OFF"} · Private ${privateMode ? "ON (no-history, session only)" : priv ? "tab active (no-history, session only)" : privateTabs.size ? `${privateTabs.size} tab(s) in memory` : "OFF"}` +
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
  if (cmd) { paletteOpen = false;
    if (activePrivate() && !["vault", "log"].includes(cmd.dataset.cmd)) {
      privateRefusal("command"); return; }
    COMMANDS.find(c => c.id === cmd.dataset.cmd)?.run(); render(); return; }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === "select-private") {
    if (privateTabs.has(id)) { activePrivateId = id; loadNote = ""; render(); }
    else { loadNote = "private tab not found (discarded)"; render(); } }
  if (act === "close-private") {
    // hour-89: pinned private tab is close-protected until unpinned.
    if (privateTabs.get(id)?.pinned) {
      loadNote = "close refused: private tab is pinned; unpin it first";
      render(); return; }
    privateTabs.delete(id); addressDrafts.delete(id); reloads.delete(id);
    if (activePrivateId === id) activePrivateId = null;
    loadNote = "private tab closed and discarded; nothing from it was saved";
    render(); }
  if (act === "select") { activePrivateId = null;
    dispatch({ type: "SELECT_TAB", tabId: id }); }
  if (act === "close") { addressDrafts.delete(id);
    const closing = state.tabs.find(t => t.id === id);
    dispatch({ type: "CLOSE_TAB", tabId: id });
    // hour-85: capture only a successful normal-mode close.
    if (closing && !state.lastError && !privateMode) {
      closedTabs.push({ url: closing.url,
        history: [...closing.history],
        historyIndex: closing.historyIndex });
      if (closedTabs.length > CLOSED_TABS_CAP) {
        closedTabs.shift();
        loadNote = `closed-tab stack full (max ${CLOSED_TABS_CAP}); oldest closed tab discarded`;
      }
      render();
    } }
  if (act === "approve") approveWithBroker(id);
  if (act === "deny") dispatch({ type: "DECIDE_APPROVAL", id, decision: "denied" });
  if (act === "run-actor") runActor(id);
  if (act === "bookmark-open") {
    if (activePrivate()) { privateRefusal("bookmark open"); return; }
    const bm = records.bookmarks.find(x => x.id === id);
    if (!bm) { loadNote = "bookmark refused: not found"; render(); }
    else navigate(state.activeTabId, bm.url);
  }
  if (act === "bookmark-remove") {
    if (recordsBlocked()) { privateRefusal("bookmark"); return; }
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
  if (act === "vault-remove") {
    if (recordsBlocked()) { privateRefusal("vault"); return; }
    if (state.audit.length >= SHELL_CAPS.audit) {
      loadNote = "vault refused: audit limit reached; export/archive first"; render();
    } else {
      const r = removeRecord(records, "vault", id);
      if (!r.ok) { loadNote = `vault refused: ${r.error}`; render(); }
      else { records = r.state; persistRecords();
        dispatch({ type: "VAULT_EVENT", event: "remove", vaultId: id,
          count: records.vault.length });
        loadNote = "vault note removed"; render(); }
    }
  }
  if (act === "history-open") {
    if (activePrivate()) { privateRefusal("history open"); return; }
    const h = records.history.find(x => x.id === id);
    if (!h) { loadNote = "history refused: not found"; render(); }
    else navigate(state.activeTabId, h.url);
  }
  if (act === "history-remove") {
    if (recordsBlocked()) { privateRefusal("history"); return; }
    if (state.audit.length >= SHELL_CAPS.audit) {
      loadNote = "history refused: audit limit reached; export/archive first"; render();
    } else {
      const r = removeRecord(records, "history", id);
      if (!r.ok) { loadNote = `history refused: ${r.error}`; render(); }
      else { records = r.state; persistRecords();
        dispatch({ type: "HISTORY_EVENT", event: "remove", historyId: id,
          count: records.history.length });
        loadNote = "history record removed"; render(); }
    }
  }
  if (act === "download-remove") {
    if (recordsBlocked()) { privateRefusal("download plan"); return; }
    if (state.audit.length >= SHELL_CAPS.audit) {
      loadNote = "download plan refused: audit limit reached; export/archive first"; render();
    } else {
      const r = removeDownloadPlan(downloadPlans, id);
      if (!r.ok) { loadNote = `download plan refused: ${r.error}`; render(); }
      else { downloadPlans = r.state; persistDownloadPlans();
        dispatch({ type: "DOWNLOAD_EVENT", event: "remove", downloadId: id,
          count: downloadPlans.plans.length });
        loadNote = "download plan removed (nothing was downloaded)"; render(); }
    }
  }
  if (act === "chip") {
    if (activePrivate()) { privateRefusal("chat"); return; }
    dispatch({ type: "SEND_CHAT", text: b.dataset.text }); }
});
$("new-tab").onclick = () => { activePrivateId = null;
  dispatch({ type: "NEW_TAB" }); };
// hour-85: restore pops only on success; a refused restore (core
// strictness, tab/audit cap) keeps the entry and says why. Restore
// records no history visit (like back/forward).
$("reopen-tab").onclick = () => {
  if (recordsBlocked()) { privateRefusal("reopen closed tab"); return; }
  const tab = closedTabs[closedTabs.length - 1];
  if (!tab) {
    loadNote = "no closed tab to reopen (memory only; reload clears it)";
    render(); return; }
  dispatch({ type: "RESTORE_TAB", tab });
  if (!state.lastError) {
    closedTabs.pop();
    loadNote = "closed tab reopened (page text was not restored)";
    render();
  } };
// hour-87: duplicate the active tab. A private tab duplicates as a
// new memory-only private tab (url+history only, cap 20, nothing
// dispatched/persisted/audited); a normal tab goes through core
// DUPLICATE_TAB (in global Private that state is session-only and
// discarded on exit, like every private-mode change).
$("duplicate-tab").onclick = () => {
  const priv = activePrivate();
  if (priv) {
    if (privateTabs.size >= 20) {
      loadNote = "duplicate refused: max 20 private tabs; close one first";
      render(); return; }
    const id = `priv-${++privateSeq}`;
    privateTabs.set(id, { id, title: priv.title, url: priv.url,
      history: [...priv.history], historyIndex: priv.historyIndex,
      pageText: "", pinned: false });
    activePrivateId = id;
    loadNote = "private tab duplicated in memory only; nothing recorded or saved";
    render(); return; }
  dispatch({ type: "DUPLICATE_TAB", tabId: state.activeTabId });
  if (!state.lastError)
    loadNote = "tab duplicated (page text was not copied)";
  render(); };
// hour-88: move the active tab left/right. A private tab reorders
// within the privateTabs Map only (memory-only: nothing dispatched/
// persisted/audited); a normal tab goes through core MOVE_TAB (in
// global Private that state is session-only, discarded on exit).
// Edge moves change nothing and say so.
const moveTab = direction => {
  const priv = activePrivate();
  if (priv) {
    const entries = [...privateTabs.entries()];
    const idx = entries.findIndex(([id]) => id === priv.id);
    const to = idx + direction;
    if (to >= 0 && to < entries.length
        && Boolean(entries[idx][1].pinned) !== Boolean(entries[to][1].pinned)) {
      loadNote = "move refused: pinned private tabs stay in the pinned group; unpin to move it out (memory only; nothing recorded)";
      render(); return; }
    if (to < 0 || to >= entries.length) {
      loadNote = `move refused: private tab already at the ${direction < 0 ? "left" : "right"} edge (memory only; nothing recorded)`;
      render(); return; }
    [entries[idx], entries[to]] = [entries[to], entries[idx]];
    privateTabs.clear();
    for (const [id, tab] of entries) privateTabs.set(id, tab);
    loadNote = "private tab moved in memory only; nothing recorded or saved";
    render(); return; }
  dispatch({ type: "MOVE_TAB", tabId: state.activeTabId, direction });
  loadNote = state.lastError ? ""
    : privateMode ? "tab moved (private mode: session only, discarded on exit)"
    : "tab moved";
  render(); };
$("move-tab-left").onclick = () => moveTab(-1);
$("move-tab-right").onclick = () => moveTab(1);
// hour-89: pin/unpin the active tab. A private tab pins in memory
// only (pinned group first within privateTabs; nothing dispatched/
// persisted/audited); a normal tab goes through core SET_TAB_PINNED
// (in global Private that state is session-only, discarded on exit).
$("pin-tab").onclick = () => {
  const priv = activePrivate();
  if (priv) {
    priv.pinned = !priv.pinned;
    const entries = [...privateTabs.entries()]
      .filter(([id]) => id !== priv.id);
    const at = entries.filter(([, x]) => x.pinned).length;
    entries.splice(at, 0, [priv.id, priv]);
    privateTabs.clear();
    for (const [id, tab] of entries) privateTabs.set(id, tab);
    loadNote = priv.pinned
      ? "private tab pinned in memory only; nothing recorded or saved"
      : "private tab unpinned in memory only; nothing recorded or saved";
    render(); return; }
  const cur = state.tabs.find(x => x.id === state.activeTabId);
  dispatch({ type: "SET_TAB_PINNED", tabId: state.activeTabId,
    pinned: !(cur?.pinned === true) });
  loadNote = state.lastError ? ""
    : privateMode ? "tab pin changed (private mode: session only, discarded on exit)"
    : cur?.pinned ? "tab unpinned" : "tab pinned (pinned tabs stay first and cannot be closed until unpinned)";
  render(); };
// hour-90: close other tabs. A private tab closes other unpinned
// private tabs only (memory-only; normal tabs untouched, nothing
// dispatched/persisted/audited); a normal tab goes through core
// CLOSE_OTHER_TABS (keeps active + pinned) and successfully closed
// normal tabs enter the reopen stack like a single close (never in
// global Private, where the state is session-only).
$("close-other-tabs").onclick = () => {
  const priv = activePrivate();
  if (priv) {
    const closing = [...privateTabs.values()]
      .filter(t => t.id !== priv.id && !t.pinned);
    if (!closing.length) {
      loadNote = "no other closable private tabs (pinned private tabs are kept; memory only, nothing recorded)";
      render(); return; }
    for (const t of closing) {
      privateTabs.delete(t.id); addressDrafts.delete(t.id);
      reloads.delete(t.id); }
    loadNote = `closed ${closing.length} other private tab(s) in memory only; nothing recorded or saved`;
    render(); return; }
  const before = state.tabs;
  dispatch({ type: "CLOSE_OTHER_TABS", tabId: state.activeTabId });
  if (!state.lastError) {
    const kept = new Set(state.tabs.map(t => t.id));
    const closing = before.filter(t => !kept.has(t.id));
    let discarded = false;
    if (!privateMode) for (const t of closing) {
      addressDrafts.delete(t.id); reloads.delete(t.id);
      closedTabs.push({ url: t.url, history: [...t.history],
        historyIndex: t.historyIndex });
      if (closedTabs.length > CLOSED_TABS_CAP) {
        closedTabs.shift(); discarded = true; } }
    loadNote = `closed ${closing.length} other tab(s); pinned tabs kept`
      + (privateMode ? " (private mode: session only, discarded on exit)"
         : discarded ? `; closed-tab stack full (max ${CLOSED_TABS_CAP}), oldest closed tab discarded`
         : "; reopen closed tab can restore them");
  }
  render(); };
// hour-91: close tabs to the right of the active tab. Private:
// unpinned private tabs after the active private tab only
// (memory-only; normal untouched). Normal: core
// CLOSE_TABS_TO_RIGHT; closed tabs enter the reopen stack (never
// in global Private, where state is session-only).
$("close-tabs-right").onclick = () => {
  const priv = activePrivate();
  if (priv) {
    const entries = [...privateTabs.values()];
    const idx = entries.findIndex(t => t.id === priv.id);
    const closing = entries.slice(idx + 1).filter(t => !t.pinned);
    if (!closing.length) {
      loadNote = "no closable private tabs to the right (pinned private tabs are kept; memory only, nothing recorded)";
      render(); return; }
    for (const t of closing) {
      privateTabs.delete(t.id); addressDrafts.delete(t.id);
      reloads.delete(t.id); }
    loadNote = `closed ${closing.length} private tab(s) to the right in memory only; nothing recorded or saved`;
    render(); return; }
  const before = state.tabs;
  dispatch({ type: "CLOSE_TABS_TO_RIGHT", tabId: state.activeTabId });
  if (!state.lastError) {
    const kept = new Set(state.tabs.map(t => t.id));
    const closing = before.filter(t => !kept.has(t.id));
    let discarded = false;
    if (!privateMode) for (const t of closing) {
      addressDrafts.delete(t.id); reloads.delete(t.id);
      closedTabs.push({ url: t.url, history: [...t.history],
        historyIndex: t.historyIndex });
      if (closedTabs.length > CLOSED_TABS_CAP) {
        closedTabs.shift(); discarded = true; } }
    loadNote = `closed ${closing.length} tab(s) to the right; pinned tabs kept`
      + (privateMode ? " (private mode: session only, discarded on exit)"
         : discarded ? `; closed-tab stack full (max ${CLOSED_TABS_CAP}), oldest closed tab discarded`
         : "; reopen closed tab can restore them");
  }
  render(); };
// hour-93: close tabs to the left of the active tab. Private:
// unpinned private tabs before the active private tab only
// (memory-only; normal untouched). Normal: core
// CLOSE_TABS_TO_LEFT; closed tabs enter the reopen stack (never
// in global Private, where state is session-only).
$("close-tabs-left").onclick = () => {
  const priv = activePrivate();
  if (priv) {
    const entries = [...privateTabs.values()];
    const idx = entries.findIndex(t => t.id === priv.id);
    const closing = entries.slice(0, idx).filter(t => !t.pinned);
    if (!closing.length) {
      loadNote = "no closable private tabs to the left (pinned private tabs are kept; memory only, nothing recorded)";
      render(); return; }
    for (const t of closing) {
      privateTabs.delete(t.id); addressDrafts.delete(t.id);
      reloads.delete(t.id); }
    loadNote = `closed ${closing.length} private tab(s) to the left in memory only; nothing recorded or saved`;
    render(); return; }
  const before = state.tabs;
  dispatch({ type: "CLOSE_TABS_TO_LEFT", tabId: state.activeTabId });
  if (!state.lastError) {
    const kept = new Set(state.tabs.map(t => t.id));
    const closing = before.filter(t => !kept.has(t.id));
    let discarded = false;
    if (!privateMode) for (const t of closing) {
      addressDrafts.delete(t.id); reloads.delete(t.id);
      closedTabs.push({ url: t.url, history: [...t.history],
        historyIndex: t.historyIndex });
      if (closedTabs.length > CLOSED_TABS_CAP) {
        closedTabs.shift(); discarded = true; } }
    loadNote = `closed ${closing.length} tab(s) to the left; pinned tabs kept`
      + (privateMode ? " (private mode: session only, discarded on exit)"
         : discarded ? `; closed-tab stack full (max ${CLOSED_TABS_CAP}), oldest closed tab discarded`
         : "; reopen closed tab can restore them");
  }
  render(); };
$("new-private-tab").onclick = () => {
  if (privateMode) { privateRefusal("private tab"); return; }
  if (privateTabs.size >= 20) {
    loadNote = "private tab refused: max 20 private tabs; close one first";
    render(); return; }
  const id = `priv-${++privateSeq}`;
  privateTabs.set(id, { id, title: "New tab", url: "about:blank",
    history: ["about:blank"], historyIndex: 0, pageText: "",
    pinned: false });
  activePrivateId = id;
  loadNote = "private tab: nothing here is recorded or saved locally; closing or reloading discards it — searches still leave this device";
  render(); };
// hour-83: private navigation mirrors core NAVIGATE policy (same
// normalizeAddress + download refusal) but dispatches nothing: no
// audit, no history visit, no persist. Title is hostname only, and a
// search title never carries the query.
function navigatePrivate(input) {
  const t = activePrivate(); if (!t) return;
  const r = normalizeAddress(input);
  if (!r.ok) { loadNote = `private navigation refused: ${r.error}`; render(); return; }
  if (r.url.length > SHELL_CAPS.urlChars) {
    loadNote = `private navigation refused: address too long (max ${SHELL_CAPS.urlChars} chars)`;
    render(); return; }
  const dl = r.search ? null : downloadRefusalFor(r.url);
  if (dl) { loadNote = dl.reason; render(); return; }
  if (t.historyIndex + 2 > SHELL_CAPS.history) {
    loadNote = `private navigation refused: history limit reached (max ${SHELL_CAPS.history})`;
    render(); return; }
  t.history = t.history.slice(0, t.historyIndex + 1);
  t.history.push(r.url); t.historyIndex++; t.url = r.url;
  t.title = r.search ? "Search" : new URL(r.url).hostname;
  const notices = [];
  if (r.search) notices.push("search sent to DuckDuckGo — query leaves this device (private tab records nothing locally)");
  if (r.warnings?.includes("credentials-in-url"))
    notices.push("credentials in URL stripped — not stored or sent");
  if (r.warnings?.includes("sensitive-params-stripped"))
    notices.push("sensitive URL parameters stripped — not stored (signed links may not work)");
  loadNote = notices.join("; ");
  render();
}
function privateHistoryMove(type) {
  const t = activePrivate(); if (!t) return;
  const next = t.historyIndex + (type === "BACK" ? -1 : 1);
  if (next < 0 || next >= t.history.length) {
    loadNote = type === "BACK" ? "no earlier page" : "no later page";
    render(); return; }
  const dl = downloadRefusalFor(t.history[next]);
  if (dl) { loadNote = dl.reason; render(); return; }
  t.historyIndex = next; t.url = t.history[next];
  t.title = t.url === "about:blank" ? "New tab"
    : t.url.startsWith("https://duckduckgo.com/?q=") ? "Search"
    : new URL(t.url).hostname;
  loadNote = ""; render();
}
const historyMove = type => () => {
  if (activePrivate()) { const id = activePrivateId;
    privateHistoryMove(type);
    if (!loadNote) { addressDrafts.delete(id); render(); } return; }
  const id = state.activeTabId;
  dispatch({ type, tabId: id });
  if (!state.lastError) { addressDrafts.delete(id); render(); } };
$("back").onclick = historyMove("BACK");
$("forward").onclick = historyMove("FORWARD");
$("reload").onclick = () => { const id = activePrivateId ?? state.activeTabId;
  reloads.set(id, (reloads.get(id) ?? 0) + 1); render(); };
$("go").onclick = () => {
  if (activePrivate()) { const id = activePrivateId;
    navigatePrivate($("address").value);
    addressDrafts.delete(id); render(); return; }
  const id = state.activeTabId;
  navigate(id, $("address").value);
  if (!state.lastError) { addressDrafts.delete(id); render(); } };
$("address").addEventListener("input", e => {
  const tab = activePrivate() ?? active();
  if (e.target.value === canonicalAddress(tab)) addressDrafts.delete(tab.id);
  else addressDrafts.set(tab.id, e.target.value); });
$("address").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing) $("go").click();
  if (e.key === "Escape") {
    addressDrafts.delete(activePrivateId ?? state.activeTabId); render(); } });
$("cloud-toggle").onclick = () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled });
// hour-69: enter snapshots the exact pre-private state+records in
// memory; exit restores them and discards the private session whole
// (drafts/tokens/queries cleared too). No dispatch/audit entry: an
// audit entry for entering would itself persist the fact + timing,
// and the private audit chain is discarded on exit regardless.
$("private-toggle").onclick = () => {
  for (const id of privateTabs.keys()) {
    addressDrafts.delete(id); reloads.delete(id); }
  privateTabs.clear(); activePrivateId = null;
  if (!privateMode) {
    privateSnapshot = JSON.parse(JSON.stringify({ state, records }));
    privateMode = true;
    loadNote = "private mode ON: nothing is recorded or saved locally; exiting or reloading discards this private session — searches still leave this device";
    render(); return;
  }
  state = privateSnapshot.state; records = privateSnapshot.records;
  privateSnapshot = null; privateMode = false;
  addressDrafts.clear(); liveTokens.clear(); reloads.clear();
  exportedAudit = null; vaultQuery = null; paletteOpen = false;
  paletteQuery = ""; pageTextTabId = null; forcePageTextSync = true;
  loadNote = "private session discarded; pre-private state restored, nothing from it was saved";
  render();
};
$("palette-btn").onclick = () => { paletteOpen = true; render(); $("palette-input")?.focus(); };
$("palette-input").addEventListener("input", e => { paletteQuery = e.target.value; render(); $("palette-input").focus(); });
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); paletteOpen = !paletteOpen; render(); if (paletteOpen) $("palette-input")?.focus(); }
  if (e.key === "Escape") { paletteOpen = false; render(); }
});
$("send").onclick = () => {
  if (activePrivate()) { privateRefusal("chat"); return; }
  dispatch({ type: "SEND_CHAT", text: $("chat-input").value }); $("chat-input").value = ""; };
$("chat-input").addEventListener("keydown", e => { if (e.key === "Enter") $("send").click(); });
$("save-page-text").onclick = () => {
  if (activePrivate()) { privateRefusal("page text"); return; }
  forcePageTextSync = true;
  dispatch({ type: "SET_PAGE_TEXT", tabId: state.activeTabId, text: $("page-text").value }); };
$("request-approval").onclick = () => {
  if (activePrivate()) { privateRefusal("approval"); return; }
  dispatch({ type: "REQUEST_APPROVAL", action: $("approval-action").value, detail: $("approval-detail").value, plan: $("approval-plan").value }); if (!state.lastError) { $("approval-action").value=""; $("approval-detail").value=""; $("approval-plan").value=""; } };
// hour-31/67: history-records export, same pure pattern as audit
// export (no dispatch/audit entry). Real history store, not tab
// history; cloud ON refuses whole. Download, textarea fallback.
$("export-history").onclick = () => {
  if (recordsBlocked()) { privateRefusal("history export"); return; }
  const r = buildHistoryRecordsExport(
    { ...records, cloudEnabled: state.cloudEnabled }, Date.now());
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
  if (recordsBlocked()) { privateRefusal("bookmark"); return; }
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
// hour-60: save a vault note. Text/title are sanitized by the pure
// records core (injection lines stripped); audit by id only, audit-cap
// refusal before any mutation, dedupe is a no-op with no audit entry.
$("save-vault-note").onclick = () => {
  if (recordsBlocked()) { privateRefusal("vault"); return; }
  if (state.audit.length >= SHELL_CAPS.audit) {
    loadNote = "vault refused: audit limit reached; export/archive first"; render(); return; }
  const r = addVaultRecord(records, { kind: "note",
    title: $("vault-note-title").value, text: $("vault-note-text").value,
    now: Date.now() });
  if (!r.ok) { loadNote = `vault refused: ${r.error}`; render(); return; }
  if (r.deduped) { loadNote = "already in vault"; render(); return; }
  records = r.state; persistRecords();
  dispatch({ type: "VAULT_EVENT", event: "add", vaultId: r.record.id,
    count: records.vault.length });
  $("vault-note-title").value = ""; $("vault-note-text").value = "";
  loadNote = "vault note saved (local only)"; render();
};
// hour-63: clear all history records (tab back/forward history is
// separate and untouched). Empty clear refused, no fabricated audit;
// audit-cap refusal before any mutation.
$("clear-history").onclick = () => {
  if (recordsBlocked()) { privateRefusal("history"); return; }
  if (!records.history.length) {
    loadNote = "history refused: nothing to clear"; render(); return; }
  if (state.audit.length >= SHELL_CAPS.audit) {
    loadNote = "history refused: audit limit reached; export/archive first"; render(); return; }
  const r = clearHistory(records);
  records = r.state; persistRecords();
  dispatch({ type: "HISTORY_EVENT", event: "clear", historyId: "all",
    count: records.history.length });
  loadNote = `history cleared: ${r.removed} record(s) removed (tab back/forward history untouched)`; render();
};
// hour-77: queue a download plan. Audit-cap refusal before mutation;
// private refused; the address input is cleared on success so a pasted
// signed URL does not linger on screen.
$("plan-download").onclick = () => {
  if (recordsBlocked()) { privateRefusal("download plan"); return; }
  if (state.audit.length >= SHELL_CAPS.audit) {
    loadNote = "download plan refused: audit limit reached; export/archive first"; render(); return; }
  const r = addDownloadPlan(downloadPlans, $("download-url").value, Date.now());
  if (!r.ok) { loadNote = `download plan refused: ${r.error}`; render(); return; }
  downloadPlans = r.state; persistDownloadPlans();
  dispatch({ type: "DOWNLOAD_EVENT", event: "add", downloadId: r.plan.id,
    count: downloadPlans.plans.length });
  $("download-url").value = "";
  loadNote = `download planned (.${r.plan.extension} from ${r.plan.host}) — not downloaded; nothing fetched`; render();
};
$("vault-btn").onclick = () => { vaultQuery = $("vault-input").value; render(); };
$("append-log").onclick = () => { dispatch({ type: "APPEND_BUILD_LOG", entry: { changed: $("log-changed").value } }); if (!state.lastError) $("log-changed").value = ""; };
$("dismiss-onboarding").onclick = () => dispatch({ type: "DISMISS_ONBOARDING" }); // D7
$("step-tab").onclick = () => { activePrivateId = null;
  dispatch({ type: "NEW_TAB" }); };
$("step-ask").onclick = () => {
  if (activePrivate()) { privateRefusal("chat"); return; }
  dispatch({ type: "SEND_CHAT", text: "Summarize this tab" }); };
$("step-approve").onclick = () => {
  if (activePrivate()) { privateRefusal("approval"); return; }
  dispatch({ type: "REQUEST_APPROVAL", action: "onboarding action", detail: "Approve or deny me in the queue" }); };

// hour-25: export is pure (no dispatch, no audit entry — exporting
// must not stale its own anchor). Download when available; otherwise
// the export text lands in the textarea to copy/save manually.
$("export-audit").onclick = () => {
  if (recordsBlocked()) { privateRefusal("audit export"); return; }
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
  if (recordsBlocked()) { privateRefusal("audit archive"); return; }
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

// hour-35/67: history verify-only import, paste or file. No dispatch,
// no audit, no restore/merge; old tab-history format is refused.
// Relation is digest equality with a fresh history-records export.
function verifyHistoryText(text, source) {
  const note = $("history-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `history verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `history verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyHistoryRecordsExport(text);
  if (!r.ok) { note.textContent = `history verify refused${from}: ${r.reason}`; return; }
  const cur = state.cloudEnabled ? { ok: false }
    : buildHistoryRecordsExport({ ...records, cloudEnabled: false }, Date.now());
  const relation = cur.ok && cur.digest === r.digest
    ? "matches current history records exactly"
    : "verified standalone; does not match current history records (not imported)";
  note.textContent = `history export verified${from}: ${r.entries} entries, digest ${r.digest.slice(0, 12)}… — ${relation}. Nothing changed.`;
}
$("verify-history").onclick = () => {
  const text = $("history-import").value ?? "";
  if (!text.trim()) { $("history-verify-note").textContent = "history verify refused: paste an export first"; return; }
  verifyHistoryText(text, "");
};
wireVerifyFile("history-file", "history-verify-note", "history", verifyHistoryText);

// hour-43/60: vault verify-only import, paste or file. No dispatch,
// no audit entry, no import; relation is digest equality with a fresh
// pure metadata export of current vault notes (cloud OFF only).
function verifyVaultText(text, source) {
  const note = $("vault-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `vault verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `vault verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyVaultExport(text);
  if (!r.ok) { note.textContent = `vault verify refused${from}: ${r.reason}`; return; }
  const cur = state.cloudEnabled ? { ok: false }
    : buildVaultExport({ ...records, cloudEnabled: false }, Date.now());
  const relation = cur.ok && cur.digest === r.digest
    ? "matches current vault exactly"
    : "verified standalone; does not match current vault (not imported)";
  note.textContent = `vault export verified${from}: ${r.entries} entries, digest ${r.digest.slice(0, 12)}… — ${relation}. Nothing changed.`;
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

// hour-58/59/60/81: records export, same pure pattern as audit/history
// export (no dispatch/audit entry). Audit+history+bookmarks+vault
// metadata+download plans are real state (vault text/titles never in
// the file; plans stay planned, never downloaded).
// cloudEnabled is passed
// truthfully: cloud ON refuses the whole bundle, never partial.
$("export-records").onclick = () => {
  if (recordsBlocked()) { privateRefusal("records export"); return; }
  const r = buildRecordsExport(state,
    { ...records, cloudEnabled: state.cloudEnabled }, Date.now(), downloadPlans);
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
  loadNote = `records export ${downloaded ? "downloaded" : "ready below (download unavailable)"}: audit ${r.entries.audit}, history ${r.entries.history}, bookmarks ${r.entries.bookmarks}, vault ${r.entries.vault}, download plans ${r.entries.downloads} entries, digest ${r.digest.slice(0, 12)}…`;
  render();
};

// hour-53: records verify-only import, paste or file. No dispatch,
// no audit entry, no import: a bundle proves itself standalone (bundle digest + every section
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
  note.textContent = `records export verified${from}: audit ${r.entries.audit}, history ${r.entries.history}, bookmarks ${r.entries.bookmarks}, vault ${r.entries.vault}, download plans ${r.entries.downloads} entries, digest ${r.digest.slice(0, 12)}… — verified standalone (not imported). Nothing changed.`;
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

// hour-79: download plan export + verify-only import, paste or file.
// Export is pure (no dispatch/audit entry), refused in private mode
// like every export (hour-69). Verify never imports or changes
// anything; relation is digest equality with a fresh pure export of
// current plans. Exported plans stay "planned", never downloaded.
$("export-downloads").onclick = () => {
  if (recordsBlocked()) { privateRefusal("download plans export"); return; }
  const r = buildDownloadPlansExport(downloadPlans, Date.now());
  if (!r.ok) { loadNote = `download plans export refused: ${r.reason}`; render(); return; }
  let downloaded = false;
  try {
    const a = document.createElement?.("a");
    if (a && globalThis.URL?.createObjectURL && globalThis.Blob) {
      a.href = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
      a.download = `flow-browser-download-plans-${r.entries}-entries.json`;
      a.click(); downloaded = true;
    }
  } catch { downloaded = false; }
  if (!downloaded) $("downloads-export").value = r.text;
  loadNote = downloaded
    ? `download plans export downloaded: ${r.entries} entries, digest ${r.digest.slice(0, 12)}… (plans only — nothing was downloaded by planning)`
    : `download plans export ready below (download unavailable): ${r.entries} entries, digest ${r.digest.slice(0, 12)}…`;
  render();
};
function verifyDownloadsText(text, source) {
  const note = $("downloads-verify-note");
  const from = source ? ` (${source})` : "";
  if (typeof text !== "string" || !text.trim()) { note.textContent = `download plans verify refused${from}: empty export`; return; }
  if (text.length > 8_000_000) { note.textContent = `download plans verify refused${from}: export too large (max 8,000,000 chars)`; return; }
  const r = verifyDownloadPlansExport(text);
  if (!r.ok) { note.textContent = `download plans verify refused${from}: ${r.reason}`; return; }
  const cur = buildDownloadPlansExport(downloadPlans, Date.now());
  const relation = cur.ok && cur.digest === r.digest
    ? "matches current download plans exactly"
    : "verified standalone; does not match current download plans (not imported)";
  note.textContent = `download plans export verified${from}: ${r.entries} entries, ${r.redactedUrls} redacted URL(s), digest ${r.digest.slice(0, 12)}… — ${relation}. Nothing changed; plans are still only planned, not downloaded.`;
}
$("verify-downloads").onclick = () => {
  const text = $("downloads-import").value ?? "";
  if (!text.trim()) { $("downloads-verify-note").textContent = "download plans verify refused: paste an export first"; return; }
  verifyDownloadsText(text, "");
};
wireVerifyFile("downloads-file", "downloads-verify-note", "download plans", verifyDownloadsText);
