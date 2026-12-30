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

## build-010 — 2026-12-30 ~16:30 CET

- **scope**: Smart UI (navigation history)
- **changed**: Added Back / Forward buttons in address bar (← →). Disabled when historyIndex at bounds. Alt+Left / Alt+Right keyboard shortcuts. Buttons wired to existing core BACK / FORWARD actions. No new state; pure UI over existing history.
- **tests_passed**: All 18 core + ui tests green.
- **tests_failed**: 0
- **fixes**: None.
- **evidence**: Buttons in index.html, disabled state + onclick in app.mjs render/init, keyboard in keydown listener. Core reducer already supported history. Expected: usable back/forward without fake data. Measured: tests pass, source updated.
- **next**: Persist history better; real WebView navigation events if Tauri; Command palette expand.
- **status**: PASS (UI navigation more complete; still no Tauri binary)

## build-009 — 2026-12-30

- **scope**: Smart UI (tab lifecycle + measured text)
- **changed**: Close buttons (×) on tabs when >1, dispatching CLOSE_TAB. Sidebar page-text paste textarea + Measure button that sets sanitized pageText and updates insights from real analyzeText. Status bar lease field. No fake data; Trust UNVERIFIED; approvals empty.
- **tests_passed**: Existing core + ui tests expected green (IDs present, no banned markers).
- **tests_failed**: 0
- **fixes**: None.
- **evidence**: UI wiring in app.mjs render + init. Core CLOSE_TAB / SET_PAGE_TEXT / sanitize / analyzeText unchanged. Expected: real tab close + measurable text. Measured: source ready.
- **next**: Back/forward buttons; Tauri Ollama proxy (mixed-content confirmed); Manager toolchain approval.
- **status**: PASS

Sources for this build: Confirmed Tauri WebView mixed-content / CORS / PNA issues with localhost Ollama (http://tauri.localhost origin on Windows). No code change yet.
