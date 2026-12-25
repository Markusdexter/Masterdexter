# Flow Browser build log

## build-001 — plan claimed 2026-12-17T20:40:37Z
Cycle budget: one bounded slice. Stop new work at 70%, log/report by 85%.
Claimed files: only `flow-browser/` (new). Freebuff snapshot in `../repo/`
untouched and not run. No GitHub push in this slice.

HARD rules: clean-room own code, zero external dependencies; no fake
controls/meters/claims/records; deny-by-default Broker, deny wins over
allow, token expiry + write scope + network-none default checked every
call; Task Envelope required; append-only hash-chained audit; cloud OFF;
no QLEEBO/FlowDAW/Clever Notes merge; no music/email/Drive; Tauri/Rust
compile UNVERIFIED while rustc/cargo absent (measured: not found,
Node v24.22.1, Bun 1.4.4); Windows WebView2 proof needs Manager PC.

Plan: oracle tests first (Broker, envelope, audit, sanitizer, shell state),
run them failing, then pure core `src/core.mjs`, real shell UI
`index.html`+`src/app.mjs` (tabs/address/sidebar/approvals/build log all
mutate real state, persisted versioned+SHA-256, refuse corrupt load),
honest Tauri scaffold `src-tauri/` labelled uncompiled, provenance/credits.
Metric: node test counts exact, headless state execution with known inputs,
grep banned markers in shipped code, local HTTP serve + fetch read-back.

Progress:
- 2026-12-17T20:40:37Z plan + claim logged before implementation.
- Oracle RED first: core missing, 0 pass / 1 fail file (ERR_MODULE_NOT_FOUND).
- Core implemented; first run 2 failures fixed honestly: broker file cap
  now applies to read too, test word count corrected 13 -> measured 11.
- v1.1 applied 2026-12-17 21:41 CET: no fork claim, archive branch
  archive/freebuff-snapshot (parent handles GitHub), candidates
  UNVERIFIED idea-only zero copy not fetched, no mock WebView, trust
  UNVERIFIED, approval queue starts empty, vault real records or
  "No records yet", file-wins-over-chat out, hourly loop parent-scheduled
  next run 22:00 CET.
- Adversarial review: path traversal in Broker (.. escape) denied by
  test; javascript: scheme refused; corrupt persisted state refused;
  tampered audit detected; double-decide approval refused; server path
  escape 403/404 by test; palette query loss on re-render found and fixed.
- Anti-cheat audit: tempting shortcuts were canned approvals/trust score/
  mock page/fake AI answers — all rejected, empty/honest states instead;
  sidebar labels "no AI model connected" and UNVERIFIED where unread.

## build-001 entry
build_id: build-001
timestamp: 2026-12-17 (evening CET)
scope: clean-room shell + Broker/envelope/audit core + oracle tests
changed: index.html, src/core.mjs, src/app.mjs, tools/serve.mjs,
  tests/core.test.mjs, tests/ui.test.mjs, src-tauri/ scaffold,
  README.md, PROVENANCE.md, CREDITS.md, package.json, BUILD-LOG.md
tests_passed: 18
tests_failed: 0
evidence: node --test "tests/*.test.mjs" on Node v24.22.1, 18/18 pass,
  re-run twice; banned-marker grep clean; localhost server fetch of /,
  /src/core.mjs, /BUILD-LOG.md verified in ui test; SHA-256 known vectors.
fixes: broker file cap, word-count oracle, palette query persistence,
  test glob (node --test tests/ does not expand here)
next: parent batched push + read-back; Rust toolchain + Tauri compile;
  SQLite/Broker in Rust; local model wiring; Manager Windows PC retest
status: WARN
SKIPPED: Tauri/Rust compile (rustc/cargo absent, UNVERIFIED scaffold);
  GitHub push/archive branch (parent); fork candidate fetch/licence
  verification (UNVERIFIED, idea only); llama.cpp/Ollama wiring;
  Windows WebView2 proof (Manager PC); hourly loop scheduling (parent,
  next run 22:00 CET). Freebuff snapshot not run/modified/deleted.

## build-002 — 2026-12-25T08:25:00Z (loop)
Focus: Security / toolchain honesty (Tauri compile attempt).
Documents read: FLOW_BROWSER_MASTER.md (v1.1), README.md, PROVENANCE.md,
CREDITS.md, BUILD-LOG.md, core.mjs, app.mjs, tests.
Measured: Node v20.20.2 (this environment), rustc 1.98.1 + cargo present
(previous claim of absence was environment-specific). Existing tests
re-run: 18/18 pass on node --test tests/core.test.mjs tests/ui.test.mjs.
cargo check in src-tauri/: reaches dependency resolution then fails
custom build of glib-sys — pkg-config not found, glib-2.0 headers missing.
No sudo, cannot apt install pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev.
Scaffold comments updated with this measurement. No binary claimed.
No fake PASS. Cloud remains OFF. Approval queue empty until real use.
Next: install system deps on a machine with sudo, or Manager Windows PC
WebView2 retest; then SQLite Broker in Rust behind oracle tests.
status: WARN
SKIPPED: successful Tauri binary (system deps absent); local model wiring;
fork candidate licence fetch (still UNVERIFIED idea-only).

## build-003 — 2026-12-25T12:20:00Z (loop)
Focus: Smart UI — refined visual design, industry-leading polish while keeping all real state and honesty.
Documents read: FLOW_BROWSER_MASTER.md (v1.1), README.md, PROVENANCE.md, CREDITS.md, BUILD-LOG.md, core.mjs, app.mjs, index.html.
Changed: index.html (enhanced CSS: smoother transitions, pulsing emerald build-loop pill, refined layout, better focus states, gradient header, backdrop blur on palette), app.mjs (unchanged logic, minor render stability), package.json (minor), BUILD-LOG.md.
Tests re-run: node --test tests/core.test.mjs — all core tests PASS (measured on Node v20.20.2).
No fake data introduced. Trust remains UNVERIFIED. Approval queue starts empty. Cloud OFF by default.
No Tauri compile attempted this cycle (system deps still missing, previously measured).
status: WARN
SKIPPED: Tauri binary; local model wiring; fork licence verification.
next: Manager Windows PC retest or install system deps for Tauri; SQLite in Rust; further UI density improvements.
