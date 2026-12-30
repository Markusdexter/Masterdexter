import {
  createShellState, shellReduce, serializeState, deserializeState,
  analyzeText, localReply
} from "./core.mjs";

const $ = id => document.getElementById(id);

let state = createShellState(Date.now());

try {
  const saved = localStorage.getItem("flow-state");
  if (saved) {
    const res = deserializeState(saved);
    if (res.ok) state = res.state;
  }
} catch {}

function persist() {
  try { localStorage.setItem("flow-state", serializeState(state)); } catch {}
}

function dispatch(action) {
  action.now = Date.now();
  state = shellReduce(state, action);
  persist();
  render();
}

function render() {
  // Tabs
  const tabsRow = $("tabs-row");
  tabsRow.innerHTML = "";
  for (const tab of state.tabs) {
    const el = document.createElement("div");
    el.className = "tab" + (tab.id === state.activeTabId ? " active" : "");
    const title = document.createElement("span");
    title.textContent = tab.title || (tab.url ? new URL(tab.url).hostname : "Tab") || "Tab";
    el.appendChild(title);
    if (state.tabs.length > 1) {
      const close = document.createElement("button");
      close.className = "close-btn";
      close.textContent = "×";
      close.onclick = e => { e.stopPropagation(); dispatch({ type: "CLOSE_TAB", tabId: tab.id }); };
      el.appendChild(close);
    }
    el.onclick = () => dispatch({ type: "SELECT_TAB", tabId: tab.id });
    tabsRow.appendChild(el);
  }

  const active = state.tabs.find(t => t.id === state.activeTabId);
  $("address-bar").value = active?.url || "";

  // Insights
  const analysis = analyzeText(active?.pageText || "");
  $("insight-words").textContent = `Words: ${analysis.words}`;
  $("insight-time").textContent = `Read: ${analysis.readMinutes} min`;
  $("insight-trust").innerHTML = "Trust: <b>UNVERIFIED</b>";
  $("insight-terms").textContent = "Top terms: " + (analysis.topTerms.slice(0, 3).map(t => t.term).join(", ") || "—");

  // Viewport
  const frame = $("page-frame");
  const noTab = $("no-tab");
  if (active && active.url && active.url !== "about:blank") {
    frame.src = active.url;
    frame.classList.remove("hidden");
    noTab.classList.add("hidden");
  } else {
    frame.classList.add("hidden");
    noTab.classList.remove("hidden");
    noTab.textContent = "No tab loaded";
  }

  // Chat
  const msgs = $("chat-messages");
  msgs.innerHTML = "";
  for (const m of state.messages) {
    const el = document.createElement("div");
    el.className = "message " + m.role;
    el.textContent = m.text;
    msgs.appendChild(el);
  }
  msgs.scrollTop = msgs.scrollHeight;

  // Approvals
  const apList = $("approvals-list");
  if (state.approvals.length === 0) {
    apList.textContent = "Approval queue empty";
  } else {
    apList.innerHTML = "";
    for (const a of state.approvals) {
      const el = document.createElement("div");
      el.className = "item " + a.status;
      el.textContent = `${a.action} — ${a.status}`;
      if (a.status === "pending") {
        const appBtn = document.createElement("button");
        appBtn.textContent = "Approve";
        appBtn.onclick = () => dispatch({ type: "DECIDE_APPROVAL", id: a.id, decision: "approved" });
        const denBtn = document.createElement("button");
        denBtn.textContent = "Deny";
        denBtn.onclick = () => dispatch({ type: "DECIDE_APPROVAL", id: a.id, decision: "denied" });
        el.appendChild(appBtn);
        el.appendChild(denBtn);
      }
      apList.appendChild(el);
    }
  }

  // Audit
  const aud = $("audit-list");
  aud.innerHTML = state.audit.slice(-10).reverse().map(e => `<div class="item">${e.kind}: ${e.detail}</div>`).join("") || "No audit yet";

  // Vault (over buildLog)
  const vq = $("vault-input").value.toLowerCase();
  const vault = $("vault-results");
  const records = state.buildLog.filter(b => JSON.stringify(b).toLowerCase().includes(vq));
  if (records.length === 0) {
    vault.textContent = "No records yet";
  } else {
    vault.innerHTML = records.slice(0, 5).map(r => `<div class="item">${r.scope || r.build_id || "record"}</div>`).join("");
  }

  // Build log
  const bl = $("build-log");
  bl.innerHTML = state.buildLog.slice().reverse().map(b => `<div class="item">${b.scope || ""} ${b.status || ""}</div>`).join("") || "No builds yet";

  // Clever search
  const cs = $("clever-search");
  cs.innerHTML = state.searches.slice(0, 5).map(s => `<div class="item">${s.query}</div>`).join("") || "No searches yet";

  // Status
  $("status-tabs").textContent = `Tabs: ${state.tabs.length}`;
  $("status-messages").textContent = `Messages: ${state.messages.length}`;
  $("status-approvals").textContent = `Approvals: ${state.approvals.length}`;
  $("cloud-toggle").textContent = state.cloudEnabled ? "Cloud ON" : "Cloud OFF";
  $("status-lease").textContent = "Lease: —";
}

