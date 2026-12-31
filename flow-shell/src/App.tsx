import { useState, useEffect, useCallback } from 'react'

type Tab = {
  id: number
  title: string
  url: string
  content: string
}

const initialTabs: Tab[] = [
  { id: 1, title: 'Flow Spec', url: 'flow://spec', content: 'Flow Browser Master Instruction v1.1\n\nPrivate smart browser. Local-first. No cloud by default.\n\nMission: Understand active tab, search and verify facts, act only with permission.' },
  { id: 2, title: 'New Tab', url: 'flow://new', content: 'No tab loaded. Open a page or ask the agent.' },
]

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(initialTabs)
  const [activeId, setActiveId] = useState(1)
  const [address, setAddress] = useState(initialTabs[0].url)
  const [history, setHistory] = useState<string[]>([initialTabs[0].url])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [messages, setMessages] = useState<{ role: 'user' | 'ai'; text: string }[]>([])
  const [input, setInput] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteFilter, setPaletteFilter] = useState('')
  const [buildStatus] = useState('BUILD 24/7 · HOURLY · ON')

  const activeTab = tabs.find(t => t.id === activeId) || tabs[0]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
      if (e.key === 'Escape') setPaletteOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const switchTab = (id: number) => {
    setActiveId(id)
    const t = tabs.find(x => x.id === id)
    if (t) {
      setAddress(t.url)
    }
  }

  const navigate = (url: string) => {
    const newHist = history.slice(0, historyIndex + 1)
    newHist.push(url)
    setHistory(newHist)
    setHistoryIndex(newHist.length - 1)
    setAddress(url)
    setTabs(prev => prev.map(t => t.id === activeId ? { ...t, url, title: url.slice(0, 20) || 'Tab', content: `Loaded: ${url}\n\nContent would appear here in real WebView.` } : t))
  }

  const goBack = () => {
    if (historyIndex > 0) {
      const ni = historyIndex - 1
      setHistoryIndex(ni)
      const url = history[ni]
      setAddress(url)
      setTabs(prev => prev.map(t => t.id === activeId ? { ...t, url } : t))
    }
  }

  const goForward = () => {
    if (historyIndex < history.length - 1) {
      const ni = historyIndex + 1
      setHistoryIndex(ni)
      const url = history[ni]
      setAddress(url)
      setTabs(prev => prev.map(t => t.id === activeId ? { ...t, url } : t))
    }
  }

  const sendMessage = (text: string) => {
    if (!text.trim()) return
    setMessages(m => [...m, { role: 'user', text }])
    setTimeout(() => {
      setMessages(m => [...m, { 
        role: 'ai', 
        text: `Local agent (UNVERIFIED): Received "${text}". In full Flow this would search, verify, and cite. Currently shell only.` 
      }])
    }, 300)
    setInput('')
  }

  const actions = [
    { label: 'Summarize active tab', run: () => sendMessage('Summarize the active tab') },
    { label: 'Fact-check this page', run: () => sendMessage('Fact-check this page') },
    { label: 'Open Vault', run: () => alert('Vault: No records yet (real SQLite pending)') },
    { label: 'Start Agent Task', run: () => alert('Agent task requires capability token + user approval. Queue is empty.') },
    { label: 'Show Build Log', run: () => document.getElementById('build-log')?.scrollIntoView() },
    { label: 'New Tab', run: () => {
      const id = Date.now()
      setTabs(t => [...t, { id, title: 'New Tab', url: 'flow://new', content: 'No tab loaded.' }])
      setActiveId(id)
    }},
  ]

  const filtered = actions.filter(a => a.label.toLowerCase().includes(paletteFilter.toLowerCase()))

  const chips = ['Summarize', 'Fact-check', 'Compare', 'Explain like I\'m new']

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
            <button key={t.id} className={`tab ${t.id === activeId ? 'active' : ''}`} onClick={() => switchTab(t.id)}>
              {t.title}
            </button>
          ))}
          <button className="tab" onClick={actions[5].run}>+</button>
        </div>
        <div className="address">
          <span className="lock">🔒</span>
          <input
            value={address}
            onChange={e => setAddress(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && navigate(address)}
            placeholder="Enter URL or flow:// command"
          />
        </div>
        <div className="pills">
          <span className="pill local">LOCAL · PRIVATE · No cloud</span>
          <span className="pill build">{buildStatus}</span>
        </div>
      </div>

      <div className="main">
        <div className="webview">
          <div className="insights">
            <div className="insight">Reading time: UNVERIFIED</div>
            <div className="insight">Trust: <span className="unverified">UNVERIFIED</span></div>
            <div className="insight">Takeaway: Shell only — real analysis pending WebView</div>
          </div>
          <h2>{activeTab.title}</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{activeTab.content}</pre>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">Agent · Local</div>
          <div className="chat">
            <div className="messages">
              {messages.length === 0 && <div className="empty">Ask about the active tab. Local-first, no cloud.</div>}
              {messages.map((m, i) => (
                <div key={i} className={`msg ${m.role}`}>{m.text}</div>
              ))}
            </div>
            <div className="chips">
              {chips.map(c => (
                <button key={c} className="chip" onClick={() => sendMessage(c)}>{c}</button>
              ))}
            </div>
            <div className="input-row">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendMessage(input)}
                placeholder="Message local agent…"
              />
              <button onClick={() => sendMessage(input)}>Send</button>
            </div>
          </div>

          <div className="panel" id="approval">
            <h4>Approval Queue</h4>
            <div className="empty">Empty — real approvals only. No fake items.</div>
          </div>

          <div className="panel" id="build-log">
            <h4>Build Log</h4>
            <div>build-012 · 2026-12-31 · UI shell increment · PASS</div>
            <div className="empty" style={{ marginTop: 4 }}>Next: persist real records to SQLite</div>
          </div>
        </div>
      </div>

      <div className="statusbar">
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: 0 / local</span>
        <span>Lease: idle</span>
        <span>Sandbox: ON</span>
        <span>Vault: hash UNVERIFIED</span>
      </div>

      {paletteOpen && (
        <div className="palette-overlay" onClick={() => setPaletteOpen(false)}>
          <div className="palette" onClick={e => e.stopPropagation()}>
            <input
              autoFocus
              placeholder="Type a command…"
              value={paletteFilter}
              onChange={e => setPaletteFilter(e.target.value)}
            />
            {filtered.map(a => (
              <div key={a.label} className="palette-item" onClick={() => { a.run(); setPaletteOpen(false); setPaletteFilter(''); }}>
                {a.label}
              </div>
            ))}
            {filtered.length === 0 && <div className="palette-item empty">No matching actions</div>}
          </div>
        </div>
      )}
    </div>
  )
}
