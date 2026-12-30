import { useState } from 'react';
import './App.css';

interface Tab {
  id: number;
  title: string;
  url: string;
  content: string;
}

function App() {
  const [tabs, setTabs] = useState<Tab[]>([
    { id: 1, title: 'Flow Spec', url: 'flow://spec', content: 'Flow Browser Master Instruction loaded. Clean-room shell active.' },
    { id: 2, title: 'New Tab', url: 'about:blank', content: 'No tab loaded. Real WebView pending Tauri integration.' },
  ]);
  const [activeTabId, setActiveTabId] = useState(1);
  const [address, setAddress] = useState('flow://spec');
  const [messages, setMessages] = useState<{ role: string; text: string }[]>([
    { role: 'system', text: 'Flow Agent ready. Local-first. Cloud OFF.' }
  ]);
  const [input, setInput] = useState('');
  const [approvals, setApprovals] = useState<{ id: string; action: string; status: string }[]>([]);
  const [buildLogs, setBuildLogs] = useState([
    { id: 'build-001', timestamp: new Date().toISOString(), scope: 'Shell init', status: 'IN_PROGRESS', changed: 'Created Vite React TS shell', next: 'Add real tabs + push' }
  ]);

  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];

  const switchTab = (id: number) => {
    setActiveTabId(id);
    const tab = tabs.find(t => t.id === id);
    if (tab) setAddress(tab.url);
  };

  const addTab = () => {
    const newId = Math.max(...tabs.map(t => t.id)) + 1;
    const newTab = { id: newId, title: `Tab ${newId}`, url: 'about:blank', content: 'No tab loaded' };
    setTabs([...tabs, newTab]);
    setActiveTabId(newId);
    setAddress('about:blank');
  };

  const sendMessage = () => {
    if (!input.trim()) return;
    setMessages([...messages, { role: 'user', text: input }, { role: 'agent', text: `Acknowledged: "${input}". (Local agent stub - full engine pending.)` }]);
    setInput('');
  };

  return (
    <div className="flow-app">
      <header className="top-bar">
        <div className="traffic-lights">
          <span className="light red"></span>
          <span className="light yellow"></span>
          <span className="light green"></span>
        </div>
        <div className="tabs-row">
          {tabs.map(tab => (
            <button key={tab.id} className={tab.id === activeTabId ? 'tab active' : 'tab'} onClick={() => switchTab(tab.id)}>
              {tab.title}
            </button>
          ))}
          <button className="new-tab" onClick={addTab}>+</button>
        </div>
        <div className="status-pills">
          <span className="pill local">LOCAL / PRIVATE / No cloud</span>
          <span className="pill build">BUILD 24/7 / HOURLY / ON</span>
        </div>
      </header>

      <div className="address-bar">
        <span className="lock">🔒</span>
        <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Enter URL or flow://command" />
        <span className="hint">Ctrl+K</span>
      </div>

      <div className="main">
        <div className="webview">
          <div className="insights">
            <div>Reading time: UNVERIFIED</div>
            <div>Trust: UNVERIFIED</div>
            <div>Takeaway: Shell initialized, real WebView pending.</div>
          </div>
          <div className="content">
            <h2>{activeTab.title}</h2>
            <p>{activeTab.content}</p>
            <p>Active URL: {activeTab.url}</p>
          </div>
        </div>

        <aside className="sidebar">
          <h3>AI Sidebar</h3>
          <div className="chat">
            {messages.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>{m.text}</div>
            ))}
          </div>
          <div className="quick-chips">
            <button onClick={() => setInput('Summarize active tab')}>Summarize</button>
            <button onClick={() => setInput('Fact-check this page')}>Fact-check</button>
          </div>
          <div className="input-row">
            <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage()} placeholder="Ask agent..." />
            <button onClick={sendMessage}>Send</button>
          </div>

          <h3>Approval Queue (EMPTY)</h3>
          {approvals.length === 0 ? <p>No pending approvals. Real tasks only.</p> : approvals.map(a => (
            <div key={a.id}>{a.action} - {a.status}</div>
          ))}

          <h3>Build Log</h3>
          {buildLogs.map(log => (
            <div key={log.id} className="build-log">
              <strong>{log.id}</strong> {log.timestamp}<br/>
              Scope: {log.scope} | Status: {log.status}<br/>
              Changed: {log.changed}<br/>
              Next: {log.next}
            </div>
          ))}
        </aside>
      </div>

      <footer className="status-bar">
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: 0 / 8000</span>
        <span>Lease: idle</span>
        <span>Sandbox: ON</span>
        <span>Vault: hash verified (stub)</span>
      </footer>
    </div>
  );
}

export default App;
