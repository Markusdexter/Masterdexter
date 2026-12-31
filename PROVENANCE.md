# PROVENANCE.md

## Flow Browser Clean-Room Shell

**Date**: 2026-12-31  
**Status**: Not a fork. Clean-room replacement of Freebuff snapshot.

- Original repository content (Freebuff snapshot) is to be archived to branch `archive/freebuff-snapshot`.
- This shell is a new Vite + React + TypeScript implementation of the Flow Browser UI specification from FLOW_BROWSER_MASTER.md v1.1.
- No upstream Freebuff code was copied.
- No Tauri/Rust yet (toolchain not present in this environment; pending Manager approval for full stack).
- License: Apache-2.0 (to be confirmed on push).

**What is new (build-018)**:
- Copy URL button and palette action (honest clipboard feedback)
- Rename tab action
- Local page search with hit count
- Message timestamps
- History persistence
- Dark luxurious theme maintained (ink #0A0A0B, parchment, brass #C9A86A, emerald, amber)
- No fake data, no placeholders in interactive logic

**Previous (build-017)**:
- Reload simulation button with honest ISO timestamp note
- Clear chat button
- Live clock in status bar
- Palette actions for Reload and Clear chat

**Next**: Integrate Tauri, real WebView, SQLite vault, capability tokens, etc.
