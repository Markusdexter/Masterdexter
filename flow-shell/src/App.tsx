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
}

interface BuildLog {
  build_id: string;
  timestamp: string;
  scope: string;
  status: string;
  next: string;
}

const STORAGE_KEY = 'flow-shell-v1';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveState(state: any) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota or private mode
  }
}

const DEFAULT_TABS: Tab[] = [
  {
    id: 'tab-1',
    title: 'Flow Spec',
    url: 'flow://spec',
    content: 'FLOW BROWSER MASTER INSTRUCTION v1.1\n\nMission: private smart browser, local-first, never lies.\nStack: Tauri 2 + Rust + React. SQLite vault. Local AI only by default.\n\nThis is a clean-room shell. Real WebView pending Tauri toolchain + Manager approval.\nTrust score: UNVERIFIED (no real page signals yet).'
  },
  {
    id: 'tab-2',
    title: 'News',
    url: 'https://example.com/news',
    content: 'Sample article placeholder for shell demo. No real fetch. Trust: UNVERIFIED.\nSources would be cited here when Reader mode is live.'
  },
  {
    id: 'tab-3',
    title: 'DAW',
    url: 'flow://daw',
    content: 'EQ panel stub. LUFS target -14 / -1 dBTP. Meters UNVERIFIED until real audio engine.'
  }
];

