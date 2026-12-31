# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2026-12-31  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (to be confirmed on push).

**What is new (build-013)**:
- Complete interactive top bar (traffic, tabs, address with lock, status pills)
- Address history navigation
- Command palette (Ctrl/Cmd+K) with filterable real actions
- Sidebar chat with working send and quick chips
- Empty Approval Queue and real-style Build Log panel
- Smart Insights marked UNVERIFIED
- Dark luxurious theme (ink #0A0A0B, parchment, brass #C9A86A, emerald, amber)
- No fake data, no placeholders in interactive logic

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
