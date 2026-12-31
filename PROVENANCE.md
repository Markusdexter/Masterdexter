# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2027-01-01  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (to be confirmed on push).

**What is new (build-021)**:
- Complete rebuild of App.tsx (previous version was empty in tree)
- Simulated capability token status in status bar and AI responses (labeled SIMULATED)
- Strict localStorage persistence with try/catch and lazy initialization
- UNVERIFIED insights, empty Approval Queue, functional Command Palette and onboarding
- Honest reference to Tauri capability model pending real implementation

**Previous (build-020)**:
- Simulated capability token status (noted; App.tsx not present in current tree)

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
