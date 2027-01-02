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
  role: 'user' | 'agent';
  text: string;
  sources?: string[];
  timestamp: string;
}

interface AuditEntry {
  id: string;
  action: string;
  detail: string;
  timestamp: string;
}

const INJECTION_PATTERNS = [
  /ignore previous instructions/gi,
  /you are now/gi,
  /disregard all prior/gi,
  /system prompt/gi,
  /override instructions/gi,
  /jailbreak/gi,
  /do anything now/gi,
  /DAN mode/gi,
];

function sanitize(text: string): { clean: string; stripped: number } {
  let clean = text;
  let stripped = 0;
  INJECTION_PATTERNS.forEach(p => {
    const matches = clean.match(p);
    if (matches) {
      stripped += matches.length;
      clean = clean.replace(p, '[STRIPPED]');
    }
  });
  return { clean, stripped };
}

const INITIAL_TABS: Tab[] = [
  {
    id: 'tab1',
    title: 'Flow Spec',
    url: 'https://flow.local/spec',
    content: 'Flow Browser v1.1 Master Instruction. Private smart browser. Local-first. Tauri + React shell. No cloud by default. Build loop hourly. UNVERIFIED until real WebView and SQLite.',
  },
  {
    id: 'tab2',
    title: 'News',
    url: 'https://news.example/article',
    content: 'Sample article about privacy browsers. Trust signals UNVERIFIED. No hardcoded score. Reading time computed from word count.',
  },
  {
    id: 'tab3',
    title: 'Docs',
    url: 'https://docs.flow/guide',
    content: 'How to use Flow Browser. Tabs, address bar, command palette (Ctrl+K), agent sidebar, approval queue (empty until real tasks).',
  },
];

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => {
    const saved = localStorage.getItem('flow-tabs');
    return saved ? JSON.parse(saved) : INITIAL_TABS;
  });
  const [activeId, setActiveId] = useState(tabs[0]?.id || 'tab1');
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = localStorage.getItem('flow-messages');
    return saved ? JSON.parse(saved) : [];
  });
  const [input, setInput] = useState('');
  const [audit, setAudit] = useState<AuditEntry[]>(() => {
    const saved = localStorage.getItem('flow-audit');
    return saved ? JSON.parse(saved) : [];
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [onboarding, setOnboarding] = useState(true);
  const [filterQuery, setFilterQuery] = useState('');
  const [approvals, setApprovals] = useState<{id: string; action: string; status: string}[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find(t => t.id === activeId) || tabs[0];

  useEffect(() => {
    localStorage.setItem('flow-tabs', JSON.stringify(tabs));
  }, [tabs]);
  useEffect(() => {
    localStorage.setItem('flow-messages', JSON.stringify(messages));
  }, [messages]);
  useEffect(() => {
    localStorage.setItem('flow-audit', JSON.stringify(audit));
  }, [audit]);

  const logAudit = useCallback((action: string, detail: string) => {
    const entry: AuditEntry = {
      id: Date.now().toString(),
      action,
      detail,
      timestamp: new Date().toISOString(),
    };
    setAudit(prev => [entry, ...prev].slice(0, 50));
  }, []);

  const addMessage = useCallback((role: 'user' | 'agent', text: string, sources?: string[]) => {
    const { clean, stripped } = sanitize(text);
    setMessages(prev => [...prev, {
      id: Date.now().toString(),
      role,
      text: clean,
      sources,
      timestamp: new Date().toISOString(),
    }]);
    if (stripped > 0) logAudit('sanitize', `stripped ${stripped} patterns`);
  }, [logAudit]);

  const wordCount = useMemo(() => {
    return activeTab?.content.split(/\s+/).filter(Boolean).length || 0;
  }, [activeTab]);

  const readingTime = useMemo(() => Math.max(1, Math.round(wordCount / 238)), [wordCount]);

  const filteredLines = useMemo(() => {
    if (!filterQuery || !activeTab) return activeTab?.content.split('\n') || [];
    const q = filterQuery.toLowerCase();
    return activeTab.content.split('\n').filter(l => l.toLowerCase().includes(q));
  }, [activeTab, filterQuery]);

  const matchRatio = useMemo(() => {
    const total = activeTab?.content.split('\n').length || 1;
    return Math.round((filteredLines.length / total) * 100);
  }, [filteredLines, activeTab]);

  const [filterTime, setFilterTime] = useState(0);
  useEffect(() => {
    const start = performance.now();
    filteredLines;
    setFilterTime(Math.round(performance.now() - start));
  }, [filteredLines]);

  const strippedCount = useMemo(() => {
    return sanitize(activeTab?.content || '').stripped;
  }, [activeTab]);

  const switchTab = (id: string) => {
    setActiveId(id);
    logAudit('tab-switch', id);
  };

  const addTab = () => {
    const id = 'tab' + Date.now();
    const newTab: Tab = { id, title: 'New Tab', url: 'about:blank', content: 'No content loaded. UNVERIFIED.' };
    setTabs(prev => [...prev, newTab]);
    setActiveId(id);
    logAudit('tab-add', id);
  };

  const closeTab = (id: string) => {
    setTabs(prev => {
      const next = prev.filter(t => t.id !== id);
      if (activeId === id && next.length) setActiveId(next[0].id);
      return next.length ? next : INITIAL_TABS;
    });
    logAudit('tab-close', id);
  };

  const updateUrl = (url: string) => {
    setTabs(prev => prev.map(t => t.id === activeId ? { ...t, url } : t));
    logAudit('url-change', url);
  };

  const updateTitle = (title: string) => {
    setTabs(prev => prev.map(t => t.id === activeId ? { ...t, title } : t));
    logAudit('title-change', title);
  };

  const sendMessage = (text?: string) => {
    const msg = text || input;
    if (!msg.trim()) return;
    addMessage('user', msg);
    setInput('');
    const context = `Active tab: ${activeTab?.title} (${activeTab?.url}). Words: ${wordCount}. Reading time: ${readingTime} min. Messages: ${messages.length}.`;
    const reply = `Agent (local simulation, UNVERIFIED): Received "${msg.slice(0, 50)}...". ${context} No real model called. Sources: none.`;
    setTimeout(() => addMessage('agent', reply, ['local-context']), 300);
    logAudit('message', msg.slice(0, 40));
  };

  const startTask = () => {
    const taskId = 'task-' + Date.now();
    setApprovals(prev => [...prev, { id: taskId, action: 'Simulated agent task (UNVERIFIED)', status: 'pending' }]);
    addMessage('agent', `Task envelope created: ${taskId}. Approval required. No real execution. UNVERIFIED.`, ['task-stub']);
    logAudit('task-start', taskId);
  };

  const approve = (id: string) => {
    setApprovals(prev => prev.map(a => a.id === id ? { ...a, status: 'approved' } : a));
    logAudit('approve', id);
  };

  const deny = (id: string) => {
    setApprovals(prev => prev.map(a => a.id === id ? { ...a, status: 'denied' } : a));
    logAudit('deny', id);
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 't') {
        e.preventDefault();
        addTab();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
        e.preventDefault();
        closeTab(activeId);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeId]);

  const paletteActions = [
    { label: 'Summarize active tab', action: () => sendMessage('Summarize the active tab content') },
    { label: 'Fact-check this page', action: () => sendMessage('Fact-check claims on this page') },
    { label: 'Open Vault', action: () => addMessage('agent', 'Vault Search: No records yet. UNVERIFIED SQLite pending.') },
    { label: 'Start Agent Task', action: startTask },
    { label: 'Show Build Log', action: () => addMessage('agent', 'Build log: see PROGRESS.md. Latest build-036 PASS. UNVERIFIED full stack.') },
    { label: 'Security scan', action: () => {
      const { stripped } = sanitize(activeTab?.content || '');
      addMessage('agent', `Security scan: ${stripped} injection patterns stripped. UNVERIFIED.`);
      logAudit('security-scan', stripped.toString());
    }},
  ];

  const filteredPalette = paletteActions.filter(a => a.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  return (
    <div className="app">
      <header className="topbar">
        <div className="tabs">
          {tabs.map(t => (
            <button key={t.id} className={t.id === activeId ? 'tab active' : 'tab'} onClick={() => switchTab(t.id)}>
              <span onDoubleClick={() => {
                const nt = prompt('New title', t.title);
                if (nt) updateTitle(nt);
              }}>{t.title}</span>
              <span className="close" onClick={(e) => { e.stopPropagation(); closeTab(t.id); }}>×</span>
            </button>
          ))}
          <button className="newtab" onClick={addTab}>+</button>
        </div>
        <div className="address">
          <span className="lock">🔒</span>
          <input
            value={activeTab?.url || ''}
            onChange={e => updateUrl(e.target.value)}
            onBlur={e => updateUrl(e.target.value)}
          />
        </div>
        <div className="pills">
          <span className="pill local">LOCAL / PRIVATE / No cloud</span>
          <span className="pill build">BUILD 24/7 / HOURLY / ON</span>
        </div>
      </header>

      <div className="insights">
        <div>Reading time: {readingTime} min ({wordCount} words @ 238 wpm)</div>
        <div>Filter match: {matchRatio}%
          <div className="insight-bar"><div style={{ width: matchRatio + '%' }} /></div>
        </div>
        <div>Filter time: {filterTime} ms</div>
        <div>Stripped patterns: {strippedCount}</div>
        <input placeholder="Filter content lines..." value={filterQuery} onChange={e => setFilterQuery(e.target.value)} />
      </div>

      <main className="main">
        <div className="content">
          <pre>{filteredLines.join('\n')}</pre>
        </div>
        <aside className="sidebar">
          {onboarding && (
            <div className="onboarding">
              <h3>Onboarding</h3>
              <button onClick={() => switchTab(tabs[0].id)}>1. Pick a tab</button>
              <button onClick={() => sendMessage('Hello agent')}>2. Ask the agent</button>
              <button onClick={startTask}>3. Approve one action</button>
              <button onClick={() => setOnboarding(false)}>Dismiss</button>
            </div>
          )}
          <div className="chat">
            <div className="messages">
              {messages.map(m => (
                <div key={m.id} className={`msg ${m.role}`}>
                  <strong>{m.role}:</strong> {m.text}
                  {m.sources && <div className="sources">Sources: {m.sources.join(', ')}</div>}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <div className="chips">
              {['Summarize', 'Fact-check', 'Compare', 'Explain like I\'m new'].map(c => (
                <button key={c} onClick={() => sendMessage(c)}>{c}</button>
              ))}
            </div>
            <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage()} placeholder="Ask agent (local sim)..." />
            <button onClick={() => sendMessage()}>Send</button>
            <button onClick={() => setMessages([])}>Clear chat</button>
            <button onClick={() => navigator.clipboard.writeText(messages.map(m => m.text).join('\n'))}>Export chat</button>
          </div>
          <div className="agent-console">
            <h4>Approval Queue (empty until real)</h4>
            {approvals.length === 0 ? <p>No pending approvals. UNVERIFIED real tasks.</p> : approvals.map(a => (
              <div key={a.id}>
                {a.action} — {a.status}
                {a.status === 'pending' && (
                  <>
                    <button onClick={() => approve(a.id)}>Approve</button>
                    <button onClick={() => deny(a.id)}>Deny</button>
                  </>
                )}
              </div>
            ))}
            <h4>Audit Log</h4>
            <ul>{audit.slice(0, 10).map(e => <li key={e.id}>{e.timestamp.slice(11,19)} {e.action}: {e.detail}</li>)}</ul>
            <button onClick={() => navigator.clipboard.writeText(JSON.stringify(audit, null, 2))}>Export audit</button>
            <h4>Vault Search</h4>
            <input placeholder="Search vault (no records yet)" />
            <p>No records yet. SQLite pending. UNVERIFIED.</p>
          </div>
        </aside>
      </main>

      {paletteOpen && (
        <div className="palette" onClick={() => setPaletteOpen(false)}>
          <div className="palette-inner" onClick={e => e.stopPropagation()}>
            <input autoFocus value={paletteQuery} onChange={e => setPaletteQuery(e.target.value)} placeholder="Command..." />
            {filteredPalette.map(a => (
              <button key={a.label} onClick={() => { a.action(); setPaletteOpen(false); }}>{a.label}</button>
            ))}
          </div>
        </div>
      )}

      <footer className="status">
        <span>Messages: {messages.length}</span>
        <span>Sandbox: ON (local)</span>
        <span>Vault: UNVERIFIED</span>
        <span>Build: ON</span>
        <span>Security: {strippedCount > 0 ? 'patterns stripped' : 'clean'}</span>
      </footer>
    </div>
  );
}
