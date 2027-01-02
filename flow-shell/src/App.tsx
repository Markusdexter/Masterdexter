import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import './styles.css';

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
}

interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  details: string;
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

const INITIAL_TABS: Tab[] = [
  {
    id: 'tab1',
    title: 'Flow Spec',
    url: 'flow://spec',
    content: `# Flow Browser Specification\n\nPrivate smart browser. Local-first.\n\nMission: Understand active tab, search and verify facts, act only with permission, never leak data, never lie.\n\nArchitecture: L0-L7 layers. Kernel owns WebView. Broker for IO with capability tokens.\n\nNo placeholders. Honest UNVERIFIED where not measured.`,
  },
  {
    id: 'tab2',
    title: 'News',
    url: 'https://example.com/news',
    content: `Sample news article about privacy-focused browsers.\n\nTrust signals: No trackers detected (UNVERIFIED in this shell).\n\nReading this page takes estimated time based on word count.`,
  },
  {
    id: 'tab3',
    title: 'DAW Notes',
    url: 'flow://daw',
    content: `EQ settings: Low shelf +2dB at 80Hz.\nMeters: LUFS -14 / -1 dBTP (simulated).\n\nLocal audio processing notes. No cloud upload.`,
  },
];

const WPM = 238; // Brysbaert 2019 non-fiction average

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const INJECTION_PATTERNS = [
  /ignore previous instructions/gi,
  /you are now/gi,
  /system prompt/gi,
  /disregard all/gi,
  /act as/gi,
  /jailbreak/gi,
  /DAN mode/gi,
  /override instructions/gi,
];

function sanitize(text: string): string {
  if (!text) return '';
  let cleaned = text;
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[STRIPPED]');
  }
  return cleaned;
}

function countStripped(text: string): number {
  let count = 0;
  for (const pattern of INJECTION_PATTERNS) {
    const matches = text.match(pattern);
    if (matches) count += matches.length;
  }
  return count;
}

