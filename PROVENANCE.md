# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2027-01-02  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (original Freebuff notice retained).

**What is new (build-034)**:
- Debounced content line filter (200ms) to avoid excessive recomputes on typing
- Measured filter computation time (ms) displayed in Smart Insights and status bar
- Pure useMemo for filter + useEffect for timing (no side-effects in memo)
- All previous security, audit, keyboard, and local context features retained

**Previous (build-033)**:
- Expanded local sanitizer with 8 common prompt-injection patterns (OWASP LLM01 relevant)
- Live stripped-pattern count in Smart Insights
- Security scan action (palette + chip) that audits and replies with scan result
- Export audit log to clipboard
- Status bar security indicator

**Previous (build-029)**:
- Full App.tsx replacement of placeholder with complete interactive shell
- Local content sanitizer (strips prompt-injection phrases before display and in agent replies)
- All previously described features now actually present in source: keyboard shortcuts, nav buttons, word count + reading time, content line filter, copy URL, clear/export chat, task envelope stub, expanded palette, onboarding, audit panel, vault search empty, status bar metrics

**Previous (build-028)**:
- Structured local context appended to every agent reply (open tabs, active title/URL, word count, reading time, message count)
- Clear chat and Export chat (clipboard) actions with full audit logging
- Task envelope stub response for "start agent task" (UNVERIFIED, no fake execution)
- Message count in status bar
- Expanded command palette actions
- Minor keyboard closeTab signature fix

**Previous (build-027)**:
- Keyboard navigation for tabs (Ctrl/Cmd+T/W/1-9/Tab)
- Next/prev tab buttons in top bar
- Real word count metric (alongside 238 wpm reading time)
- Local content line filter search
- Copy URL button with audit
- Additional memoization and palette actions

**Previous (build-026)**:
- Real audit log of user actions persisted in localStorage (tab switch/add/close, messages, renames, URL changes, onboarding)
- Editable address bar (updates tab URL on blur/enter)
- Editable tab titles (double-click to edit)
- Audit panel in sidebar (newest first)

**Previous (build-025 claim)**:
- Features were described in progress but not fully present in App.tsx; prior iteration made them real.

**Previous (build-024)**:
- Computed reading time using Brysbaert 2019 238 wpm non-fiction average
- Structured UNVERIFIED agent replies
- Dismissible onboarding panel
- Vault Search UI (empty honest)
- Expanded Command Palette actions

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc. Continue hourly loop with Smart UI focus.
