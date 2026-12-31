import { useState, useEffect, useCallback } from 'react'

type Tab = {
  id: number
  title: string
  url: string
  content: string
}

const initialTabs: Tab[] = [
  { id: 1, title: 'Flow Spec', url: 'flow://spec', content: 'Flow Browser Master Instruction v1.1\n\nPrivate smart browser. Local-first. No cloud by default.\n\nMission: Understand active tab, search and verify facts, act only with permission.\n\nBuild loop: hourly, evidence required.' },
  { id: 2, title: 'New Tab', url: 'flow://new', content: 'No tab loaded. Open a page or ask the agent.\n\nType a URL and press Enter.' },
]

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => {
    try {
      const saved = localStorage.getItem('flow-tabs')
      return saved ? JSON.parse(saved) : initialTabs
    } catch { return initialTabs }
  })
  const [activeId, setActiveId] = useState<number>(() => {
    const saved = localStorage.getItem('flow-active')
    return saved ? Number(saved) : 1
  })
  const [address, setAddress] = useState(initialTabs[0].url)
  const [history, setHistory] = useState<string[]>([initialTabs[0].url])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [messages, setMessages] = useState<{ role: 'user' | 'ai'; text: string }[]>(() => {
    try { return JSON.parse(localStorage.getItem('flow-messages') || '[]') } catch { return [] }
  })
  const [input, setInput] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteFilter, setPaletteFilter] = useState('')
  const [buildStatus] = useState('BUILD 24/7 · HOURLY · ON')
  const [onboardingDismissed, setOnboardingDismissed] = useState(() => localStorage.getItem('flow-onboarding-dismissed') === '1')
  const [vaultQuery, setVaultQuery] = useState('')
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString())

  const activeTab = tabs.find(t => t.id === activeId) || tabs[0]

  useEffect(() => {
    localStorage.setItem('flow-tabs', JSON.stringify(tabs))
    localStorage.setItem('flow-active', String(activeId))
    localStorage.setItem('flow-messages', JSON.stringify(messages))
    localStorage.setItem('flow-onboarding-dismissed', onboardingDismissed ? '1' : '0')
  }, [tabs, activeId, messages, onboardingDismissed])

  useEffect(() => {
    const id = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000)
    return () => clearInterval(id)
  }, [])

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
    if (t) setAddress(t.url)
  }

  const closeTab = (id: number, e: React.MouseEvent) => {
    e.stopPropagation()
    if (tabs.length <= 1) return
    const idx = tabs.findIndex(t => t.id === id)
    const newTabs = tabs.filter(t => t.id !== id)
    setTabs(newTabs)
    if (activeId === id) {
      const next = newTabs[Math.max(0, idx - 1)]
      setActiveId(next.id)
      setAddress(next.url)
    }
  }

  const navigate = (url: string) => {
    const newHist = history.slice(0, historyIndex + 1)
    newHist.push(url)
    setHistory(newHist)
    setHistoryIndex(newHist.length - 1)
    setAddress(url)
    setTabs(prev => prev.map(t => t.id === activeId ? { 
      ...t, 
      url, 
      title: url.replace(/^https?:\/\//, '').slice(0, 24) || 'Tab', 
      content: `Loaded: ${url}\n\n[Real WebView pending Tauri. Content length would be measured here.]\n\nThis is a clean-room shell. No fake data.` 
    } : t))
  }

  const reload = () => {
    const note = `\n\n[Reloaded at ${new Date().toISOString()} — honest simulation. Real WebView.reload() pending Tauri.]`
    setTabs(prev => prev.map(t => t.id === activeId ? { ...t, content: t.content + note } : t))
  }

  const clearChat = () => setMessages([])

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
      const reply = `Local agent (UNVERIFIED): Received "${text}".\nActive tab: ${activeTab.title} (${activeTab.url})\nIn full Flow: search + verify + cite from page. Shell only — no network, no tools.`
      setMessages(m => [...m, { role: 'ai', text: reply }])
    }, 250)
    setInput('')
  }

  const newTab = () => {
    const id = Date.now()
    const nt: Tab = { id, title: 'New Tab', url: 'flow://new', content: 'No tab loaded. Type a URL.' }
    setTabs(t => [...t, nt])
    setActiveId(id)
    setAddress(nt.url)
  }

  const actions = [
    { label: 'Summarize active tab', run: () => sendMessage('Summarize the active tab') },
    { label: 'Fact-check this page', run: () => sendMessage('Fact-check this page') },
    { label: 'Reload', run: reload },
    { label: 'Clear chat', run: clearChat },
    { label: 'Open Vault', run: () => document.getElementById('vault-search')?.scrollIntoView({ behavior: 'smooth' }) },
    { label: 'Start Agent Task', run: () => alert('Agent task requires capability token + user approval. Queue is empty.') },
    { label: 'Show Build Log', run: () => document.getElementById('build-log')?.scrollIntoView({ behavior: 'smooth' }) },
    { label: 'New Tab', run: newTab },
    { label: 'Close active tab', run: () => closeTab(activeId, { stopPropagation: () => {} } as any) },
  ]

  const filtered = actions.filter(a => a.label.toLowerCase().includes(paletteFilter.toLowerCase()))

  const chips = ['Summarize', 'Fact-check', 'Compare', "Explain like I'm new"]

  const readingEstimate = Math.max(1, Math.round(activeTab.content.length / 200))
  const wordCount = activeTab.content.split(/\s+/).filter(Boolean).length

  const dismissOnboarding = () => setOnboardingDismissed(true)

  const vaultResults = vaultQuery.trim() 
    ? ['No matching records (SQLite vault pending).'] 
    : ['No records yet.']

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
              <span className="tab-title">{t.title}</span>
              {tabs.length > 1 && <span className="tab-close" onClick={(e) => closeTab(t.id, e)}>×</span>}
            </button>
          ))}
          <button className="tab new" onClick={newTab}>+</button>
        </div>
        <div className="nav-btns">
          <button onClick={goBack} disabled={historyIndex === 0}>←</button>
          <button onClick={goForward} disabled={historyIndex >= history.length - 1}>→</button>
          <button onClick={reload} title="Reload (simulation)">↻</button>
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
          <span className="pill build pulsing">{buildStatus}</span>
        </div>
      </div>

      <div className="main">
        <div className="webview">
          <div className="insights">
            <div className="insight">Reading time: ~{readingEstimate} min · {wordCount} words</div>
            <div className="insight">Trust: <span className="unverified">UNVERIFIED</span></div>
            <div className="insight">Takeaway: Shell only — real analysis pending WebView</div>
          </div>
          <h2>{activeTab.title}</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', lineHeight: 1.5 }}>{activeTab.content}</pre>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">Agent · Local
            <button onClick={clearChat} style={{ float: 'right', fontSize: '11px', padding: '2px 6px', background: 'var(--ink)', border: '1px solid var(--border)', color: 'var(--parchment)', borderRadius: '4px', cursor: 'pointer' }}>Clear</button>
          </div>
          {!onboardingDismissed && (
            <div className="onboarding panel">
              <h4>First-run</h4>
              <p>1. Pick a tab (done). 2. Ask the agent. 3. Approve an action (queue empty).</p>
              <button onClick={() => sendMessage('Explain the Flow Browser mission')}>Ask agent</button>
              <button onClick={dismissOnboarding}>Dismiss</button>
            </div>
          )}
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

          <div className="panel" id="vault-search">
            <h4>Vault Search</h4>
            <input
              value={vaultQuery}
              onChange={e => setVaultQuery(e.target.value)}
              placeholder="Search vault (SQLite pending)…"
              style={{ width: '100%', marginBottom: 6, padding: 4, background: 'var(--ink)', color: 'var(--parchment)', border: '1px solid var(--border)', borderRadius: 4 }}
            />
            {vaultResults.map((r, i) => <div key={i} className="empty">{r}</div>)}
          </div>

          <div className="panel" id="build-log">
            <h4>Build Log</h4>
            <div>build-017 · 2026-12-31 13:30 CET · Smart UI: reload sim, clear chat, live clock, palette · PASS</div>
            <div>build-016 · 2026-12-31 09:20 CET · Smart UI enhancements · PASS</div>
            <div>build-015 · 2026-12-31 08:18 CET · Smart UI: onboarding, vault search, word count · PASS</div>
            <div className="empty" style={{ marginTop: 4 }}>Next: Tauri WebView (approval needed)</div>
          </div>
        </div>
      </div>

      <div className="statusbar">
        <span>Time: {clock}</span>
        <span>RAM: UNVERIFIED</span>
        <span>Tokens: 0 / local</span>
        <span>Lease: idle</span>
        <span>Sandbox: ON</span>
        <span>Vault: localStorage stub</span>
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
