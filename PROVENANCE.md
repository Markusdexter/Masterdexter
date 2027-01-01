# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2027-01-01  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (original Freebuff notice retained).

**What is new (build-026)**:
- Real audit log of user actions persisted in localStorage (tab switch/add/close, messages, renames, URL changes, onboarding)
- Editable address bar (updates tab URL on blur/enter)
- Editable tab titles (double-click to edit)
- Audit panel in sidebar (newest first)

**Previous (build-025 claim)**:
- Features were described in progress but not fully present in App.tsx; this iteration makes them real.

**Previous (build-024)**:
- Computed reading time using Brysbaert 2019 238 wpm non-fiction average
- Structured UNVERIFIED agent replies
- Dismissible onboarding panel
- Vault Search UI (empty honest)
- Expanded Command Palette actions

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
