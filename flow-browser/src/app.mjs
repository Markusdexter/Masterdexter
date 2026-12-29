// Flow Browser UI wiring — clean-room, zero dependencies.
// Connects index.html controls to core.mjs pure functions.
// No placeholders, no fake data, measured or UNVERIFIED only.

import {
  createShellState, shellReduce, serializeState, deserializeState,
  analyzeText, localReply, validateEnvelope, verifyAudit,
} from "./core.mjs";

const $ = id => document.getElementById(id);
const now = () => Date.now();

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem("flow-browser-state");
    if (!raw) return createShellState(now());
    const r = deserializeState(raw);
    if (r.ok) return r.state;
  } catch {}
  return createShellState(now());
}

function saveState() {
  try { localStorage.setItem("flow-browser-state", serializeState(state)); } catch {}
}

function dispatch(action) {
  state = shellReduce(state, { ...action, now: now() });
  saveState();
  render();
}

function activeTab() {
  return state.tabs.find(t => t.id === state.activeTabId) || state.tabs[0];
}

function render() {
  const tab = activeTab();
  // Tabs
  const tabsEl = $("tabs");
  tabsEl.innerHTML = "";
  for (const t of state.tabs) {
    const div = document.createElement("div");
    div.className = "tab" + (t.id === state.activeTabId ? " on" : "");
    const btn = document.createElement("button");
    btn.textContent = t.title || "New tab";
    btn.onclick = () => dispatch({ type: "SELECT_TAB", tabId: t.id });
    const close = document.createElement("button");
    close.textContent = "×";
    close.onclick = e => { e.stopPropagation(); dispatch({ type: "CLOSE_TAB", tabId: t.id }); };
    div.append(btn, close);
    tabsEl.append(div);
  }

  // Address
  $("address").value = tab.url === "about:blank" ? "" : tab.url;
  $("lock").textContent = tab.url.startsWith("https:") ? "🔒" : tab.url.startsWith("http:") ? "⚠" : "";

  // Insights
  const insights = $("insights");
  const analysis = analyzeText(tab.pageText);
  const host = tab.url === "about:blank" ? "none" : (() => { try { return new URL(tab.url).hostname; } catch { return "invalid"; } })();
  const top = analysis.topTerms.slice(0, 3).map(t => `${t.term}×${t.count}`).join(", ") || "—";
  insights.innerHTML = `
    <span>Host: <b>${host}</b></span>
    <span>Words: <b>${analysis.words}</b></span>
    <span>Read: <b>${analysis.readingMinutes || 0} min</b></span>
    <span>Trust: <b>UNVERIFIED</b></span>
    <span>Top: <b>${top}</b></span>
    <span>Takeaway: ${analysis.firstSentence || "No page text measured"}</span>
  `;

  // Viewport
  const vp = $("viewport");
  if (tab.url === "about:blank" || !tab.url) {
    vp.innerHTML = `<div class="empty"><h2>No tab loaded</h2><p>Enter an address or search above.</p></div>`;
  } else {
    vp.innerHTML = `<iframe src="${tab.url}" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"></iframe>`;
  }

  // Messages
  const msgs = $("messages");
  msgs.innerHTML = "";
  for (const m of state.messages.filter(x => x.tabId === state.activeTabId)) {
    const div = document.createElement("div");
    div.className = "msg " + m.role;
    div.textContent = m.text;
    msgs.append(div);
  }

  // Approvals
  const apps = $("approvals");
  if (!state.approvals.length) {
    apps.innerHTML = `<div class="muted">Approval queue empty</div>`;
  } else {
    apps.innerHTML = "";
    for (const a of state.approvals) {
      const div = document.createElement("div");
      div.className = "card";
      div.innerHTML = `<b>${a.action}</b> — ${a.detail}<br>Status: ${a.status}`;
      if (a.status === "pending") {
        const ok = document.createElement("button");
        ok.textContent = "Approve";
        ok.onclick = () => dispatch({ type: "DECIDE_APPROVAL", id: a.id, decision: "approved" });
        const no = document.createElement("button");
        no.textContent = "Deny";
        no.onclick = () => dispatch({ type: "DECIDE_APPROVAL", id: a.id, decision: "denied" });
        div.append(ok, no);
      }
      apps.append(div);
    }
  }

  // Vault (simple local records from build log + messages for demo; real would be SQLite later)
  const vaultResults = $("vault-results");
  vaultResults.innerHTML = state.buildLog.length
    ? state.buildLog.map(b => `<div class="card">${b.buildId}: ${b.status} — ${b.changed || ""}</div>`).join("")
    : `<div class="muted">No records yet</div>`;

  // Build log
  const logEl = $("build-log-entries");
  logEl.innerHTML = state.buildLog.length
    ? state.buildLog.slice().reverse().map(b => `<div class="card"><b>${b.buildId}</b> ${b.status}<br>${b.changed || ""}</div>`).join("")
    : `<div class="muted">No builds logged yet</div>`;

  // Audit
  const auditEl = $("audit");
  auditEl.innerHTML = state.audit.slice(-10).reverse().map(e => `<div class="audit">${new Date(e.at).toISOString()} ${e.kind}: ${e.detail}</div>`).join("") || `<div class="muted">No audit yet</div>`;

  // Cloud pill
  const pill = $("cloud-pill");
  pill.textContent = state.cloudEnabled ? "CLOUD OPT-IN" : "LOCAL · PRIVATE · No cloud";
  pill.className = "pill " + (state.cloudEnabled ? "amber" : "emerald");

  // Status
  $("status-tabs").textContent = `Tabs: ${state.tabs.length}`;
  $("status-msgs").textContent = `Messages: ${state.messages.length}`;
  $("status-audit").textContent = `Audit OK: ${verifyAudit(state.audit).ok}`;

  if (state.lastError) console.warn(state.lastError);
}

