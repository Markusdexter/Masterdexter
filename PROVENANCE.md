# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2026-12-31  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (to be confirmed on push).

**What is new (build-019)**:
- Complete functional App.tsx replacing placeholder
- Persistent tabs, messages, build logs via localStorage
- Command palette with filter and actions
- In-page search with live hit count and highlight
- Copy URL + rename tab
- Message timestamps + live clock
- Empty approval queue and honest UNVERIFIED labels
- Dark luxurious theme maintained (ink #0A0A0B, parchment, brass #C9A86A, emerald, amber)
- No fake data, no placeholders in interactive logic

**Previous (build-018)**:
- Copy URL button and palette action (honest clipboard feedback)
- Rename tab action
- Local page search with hit count
- Message timestamps
- History persistence

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
