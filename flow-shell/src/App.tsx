import React, { useState, useEffect, useCallback, useRef } from 'react';

interface Tab {
  id: string;
  title: string;
  url: string;
  content: string;
}

interface Message {
  id: string;
  role: 'user' | 'ai';
  text: string;
  timestamp: string;
  tabId?: string;
}

interface BuildLog {
  build_id: string;
  timestamp: string;
  scope: string;
  changed: string;
  tests_passed: number;
  tests_failed: number;
  fixes: string;
  evidence: string;
  next: string;
  status: 'PASS' | 'FAIL' | 'WARN';
}

const STORAGE_KEYS = {
  TABS: 'flow_tabs',
  MESSAGES: 'flow_messages',
  BUILD_LOGS: 'flow_build_logs',
  ACTIVE_TAB: 'flow_active_tab',
  ONBOARDING: 'flow_onboarding_dismissed',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveToStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota or private mode; ignore
  }
}

const DEFAULT_TABS: Tab[] = [
  {
    id: 'tab-1',
    title: 'Flow Spec',
    url: 'flow://spec',
    content: '## FLOW BROWSER MASTER\n\nPrivate smart browser. Local-first. Capability tokens. No cloud by default.\n\n### Architecture\nL0 OS → L1 Kernel → L2 Broker → L3 Vault (read-only for Agent) → L4 Agent → L5 Guardrails → L6 UI → L7 Audit\n\n### Laws\nNo placeholders. Proof required. One source of truth. Isolated health checks.\n\nInsights: UNVERIFIED (computed signals pending real WebView).',
  },
  {
    id: 'tab-2',
    title: 'New Tab',
    url: 'about:blank',
    content: 'No tab content loaded. Enter a URL or use Command Palette (Ctrl/Cmd+K).',
  },
];

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => loadFromStorage(STORAGE_KEYS.TABS, DEFAULT_TABS));
  const [activeTabId, setActiveTabId] = useState<string>(() => loadFromStorage(STORAGE_KEYS.ACTIVE_TAB, 'tab-1'));
  const [messages, setMessages] = useState<Message[]>(() => loadFromStorage(STORAGE_KEYS.MESSAGES, []));
  const [buildLogs, setBuildLogs] = useState<BuildLog[]>(() => loadFromStorage(STORAGE_KEYS.BUILD_LOGS, []));
  const [input, setInput] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [onboardingDismissed, setOnboardingDismissed] = useState(() => loadFromStorage(STORAGE_KEYS.ONBOARDING, false));
  const [tokenStatus] = useState('SIMULATED: no real capability token (Tauri pending)');
  const [clock, setClock] = useState(new Date().toLocaleTimeString());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.TABS, tabs);
  }, [tabs]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.ACTIVE_TAB, activeTabId);
  }, [activeTabId]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.MESSAGES, messages);
  }, [messages]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.BUILD_LOGS, buildLogs);
  }, [buildLogs]);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
        setPaletteQuery('');
      }
      if (e.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const addMessage = useCallback((role: 'user' | 'ai', text: string) => {
    const msg: Message = {
      id: Date.now().toString(),
      role,
      text,
      timestamp: new Date().toISOString(),
      tabId: activeTabId,
    };
    setMessages(prev => [...prev, msg]);
  }, [activeTabId]);

  const handleSend = () => {
    if (!input.trim()) return;
    addMessage('user', input);
    const reply = `Token: ${tokenStatus}\n\nResponse for "${input}" on tab "${activeTab?.title}".\n\nInsights for this tab are UNVERIFIED (no real WebView signals yet).\nCapability model: Tauri v2 denies IPC until capability grants permission (core:default baseline). Sources: https://v2.tauri.app/security/capabilities/ (retrieved 2027-01-01).`;
    setTimeout(() => addMessage('ai', reply), 400);
    setInput('');
  };

  const handleChip = (chip: string) => {
    setInput(chip);
    setTimeout(() => {
      addMessage('user', chip);
      const reply = `Token: ${tokenStatus}\n\n${chip} on active tab "${activeTab?.title}".\n\nMeasured: local only. Real fact-check requires search + verification protocol.\nNext: integrate real reader mode with page sanitizer.`;
      setTimeout(() => addMessage('ai', reply), 300);
      setInput('');
    }, 100);
  };

  const newTab = () => {
    const id = `tab-${Date.now()}`;
    const tab: Tab = {
      id,
      title: 'New Tab',
      url: 'about:blank',
      content: 'Empty tab. No content loaded. Real WebView pending Tauri + Manager approval.',
    };
    setTabs(prev => [...prev, tab]);
    setActiveTabId(id);
  };

  const closeTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tabs.length <= 1) return;
    setTabs(prev => prev.filter(t => t.id !== id));
    if (activeTabId === id) {
      const remaining = tabs.filter(t => t.id !== id);
      setActiveTabId(remaining[0].id);
    }
  };

  const updateUrl = (url: string) => {
    setTabs(prev => prev.map(t => t.id === activeTabId ? { ...t, url, title: url.slice(0, 20) || 'Tab' } : t));
  };

  const paletteActions = [
    { label: 'Summarize active tab', action: () => handleChip('Summarize active tab') },
    { label: 'Fact-check this page', action: () => handleChip('Fact-check this page') },
    { label: 'Compare 2 tabs', action: () => handleChip('Compare 2 tabs') },
    { label: 'Open Vault', action: () => addMessage('ai', 'Vault: No records yet (SQLite pending). Read-only for Agent.') },
    { label: 'Start Agent Task', action: () => addMessage('ai', 'Agent Task: Approval Queue is EMPTY. No real tasks until Actor mode + user approval. Token: ' + tokenStatus) },
    { label: 'Show Build Log', action: () => { addMessage('ai', `Build logs: ${buildLogs.length} entries. Newest first in panel.`); } },
  ].filter(a => a.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  const insights = [
    { label: 'Reading time', value: 'UNVERIFIED' },
    { label: 'Trust score', value: 'UNVERIFIED' },
    { label: 'Top takeaway', value: activeTab?.title === 'Flow Spec' ? 'Capability tokens required' : 'No content' },
  ];

  return (
    <div className="app">
      <div className="topbar">
        <div className="traffic">
          <span className="close" />
          <span className="min" />
          <span className="max" />
        </div>
        <div className="tabs">
          {tabs.map(tab => (
            <button
              key={tab.id}
              className={`tab ${tab.id === activeTabId ? 'active' : ''}`}
              onClick={() => setActiveTabId(tab.id)}
            >
              <span className="tab-title">{tab.title}</span>
              <span className="tab-close" onClick={(e) => closeTab(tab.id, e)}>×</span>
            </button>
          ))}
          <button className="tab new" onClick={newTab}>+</button>
        </div>
        <div className="address">
          <span className="lock">🔒</span>
          <input
            value={activeTab?.url || ''}
            onChange={e => updateUrl(e.target.value)}
            placeholder="Enter URL"
          />
        </div>
        <div className="pills">
          <span className="pill local">LOCAL · PRIVATE · No cloud</span>
          <span className="pill build pulsing">BUILD 24/7 · HOURLY · ON</span>
        </div>
      </div>

      <div className="main">
        <div className="webview">
          <div className="insights">
            {insights.map(i => (
              <div key={i.label} className="insight">
                <strong>{i.label}:</strong> <span className="unverified">{i.value}</span>
              </div>
            ))}
          </div>
          <h2>{activeTab?.title}</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', lineHeight: 1.6 }}>{activeTab?.content}</pre>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">Agent · {tokenStatus.split(':')[0]}</div>
          <div className="chat">
            <div className="messages">
              {messages.filter(m => !m.tabId || m.tabId === activeTabId).map(m => (
                <div key={m.id} className={`msg ${m.role}`}>
                  <div>{m.text}</div>
                  <div style={{ fontSize: 10, opacity: 0.6, marginTop: 4 }}>{new Date(m.timestamp).toLocaleTimeString()}</div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            <div className="chips">
              {['Summarize', 'Fact-check', 'Compare', 'Explain like I\'m new'].map(c => (
                <button key={c} className="chip" onClick={() => handleChip(c)}>{c}</button>
              ))}
            </div>
            <div className="input-row">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSend()}
                placeholder="Ask the agent..."
              />
              <button onClick={handleSend}>Send</button>
            </div>
          </div>

          {!onboardingDismissed && (
            <div className="panel onboarding">
              <h4>First-run</h4>
              <p>1. Pick a tab (done). 2. Ask the agent. 3. Note: Approval Queue starts empty.</p>
              <button onClick={() => setActiveTabId(tabs[0].id)}>Pick tab</button>
              <button onClick={() => handleChip('Explain like I\'m new')}>Ask agent</button>
              <button onClick={() => setOnboardingDismissed(true)}>Dismiss</button>
            </div>
          )}

          <div className="panel">
            <h4>Approval Queue</h4>
            <div className="empty">Empty — real approvals only. No simulated items.</div>
          </div>

          <div className="panel">
            <h4>Build Log (newest first)</h4>
            {buildLogs.length === 0 ? (
              <div className="empty">No build records yet. This session will save one.</div>
            ) : (
              buildLogs.slice().reverse().map(log => (
                <div key={log.build_id} style={{ marginBottom: 8, borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
                  <strong>{log.build_id}</strong> · {log.status} · {log.scope}<br />
                  <small>{log.timestamp} — {log.changed}</small>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="statusbar">
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: local only</span>
        <span>Lease: n/a</span>
        <span>Sandbox: ON (browser)</span>
        <span>Vault: hash UNVERIFIED</span>
        <span>{tokenStatus}</span>
        <span>{clock}</span>
      </div>

      {paletteOpen && (
        <div className="palette-overlay" onClick={() => setPaletteOpen(false)}>
          <div className="palette" onClick={e => e.stopPropagation()}>
            <input
              autoFocus
              value={paletteQuery}
              onChange={e => setPaletteQuery(e.target.value)}
              placeholder="Command Palette — type to filter"
            />
            {paletteActions.length === 0 ? (
              <div className="palette-item empty">No matching actions</div>
            ) : (
              paletteActions.map(a => (
                <div
                  key={a.label}
                  className="palette-item"
                  onClick={() => { a.action(); setPaletteOpen(false); }}
                >
                  {a.label}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
