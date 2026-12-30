# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2026-12-30  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (to be confirmed on push).

**What is new**:
- Top bar with tabs, traffic lights, status pills
- Address bar
- Sidebar with chat (stub), approval queue (empty), build log
- Dark luxurious theme matching spec (ink, parchment, brass, emerald)
- No fake data, no placeholders in core logic

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