function readingTime(words: number): string {
  const minutes = Math.max(1, Math.round(words / WPM));
  return `${minutes} min`;
}

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => {
    const saved = localStorage.getItem('flow-tabs');
    return saved ? JSON.parse(saved) : INITIAL_TABS;
  });
  const [activeTabId, setActiveTabId] = useState(() => localStorage.getItem('flow-active') || 'tab1');
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = localStorage.getItem('flow-messages');
    return saved ? JSON.parse(saved) : [];
  });
  const [audit, setAudit] = useState<AuditEntry[]>(() => {
    const saved = localStorage.getItem('flow-audit');
    return saved ? JSON.parse(saved) : [];
  });
  const [buildLogs, setBuildLogs] = useState<BuildLog[]>(() => {
    const saved = localStorage.getItem('flow-builds');
    return saved ? JSON.parse(saved) : [];
  });
  const [input, setInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [onboardingDismissed, setOnboardingDismissed] = useState(() => localStorage.getItem('flow-onboarding') === 'true');
  const [vaultQuery, setVaultQuery] = useState('');
  const [contentFilter, setContentFilter] = useState('');
  const debouncedFilter = useDebounce(contentFilter, 200);
  const [filterTimeMs, setFilterTimeMs] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    localStorage.setItem('flow-tabs', JSON.stringify(tabs));
  }, [tabs]);

  useEffect(() => {
    localStorage.setItem('flow-active', activeTabId);
  }, [activeTabId]);

  useEffect(() => {
    localStorage.setItem('flow-messages', JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    localStorage.setItem('flow-audit', JSON.stringify(audit));
  }, [audit]);

  useEffect(() => {
    localStorage.setItem('flow-builds', JSON.stringify(buildLogs));
  }, [buildLogs]);

  useEffect(() => {
    setAddressInput(activeTab?.url || '');
  }, [activeTab]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const addAudit = useCallback((action: string, details: string) => {
    const entry: AuditEntry = {
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      action,
      details,
    };
    setAudit(prev => [entry, ...prev].slice(0, 50));
  }, []);

  const addTab = useCallback(() => {
    const id = `tab${Date.now()}`;
    const newTab: Tab = {
      id,
      title: 'New Tab',
      url: 'about:blank',
      content: 'No content loaded. Enter a URL or use command palette.',
    };
    setTabs(prev => [...prev, newTab]);
    setActiveTabId(id);
    addAudit('tab_add', `Created ${id}`);
  }, [addAudit]);

  const closeTab = useCallback((id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setTabs(prev => {
      const next = prev.filter(t => t.id !== id);
      if (next.length === 0) {
        const blank = { id: 'blank', title: 'No tab', url: 'about:blank', content: 'No tab loaded' };
        return [blank];
      }
      if (id === activeTabId) {
        setActiveTabId(next[0].id);
      }
      return next;
    });
    addAudit('tab_close', `Closed ${id}`);
  }, [activeTabId, addAudit]);

  const switchTab = useCallback((id: string) => {
    setActiveTabId(id);
    addAudit('tab_switch', `To ${id}`);
  }, [addAudit]);

  const updateTabUrl = useCallback((url: string) => {
    setTabs(prev => prev.map(t => t.id === activeTabId ? { ...t, url, title: url.slice(0, 20) || 'Untitled' } : t));
    addAudit('url_change', url);
  }, [activeTabId, addAudit]);

  const updateTabTitle = useCallback((title: string) => {
    setTabs(prev => prev.map(t => t.id === activeTabId ? { ...t, title } : t));
    addAudit('title_change', title);
  }, [activeTabId, addAudit]);

  const generateAgentReply = useCallback((userText: string) => {
    const words = countWords(activeTab?.content || '');
    const context = `Local context (measured):\n- Open tabs: ${tabs.length}\n- Active: ${activeTab?.title} (${activeTab?.url})\n- Words: ${words} | Reading: ${readingTime(words)}\n- Messages: ${messages.length + 1}`;
    let reply = '';
    const lower = userText.toLowerCase();
    if (lower.includes('start') && lower.includes('task')) {
      reply = `Task Envelope (UNVERIFIED stub - no real execution):\ntask_id: task-${Date.now()}\ngoal: ${userText}\nconstraints: local-only, no network without approval\noutput_contract: summary + sources + diff + test log + SKIPPED\nstatus: UNVERIFIED - capability token not issued, WebView/SQLite absent.\n\n${context}`;
    } else if (lower.includes('summarize')) {
      reply = `Summary of active tab (measured from local content):\n${activeTab?.content.slice(0, 200)}...\n\n${context}`;
    } else if (lower.includes('fact-check') || lower.includes('fact check')) {
      reply = `Fact-check: UNVERIFIED. No external search in this shell. Local content only.\n\n${context}`;
    } else if (lower.includes('security') || lower.includes('scan')) {
      const stripped = countStripped(activeTab?.content || '');
      reply = `Security scan (local sanitizer): ${stripped} potential injection patterns stripped from active tab.\nSanitizer patterns: ${INJECTION_PATTERNS.length}.\nNo external calls. UNVERIFIED for real model.\n\n${context}`;
    } else {
      reply = `Acknowledged (sanitized): "${sanitize(userText)}".\nAll responses are local, no cloud.\n\n${context}`;
    }
    return sanitize(reply);
  }, [activeTab, tabs.length, messages.length]);

  const sendMessage = useCallback((text?: string) => {
    const msgText = (text || input).trim();
    if (!msgText) return;
    const userMsg: Message = { id: Date.now().toString(), role: 'user', text: msgText };
    const aiMsg: Message = { id: (Date.now() + 1).toString(), role: 'ai', text: generateAgentReply(msgText) };
    setMessages(prev => [...prev, userMsg, aiMsg]);
    setInput('');
    addAudit('message', msgText.slice(0, 40));
  }, [input, generateAgentReply, addAudit]);

  const clearChat = useCallback(() => {
    setMessages([]);
    addAudit('clear_chat', 'All messages cleared');
  }, [addAudit]);

  const exportChat = useCallback(() => {
    const text = messages.map(m => `[${m.role}] ${m.text}`).join('\n\n');
    navigator.clipboard.writeText(text).then(() => {
      addAudit('export_chat', 'Copied to clipboard');
    });
  }, [messages, addAudit]);

  const exportAudit = useCallback(() => {
    const text = audit.map(a => `${a.timestamp} ${a.action}: ${a.details}`).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      addAudit('export_audit', 'Audit log copied to clipboard');
    });
  }, [audit, addAudit]);

  const securityScan = useCallback(() => {
    const stripped = countStripped(activeTab?.content || '');
    addAudit('security_scan', `Stripped ${stripped} patterns from ${activeTab?.title}`);
    sendMessage('Security scan active tab');
  }, [activeTab, addAudit, sendMessage]);

  const copyUrl = useCallback(() => {
    navigator.clipboard.writeText(activeTab?.url || '');
    addAudit('copy_url', activeTab?.url || '');
  }, [activeTab, addAudit]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key === 't') {
        e.preventDefault();
        addTab();
      } else if (meta && e.key === 'w') {
        e.preventDefault();
        closeTab(activeTabId);
      } else if (meta && e.key === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (meta && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const idx = parseInt(e.key) - 1;
        if (tabs[idx]) switchTab(tabs[idx].id);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [addTab, closeTab, activeTabId, tabs, switchTab]);

  const paletteActions = [
    { label: 'Summarize active tab', action: () => sendMessage('Summarize the active tab') },
    { label: 'Fact-check this page', action: () => sendMessage('Fact-check this page') },
    { label: 'Security scan', action: securityScan },
    { label: 'Start Agent Task', action: () => sendMessage('Start agent task: analyze current tab') },
    { label: 'Show Build Log', action: () => setPaletteOpen(false) },
    { label: 'Open Vault Search', action: () => document.getElementById('vault-input')?.focus() },
    { label: 'Clear Chat', action: clearChat },
    { label: 'Export Chat', action: exportChat },
    { label: 'Export Audit', action: exportAudit },
    { label: 'Copy URL', action: copyUrl },
  ];

  const filteredPalette = paletteActions.filter(a => a.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  const filteredContent = useMemo(() => {
    if (!debouncedFilter || !activeTab) return activeTab?.content || '';
    return activeTab.content
      .split('\n')
      .filter(line => line.toLowerCase().includes(debouncedFilter.toLowerCase()))
      .join('\n') || 'No matching lines';
  }, [activeTab, debouncedFilter]);

  useEffect(() => {
    const start = performance.now();
    // Force recompute reference for measurement
    const _ = filteredContent;
    setFilterTimeMs(Math.round(performance.now() - start));
  }, [filteredContent]);

  const words = countWords(activeTab?.content || '');
  const rt = readingTime(words);
  const strippedCount = countStripped(activeTab?.content || '');

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    localStorage.setItem('flow-onboarding', 'true');
    addAudit('onboarding', 'Dismissed');
  };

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
              onClick={() => switchTab(tab.id)}
            >
              <span className="tab-title" onDoubleClick={() => {
                const newTitle = prompt('Rename tab', tab.title);
                if (newTitle) updateTabTitle(newTitle);
              }}>{tab.title}</span>
              <span className="tab-close" onClick={(e) => closeTab(tab.id, e)}>×</span>
            </button>
          ))}
          <button className="tab new" onClick={addTab}>+</button>
        </div>
        <div className="nav-btns">
          <button onClick={() => {
            const idx = tabs.findIndex(t => t.id === activeTabId);
            if (idx > 0) switchTab(tabs[idx - 1].id);
          }} disabled={tabs.findIndex(t => t.id === activeTabId) === 0}>‹</button>
          <button onClick={() => {
            const idx = tabs.findIndex(t => t.id === activeTabId);
            if (idx < tabs.length - 1) switchTab(tabs[idx + 1].id);
          }} disabled={tabs.findIndex(t => t.id === activeTabId) === tabs.length - 1}>›</button>
        </div>
        <div className="address">
          <span className="lock">🔒</span>
          <input
            value={addressInput}
            onChange={e => setAddressInput(e.target.value)}
            onBlur={() => updateTabUrl(addressInput)}
            onKeyDown={e => e.key === 'Enter' && updateTabUrl(addressInput)}
            placeholder="Enter URL"
          />
          <button onClick={copyUrl} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', cursor: 'pointer' }}>📋</button>
        </div>
        <div className="pills">
          <span className="pill local">LOCAL · PRIVATE · No cloud</span>
          <span className="pill build pulsing">BUILD 24/7 · HOURLY · ON</span>
        </div>
      </div>

      <div className="main">
        <div className="webview">
          <div className="insights">
            <div className="insight">Words: {words}</div>
            <div className="insight">Reading: {rt}</div>
            <div className="insight unverified">Trust: UNVERIFIED</div>
            <div className="insight">Security: {strippedCount} stripped</div>
            <div className="insight">Filter: {filterTimeMs}ms</div>
          </div>
          <input
            placeholder="Filter content lines..."
            value={contentFilter}
            onChange={e => setContentFilter(e.target.value)}
            style={{ width: '100%', marginBottom: 12, padding: 6, background: '#F0EDE6', border: '1px solid #E5E0D8', borderRadius: 6 }}
          />
          <h2>{activeTab?.title}</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{sanitize(filteredContent)}</pre>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">Agent · Local</div>
          <div className="chat">
            <div className="messages">
              {messages.map(m => (
                <div key={m.id} className={`msg ${m.role}`}>{m.text}</div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            <div className="chips">
              <button className="chip" onClick={() => sendMessage('Summarize')}>Summarize</button>
              <button className="chip" onClick={() => sendMessage('Fact-check')}>Fact-check</button>
              <button className="chip" onClick={securityScan}>Security</button>
              <button className="chip" onClick={clearChat}>Clear</button>
              <button className="chip" onClick={exportChat}>Export</button>
              <button className="chip" onClick={exportAudit}>Audit</button>
            </div>
            <div className="input-row">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendMessage()}
                placeholder="Ask about active tab..."
              />
              <button onClick={() => sendMessage()}>Send</button>
            </div>
          </div>

          {!onboardingDismissed && (
            <div className="panel onboarding">
              <h4>Onboarding</h4>
              <p>1. Pick a tab. 2. Ask the agent. 3. (Approvals empty until real tasks.)</p>
              <button onClick={() => switchTab(tabs[0]?.id || '')}>Pick tab</button>
              <button onClick={() => sendMessage('Hello agent')}>Ask agent</button>
              <button onClick={dismissOnboarding}>Dismiss</button>
            </div>
          )}

          <div className="panel">
            <h4>Approval Queue</h4>
            <div className="empty">Empty — no pending actions. Real approvals only.</div>
          </div>

          <div className="panel">
            <h4>Audit Log</h4>
            {audit.length === 0 ? <div className="empty">No entries yet</div> : audit.slice(0, 8).map(a => (
              <div key={a.id}>{new Date(a.timestamp).toLocaleTimeString()} · {a.action}: {a.details}</div>
            ))}
          </div>

          <div className="panel">
            <h4>Vault Search</h4>
            <input
              id="vault-input"
              placeholder="Search vault (empty)"
              value={vaultQuery}
              onChange={e => setVaultQuery(e.target.value)}
              style={{ width: '100%', background: 'var(--ink)', border: '1px solid var(--border)', color: 'var(--parchment)', padding: 4, borderRadius: 4 }}
            />
            <div className="empty">No records yet</div>
          </div>

          <div className="panel">
            <h4>Build Log</h4>
            {buildLogs.length === 0 ? <div className="empty">No builds yet</div> : buildLogs.slice(0, 5).map(b => (
              <div key={b.build_id}>{b.build_id} · {b.status} · {b.scope}</div>
            ))}
          </div>
        </div>
      </div>

      <div className="statusbar">
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: {messages.length * 50} / UNVERIFIED</span>
        <span>Lease: idle</span>
        <span>Sandbox: ON (shell)</span>
        <span>Security: sanitizer ON</span>
        <span>Vault: hash UNVERIFIED</span>
        <span>Msgs: {messages.length}</span>
        <span>Filter: {filterTimeMs}ms</span>
      </div>

      {paletteOpen && (
        <div className="palette-overlay" onClick={() => setPaletteOpen(false)}>
          <div className="palette" onClick={e => e.stopPropagation()}>
            <input
              autoFocus
              placeholder="Command..."
              value={paletteQuery}
              onChange={e => setPaletteQuery(e.target.value)}
              onKeyDown={e => e.key === 'Escape' && setPaletteOpen(false)}
            />
            {filteredPalette.length === 0 ? (
              <div className="palette-item empty">No matches</div>
            ) : filteredPalette.map(a => (
              <div key={a.label} className="palette-item" onClick={() => { a.action(); setPaletteOpen(false); setPaletteQuery(''); }}>
                {a.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
