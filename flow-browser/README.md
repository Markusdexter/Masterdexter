# Flow Browser

Private, local-first smart browser shell. Clean-room, zero dependencies.
Not a fork; see PROVENANCE.md. Hourly build log: BUILD-LOG.md.

## Open it
From this directory: `node tools/serve.mjs` then open
http://127.0.0.1:8765/ in a browser. Serving over http lets the shell read
BUILD-LOG.md and use module scripts; opening index.html as a file may
block modules depending on the browser. The server is localhost-only,
GET/HEAD only, and refuses paths outside this directory.

## What works (real state, no fake controls)
Tabs (new/select/close, back/forward history), address bar (https/http
only, other schemes refused, credentials, tracker and sensitive
(token/password/secret/api-key/session) parameters stripped with a
notice — signed links needing their token will not work, disclosed not silent,
plain words become a DuckDuckGo search — that search leaves the device),
sandboxed real page frame or honest "No tab loaded" empty state,
insights from real signals only (host, protocol, measured page-text
words; trust UNVERIFIED), sidebar local measured analysis (no AI model
connected; term counts, not understanding), page-text paste with
prompt-injection stripping, approval queue starting empty with real
approve/deny transitions, vault search over real local shell records or
"No records yet", build log + hash-chained audit, command palette
(Ctrl+K, Enter runs first match; Enter also submits vault/approval/
log inputs), framed pages get no referrer (`referrerpolicy=no-referrer`)
with an honest loading/load-event status line (a load event is not
proof of content — frame-refusing sites can stay blank), versioned SHA-256-checked local persistence that refuses
corrupt state.

Pure cores with oracle tests, not all UI-wired yet: capability Broker
(deny wins, expiry every call), approval Actor lease (max 10 min / 20
actions, sensitive kinds need approval), Task Envelope (mandatory
summary+sources+diff+testLog+SKIPPED+PROVENANCE, PASS forbidden with
skips), strict audit chain, read-only vault reader, sanitizer, measured
local-AI limits, URL policy.

## Honest limits
- Approving validates a Task Envelope and issues a real Broker token
  (10 min, network none, write only in the task work scope), held in
  memory only and never persisted (reload loses it); approving alone
  executes nothing. Live growth caps (hour-24) refuse honestly at the
  reload limits (200 tabs / 20k messages, approvals, build-log, audit /
  1k history per tab) instead of silently evicting evidence. Audit
  export/archive (hour-25) is the remedy at the audit cap: export is a
  pure, self-verifying JSON download (chain + head/count anchor +
  digest; tamper/truncation detectable), and archive only replaces
  exactly the exported head+count, seeding the new chain with that
  anchor. The shell cannot prove the download was saved — archiving is
  the user's assertion they kept it, labelled in the UI. History export (hour-31) downloads tab-history URLs only (no page
text/messages/approvals/audit), re-redacted at export, digest-
verified; full URLs include search queries, labelled in the UI.
History verify (hour-35) checks a saved history export pasted or
file-picked (digest + every URL redacted, size refused before
reading) and states its relation to current tab history —
verify-only, never imported or restored. Vault export (hour-39, core
only: the shell has no vault store yet) is redacted
metadata only — id/kind/createdAt/title+text lengths, never record
text or titles — digest-verified, verify refuses content fields even
with a recomputed digest. Vault verify (hour-43) checks a saved vault
export pasted or file-picked (size refused before reading) standalone
— verify-only, never imported, no live-vault relation claimed.
Bookmarks store (hour-59) bookmarks the active tab into a local
persisted records envelope (corrupt refused whole; title is the
hostname so search queries never enter it; add/remove audited by id
only, URL/title never in audit; dedupe is a no-op). Bookmarks
export (hour-45) exports user-curated url+title re-redacted (userinfo/sensitive
params/fragment stripped, redacted count disclosed+digested,
URL-like titles collapsed to hostname), digest-verified; verify
refuses secret-bearing URLs/extra fields/duplicates even with a
recomputed digest. Bookmarks verify (hour-47) checks a saved
bookmarks export pasted or file-picked (size refused before reading)
and discloses the redacted-URL count plus its relation to current
bookmarks — verify-only, never imported; the count is
exporter-asserted and digest-covered, not independently provable.
Records export-all (hour-49 core, hour-58 export button) bundles
the audit, history, bookmarks and vault-metadata section exports into
one file, all-or-nothing at one export instant; verify re-checks
every section with its own verifier plus bundle entries/digest, so
missing/extra/stale sections and section forgery are refused even
with recomputed digests. Records verify (hour-53) checks a saved
bundle pasted or file-picked (bundle-size cap refused before
reading) standalone and discloses per-section entry counts —
verify-only, never imported, no live-state relation claimed. The
shell has no vault store yet, so the export button writes that
section honestly empty (0 entries, disclosed in the UI) while
bookmarks are the real store;
cloud ON refuses the whole bundle, never a partial file. Digest
is tamper-evidence, not a signature.
Verify pasted
or file-picked export (hour-26/28; file size refused before reading)
checks a saved export (digest + chain + anchors) and
states its relation to the current chain — verify-only, never merged
or restored into live evidence. Sensitive-action
  requests (hour-27: download/upload/delete/send/buy/sign-in/fill-form,
  word-boundary heuristic over the request text) require a written plan
  (what, where, how to undo) before they enter the queue — refused at
  core without one; the card shows SENSITIVE + plan, plan text never
  enters the audit log, and approving/Run never executes the sensitive
  action in this web shell. A separate
  Run click (hour-23) executes exactly one
  bounded Actor action — local measured analysis of the active tab's
  saved page text through lease+Broker gates — and records a WARN
  result (summary+sources+diff+testLog+SKIPPED+PROVENANCE); no file is
  written (web shell has no filesystem) and the diff says so. Token is
  consumed by the run; reload cannot re-run.
- The cloud toggle connects no service: it flips a flag, pill and audit
  entry only. Cloud is OFF by default; a web search leaves the device
  to DuckDuckGo regardless of the toggle — the pill, address placeholder
  and a send-time notice all say so, and the audit/approval/chat records
  store origin+path only, never the search query. The search URL itself
  persists in local tab history like ordinary browser history; there is
  no private/no-history mode yet.
- No Tauri binary proof: rustc/cargo absent on the build machine,
  `src-tauri/` scaffold is UNVERIFIED and uncompiled.
- No local model (llama.cpp/Ollama) wired; sidebar says so instead of
  faking answers. Cross-origin page text cannot be read by the shell;
  paste it to measure. Some sites refuse framing and stay blank.
- All D1-D19 audit defects are fixed and pinned as FIXED assertions in
  tests/allfunctions.test.mjs (D7 onboarding label/dismiss-persistence
  fixed hour-21; D4 address drafts per-tab, memory-only, hour-20).
  That is not a finished browser: Actor execution is one bounded local
  analysis action only (no sensitive/web actions, no filesystem), and
  Tauri/Rust and a local model remain unwired/absent above, and Windows WebView2 proof
  needs Manager's PC retest.

## Tests
`node --test "tests/*.test.mjs"` — Broker, Actor, envelope, audit,
vault, sanitizer, local-AI limits, URL policy, history, shell state,
all-functions audit, closeout verifier (incl. real-HTTP serve smoke).
Exact counts in BUILD-LOG.md; former defect pins now assert the fixed
behaviour so regressions fail loudly.