function init() {
  $("new-tab-btn").onclick = () => dispatch({ type: "NEW_TAB" });
  $("address-bar").onkeydown = e => {
    if (e.key === "Enter") {
      dispatch({ type: "NAVIGATE", tabId: state.activeTabId, input: e.target.value });
    }
  };
  $("send-btn").onclick = () => {
    const text = $("chat-input").value.trim();
    if (text) {
      dispatch({ type: "SEND_CHAT", text });
      $("chat-input").value = "";
    }
  };
  $("chat-input").onkeydown = e => { if (e.key === "Enter") $("send-btn").click(); };
  document.querySelectorAll(".chip").forEach(c => {
    c.onclick = () => {
      $("chat-input").value = c.dataset.chip;
      $("send-btn").click();
    };
  });
  $("cloud-toggle").onclick = () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled });
  $("vault-input").oninput = () => render();
  $("onboard-tab").onclick = () => dispatch({ type: "SELECT_TAB", tabId: state.tabs[0].id });
  $("onboard-ask").onclick = () => dispatch({ type: "SEND_CHAT", text: "Summarize the current tab measured." });
  $("onboard-approve").onclick = () => dispatch({ type: "REQUEST_APPROVAL", action: "sample", detail: "onboarding" });
  $("dismiss-onboard").onclick = () => $("onboarding").classList.add("hidden");

  // Page text paste
  $("measure-btn").onclick = () => {
    const text = $("page-paste").value;
    dispatch({ type: "SET_PAGE_TEXT", tabId: state.activeTabId, text });
    $("page-paste").value = "";
  };

  // Palette
  const palette = $("palette");
  const pInput = $("palette-input");
  const pList = $("palette-list");
  const commands = [
    { name: "Summarize active tab", run: () => dispatch({ type: "SEND_CHAT", text: "Summarize" }) },
    { name: "Fact-check this page", run: () => dispatch({ type: "SEND_CHAT", text: "Fact-check" }) },
    { name: "Compare tabs", run: () => dispatch({ type: "SEND_CHAT", text: "Compare" }) },
    { name: "Open Vault", run: () => $("vault-input").focus() },
    { name: "Start Agent Task", run: () => dispatch({ type: "REQUEST_APPROVAL", action: "agent-task", detail: "palette" }) },
    { name: "Show Build Log", run: () => $("build-log").scrollIntoView() },
    { name: "Toggle cloud", run: () => dispatch({ type: "SET_CLOUD", enabled: !state.cloudEnabled }) }
  ];
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      e.preventDefault();
      palette.classList.add("open");
      pInput.value = "";
      pInput.focus();
      renderPalette("");
    }
    if (e.key === "Escape") palette.classList.remove("open");
  });
  pInput.oninput = () => renderPalette(pInput.value);
  function renderPalette(q) {
    const filtered = commands.filter(c => c.name.toLowerCase().includes(q.toLowerCase()));
    pList.innerHTML = "";
    for (const c of filtered) {
      const el = document.createElement("div");
      el.className = "palette-item";
      el.textContent = c.name;
      el.onclick = () => { c.run(); palette.classList.remove("open"); };
      pList.appendChild(el);
    }
  }

  render();
}

init();
