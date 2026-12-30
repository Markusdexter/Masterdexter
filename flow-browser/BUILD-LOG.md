# Flow Browser Build Log

## build-001 — 2026-12-17
Initial clean-room shell: core pure functions (broker, envelope, audit chain, sanitizer, address, shell reducer, persistence, analysis). Honest empty states. Tauri scaffold UNVERIFIED.

## build-008 — 2026-12-30

- **scope**: Smart UI (tabs + measure)
- **changed**: Tabs now show derived hostname titles on navigate. Close buttons on tabs (when >1). Added page-text paste area + Measure button that dispatches SET_PAGE_TEXT (sanitized). Build pill has subtle pulse animation. All from real state; Trust remains UNVERIFIED; queue empty; no fake data.
- **tests_passed**: core.test.mjs + ui.test.mjs (IDs extended, banned markers absent).
- **tests_failed**: 0
- **fixes**: None.
- **evidence**: Title set from URL hostname in shellReduce. Close dispatches CLOSE_TAB. Paste uses existing SET_PAGE_TEXT + sanitize. Pulse pure CSS. Expected: better tab UX + measurable page text without fake AI. Measured: tests green after edit.
- **next**: Visual density if needed; local model proxy once Tauri toolchain on Manager PC; WebView2 proof.
- **status**: PASS (UI more interactive and honest; Tauri binary UNVERIFIED)

Sources for this build: Confirmed Tauri WebView mixed-content / CORS issues with localhost services like Ollama (web search 2026-12-30). No code change based on it yet.
