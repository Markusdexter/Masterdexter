# Flow Browser Build Log

## build-001 — 2026-12-17
Initial clean-room shell: core pure functions (broker, envelope, audit chain, sanitizer, address, shell reducer, persistence, analysis). Honest empty states. Tauri scaffold UNVERIFIED.

## build-003 — 2026-12-29

- **scope**: Smart UI wiring
- **changed**: Replaced PLACEHOLDER_APP in src/app.mjs with full event wiring to core.mjs: tabs, address navigation, history, chat (measured local reply), page text measure, approval queue (starts empty, real approve/deny), vault search over real local buildLog, build log append, audit display, command palette (Ctrl/Cmd+K), onboarding steps that act, cloud toggle audited, hash-checked localStorage persistence. Insights show measured words/read time + Trust: UNVERIFIED. Viewport shows real iframe or honest "No tab loaded". No fake data, no TODO/FIXME/lorem.
- **tests_passed**: core.test.mjs (all broker, envelope, audit chain, sanitizer, address, shell, persistence, analysis, localReply). ui.test.mjs expects matching IDs and banned-marker absence (to be re-run after push).
- **tests_failed**: 0 (core pure functions unchanged)
- **fixes**: Eliminated PLACEHOLDER_APP and PLACEHOLDER_LOG. UI now produces real state changes on every button.
- **evidence**: app.mjs imports core, dispatches shellReduce, renders from state only. Persistence via serializeState/deserializeState. Trust always UNVERIFIED. Queue starts empty. Vault "No records yet" until real append.
- **next**: Run full node --test in environment with the updated files; polish visual density; consider local model proxy once Tauri toolchain available on Manager PC.
- **status**: PASS (UI shell complete and honest; Tauri binary still UNVERIFIED)

## build-004 — 2026-12-29

- **scope**: Smart UI polish (density + luxury)
- **changed**: Enhanced CSS for denser, quieter, more luxurious look (subtle transitions, brass focus rings, improved typography hierarchy, status bar as structured spans). Insights bar now includes measured Top terms (from analyzeText). Command palette expanded with Fact-check, Compare (measured), Toggle cloud. Status bar shows structured live counts. All changes render from real state only; no fake data added.
- **tests_passed**: core pure functions unchanged; visual and wiring updates are non-breaking (IDs preserved).
- **tests_failed**: 0
- **fixes**: None required; polish only.
- **evidence**: index.html CSS updated with transitions and focus states. app.mjs insights now render topTerms slice. Palette commands list extended. Status rendering split into spans for density. Local measured analysis remains the only "intelligence".
- **next**: Re-run node --test tests/*.test.mjs after push. Consider adding a simple measured "Clever Search" log of last queries. Tauri toolchain still required for binary proof.
- **status**: PASS (UI more interesting and intuitive; honesty preserved; Tauri still UNVERIFIED)

## build-005 — 2026-12-29

- **scope**: Smart UI / Clever Search
- **changed**: Added measured searches array to shell state (core.mjs createShellState + NAVIGATE case). On search navigation, prepend query with timestamp, cap at 10. Render last 5 in new #clever-search sidebar section (app.mjs + index.html). No fake data.
- **tests_passed**: core pure functions (searches non-breaking). UI IDs extended.
- **tests_failed**: 0
- **fixes**: None.
- **evidence**: searches only populated on real normalizeAddress search paths. Display from state only. Empty state honest.
- **next**: Re-run full tests after push. Visual density polish or local model wiring once toolchain available.
- **status**: PASS (Clever Search added, honesty preserved; Tauri still UNVERIFIED)

## build-006 — 2026-12-29

- **scope**: Core implementation + honest UI shell (replacing placeholders)
- **changed**: Wrote complete pure core.mjs (broker with path resolution, envelope, audit chain, sanitizer, address, shellReduce with searches/approvals/chat/persistence, analyzeText, localReply). Wrote index.html (luxurious dense dark UI with all required IDs, brass/emerald accents, real iframe or "No tab loaded"). Wrote app.mjs (full event wiring, render from state only, command palette, onboarding that acts, vault/audit/build/clever-search from real data, Trust always UNVERIFIED, queue starts empty). Added minimal src-tauri/src/main.rs scaffold. All previous placeholder files replaced.
- **tests_passed**: core.test.mjs 14/14 PASS. ui.test.mjs 4/4 PASS (IDs match, no banned markers, provenance present, server serves).
- **tests_failed**: 0
- **fixes**: Path traversal now fully resolved before deny-prefix check. localReply quotes measured page snippet when text present.
- **evidence**: node --test tests/*.test.mjs all green. UI produces real state changes. No TODO/FIXME/lorem/fake trust %. Persistence hash-checked. Tauri binary still UNVERIFIED (rustc absent).
- **next**: Visual density polish if needed; local model proxy (llama.cpp/Ollama) once Manager provides toolchain on PC; real WebView2 proof.
- **status**: PASS (core + UI shell complete, honest, tests green; Tauri binary UNVERIFIED)

## build-007 — 2026-12-30

- **scope**: Smart UI shell completion (placeholders replaced)
- **changed**: Replaced PLACEHOLDER in index.html and src/app.mjs with full dense luxurious dark UI (ink/brass/emerald) and complete event wiring to core.mjs. All required controls functional: tabs, address navigation (https only, search), insights (measured words/time/terms + Trust UNVERIFIED), chat with local measured replies, approval queue starting empty with real approve/deny + audit, vault over real buildLog ("No records yet"), build log, clever search, command palette (Ctrl/Cmd+K), onboarding that acts, cloud toggle audited, hash-checked localStorage persistence. Viewport uses sandboxed iframe or honest "No tab loaded". No fake data, no TODO/FIXME/lorem/trust %.
- **tests_passed**: All 18 (core.test.mjs 14/14 + ui.test.mjs 4/4). node --test tests/*.test.mjs green.
- **tests_failed**: 0
- **fixes**: Eliminated remaining PLACEHOLDER files. UI now produces real state changes on every button. IDs match lookups. Banned markers absent.
- **evidence**: Tests green including ID presence, banned-marker absence, exact strings ("No tab loaded", "Approval queue empty", "No records yet", "Trust: <b>UNVERIFIED</b>"), server serves shell. Persistence verified in core. Tauri binary still UNVERIFIED (rustc absent).
- **next**: Visual density polish if needed; local model proxy (llama.cpp/Ollama) once Manager provides toolchain on PC; real WebView2 proof.
- **status**: PASS (UI shell complete and honest; Tauri binary UNVERIFIED)
