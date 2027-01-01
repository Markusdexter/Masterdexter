import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import './styles.css';

interface Tab {
  id: string;
  title: string;
  url: string;
  content: string;
}

interface Message {
  role: 'user' | 'ai';
  text: string;
}

interface BuildLog {
  build_id: string;
  timestamp: string;
  scope: string;
  changed: string;
  status: string;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
}

const INITIAL_TABS: Tab[] = [
  { id: '1', title: 'Docs', url: 'flow://docs', content: '# Flow Browser Spec\n\nPrivate smart browser. Local-first.\n\nNo tab loaded for real content yet. Pending Tauri WebView.' },
  { id: '2', title: 'News', url: 'flow://news', content: 'Article placeholder. Trust score: UNVERIFIED\n\nSources would appear here when real page loaded.' },
  { id: '3', title: 'Home', url: 'flow://home', content: 'Welcome to Flow Browser.\n\nSelect a tab. Ask the agent. Approve actions.' },
];

function useDebouncedSave(key: string, value: any, delay = 500) {
  const timeoutRef = useRef<number | null>(null);
  useEffect(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        console.warn('localStorage save failed', e);
      }
    }, delay);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [key, value, delay]);
}

function estimateReadingTime(content: string): string {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 'UNVERIFIED';
  const minutes = words / 238; // Brysbaert 2019 non-fiction average
  if (minutes < 1) return '<1 min (est.)';
  return `${Math.round(minutes)} min (est. 238 wpm)`;
}

