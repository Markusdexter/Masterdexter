# Flow Browser — build-001

Private, local-first smart browser shell. Clean-room, zero dependencies.
Not a fork; see PROVENANCE.md.

## Open it
From this directory: `node tools/serve.mjs` then open
http://127.0.0.1:8765/ in a browser. Serving over http lets the shell read
BUILD-LOG.md and use module scripts; opening index.html as a file may
block modules depending on the browser.

## What works in build-001 (real state, no fake controls)
Tabs (new/select/close, back/forward history), address bar (https/http
only, other schemes refused, plain words become a DuckDuckGo search),
sandboxed real page frame or honest "No tab loaded" empty state,
insights from real signals only (host, protocol, measured page-text
words; trust UNVERIFIED), sidebar local measured analysis (no AI model
connected, cloud OFF unless explicit opt-in click), page-text paste with
prompt-injection stripping, approval queue starting empty with real
approve/deny transitions, vault search over real local records or
"No records yet", build log + hash-chained audit, command palette
(Ctrl+K), versioned SHA-256-checked local persistence that refuses
corrupt state.

## Honest limits
No Tauri binary proof: rustc/cargo absent on the build machine,
`src-tauri/` scaffold is UNVERIFIED and uncompiled. No local model
(llama.cpp/Ollama) wired yet; sidebar says so instead of faking answers.
Cross-origin page text cannot be read by the shell; paste it to measure.
Some sites refuse framing and stay blank. Windows WebView2 proof needs
Manager's PC retest.

## Tests
`node --test "tests/*.test.mjs"` — Broker token, envelope, audit chain, sanitizer,
address, shell state, persistence, analysis. Exact counts in BUILD-LOG.md.