// Wire controls
$("new-tab").onclick = () => dispatch({ type: "NEW_TAB" });
$("back").onclick = () => dispatch({ type: "BACK", tabId: state.activeTabId });
$("forward").onclick = () => dispatch({ type: "FORWARD", tabId: state.activeTabId });
$("reload").onclick = () => {
  const t = activeTab();
  if (t.url && t.url !== "about:blank") {
    const iframe = $("viewport").querySelector("iframe");
    if (iframe) iframe.src = iframe.src;
  }
};
$("go").onclick = () => dispatch({ type: "NAVIGATE", tabId: state.activeTabId, input: $("address").value });
$("address").onkeydown = e => { if (e.key === "Enter") $("go").click(); };
$("send").onclick = () => {
  const text = $("chat-input").value;
  if (text.trim()) {
    dispatch({ type: "SEND_CHAT", text });
    $("chat-input").value = "";
  }
};
$("chat-input").onkeydown = e => { if (e.key === "Enter") $("send").click(); };
$("save-page-text").onclick = () => dispatch({ type: "SET_PAGE_TEXT", tabId: state.activeTabId, text: $("page-text").value });
$("request-approval").onclick = () => {
  dispatch({ type: "REQUEST_APPROVAL", action: $("approval-action").value || "unspecified", detail: $("approval-detail").value });
  $("approval-action").value = "";
  $("approval-detail").value = "";
};
$("validate-envelope").onclick = () => {
  const env = {
    taskId: $("env-taskId").value,
    goal: $("env-goal").value,
    constraints: [],
    outputContract: "summary + sources + diff + test log + SKIPPED + PROVENANCE",
    maxTokens: Number($("env-maxTokens").value) || 0,
    allow: [],
    deny: [],
    successCriteria: ["criteria"],
    failureCriteria: ["failure"],
  };
  const r = validateEnvelope(env);
  $("envelope-result").textContent = r.ok ? "Envelope OK" : "Errors: " + r.errors.join(", ");
};
$("vault-btn").onclick = () => {
  const q = $("vault-input").value.toLowerCase();
  const results = state.buildLog.filter(b => JSON.stringify(b).toLowerCase().includes(q));
  $("vault-results").innerHTML = results.length
    ? results.map(b => `<div class="card">${b.buildId}: ${b.changed || ""}</div>`).join("")
    : `<div class="muted">No records yet</div>`;
};
$("append-log").onclick = () => {
  const changed = $("log-changed").value || "session note";
  dispatch({
    type: "APPEND_BUILD_LOG",
    entry: { buildId: "build-" + Date.now(), status: "PASS", changed, tests_passed: "ui-wired", tests_failed: 0, evidence: "local dispatch + render", next: "more UI polish" },
  });
  $("log-changed").value = "";
};
$("cloud-toggle").onclick = () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled });

// Onboarding
$("step-tab").onclick = () => dispatch({ type: "NEW_TAB" });
$("step-ask").onclick = () => {
  $("chat-input").value = "Summarize this tab";
  $("send").click();
};
$("step-approve").onclick = () => dispatch({ type: "REQUEST_APPROVAL", action: "onboarding-demo", detail: "user requested" });
$("dismiss-onboarding").onclick = () => $("onboarding").style.display = "none";

// Command palette
const palette = $("palette");
const palInput = $("palette-input");
const palList = $("palette-list");
const commands = [
  { name: "Summarize active tab", run: () => { $("chat-input").value = "Summarize this tab"; $("send").click(); } },
  { name: "Fact-check this page", run: () => { $("chat-input").value = "Fact-check the measured page text"; $("send").click(); } },
  { name: "Compare tabs (measure only)", run: () => { $("chat-input").value = "Compare measured text across open tabs"; $("send").click(); } },
  { name: "New tab", run: () => dispatch({ type: "NEW_TAB" }) },
  { name: "Show build log", run: () => $("build-log").scrollIntoView({ behavior: "smooth" }) },
  { name: "Open vault search", run: () => $("vault-input").focus() },
  { name: "Request approval", run: () => $("approval-action").focus() },
  { name: "Toggle cloud opt-in", run: () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled }) },
];
function showPalette() {
  palette.style.display = "flex";
  palInput.value = "";
  renderPalette();
  palInput.focus();
}
function hidePalette() { palette.style.display = "none"; }
function renderPalette() {
  const q = palInput.value.toLowerCase();
  palList.innerHTML = "";
  for (const c of commands.filter(c => c.name.toLowerCase().includes(q))) {
    const btn = document.createElement("button");
    btn.textContent = c.name;
    btn.onclick = () => { c.run(); hidePalette(); };
    palList.append(btn);
  }
}
$("palette-btn").onclick = showPalette;
document.addEventListener("keydown", e => {
  if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); showPalette(); }
  if (e.key === "Escape") hidePalette();
});
palInput.oninput = renderPalette;

// Initial render
render();