export default function App() {
  const saved = loadState();
  const [tabs, setTabs] = useState<Tab[]>(saved?.tabs || DEFAULT_TABS);
  const [activeId, setActiveId] = useState<string>(saved?.activeId || DEFAULT_TABS[0].id);
  const [messages, setMessages] = useState<Message[]>(saved?.messages || []);
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteFilter, setPaletteFilter] = useState('');
  const [buildLogs, setBuildLogs] = useState<BuildLog[]>(saved?.buildLogs || [
    { build_id: 'build-018', timestamp: '2026-12-31T14:28:00Z', scope: 'Smart UI', status: 'PASS', next: 'Continue loop' }
  ]);
  const [clock, setClock] = useState(new Date().toLocaleTimeString());
  const [approvals] = useState<any[]>([]); // always empty until real tasks
  const contentRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find(t => t.id === activeId) || tabs[0];

  useEffect(() => {
    const id = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    saveState({ tabs, activeId, messages, buildLogs });
  }, [tabs, activeId, messages, buildLogs]);

  const addTab = useCallback(() => {
    const id = `tab-${Date.now()}`;
    const newTab: Tab = {
      id,
      title: 'New Tab',
      url: 'about:blank',
      content: 'Empty tab. No content loaded. UNVERIFIED.'
    };
    setTabs(prev => [...prev, newTab]);
    setActiveId(id);
  }, []);

  const closeTab = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setTabs(prev => {
      const next = prev.filter(t => t.id !== id);
      if (next.length === 0) return DEFAULT_TABS.slice(0, 1);
      if (id === activeId) setActiveId(next[0].id);
      return next;
    });
  }, [activeId]);

  const renameTab = useCallback(() => {
    const title = prompt('Rename tab', activeTab?.title);
    if (title && title.trim()) {
      setTabs(prev => prev.map(t => t.id === activeId ? { ...t, title: title.trim() } : t));
    }
  }, [activeId, activeTab]);

  const copyUrl = useCallback(async () => {
    if (!activeTab) return;
    try {
      await navigator.clipboard.writeText(activeTab.url);
      setMessages(prev => [...prev, {
        id: `m-${Date.now()}`,
        role: 'ai',
        text: `Copied URL: ${activeTab.url}`,
        timestamp: new Date().toISOString()
      }]);
    } catch {
      setMessages(prev => [...prev, {
        id: `m-${Date.now()}`,
        role: 'ai',
        text: `Clipboard UNVERIFIED in this environment. URL: ${activeTab.url}`,
        timestamp: new Date().toISOString()
      }]);
    }
  }, [activeTab]);

  const sendMessage = useCallback((text: string) => {
    if (!text.trim()) return;
    const userMsg: Message = {
      id: `m-${Date.now()}`,
      role: 'user',
      text: text.trim(),
      timestamp: new Date().toISOString()
    };
    const aiMsg: Message = {
      id: `m-${Date.now() + 1}`,
      role: 'ai',
      text: `Received: "${text.trim()}". Local AI only. No cloud. Reader/Actor modes pending real engine. Current tab: ${activeTab?.title || 'none'}.`,
      timestamp: new Date().toISOString()
    };
    setMessages(prev => [...prev, userMsg, aiMsg]);
    setInput('');
  }, [activeTab]);

  const searchHits = useCallback(() => {
    if (!searchQuery || !activeTab) return 0;
    const re = new RegExp(searchQuery, 'gi');
    return (activeTab.content.match(re) || []).length;
  }, [searchQuery, activeTab]);

  const paletteActions = [
    { label: 'Summarize active tab', action: () => sendMessage(`Summarize: ${activeTab?.title}`) },
    { label: 'Copy URL', action: copyUrl },
    { label: 'Rename tab', action: renameTab },
    { label: 'New tab', action: addTab },
    { label: 'Show build log', action: () => setPaletteOpen(false) },
    { label: 'Clear chat', action: () => setMessages([]) }
  ];

  const filteredActions = paletteActions.filter(a =>
    a.label.toLowerCase().includes(paletteFilter.toLowerCase())
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
        setPaletteFilter('');
      }
      if (e.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const highlightContent = (text: string) => {
    if (!searchQuery) return text;
    const parts = text.split(new RegExp(`(${searchQuery})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === searchQuery.toLowerCase()
        ? <mark key={i} style={{ background: '#C9A86A', color: '#0A0A0B' }}>{part}</mark>
        : part
    );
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
          {tabs.map(t => (
            <button
              key={t.id}
              className={`tab ${t.id === activeId ? 'active' : ''}`}
              onClick={() => setActiveId(t.id)}
            >
              <span className="tab-title">{t.title}</span>
              <span className="tab-close" onClick={(e) => closeTab(t.id, e)}>×</span>
            </button>
          ))}
          <button className="tab new" onClick={addTab}>+</button>
        </div>
        <div className="address">
          <span className="lock">🔒</span>
          <input
            value={activeTab?.url || ''}
            readOnly
            placeholder="URL"
          />
        </div>
        <div className="pills">
          <span className="pill local">LOCAL · PRIVATE · No cloud</span>
          <span className="pill build pulsing">BUILD 24/7 · HOURLY · ON</span>
        </div>
      </div>

      <div className="main">
        <div className="webview" ref={contentRef}>
          <div className="insights">
            <div className="insight">Reading time: UNVERIFIED</div>
            <div className="insight">Trust: UNVERIFIED</div>
            <div className="insight">Hits: {searchHits()}</div>
          </div>
          <h2>{activeTab?.title}</h2>
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
            {highlightContent(activeTab?.content || 'No content')}
          </div>
          <div style={{ marginTop: 16 }}>
            <input
              placeholder="Search in page..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #E5E0D8', width: 220 }}
            />
          </div>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">Agent · Local only</div>
          <div className="chat">
            <div className="chips">
              {['Summarize', 'Fact-check', 'Compare', 'Explain'].map(chip => (
                <button key={chip} className="chip" onClick={() => sendMessage(chip + ' active tab')}>
                  {chip}
                </button>
              ))}
            </div>
            <div className="messages">
              {messages.map(m => (
                <div key={m.id} className={`msg ${m.role}`}>
                  <div>{m.text}</div>
                  <div style={{ fontSize: 10, opacity: 0.6, marginTop: 2 }}>
                    {new Date(m.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
            <div className="input-row">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendMessage(input)}
                placeholder="Ask the agent..."
              />
              <button onClick={() => sendMessage(input)}>Send</button>
            </div>
          </div>

          <div className="panel">
            <h4>Approval Queue</h4>
            {approvals.length === 0 ? <div className="empty">Empty — real tasks only</div> : null}
          </div>

          <div className="panel">
            <h4>Build Log</h4>
            {buildLogs.slice().reverse().map(log => (
              <div key={log.build_id} style={{ marginBottom: 6 }}>
                <strong>{log.build_id}</strong> {log.timestamp.slice(0, 16)} · {log.scope} · {log.status}
                <div style={{ opacity: 0.7 }}>{log.next}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="statusbar">
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: 0 / ∞</span>
        <span>Lease: idle</span>
        <span>Sandbox: ON</span>
        <span>Vault: pending SQLite</span>
        <span style={{ marginLeft: 'auto' }}>{clock}</span>
      </div>

      {paletteOpen && (
        <div className="palette-overlay" onClick={() => setPaletteOpen(false)}>
          <div className="palette" onClick={e => e.stopPropagation()}>
            <input
              autoFocus
              placeholder="Command..."
              value={paletteFilter}
              onChange={e => setPaletteFilter(e.target.value)}
            />
            {filteredActions.length === 0 ? (
              <div className="palette-item empty">No match</div>
            ) : (
              filteredActions.map(a => (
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
