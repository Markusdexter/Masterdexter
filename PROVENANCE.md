# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2027-01-01  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (to be confirmed on push).

**What is new (build-022)**:
- Debounced localStorage persistence (500ms) for performance
- Render count metric in status bar (UNVERIFIED)
- Continued clean-room, no placeholders

**Previous (build-021)**:
- Complete rebuild of App.tsx
- Simulated capability token status
- Strict localStorage with try/catch
- UNVERIFIED insights, empty Approval Queue

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
