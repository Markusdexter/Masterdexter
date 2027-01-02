# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2027-01-02  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (original Freebuff notice retained).

**What is new (build-036)**:
- Structured Agent task envelope stub: startTask populates Approval Queue with pending item
- Approve/Deny buttons update status and append to audit log
- Structured local agent replies with context and UNVERIFIED labels
- Full polished interactive shell consolidating prior features

**Previous (build-035)**:
- Filter match ratio percentage with visual progress bar in insights

**Previous (build-034)**:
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

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc. Continue hourly loop.
