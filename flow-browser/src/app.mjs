import { createShellState, shellReduce, serializeState, deserializeState, analyzeText, verifyAudit, validateEnvelope } from "./core.mjs";

const KEY = "flow-browser-state-v1";
let state, loadNote = "";
try {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    const r = deserializeState(saved);
    if (r.ok) state = r.state; else { state = createShellState(Date.now()); loadNote = r.error; }
  } else state = createShellState(Date.now());
} catch { state = createShellState(Date.now()); loadNote = "local storage unavailable, session only"; }

let paletteOpen = false, paletteQuery = "", vaultQuery = "", vaultResults = null, buildLogFile = "", onboarding = true, ollamaStatus = "UNVERIFIED";
async function checkOllama() {
  try {
    const r = await fetch("http://127.0.0.1:11434/api/tags", { method: "GET", signal: AbortSignal.timeout(1500) });
    ollamaStatus = r.ok ? "LOCAL OLLAMA DETECTED" : "OLLAMA UNREACHABLE";
  } catch {
    ollamaStatus = "OLLAMA NOT DETECTED (localhost:11434)";
  }
  render();
}
checkOllama();
const reloads = new Map();
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&","<":"<",">":">",'"':""","'":"&#39;" }[c]));
const active = () => state.tabs.find(t => t.id === state.activeTabId);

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
    dispatch({ type: "REQUEST_APPROVAL", action: "agent task", detail: `Actor task on ${active().url}` }) },
  { id: "log", label: "Show Build Log", run: () => { render(); $("build-log")?.scrollIntoView({ behavior: "smooth" }); } },
];

function vaultSearch(q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const records = [
    ...state.messages.map(m => ({ kind: "message", text: m.text })),
    ...state.audit.map(a => ({ kind: "audit", text: `${a.kind}: ${a.detail}` })),
    ...state.buildLog.map(b => ({ kind: "build", text: `${b.buildId} ${b.status} ${b.changed}` })),
    ...state.approvals.map(a => ({ kind: "approval", text: `${a.action} ${a.detail} ${a.status}` })),
  ];
  return records.filter(r => r.text.toLowerCase().includes(needle));
}