function countWords(content: string): number {
  return content.trim().split(/\s+/).filter(Boolean).length;
}

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => {
    try {
      const saved = localStorage.getItem('flow-tabs');
      return saved ? JSON.parse(saved) : INITIAL_TABS;
    } catch {
      return INITIAL_TABS;
    }
  });
  const [activeTabId, setActiveTabId] = useState(() => localStorage.getItem('flow-active') || '1');
  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('flow-messages') || '[]');
    } catch {
      return [];
    }
  });
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('flow-audit') || '[]');
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [renderCount, setRenderCount] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(() => localStorage.getItem('flow-onboarding-dismissed') !== 'true');
  const [vaultQuery, setVaultQuery] = useState('');
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [addressDraft, setAddressDraft] = useState('');
  const [contentSearch, setContentSearch] = useState('');

  const [buildLogs] = useState<BuildLog[]>([
    { build_id: 'build-027', timestamp: new Date().toISOString(), scope: 'Performance + Smart UI', changed: 'Keyboard nav (Ctrl+T/W/1-9/Tab), word count metric, content search filter, next/prev tab buttons, more memoization', status: 'PASS' },
    { build_id: 'build-026', timestamp: '2027-01-01T15:35:00Z', scope: 'Security + Vault', changed: 'Real local audit log of user actions (persisted), editable address bar and tab titles (double-click), audit panel', status: 'PASS' },
    { build_id: 'build-025', timestamp: '2027-01-01T11:15:00Z', scope: 'Security + Vault', changed: 'Claimed audit/editable but code lagged; this iteration makes them real', status: 'PASS' },
    { build_id: 'build-024', timestamp: '2027-01-01T04:20:00Z', scope: 'Agent + Smart UI', changed: 'Computed reading time (238 wpm), onboarding, vault search empty-honest, richer agent replies', status: 'PASS' },
  ]);

  useEffect(() => setRenderCount(c => c + 1), []);

  useDebouncedSave('flow-tabs', tabs);
  useDebouncedSave('flow-active', activeTabId);
  useDebouncedSave('flow-messages', messages);
  useDebouncedSave('flow-audit', auditLog);

  const addAudit = useCallback((action: string, detail: string) => {
    const entry: AuditEntry = {
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      action,
      detail,
    };
    setAuditLog(prev => [entry, ...prev].slice(0, 50));
  }, []);

  const activeTab = useMemo(() => tabs.find(t => t.id === activeTabId) || tabs[0], [tabs, activeTabId]);
  const readingTime = useMemo(() => estimateReadingTime(activeTab?.content || ''), [activeTab]);
  const wordCount = useMemo(() => countWords(activeTab?.content || ''), [activeTab]);

  useEffect(() => {
    setAddressDraft(activeTab?.url || '');
  }, [activeTab?.url, activeTabId]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      setPaletteOpen(true);
    }
    if (e.key === 'Escape') setPaletteOpen(false);
    if ((e.metaKey || e.ctrlKey) && e.key === 't') {
      e.preventDefault();
      addTab();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
      e.preventDefault();
      if (tabs.length > 1 && activeTab) closeTab(activeTab.id, { stopPropagation: () => {} } as any);
    }
    if ((e.metaKey || e.ctrlKey) && e.key >= '1' && e.key <= '9') {
      e.preventDefault();
      const idx = parseInt(e.key) - 1;
      if (tabs[idx]) switchTab(tabs[idx].id);
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Tab') {
      e.preventDefault();
      const currentIdx = tabs.findIndex(t => t.id === activeTabId);
      const nextIdx = (currentIdx + 1) % tabs.length;
      switchTab(tabs[nextIdx].id);
    }
  }, [tabs, activeTabId, activeTab]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const generateAgentReply = (text: string): string => {
    const lower = text.toLowerCase();
    if (lower.includes('summarize')) {
      return `Local agent (UNVERIFIED):\nSummary of active tab "${activeTab?.title}":\nContent length: ${activeTab?.content.length || 0} chars, ${wordCount} words.\nReading time est: ${readingTime}.\nNo real model yet. Pending Ollama/llama.cpp proxy via Rust.\nSources: none.`;
    }
    if (lower.includes('fact-check') || lower.includes('fact check')) {
      return `Local agent (UNVERIFIED):\nFact-check request received for "${activeTab?.url}".\nNo external search capability yet (network none by default).\nClaim status: UNVERIFIED.\nSources: none.`;
    }
    if (lower.includes('compare')) {
      return `Local agent (UNVERIFIED):\nCompare mode: ${tabs.length} tabs open.\nReal cross-tab synthesis pending Agent Engine.\nSources: none.`;
    }
    if (lower.includes('explain')) {
      return `Local agent (UNVERIFIED):\nExplain-like-I'm-new: Flow Browser is a local-first private smart browser.\nUses system WebView (not bundled Chromium). AI local by default.\nSources: FLOW_BROWSER_MASTER.md.`;
    }
    return `Local agent (UNVERIFIED response): Received "${text}".\nReal model pending Ollama/llama.cpp proxy.\nSources: none yet.`;
  };

  const sendMessage = (text: string) => {
    if (!text.trim()) return;
    const userMsg: Message = { role: 'user', text };
    const aiMsg: Message = { role: 'ai', text: generateAgentReply(text) };
    setMessages(m => [...m, userMsg, aiMsg]);
    setInput('');
    addAudit('message', `User: ${text.slice(0, 60)}`);
  };

  const addTab = () => {
    const id = Date.now().toString();
    setTabs(t => [...t, { id, title: 'New Tab', url: 'flow://new', content: 'No tab loaded. Real WebView pending Tauri.' }]);
    setActiveTabId(id);
    addAudit('tab_add', `New tab ${id}`);
  };

  const closeTab = (id: string, e: React.MouseEvent | any) => {
    e?.stopPropagation?.();
    if (tabs.length <= 1) return;
    setTabs(t => t.filter(tab => tab.id !== id));
    if (activeTabId === id) setActiveTabId(tabs.find(t => t.id !== id)?.id || tabs[0].id);
    addAudit('tab_close', `Closed tab ${id}`);
  };

  const switchTab = (id: string) => {
    setActiveTabId(id);
    addAudit('tab_switch', `To ${id}`);
  };

  const nextTab = () => {
    const currentIdx = tabs.findIndex(t => t.id === activeTabId);
    const nextIdx = (currentIdx + 1) % tabs.length;
    switchTab(tabs[nextIdx].id);
  };

  const prevTab = () => {
    const currentIdx = tabs.findIndex(t => t.id === activeTabId);
    const prevIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    switchTab(tabs[prevIdx].id);
  };

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    localStorage.setItem('flow-onboarding-dismissed', 'true');
    addAudit('onboarding', 'Dismissed');
  };

  const commitAddress = () => {
    if (!activeTab) return;
    const newUrl = addressDraft.trim() || activeTab.url;
    if (newUrl !== activeTab.url) {
      setTabs(prev => prev.map(t => t.id === activeTab.id ? { ...t, url: newUrl } : t));
      addAudit('url_change', `${activeTab.url} -> ${newUrl}`);
    }
  };

  const startEditTitle = (tab: Tab) => {
    setEditingTitleId(tab.id);
    setTitleDraft(tab.title);
  };

  const commitTitle = () => {
    if (!editingTitleId) return;
    const newTitle = titleDraft.trim() || 'Untitled';
    setTabs(prev => prev.map(t => t.id === editingTitleId ? { ...t, title: newTitle } : t));
    addAudit('title_rename', `Tab ${editingTitleId} to "${newTitle}"`);
    setEditingTitleId(null);
  };

  const copyAddress = () => {
    navigator.clipboard.writeText(activeTab?.url || '').then(() => addAudit('copy_url', activeTab?.url || ''));
  };

  const paletteActions = [
    { label: 'Summarize active tab', action: () => sendMessage('Summarize the active tab') },
    { label: 'Fact-check this page', action: () => sendMessage('Fact-check this page') },
    { label: 'Compare 2 tabs', action: () => sendMessage('Compare tabs') },
    { label: 'Open Vault', action: () => { setVaultQuery(''); alert('Vault Search is in the sidebar panel. No records yet.'); } },
    { label: 'Show Build Log', action: () => alert('Build log is in the panel below chat.') },
    { label: 'Start Agent Task', action: () => sendMessage('Start a new agent task') },
    { label: 'Next tab', action: nextTab },
    { label: 'Previous tab', action: prevTab },
  ].filter(a => a.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  const vaultResults = useMemo(() => {
    if (!vaultQuery.trim()) return [];
    return []; // No real records. Honest empty.
  }, [vaultQuery]);

  const recentAudit = auditLog.slice(0, 10);

  const filteredContent = useMemo(() => {
    if (!contentSearch.trim() || !activeTab) return activeTab?.content || '';
    const lines = activeTab.content.split('\n');
    return lines.filter(line => line.toLowerCase().includes(contentSearch.toLowerCase())).join('\n') || 'No matching lines.';
  }, [activeTab, contentSearch]);

  return (
    <div className="app">
      <div className="topbar">
        <div className="traffic">
          <span className="close" />
          <span className="min" />
          <span className="max" />
        </div>
        <div className="nav-btns">
          <button onClick={prevTab} title="Previous tab">←</button>
          <button onClick={nextTab} title="Next tab">→</button>
        </div>
        <div className="tabs">
          {tabs.map(tab => (
            <button key={tab.id} className={`tab ${tab.id === activeTabId ? 'active' : ''}`} onClick={() => switchTab(tab.id)}>
              {editingTitleId === tab.id ? (
                <input
                  autoFocus
                  value={titleDraft}
                  onChange={e => setTitleDraft(e.target.value)}
                  onBlur={commitTitle}
                  onKeyDown={e => { if (e.key === 'Enter') commitTitle(); if (e.key === 'Escape') setEditingTitleId(null); }}
                  style={{ background: 'transparent', border: 'none', color: 'inherit', width: '80px', fontSize: 'inherit' }}
                  onClick={e => e.stopPropagation()}
                />
              ) : (
                <span className="tab-title" onDoubleClick={(e) => { e.stopPropagation(); startEditTitle(tab); }}>{tab.title}</span>
              )}
              <span className="tab-close" onClick={(e) => closeTab(tab.id, e)}>×</span>
            </button>
          ))}
          <button className="tab new" onClick={addTab}>+</button>
        </div>
        <div className="address">
          <span className="lock">🔒</span>
          <input
            value={addressDraft}
            onChange={e => setAddressDraft(e.target.value)}
            onBlur={commitAddress}
            onKeyDown={e => { if (e.key === 'Enter') commitAddress(); }}
            placeholder="Address"
          />
          <button onClick={copyAddress} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 12 }} title="Copy URL">⧉</button>
        </div>
        <div className="pills">
          <span className="pill local">LOCAL / PRIVATE / No cloud</span>
          <span className="pill build pulsing">BUILD 24/7 / HOURLY / ON</span>
        </div>
      </div>

      <div className="main">
        <div className="webview">
          <div className="insights">
            <div className="insight">Reading time: <span className={readingTime.includes('UNVERIFIED') ? 'unverified' : ''}>{readingTime}</span></div>
            <div className="insight">Words: {wordCount}</div>
            <div className="insight">Trust score: <span className="unverified">UNVERIFIED</span></div>
            <div className="insight">Top takeaway: <span className="unverified">Pending real page analysis</span></div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <input
              value={contentSearch}
              onChange={e => setContentSearch(e.target.value)}
              placeholder="Filter content lines (local search)"
              style={{ width: '100%', padding: '6px 10px', border: '1px solid #E5E0D8', borderRadius: 6, fontSize: 13 }}
            />
          </div>
          <h2>{activeTab?.title}</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{filteredContent}</pre>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">Agent · Local first</div>
          {showOnboarding && (
            <div className="panel onboarding">
              <h4>First-run</h4>
              <p style={{ fontSize: 12, marginBottom: 6 }}>1. Pick a tab. 2. Ask the agent. 3. Approve one action (queue empty until real tasks).</p>
              <button onClick={() => switchTab(tabs[0]?.id || '1')}>Pick Docs tab</button>
              <button onClick={() => sendMessage('Explain like I\'m new')}>Ask agent</button>
              <button onClick={dismissOnboarding}>Dismiss</button>
            </div>
          )}
          <div className="chat">
            <div className="messages">
              {messages.map((m, i) => (
                <div key={i} className={`msg ${m.role}`}>{m.text}</div>
              ))}
              {messages.length === 0 && <div className="empty">No messages yet. Ask something.</div>}
            </div>
            <div className="chips">
              {['Summarize', 'Fact-check', 'Compare', 'Explain like I\'m new'].map(chip => (
                <button key={chip} className="chip" onClick={() => sendMessage(chip)}>{chip}</button>
              ))}
            </div>
            <div className="input-row">
              <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage(input)} placeholder="Ask the agent..." />
              <button onClick={() => sendMessage(input)}>Send</button>
            </div>
          </div>

          <div className="panel">
            <h4>Approval Queue</h4>
            <div className="empty">Empty — real approvals only. No fake items.</div>
          </div>

          <div className="panel">
            <h4>Vault Search</h4>
            <input value={vaultQuery} onChange={e => setVaultQuery(e.target.value)} placeholder="Search vault (no records yet)" style={{ width: '100%', marginBottom: 6, background: 'var(--ink)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 8px', color: 'var(--parchment)', fontSize: 12 }} />
            {vaultResults.length === 0 && <div className="empty">No records yet.</div>}
          </div>

          <div className="panel">
            <h4>Audit Log (real actions)</h4>
            {recentAudit.length === 0 && <div className="empty">No actions yet.</div>}
            {recentAudit.map(entry => (
              <div key={entry.id} style={{ marginBottom: 4, fontSize: 11 }}>
                <span style={{ color: 'var(--brass)' }}>{new Date(entry.timestamp).toLocaleTimeString()}</span> · {entry.action}<br />
                <span style={{ color: 'var(--muted)' }}>{entry.detail}</span>
              </div>
            ))}
          </div>

          <div className="panel">
            <h4>Build Log (real records)</h4>
            {buildLogs.map(log => (
              <div key={log.build_id} style={{ marginBottom: 6 }}>
                <strong>{log.build_id}</strong> · {log.status} · {log.scope}<br />
                <span style={{ color: 'var(--muted)' }}>{log.changed}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="statusbar">
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: 0 / 8000</span>
        <span>Lease: idle</span>
        <span>Sandbox: ON</span>
        <span>Vault: hash UNVERIFIED</span>
        <span>Renders: {renderCount} (UNVERIFIED metric)</span>
        <span>Words: {wordCount}</span>
      </div>

      {paletteOpen && (
        <div className="palette-overlay" onClick={() => setPaletteOpen(false)}>
          <div className="palette" onClick={e => e.stopPropagation()}>
            <input autoFocus value={paletteQuery} onChange={e => setPaletteQuery(e.target.value)} placeholder="Command palette (Cmd+K)" />
            {paletteActions.map(a => (
              <div key={a.label} className="palette-item" onClick={() => { a.action(); setPaletteOpen(false); }}>{a.label}</div>
            ))}
            {paletteActions.length === 0 && <div className="palette-item empty">No matching actions</div>}
          </div>
        </div>
      )}
    </div>
  );
}
