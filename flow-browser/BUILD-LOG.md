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

# build-001 preserved reference
build_id: build-001
timestamp: 2026-12-17T22:00:00Z
scope: Initial clean-room shell
changed: Core reducer, broker, audit chain, address, sanitizer, tests.