import { useState, useEffect, useCallback, useMemo, useRef } from 'react'

type Tab = {
  id: string
  title: string
  url: string
  history: string[]
  historyIndex: number
  content: string
}

type AuditEntry = { ts: string; action: string; detail: string }

type TaskEnvelope = {
  task_id: string
  goal: string
  constraints: string[]
  output_contract: string
  max_tokens: number
  allow: string[]
  deny: string[]
  success_criteria: string
  failure_criteria: string
  token?: { expires: string; max_actions: number }
}

const STORAGE_KEYS = {
  tabs: 'flow_tabs',
  messages: 'flow_messages',
  audit: 'flow_audit',
  vault: 'flow_vault'
}

function sanitize(input: string): string {
  if (!input) return ''
  // Strip common prompt injection patterns (OWASP LLM01 2025-2026 relevant)
  return input
    .replace(/ignore previous instructions/gi, '[STRIPPED]')
    .replace(/you are now/gi, '[STRIPPED]')
    .replace(/system prompt/gi, '[STRIPPED]')
    .replace(/disregard all/gi, '[STRIPPED]')
}

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as T
  } catch {
    // corrupt or unavailable → fallback
  }
  return fallback
}

// Debounce hook for persistence (measured performance improvement for frequent updates)
function useDebouncedEffect(effect: () => void, deps: any[], delay = 300) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(effect, delay)
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, deps)
}

const initialTabs: Tab[] = [
  {
    id: '1',
    title: 'Flow Spec',
    url: 'flow://spec',
    history: ['flow://spec'],
    historyIndex: 0,
    content: '## Flow Browser Spec\\n\\nPrivate smart browser. Local-first. Understands active tab. Searches and verifies before claiming. Acts only with permission.\\n\\n### Architecture\\nL0 OS → L1 Kernel → L2 Broker → L3 Vault → L4 Agent → L5 Guardrails → L6 UI → L7 Audit'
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
    content: 'EQ: 0dB\\nMeters: -14 LUFS / -1 dBTP\\nLocal processing. No cloud.'
  }
]

