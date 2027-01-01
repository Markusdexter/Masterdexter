# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2027-01-01  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (original Freebuff notice retained).

**What is new (build-025)**:
- Real audit log of user actions persisted in localStorage (tab switch/add/close, messages, renames, URL changes, onboarding)
- Editable address bar (updates tab URL)
- Editable tab titles (double-click)
- Audit panel in sidebar

**Previous (build-024)**:
- Computed reading time using Brysbaert 2019 238 wpm non-fiction average
- Structured UNVERIFIED agent replies
- Dismissible onboarding panel
- Vault Search UI (empty honest)
- Expanded Command Palette actions

**Previous (build-023)**:
- Complete rebuild of App.tsx from placeholder into functional Smart UI shell
- Command Palette, tab management, empty Approval Queue, honest UNVERIFIED insights
- Continued clean-room, no placeholders, debounced persistence

**Previous (build-022)**:
- Debounced localStorage persistence (500ms) for performance
- Render count metric in status bar (UNVERIFIED)

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
