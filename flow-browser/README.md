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
  the user's assertion they kept it, labelled in the UI. History export (hour-31/67) downloads history records only (URL,
hostname title, visit count, first/last visited; no page text/
messages/approvals/audit), re-redacted at export, digest-verified;
full URLs include search queries, labelled in the UI. Older
tab-history exports are refused by verify (format break, hour-67).
History store (hour-63) records each successful navigation into the
persisted records envelope (title is the hostname; credentials,
sensitive parameters and fragments never stored; search queries remain
in search URLs like tab history; back/forward do not count as new
visits). The History list opens/removes records and clears all records
(tab back/forward history untouched); remove/clear are audited by id
only, visits add no audit entry beyond the navigate entry, and Vault
Search includes real history records, and the history export +
records-bundle history section carry these records (hour-67).
History verify (hour-35/67) checks a saved history-records export
pasted or file-picked (digest + every URL redacted, size refused
before reading) and states its relation to current history records —
verify-only, never imported or restored. Vault notes store (hour-60) saves local notes into the
persisted records envelope (injection lines stripped, add/remove
audited by id only, dedupe no-op, searchable in Vault Search).
Vault export (hour-39) is redacted
metadata only — id/kind/createdAt/title+text lengths, never record
text or titles — digest-verified, verify refuses content fields even
with a recomputed digest. Vault verify (hour-43) checks a saved vault
export pasted or file-picked (size refused before reading)
— verify-only, never imported; states relation to current vault notes.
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
Records export-all (hour-49 core, hour-58 export button, hour-81
v2) bundles the audit, history, bookmarks, vault-metadata and
download-plans (planned only, never downloaded) section exports into
one file, all-or-nothing at one export instant; verify re-checks
every section with its own verifier plus bundle entries/digest, so
missing/extra/stale sections and section forgery are refused even
with recomputed digests. Records verify (hour-53) checks a saved
bundle pasted or file-picked (bundle-size cap refused before
reading) standalone and discloses per-section entry counts —
verify-only, never imported, no live-state relation claimed; legacy
v1 bundles (no download-plans section) still verify and are labelled
as such. The
bookmarks and vault metadata are the real stores (vault text/titles
never in the file);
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
  persists in local tab history like ordinary browser history.
  Private (no-history) mode (hour-69) is a memory-only session:
  while ON, navigations record no history visit and no shell state
  is persisted (tab URLs, search queries, audit, messages, page
  text stay in memory), saved-records changes and all exports are
  refused, and exiting or reloading discards the session and
  restores the pre-private state. It does not hide browsing from
  sites or the network — searches still leave the device, and the
  pill/status say so.
  Per-tab private tabs (hour-83): "+ Private tab" opens a memory-only
  tab beside normal tabs. It never enters shell state, so its
  navigations record no history visit, audit entry or persisted tab;
  closing it, reloading, or toggling global Private discards it.
  Normal tabs keep recording beside it. While a private tab is
  active, chat, page-text save, approvals, bookmarks, vault, history
  changes, download plans and exports are refused; private search
  titles never carry the query, and searches still leave the device.
  Cap 20 private tabs, no silent eviction.
  Reopen closed tab (hour-85): closing a normal tab keeps its
  address + back/forward history in a memory-only stack (max 10;
  discarding the oldest is shown, never silent) and "Reopen closed
  tab (n)" restores it as a new tab with working back/forward.
  Page text and title are never kept or restored (title is
  recomputed; a restored search tab is just "Search"). Private tabs
  and tabs closed in Private mode never enter the stack, reopening
  is refused while private, a restore records no history visit, and
  reloading clears the stack.
  Duplicate tab (hour-87): "Duplicate tab" copies the active tab's
  address + back/forward history into a new tab right after it.
  Page text is never copied and the title is recomputed (a search
  duplicate is just "Search"); no history visit is recorded and the
  audit entry carries ids/count only. A private tab duplicates as a
  new memory-only private tab (cap 20); in Private mode the duplicate
  is session-only and discarded on exit.
  Move tab (hour-88): "Move tab left"/"Move tab right" swap the
  active tab with its neighbour — reorder only, address/history/page
  text/title and the active tab are unchanged, no history visit is
  recorded, and the audit entry carries ids/positions/count only.
  At the edge the move is refused honestly with nothing changed and
  no audit entry. A private tab reorders in memory only (nothing
  recorded or saved); in Private mode the move is session-only and
  discarded on exit.
  Pin tab (hour-89): "Pin tab"/"Unpin tab" pins the active tab.
  Pinned tabs stay first as a group (pinning moves a tab to the end
  of that group, unpinning to the start of the unpinned group), a
  pinned tab cannot be closed or moved across the pin boundary
  until unpinned, and a duplicate is never pinned. No history visit
  is recorded; the audit entry carries ids/counts only. A private
  tab pins in memory only; in Private mode the pin is session-only
  and discarded on exit. Legacy saved tabs load unpinned.
  Close other tabs (hour-90): "Close other tabs" closes every tab
  except the active tab and pinned tabs (pinned are kept). Closed
  normal tabs enter the memory-only reopen stack; no history visit
  is recorded and the audit entry carries ids/counts only. With
  nothing closable it refuses honestly and changes nothing. A
  private tab closes other unpinned private tabs in memory only
  (normal tabs untouched); in Private mode it is session-only and
  discarded on exit.
  Close tabs to the right (hour-91): "Close tabs to the right"
  closes only unpinned tabs after the active tab; tabs to the left
  and pinned tabs are kept. Closed normal tabs enter the
  memory-only reopen stack; no history visit is recorded and the
  audit entry carries ids/counts only. With nothing closable to
  the right it refuses honestly and changes nothing. A private tab
  closes unpinned private tabs to its right in memory only (normal
  tabs untouched); in Private mode it is session-only and
  discarded on exit.
  Close tabs to the left (hour-93): "Close tabs to the left"
  closes only unpinned tabs before the active tab; tabs to the
  right and pinned tabs are kept. Closed normal tabs enter the
  memory-only reopen stack; no history visit is recorded and the
  audit entry carries ids/counts only. With nothing closable to
  the left it refuses honestly and changes nothing. A private tab
  closes unpinned private tabs to its left in memory only (normal
  tabs untouched); in Private mode it is session-only and
  discarded on exit.
  Downloads (hour-73): framed pages are sandboxed without downloads,
  so direct navigation to a known non-renderable download extension
  (.zip/.msi/.dmg/…) is refused with the reason shown instead of a
  silent blank frame; renderable types (pdf/html/images) still frame,
  and the frame status labels in-page downloads blocked. Extension
  heuristic only — the server decides by Content-Disposition/MIME,
  so extension-less in-page downloads remain sandbox-blocked, and
  only this shell's own exports download. Download plans (hour-77)
  queue a download-extension address locally (credentials/sensitive
  parameters/fragment never stored; cap 200, duplicate refused,
  private-mode add/remove refused, audit by id only) for a future
  native shell, which must re-confirm before fetching — planned is
  not downloaded, nothing is fetched or checked, and there is still
  no download manager. Download plan export/verify (hour-79): pure
  self-verifying JSON export (URLs re-redacted, redacted count
  disclosed in the digest, status stays "planned") and verify-only
  paste/file check that refuses secret/fragment/extra-field/
  duplicate/"downloaded" forgery even with a recomputed digest and
  states how the file relates to current plans; nothing is imported,
  and export is refused in Private mode.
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
