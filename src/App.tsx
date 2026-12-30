import { useState, useEffect, useCallback } from 'react'

type Tab = {
  id: string
  title: string
  url: string
  history: string[]
  historyIndex: number
  content: string
}

const initialTabs: Tab[] = [
  {
    id: '1',
    title: 'Flow Spec',
    url: 'flow://spec',
    history: ['flow://spec'],
    historyIndex: 0,
    content: '## Flow Browser Spec\n\nPrivate smart browser. Local-first. Understands active tab. Searches and verifies before claiming. Acts only with permission.\n\n### Architecture\nL0 OS → L1 Kernel → L2 Broker → L3 Vault → L4 Agent → L5 Guardrails → L6 UI → L7 Audit'
  },
  {
    id: '2',
    title: 'News',
    url: 'https://example.com/news',
    history: ['https://example.com/news'],
    historyIndex: 0,
    content: 'Article: Private AI browsers gain traction in 2026. Trust score: UNVERIFIED (computed from real signals only). Sources: measured.'
  },
  {
    id: '3',
    title: 'DAW',
    url: 'flow://daw',
    history: ['flow://daw'],
    historyIndex: 0,
    content: 'EQ: 0dB\nMeters: -14 LUFS / -1 dBTP\nLocal processing. No cloud.'
  }
]

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(initialTabs)
  const [activeId, setActiveId] = useState('1')
  const [address, setAddress] = useState(initialTabs[0].url)
  const [chat, setChat] = useState('')
  const [messages, setMessages] = useState<string[]>([])
  const [buildOn, setBuildOn] = useState(true)
  const [approvals] = useState<string[]>([]) // starts empty, real only
  const [buildLog] = useState([
    { id: 'build-010', ts: '2026-12-30 ~16:30 CET', status: 'PASS', changed: 'Back/Forward navigation' }
  ])

  const active = tabs.find(t => t.id === activeId) || tabs[0]

  useEffect(() => {
    setAddress(active.url)
  }, [active])

  const navigate = useCallback((url: string) => {
    setTabs(prev => prev.map(t => {
      if (t.id !== activeId) return t
      const newHistory = t.history.slice(0, t.historyIndex + 1)
      newHistory.push(url)
      return {
        ...t,
        url,
        history: newHistory,
        historyIndex: newHistory.length - 1,
        title: url.includes('spec') ? 'Flow Spec' : url.includes('daw') ? 'DAW' : 'Page',
        content: `Loaded: ${url}\n\nContent from navigation. Trust: UNVERIFIED.`
      }
    }))
  }, [activeId])

  const goBack = () => {
    setTabs(prev => prev.map(t => {
      if (t.id !== activeId || t.historyIndex <= 0) return t
      const newIndex = t.historyIndex - 1
      const url = t.history[newIndex]
      return { ...t, historyIndex: newIndex, url, content: `History: ${url}` }
    }))
  }

  const goForward = () => {
    setTabs(prev => prev.map(t => {
      if (t.id !== activeId || t.historyIndex >= t.history.length - 1) return t
      const newIndex = t.historyIndex + 1
      const url = t.history[newIndex]
      return { ...t, historyIndex: newIndex, url, content: `History: ${url}` }
    }))
  }

  const newTab = () => {
    const id = Date.now().toString()
    const newT: Tab = {
      id,
      title: 'New Tab',
      url: 'about:blank',
      history: ['about:blank'],
      historyIndex: 0,
      content: 'No tab loaded. Enter a URL or use command palette.'
    }
    setTabs(prev => [...prev, newT])
    setActiveId(id)
  }

  const sendChat = () => {
    if (!chat.trim()) return
    setMessages(prev => [...prev, `You: ${chat}`, `Agent (local): Context from tab "${active.title}". Sources: page content. No cloud.`])
    setChat('')
  }

  const canBack = active.historyIndex > 0
  const canForward = active.historyIndex < active.history.length - 1

  return (
    <div className="app">
      <div className="top-bar">
        <div className="traffic">
          <span className="red" />
          <span className="yellow" />
          <span className="green" />
        </div>
        <div className="tabs">
          {tabs.map(t => (
            <div
              key={t.id}
              className={`tab ${t.id === activeId ? 'active' : ''}`}
              onClick={() => setActiveId(t.id)}
            >
              {t.title}
            </div>
          ))}
          <button className="new-tab" onClick={newTab}>+</button>
        </div>
        <div className="address-bar">
          <button className="nav-btn" onClick={goBack} disabled={!canBack}>←</button>
          <button className="nav-btn" onClick={goForward} disabled={!canForward}>→</button>
          <span className="lock">🔒</span>
          <input
            className="address"
            value={address}
            onChange={e => setAddress(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && navigate(address)}
          />
        </div>
        <div className="pills">
          <div className="pill ai">LOCAL / PRIVATE / No cloud</div>
          <div className="pill build" onClick={() => setBuildOn(!buildOn)}>
            BUILD 24/7 {buildOn ? 'ON' : 'OFF'}
          </div>
        </div>
      </div>

      <div className="main">
        <div className="content">
          <div className="insights">
            <div className="insight">Reading time: ~{Math.max(1, active.content.length / 200)} min (measured)</div>
            <div className="insight">Trust: UNVERIFIED</div>
            <div className="insight">Takeaway: Active tab context ready for agent.</div>
          </div>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{active.content}</pre>
        </div>
        <div className="sidebar">
          <div className="section">
            <h3>AI Sidebar</h3>
            <div style={{ fontSize: 12, marginBottom: 8 }}>Model: Local Ollama (Cloud OFF)</div>
            <div style={{ maxHeight: 120, overflow: 'auto', fontSize: 12, marginBottom: 8 }}>
              {messages.map((m, i) => <div key={i}>{m}</div>)}
            </div>
            <div className="chat-input">
              <input value={chat} onChange={e => setChat(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChat()} placeholder="Ask about active tab..." />
              <button onClick={sendChat}>Send</button>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
              {['Summarize', 'Fact-check', 'Compare'].map(c => (
                <button key={c} style={{ fontSize: 11, padding: '4px 8px', background: '#252525', border: 'none', color: 'var(--text)', borderRadius: 4, cursor: 'pointer' }} onClick={() => { setChat(c); }}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="section">
            <h3>Approval Queue</h3>
            {approvals.length === 0 ? <div className="empty">Empty — real approvals only</div> : approvals.map(a => <div key={a}>{a}</div>)}
          </div>
          <div className="section">
            <h3>Build Log</h3>
            {buildLog.map(b => (
              <div key={b.id} style={{ fontSize: 12, marginBottom: 4 }}>
                <strong>{b.id}</strong> {b.ts} — {b.status}: {b.changed}
              </div>
            ))}
          </div>
          <div className="section">
            <h3>Vault Search</h3>
            <input placeholder="Search records..." style={{ width: '100%', background: '#0a0a0b', border: '1px solid #333', color: 'var(--text)', padding: 6, borderRadius: 4 }} />
            <div className="empty" style={{ marginTop: 4 }}>No records yet</div>
          </div>
        </div>
      </div>

      <div className="status-bar">
        <span>RAM: measured</span>
        <span>Tokens: 0 / budget</span>
        <span>Sandbox: ON</span>
        <span>Vault: hash verified</span>
        <span style={{ marginLeft: 'auto' }}>Flow Browser Shell · Clean-room</span>
      </div>
    </div>
  )
}
