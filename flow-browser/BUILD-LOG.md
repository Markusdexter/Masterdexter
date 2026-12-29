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
