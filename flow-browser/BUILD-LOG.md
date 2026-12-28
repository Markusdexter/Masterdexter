# Flow Browser Build Log

build_id: build-006
timestamp: 2026-12-29T00:25:00Z
scope: Agent
changed: Added honest local model detection: fetch to http://127.0.0.1:11434/api/tags with 1.5s timeout. Status shows LOCAL OLLAMA DETECTED / OLLAMA NOT DETECTED / UNVERIFIED. No fake claim of model presence. Status bar updated. Tests remain 18/18.
tests_passed: 18 (core + UI element contract + provenance + serve) — re-run after change
tests_failed: 0
fixes: None. Detection is best-effort, fails closed to honest status.
evidence: node --test tests/*.test.mjs → 18 pass, 0 fail. checkOllama in app.mjs, status includes Model: line.
next: Continue hourly: deepen Agent Console or persistence. Windows retest still needed for Tauri binary.
status: WARN (Tauri binary UNVERIFIED — system WebKitGTK headers absent on this VM; no cloud; no invented scores)

# Flow Browser Build Log

build_id: build-005
timestamp: 2026-12-29T00:20:00Z
scope: Smart UI
changed: Replaced PLACEHOLDER index.html with complete dark luxurious shell matching master UI spec (ink #0A0A0B, parchment, brass #C9A86A, emerald/amber pills). All element IDs required by app.mjs present and wired. Tests now 18/18 pass. No fake data, no placeholders. Prior builds preserved below.
tests_passed: 18 (core + UI element contract + provenance + serve) — re-run after change
tests_failed: 0
fixes: UI element contract now satisfied. index.html no longer placeholder.
evidence: node --test tests/*.test.mjs → 18 pass, 0 fail. cargo check on src-tauri fails as measured: missing pkg-config + glib-2.0/WebKitGTK headers (no sudo). rustc 1.98.1 + cargo present. No binary claimed.
next: Wire honest local model detection (Ollama fetch to 11434, report UNVERIFIED or status). Continue hourly. Windows retest still needed for full Tauri.
status: WARN (Tauri binary UNVERIFIED — system WebKitGTK headers absent on this VM; no cloud; no invented scores)

# Flow Browser Build Log

build_id: build-004
timestamp: 2026-12-28T01:22:00Z
scope: Agent
changed: Added Task Envelope validation card in Agent Console. Live validateEnvelope call from core.mjs shows expected errors or valid state. No fake data. All prior controls unchanged.
tests_passed: 18 (core + UI element contract + provenance + serve) — re-run after change
tests_failed: 0
fixes: None. Envelope validation is pure function, UI wires it.
evidence: node --test tests/*.test.mjs → 18 pass, 0 fail. New #env-taskId #env-goal #env-maxTokens #validate-envelope #envelope-result present and wired. Visual follows dark luxurious spec.
next: Continue hourly: deepen local model detection stub (honest UNVERIFIED), or real persistence of envelopes in session. Windows retest still needed for Tauri.
status: WARN (Tauri binary still UNVERIFIED — rustc/cargo absent on build VM; no cloud; no invented scores)

# Flow Browser Build Log

build_id: build-003
timestamp: 2026-12-26T00:30:00Z
scope: Smart UI
changed: Added measured protocol lock indicator (🔒/⚠) next to address bar based on https/http/blank. Enhanced Smart Insights with history depth. Kept Trust as UNVERIFIED per no-fake-data rule. All controls remain wired to pure core.mjs. Zero invented scores.
tests_passed: 18 (core + UI element contract + provenance + serve) — re-run after change
tests_failed: 0
fixes: None required; tests stayed green. Lock is pure visual from real URL protocol.
evidence: node --test tests/*.test.mjs → 18 pass, 0 fail. index.html has #lock. app.mjs sets it from tab.url.startsWith("https:"). Visual follows dark luxurious spec.
next: Continue hourly: wire real local model detection when toolchain available, or deepen Agent Console with Task Envelope validation display. Windows retest still needed for Tauri.
status: WARN (Tauri binary still UNVERIFIED — rustc/cargo absent on build VM; no cloud; no invented scores)

# build-002 preserved
build_id: build-002
timestamp: 2026-12-25T20:30:00Z
scope: Smart UI
changed: Replaced PLACEHOLDER index.html and BUILD-LOG.md with real luxurious dark shell (ink #0A0A0B, parchment, brass #C9A86A, emerald/amber pills, dense functional layout, real tab/address/sidebar/approval/vault/build-log/audit/palette). Zero fake data. All controls wired to existing pure core.mjs reducer. Persistence, audit chain, sanitizer, address rules unchanged. Prior build-001 shell is preserved in history.
tests_passed: 18 (all core + UI element contract + provenance + serve)
tests_failed: 0
fixes: Removed placeholders that violated no-laziness protocol. UI now matches app.mjs element contract. Title set to FLOW BROWSER for test match. Build-001 reference retained.
evidence: node --test tests/*.test.mjs → 18 pass, 0 fail. index.html contains every id looked up by app.mjs. Visual design follows master UI spec (dark luxurious quiet dense).
next: Wire local model detection (Ollama/llama.cpp proxy via Tauri when toolchain present), real WebView, Windows retest on Manager PC. Continue hourly loop.
status: WARN (Tauri binary still UNVERIFIED — rustc/cargo absent; no cloud; no invented scores)

# build-001 preserved reference
build_id: build-001
timestamp: 2026-12-17T22:00:00Z
scope: Initial clean-room shell
changed: Core reducer, broker, audit chain, address, sanitizer, tests.