function render() {
  const tab = active();
  const a = analyzeText(tab.pageText);
  const auditCheck = verifyAudit(state.audit);
  $("tabs").innerHTML = state.tabs.map(t =>
    `<span class="tab ${t.id === state.activeTabId ? "on" : ""}">
       <button data-act="select" data-id="${t.id}">${esc(t.title)}</button>
       <button data-act="close" data-id="${t.id}" aria-label="Close tab">×</button></span>`).join("");
  $("address").value = tab.url === "about:blank" ? "" : tab.url;
  $("cloud-pill").textContent = state.cloudEnabled ? "CLOUD OPT-IN ON" : "LOCAL · PRIVATE · No cloud";
  $("cloud-pill").className = "pill " + (state.cloudEnabled ? "amber" : "emerald");
  const isHttps = tab.url.startsWith("https:");
  const lockEl = $("lock");
  if (lockEl) {
    lockEl.textContent = isHttps ? "🔒" : (tab.url === "about:blank" ? "○" : "⚠");
    lockEl.title = isHttps ? "HTTPS — measured secure channel" : (tab.url === "about:blank" ? "No page" : "HTTP — not encrypted");
  }
  $("insights").innerHTML =
    `<span>Host: <b>${esc(tab.url === "about:blank" ? "none" : new URL(tab.url).hostname)}</b></span>` +
    `<span>Protocol: <b>${esc(isHttps ? "https" : tab.url === "about:blank" ? "none" : "http")}</b></span>` +
    `<span>History depth: <b>${tab.history.length}</b></span>` +
    `<span>Page text: <b>${tab.pageText ? `${a.words} words · ~${a.readingMinutes} min` : "UNVERIFIED (not read cross-origin)"}</b></span>` +
    `<span>Trust: <b>UNVERIFIED</b> (no scoring model connected)</span>`;
  $("viewport").innerHTML = tab.url === "about:blank"
    ? `<div class="empty"><h2>No tab loaded</h2><p>Type an address above, or a search. Real pages load in a sandboxed frame; some sites refuse framing and will stay blank — that refusal is the site's, shown honestly.</p></div>`
    : `<iframe title="web page" sandbox="allow-scripts allow-forms allow-popups" src="${esc(tab.url)}" data-reloads="${reloads.get(tab.id) ?? 0}"></iframe>`;
  $("messages").innerHTML = state.messages.length
    ? state.messages.map(m => `<div class="msg ${m.role}"><b>${m.role === "user" ? "You" : "Local"}</b><p>${esc(m.text)}</p></div>`).join("")
    : `<p class="muted">No messages yet. No AI model connected; local measured analysis only.</p>`;
  $("approvals").innerHTML = state.approvals.length
    ? state.approvals.map(ap => `<div class="card"><b>${esc(ap.action)}</b> — ${esc(ap.status)}<p>${esc(ap.detail)}</p>
        ${ap.status === "pending" ? `<button data-act="approve" data-id="${ap.id}">Approve</button>
        <button data-act="deny" data-id="${ap.id}">Deny</button>` : ""}</div>`).join("")
    : `<p class="muted">Approval queue empty. Real requests only.</p>`;
  $("vault-results").innerHTML = vaultResults === null ? `<p class="muted">Search real local records: messages, audit, approvals, build log.</p>`
    : vaultResults.length ? vaultResults.map(r => `<div class="card"><b>${esc(r.kind)}</b><p>${esc(r.text)}</p></div>`).join("")
    : `<p class="muted">No records yet for “${esc(vaultQuery)}”.</p>`;
  $("build-log-entries").innerHTML =
    (state.buildLog.length ? state.buildLog.map(b =>
      `<div class="card"><b>${esc(b.buildId)}</b> ${esc(b.status)}<p>${esc(b.changed)}</p></div>`).join("")
      : `<p class="muted">No session build entries yet.</p>`) +
    (buildLogFile ? `<pre class="logfile">${esc(buildLogFile)}</pre>` : `<p class="muted">BUILD-LOG.md not loaded (serve over http to read it).</p>`);
  $("audit").innerHTML = state.audit.length
    ? state.audit.slice(-12).reverse().map(e => `<div class="audit">#${e.seq} ${esc(e.kind)} — ${esc(e.detail)}</div>`).join("")
    : `<p class="muted">No audit entries yet.</p>`;
  $("status").textContent = `Model: ${ollamaStatus} · ` +
    `Tabs ${state.tabs.length} · Messages ${state.messages.length} · Approvals ${state.approvals.filter(x => x.status === "pending").length} pending` +
    ` · Audit ${state.audit.length} entries, chain ${auditCheck.ok ? "verified" : "BROKEN"} · Cloud ${state.cloudEnabled ? "ON (opt-in)" : "OFF"}` +
    (loadNote ? ` · ${loadNote}` : "") + (state.lastError ? ` · Error: ${state.lastError}` : "");
  $("onboarding").style.display = onboarding ? "" : "none";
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
  if (act === "close") dispatch({ type: "CLOSE_TAB", tabId: id });
  if (act === "approve") dispatch({ type: "DECIDE_APPROVAL", id, decision: "approved" });
  if (act === "deny") dispatch({ type: "DECIDE_APPROVAL", id, decision: "denied" });
  if (act === "chip") dispatch({ type: "SEND_CHAT", text: b.dataset.text });
});
$("new-tab").onclick = () => dispatch({ type: "NEW_TAB" });
$("back").onclick = () => dispatch({ type: "BACK", tabId: state.activeTabId });
$("forward").onclick = () => dispatch({ type: "FORWARD", tabId: state.activeTabId });
$("reload").onclick = () => { reloads.set(state.activeTabId, (reloads.get(state.activeTabId) ?? 0) + 1); render(); };
$("go").onclick = () => dispatch({ type: "NAVIGATE", tabId: state.activeTabId, input: $("address").value });
$("address").addEventListener("keydown", e => { if (e.key === "Enter") $("go").click(); });
$("cloud-toggle").onclick = () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled });
$("palette-btn").onclick = () => { paletteOpen = true; render(); $("palette-input")?.focus(); };
$("palette-input").addEventListener("input", e => { paletteQuery = e.target.value; render(); $("palette-input").focus(); });
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); paletteOpen = !paletteOpen; render(); if (paletteOpen) $("palette-input")?.focus(); }
  if (e.key === "Escape") { paletteOpen = false; render(); }
});
$("send").onclick = () => { dispatch({ type: "SEND_CHAT", text: $("chat-input").value }); $("chat-input").value = ""; };
$("chat-input").addEventListener("keydown", e => { if (e.key === "Enter") $("send").click(); });
$("save-page-text").onclick = () => dispatch({ type: "SET_PAGE_TEXT", tabId: state.activeTabId, text: $("page-text").value });
$("request-approval").onclick = () => dispatch({ type: "REQUEST_APPROVAL",
  action: $("approval-action").value || "agent action", detail: $("approval-detail").value });
$("vault-btn").onclick = () => { vaultQuery = $("vault-input").value; vaultResults = vaultSearch(vaultQuery); render(); };
$("append-log").onclick = () => dispatch({ type: "APPEND_BUILD_LOG",
  entry: { buildId: `session-${state.buildLog.length + 1}`, status: "WARN", changed: $("log-changed").value || "session entry" } });
$("dismiss-onboarding").onclick = () => { onboarding = false; render(); };
$("step-tab").onclick = () => dispatch({ type: "NEW_TAB" });
$("step-ask").onclick = () => dispatch({ type: "SEND_CHAT", text: "Summarize this tab" });
$("step-approve").onclick = () => dispatch({ type: "REQUEST_APPROVAL", action: "onboarding action", detail: "Approve or deny me in the queue" });

$("validate-envelope").onclick = () => {
  const env = {
    taskId: $("env-taskId").value.trim(),
    goal: $("env-goal").value.trim(),
    constraints: [],
    outputContract: "summary + sources + diff + test log + SKIPPED + PROVENANCE",
    maxTokens: Number($("env-maxTokens").value) || 0,
    allow: [],
    deny: ["/system/", "/vault/", "/keys/", "/modules/", "/.git/"],
    successCriteria: ["validated"],
    failureCriteria: ["invalid"]
  };
  const r = validateEnvelope(env);
  const el = $("envelope-result");
  el.innerHTML = r.ok
    ? `<p style="color:var(--emerald)">Envelope valid. Ready for Agent task.</p>`
    : `<p style="color:var(--amber)">Invalid: ${esc(r.errors.join("; "))}</p>`;
};

fetch("BUILD-LOG.md").then(r => r.ok ? r.text() : Promise.reject(new Error(String(r.status))))
  .then(t => { buildLogFile = t; render(); }).catch(() => render());
render();
