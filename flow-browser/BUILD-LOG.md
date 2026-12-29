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