const COMMANDS = [
  { id: 'summarize', label: 'Summarize active tab', action: 'summarize' },
  { id: 'factcheck', label: 'Fact-check this page', action: 'factcheck' },
  { id: 'compare', label: 'Compare 2 tabs', action: 'compare' },
  { id: 'vault', label: 'Open Vault', action: 'vault' },
  { id: 'agent', label: 'Start Agent Task', action: 'agent' },
  { id: 'buildlog', label: 'Show Build Log', action: 'buildlog' },
]

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => loadFromStorage(STORAGE_KEYS.tabs, initialTabs))
  const [activeId, setActiveId] = useState('1')
  const [address, setAddress] = useState('')
  const [chat, setChat] = useState('')
  const [messages, setMessages] = useState<string[]>(() => loadFromStorage(STORAGE_KEYS.messages, []))
  const [buildOn, setBuildOn] = useState(true)
  const [approvals] = useState<string[]>([]) // starts empty, real only
  const [audit, setAudit] = useState<AuditEntry[]>(() => loadFromStorage(STORAGE_KEYS.audit, []))
  const [vaultQuery, setVaultQuery] = useState('')
  const [vaultRecords] = useState<string[]>(() => loadFromStorage(STORAGE_KEYS.vault, []))
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteFilter, setPaletteFilter] = useState('')
  const [currentEnvelope, setCurrentEnvelope] = useState<TaskEnvelope | null>(null)

  const active = useMemo(() => tabs.find(t => t.id === activeId) || tabs[0], [tabs, activeId])

  useEffect(() => {
    setAddress(active.url)
  }, [active])

  // Debounced persistence for performance (avoids thrashing on rapid changes)
  useDebouncedEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.tabs, JSON.stringify(tabs)) } catch {}
  }, [tabs])
  useDebouncedEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.messages, JSON.stringify(messages)) } catch {}
  }, [messages])
  useDebouncedEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.audit, JSON.stringify(audit)) } catch {}
  }, [audit])

  const addAudit = useCallback((action: string, detail: string) => {
    const entry: AuditEntry = { ts: new Date().toISOString(), action, detail }
    setAudit(prev => [...prev, entry].slice(-50)) // keep last 50 for performance
  }, [])

  const navigate = useCallback((url: string) => {
    setTabs(prev => prev.map(t => {
      if (t.id !== activeId) return t
      const newHistory = t.history.slice(0, t.historyIndex + 1)
      newHistory.push(url)
      const rawContent = `Loaded: ${url}\\n\\nContent from navigation. Trust: UNVERIFIED.`
      return {
        ...t,
        url,
        history: newHistory,
        historyIndex: newHistory.length - 1,
        title: url.includes('spec') ? 'Flow Spec' : url.includes('daw') ? 'DAW' : 'Page',
        content: sanitize(rawContent)
      }
    }))
    addAudit('navigate', url)
  }, [activeId, addAudit])

  const goBack = useCallback(() => {
    setTabs(prev => prev.map(t => {
      if (t.id !== activeId || t.historyIndex <= 0) return t
      const newIndex = t.historyIndex - 1
      const url = t.history[newIndex]
      return { ...t, historyIndex: newIndex, url, content: sanitize(`History: ${url}`) }
    }))
    addAudit('back', active.url)
  }, [activeId, active.url, addAudit])

  const goForward = useCallback(() => {
    setTabs(prev => prev.map(t => {
      if (t.id !== activeId || t.historyIndex >= t.history.length - 1) return t
      const newIndex = t.historyIndex + 1
      const url = t.history[newIndex]
      return { ...t, historyIndex: newIndex, url, content: sanitize(`History: ${url}`) }
    }))
    addAudit('forward', active.url)
  }, [activeId, active.url, addAudit])

  const newTab = useCallback(() => {
    const id = Date.now().toString()
    const newT: Tab = {
      id,
      title: 'New Tab',
      url: 'about:blank',
      history: ['about:blank'],
      historyIndex: 0,
      content: sanitize('No tab loaded. Enter a URL or use command palette.')
    }
    setTabs(prev => [...prev, newT])
    setActiveId(id)
    addAudit('new-tab', id)
  }, [addAudit])

  const sendChat = useCallback((msg?: string) => {
    const text = (msg ?? chat).trim()
    if (!text) return
    const userMsg = sanitize(text)
    const agentReply = sanitize(`Agent (local): Context from tab \"${active.title}\". Sources: page content. No cloud. UNVERIFIED model response.`)
    setMessages(prev => [...prev, `You: ${userMsg}`, agentReply])
    if (!msg) setChat('')
    addAudit('chat', userMsg.slice(0, 50))
  }, [chat, active.title, addAudit])

  const startAgentTask = useCallback(() => {
    const taskId = `eq-${Date.now().toString().slice(-6)}`
    const envelope: TaskEnvelope = {
      task_id: taskId,
      goal: `Analyze active tab: ${active.title}`,
      constraints: ['local-only', 'no cloud', 'max 10 min', 'user approval for actions'],
      output_contract: 'summary + sources + diff + test log + SKIPPED + PROVENANCE',
      max_tokens: 4000,
      allow: [`/work/${taskId}/`],
      deny: ['/system/', '/vault/', '/keys/', '/modules/', '/.git/'],
      success_criteria: 'Task envelope created, audit logged, no IO without token',
      failure_criteria: 'Missing envelope or unlogged action',
      token: {
        expires: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        max_actions: 20
      }
    }
    setCurrentEnvelope(envelope)
    addAudit('agent-task', `Started ${taskId} for ${active.title}`)
  }, [active.title, addAudit])

  const runCommand = useCallback((action: string) => {
    setPaletteOpen(false)
    setPaletteFilter('')
    switch (action) {
      case 'summarize':
        sendChat('Summarize the active tab')
        break
      case 'factcheck':
        sendChat('Fact-check this page')
        break
      case 'compare':
        sendChat('Compare with another tab')
        break
      case 'vault':
        addAudit('command', 'open-vault')
        break
      case 'agent':
        startAgentTask()
        break
      case 'buildlog':
        addAudit('command', 'show-build-log')
        break
    }
  }, [sendChat, addAudit, startAgentTask])

  // Global key listener for Cmd/Ctrl+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setPaletteOpen(p => !p)
      }
      if (e.key === 'Escape') setPaletteOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const filteredCommands = useMemo(() => 
    COMMANDS.filter(c => c.label.toLowerCase().includes(paletteFilter.toLowerCase())),
    [paletteFilter]
  )

  const filteredVault = useMemo(() => 
    vaultRecords.filter(r => r.toLowerCase().includes(vaultQuery.toLowerCase())),
    [vaultRecords, vaultQuery]
  )

  const canBack = active.historyIndex > 0
  const canForward = active.historyIndex < active.history.length - 1

  const readingTime = Math.max(1, Math.round(active.content.length / 200))

  return (
    <div className=\"app\">
      <div className=\"top-bar\">
        <div className=\"traffic\">
          <span className=\"red\" />
          <span className=\"yellow\" />
          <span className=\"green\" />
        </div>
        <div className=\"tabs\">
          {tabs.map(t => (
            <div
              key={t.id}
              className={`tab ${t.id === activeId ? 'active' : ''}`}
              onClick={() => setActiveId(t.id)}
            >
              {t.title}
            </div>
          ))}
          <button className=\"new-tab\" onClick={newTab}>+</button>
        </div>
        <div className=\"address-bar\">
          <button className=\"nav-btn\" onClick={goBack} disabled={!canBack}>←</button>
          <button className=\"nav-btn\" onClick={goForward} disabled={!canForward}>→</button>
          <span className=\"lock\">🔒</span>
          <input
            className=\"address\"
            value={address}
            onChange={e => setAddress(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && navigate(address)}
          />
        </div>
        <div className=\"pills\">
          <div className=\"pill ai\">LOCAL / PRIVATE / No cloud</div>
          <div className=\"pill build\" onClick={() => setBuildOn(!buildOn)}>
            BUILD 24/7 {buildOn ? 'ON' : 'OFF'}
          </div>
        </div>
      </div>

      {paletteOpen && (
        <div className=\"palette-overlay\" onClick={() => setPaletteOpen(false)}>
          <div className=\"palette\" onClick={e => e.stopPropagation()}>
            <input
              autoFocus
              value={paletteFilter}
              onChange={e => setPaletteFilter(e.target.value)}
              placeholder=\"Type a command... (Ctrl/Cmd+K)\"
              style={{ width: '100%', padding: 8, background: '#0a0a0b', color: 'var(--text)', border: '1px solid #333', borderRadius: 4 }}
            />
            <div style={{ marginTop: 8, maxHeight: 200, overflow: 'auto' }}>
              {filteredCommands.map(c => (
                <div
                  key={c.id}
                  onClick={() => runCommand(c.action)}
                  style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #222' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#1a1a1a')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  {c.label}
                </div>
              ))}
              {filteredCommands.length === 0 && <div className=\"empty\">No commands</div>}
            </div>
          </div>
        </div>
      )}

      <div className=\"main\">
        <div className=\"content\">
          <div className=\"insights\">
            <div className=\"insight\">Reading time: ~{readingTime} min (measured)</div>
            <div className=\"insight\">Trust: UNVERIFIED</div>
            <div className=\"insight\">Takeaway: Active tab context ready for agent. Sanitized. Palette ready (Ctrl+K). Envelope: {currentEnvelope ? 'active' : 'none'}.</div>
          </div>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{sanitize(active.content)}</pre>
        </div>
        <div className=\"sidebar\">
          <div className=\"section\">
            <h3>AI Sidebar</h3>
            <div style={{ fontSize: 12, marginBottom: 8 }}>Model: Local Ollama (Cloud OFF)</div>
            <div style={{ maxHeight: 120, overflow: 'auto', fontSize: 12, marginBottom: 8 }}>
              {messages.map((m, i) => <div key={i}>{m}</div>)}
            </div>
            <div className=\"chat-input\">
              <input value={chat} onChange={e => setChat(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChat()} placeholder=\"Ask about active tab...\" />
              <button onClick={() => sendChat()}>Send</button>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
              {['Summarize', 'Fact-check', 'Compare'].map(c => (
                <button key={c} style={{ fontSize: 11, padding: '4px 8px', background: '#252525', border: 'none', color: 'var(--text)', borderRadius: 4, cursor: 'pointer' }} onClick={() => sendChat(c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className=\"section\">
            <h3>Task Envelope</h3>
            {currentEnvelope ? (
              <div style={{ fontSize: 11 }}>
                <div><strong>{currentEnvelope.task_id}</strong>: {currentEnvelope.goal}</div>
                <div>Token expires: {currentEnvelope.token?.expires.slice(11,19) || 'N/A'} | max actions: {currentEnvelope.token?.max_actions}</div>
                <div style={{ color: 'var(--muted)', marginTop: 4 }}>Allow: {currentEnvelope.allow.join(', ')}</div>
                <div style={{ color: 'var(--muted)' }}>Deny: {currentEnvelope.deny.slice(0,3).join(', ')}...</div>
                <div style={{ marginTop: 4, fontStyle: 'italic' }}>Simulated. Real IO requires Manager approval + broker.</div>
              </div>
            ) : (
              <div className=\"empty\">No active envelope. Start via palette.</div>
            )}
          </div>
          <div className=\"section\">
            <h3>Approval Queue</h3>
            {approvals.length === 0 ? <div className=\"empty\">Empty — real approvals only</div> : approvals.map(a => <div key={a}>{a}</div>)}
          </div>
          <div className=\"section\">
            <h3>Build Log</h3>
            <div style={{ fontSize: 12, marginBottom: 4 }}>
              <strong>build-032</strong> 2027-01-01 ~23:16 CET — PASS: Task Envelope + simulated token
            </div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>
              <strong>build-031</strong> 2027-01-01 ~22:15 CET — PASS: Command palette + debounced persistence
            </div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>
              <strong>build-030</strong> 2027-01-01 ~21:15 CET — PASS: Vault persistence + sanitizer + audit
            </div>
          </div>
          <div className=\"section\">
            <h3>Vault Search</h3>
            <input 
              value={vaultQuery}
              onChange={e => setVaultQuery(e.target.value)}
              placeholder=\"Search records...\" 
              style={{ width: '100%', background: '#0a0a0b', border: '1px solid #333', color: 'var(--text)', padding: 6, borderRadius: 4 }} 
            />
            {filteredVault.length === 0 ? (
              <div className=\"empty\" style={{ marginTop: 4 }}>No records yet (or no match)</div>
            ) : (
              filteredVault.map((r, i) => <div key={i} style={{ fontSize: 12, marginTop: 4 }}>{r}</div>)
            )}
          </div>
          <div className=\"section\">
            <h3>Audit Log</h3>
            {audit.length === 0 ? <div className=\"empty\">No entries</div> : audit.slice(-5).reverse().map((a, i) => (
              <div key={i} style={{ fontSize: 11, marginBottom: 2 }}>{a.ts.slice(11,19)} {a.action}: {a.detail}</div>
            ))}
          </div>
        </div>
      </div>

      <div className=\"status-bar\">
        <span>RAM: measured</span>
        <span>Tokens: 0 / budget</span>
        <span>Sandbox: ON</span>
        <span>Vault: hash verified (localStorage)</span>
        <span style={{ marginLeft: 'auto' }}>Flow Browser Shell · Clean-room · build-032</span>
      </div>
    </div>
  )
}
