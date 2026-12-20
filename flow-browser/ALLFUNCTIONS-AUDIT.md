# Flow Browser — All-Functions Audit (Track D, 2026-12-17)

Scope: every UI control in `index.html` + `src/app.mjs`, presence / efficacy /
leak. **No existing code edited.** New files only:
`tests/allfunctions.test.mjs` (oracle) + this report. RMS: **n/a** (no audio
surface in Flow Browser).

## Method & evidence

- `src/app.mjs` is **really executed** headlessly against a minimal fake DOM
  (zero deps, no jsdom): every button clicked, input typed, Enter/Ctrl+K/
  Escape keyed, dynamic controls (tab select/close, approve/deny, palette
  commands, chips) dispatched through the real document click handler.
  Persisted state is read back from the localStorage stub after each action.
- Static inventory parsed from `index.html`/`app.mjs` and asserted exact, so
  a new un-audited control fails the oracle instead of slipping through.
- Oracle: `node --test tests/allfunctions.test.mjs` → **30/30 pass**
  (Node v24.22.1). With pre-existing core+ui: **48/48 pass**
  (`tests/allfunctions.test.mjs tests/core.test.mjs tests/ui.test.mjs`).
  13 of the 30 are **DEFECT pins**: they assert today's broken/fake behaviour
  so the suite is green while the defect is on record. Fixing a defect must
  flip its pin deliberately.
- Concurrent disjoint tracks added `tests/history.test.mjs`,
  `tests/urlpolicy.test.mjs`, `tests/actor.test.mjs` during this audit; not
  touched, full-suite result not claimed here.
- Limits (honest): fake DOM ≠ real browser. Actual iframe loading,
  frame-refusal behaviour, layout/visuals, real focus/caret, Tauri/WebView2
  and Manager's Windows PC are **UNVERIFIED** by this audit. Focus/scroll
  are stub-recorded calls only. `fetch(BUILD-LOG.md)` was stubbed.

## Inventory (42 interactive + 10 display surfaces, all audited)

16 static buttons, 7 inputs, 1 textarea, 4 chips, 4 dynamic actions
(tab select/close, approve/deny), 6 palette commands, 4 keyboard paths
(address Enter, chat Enter, Ctrl/Cmd+K, Escape); displays: tabs nav,
cloud pill, insights bar, viewport/iframe, messages, approvals list,
vault results, build-log entries, audit log, status footer.

## Verdict per control

| Control | Presence | Efficacy | Leak | Verdict |
|---|---|---|---|---|
| + New tab | ✓ | creates+activates tab, persisted | — | WORKING |
| Tab select / close (dynamic) | ✓ | switch, fallback to last, never zero tabs, unknown id errors in status | close silently destroys history+pageText, no confirm | WORKING (minor) |
| Back / Forward | ✓ | walk history, forward branch truncated | no audit entry | PARTIAL — D1, D14 |
| Reload | ✓ | counter reaches iframe `data-reloads` | — | PARTIAL/FAKE on blank — D3 |
| Address input + Go + Enter | ✓ | navigate, DuckDuckGo search, `javascript:`/empty refused; typed draft survives click-away per tab, memory-only (D4 fixed hour-20) | query+credentials persisted — D15/D16 | PARTIAL — D2 |
| Cloud opt-in toggle + pill | ✓ | flips flag/pill/audit | pill claims privacy while search leaves device | FAKE-ish — D5, D15 |
| Command palette btn / Ctrl+K / Esc / filter | ✓ | opens, filters, 6 commands run | — | WORKING, gaps D6 |
| Palette: Summarize/Fact-check/Compare | ✓ | send chat | — | FAKE labels — D8 |
| Palette: Vault / Build Log / Agent Task | ✓ | focus vault / scroll to log / create approval | — | WORKING |
| Onboarding Open a new tab / Ask / Approve | ✓ | act, label matches action (D7 fixed hour-21) | — | WORKING |
| Dismiss onboarding | ✓ | hides card, persisted + audited once (D7 fixed hour-21) | — | WORKING |
| Chips ×4 (Summarize/Fact-check/Compare/Explain) | ✓ | send chat, measured reply | — | FAKE labels — D8 |
| Chat input + Send + Enter | ✓ | user+local reply, empty refused, HTML escaped, input cleared | messages global across tabs — D9 | PARTIAL |
| Page-text textarea + Save | ✓ | sanitizes, measures words/min, insights update | stale across tabs, silent stripping — D10 | PARTIAL |
| Approval action/detail + Request | ✓ | pending card + audit | inputs not cleared → duplicates | PARTIAL — D11 |
| Approve / Deny (dynamic) | ✓ | status flip + audit, double-decide refused | executes nothing, no token — D11/D18 | PARTIAL/DEAD-END |
| Vault input + Search | ✓ | searches messages/audit/approvals/session build entries | results go stale — D12 | PARTIAL |
| Log input + Append session entry | ✓ | session entry + audit, shown above BUILD-LOG.md | duplicates; file never written | PARTIAL — D13 |
| Insights bar | ✓ | host/protocol/words measured | — | HONEST (Trust UNVERIFIED) |
| Viewport / iframe | ✓ | sandboxed `allow-scripts allow-forms allow-popups`, no same-origin | recreated every render; no referrerpolicy; no load/error state | PARTIAL — D3, D19 |
| Messages / Approvals / Vault / Build-log / Audit / Status displays | ✓ | real state, honest empty states, audit chain verified in status | audit renders full URLs incl. secrets — D16 | WORKING, D14/D16 |

## Defects (all executed + pinned in the oracle, severity order)

- **D8 FAKE labels:** Summarize / Fact-check / Compare / Explain (chips and
  palette) return **byte-identical** measured replies; Compare never looks
  at other tabs, Fact-check checks nothing. Mitigated by "no model
  connected" labelling, but the four labels promise four functions.
- **D3 iframe recreated on every render:** sending chat or toggling cloud
  reassigns `viewport.innerHTML`, so the framed page reloads and loses
  scroll/form state on any sidebar action. Reload on `about:blank` is
  invisible yet counted, and the count carries into the next page.
- **D10 cross-tab page-text leak:** `#page-text` is never synced/cleared on
  tab switch/navigate; tab-1 text sitting in the textarea saves into tab-2
  (executed). Injection lines are stripped silently (never reported) while
  the textarea keeps showing the unstripped text (display ≠ stored).
- **D15 privacy claim vs search:** pill reads `LOCAL · PRIVATE · No cloud`
  while a search sends the query to DuckDuckGo; the query is also persisted
  in localStorage and rendered in the audit log.
- **D16 credential persistence:** `https://user:pass@host/?token=…` is
  stored plaintext in history/localStorage, rendered in the audit log and
  shown in the address bar. No redaction anywhere.
- **D2 hostname:port broken:** `localhost:3000` and `example.com:8080/x`
  refused as "scheme not allowed" (scheme regex eats the host); `127.0.0.1:8080`
  and explicit `https://…:8080` work.
- **D17 shape-invalid state crashes boot:** deserialize checks hash only;
  a valid-hash `{bogus:1}` body is accepted by core and `render()` throws
  instead of refusing the state honestly.
- **D18 Broker/envelope dead in UI:** `issueToken`/`brokerCheck`/
  `validateEnvelope` exist in core, are referenced nowhere in `app.mjs`;
  approving an action issues no token and executes nothing (D11).
- **D5 cloud toggle connects nothing:** flag+pill+audit only; with cloud ON
  the local reply still hardcodes "cloud OFF". `CLOUD OPT-IN ON` implies a
  service that does not exist.
- **D9 messages global:** `tabId` stored per message, never filtered;
  tab-1 conversation renders verbatim on tab-2.
- **D12 vault gaps:** placeholder promises build-log search but
  `BUILD-LOG.md` file content is not searched (session entries only);
  empty query reports `No records yet for “”`; results are not recomputed
  on render, so an approved item still shows `pending`.
- **D1 Back/Forward:** silent no-op at bounds, never disabled, no error;
  tab title is not restored (Back to `a.example.com` / `about:blank` keeps
  title `b.example.com`).
- **D4 address typing wiped — FIXED hour-20:** per-tab in-memory draft
  survives unrelated renders/click-away/tab-switch; cleared on successful
  navigation/Back/Forward/Escape/close; kept on failed navigation; never
  persisted/audited (pinned by flipped D4 test).
- **D14 audit incomplete:** only navigate/approval/cloud/build-log are
  audited; new/select/close tab, chat, page-text save, Back/Forward leave
  no audit entry.
- **D11/D13 duplicate-on-reclick:** approval and log inputs are not cleared
  after submit; empty approval silently defaults to `agent action`, empty
  log entry fabricates `session entry` text, log status hardcoded `WARN`,
  session entries never reach `BUILD-LOG.md` the file.
- **D6 palette gaps:** backdrop click does not close it; Enter/arrows dead
  in palette input; stale query survives reopen.
- **D7 onboarding — FIXED hour-21:** step 1 relabelled "Open a new tab"
  (matches NEW_TAB); Dismiss persists in shell state, audited once,
  legacy state loads visible, forged flag refused (pinned by flipped
  D7 test).
- **D19 keyboard/iframe gaps:** Enter dead in vault/approval/log/palette
  inputs (only address+chat wired); iframe has no `referrerpolicy` and no
  load/error detection, so frame-refusing sites stay silently blank.
- **Escaping (mostly good):** user text is `esc()`-covered in messages,
  approvals, vault, tabs, audit, build log (executed with script/img
  payloads). Only generated ids (`data-id="${t.id}"`) and message role
  class are interpolated unescaped — safe today, injectable via tampered
  persisted state.

## Static-read observations (not executed, lower confidence)

Unbounded tabs/messages/approvals/audit (localStorage quota error only
surfaces as a status note after state already mutated); `reloads` map
never pruned for closed tabs; audit chain re-verified with SHA-256 over
all entries on every render (O(n) per keystroke-driven render); Go to the
same URL pushes a duplicate history entry; palette input re-render moves
caret to end when editing mid-query; Back/Forward buttons are symbol-only
with no `aria-label`; approvals have no expiry. Verify before fixing.

## Honest positives (executed)

No fake trust score (UNVERIFIED), honest empty states (approvals, vault,
messages, viewport), measured word/reading-time analysis is real,
`javascript:` and empty addresses refused, corrupt-hash persisted state
refused with a visible note, double-decide approval refused, iframe
sandbox without `allow-same-origin`, XSS escaping on user-text surfaces,
status footer counts and audit-chain verification are real.

## Recommended fix order (for the owning track, not done here)

1. D8 relabel chips/palette to the one real function (or implement compare).
2. D3 render viewport only when tab URL/reload counter changes.
3. D10 sync/clear `#page-text` per tab + report stripped lines.
4. D15/D16 soften pill claim or warn on search; redact credentials/tokens
   from history/audit/address display.
5. D2 allow hostname:port; D17 shape-validate restored state.
6. D18/D11 wire approvals to Broker token or label approve as record-only.
7. Remainder D1/D4/D5/D6/D7/D9/D12/D13/D14/D19 as polish queue.

## hour-23 Actor execution wiring (2026-12-18 21:00 CET)
Approve (D18 token) + separate Run click executes one Actor lease action
(write-scope Broker-checked, measured page-text analysis, network none),
records WARN six-section result once, consumes token. No file written
(no FS in web shell) — diff states it. Pinned by hour-23 test.

## hour-24 live caps (2026-12-18 22:00 CET)
Reducer enforces the deserialize caps live (SHELL_CAPS single source):
tabs/messages/approvals/buildLog/audit/history + message/approval/url
lengths. Refusal = honest lastError, no mutation, no audit entry, no
silent eviction; audit cap blocks audited changes (chain append-only),
no-ops unaffected. Pinned by hour-24 test in tests/core.test.mjs.

## hour-25 audit export/archive (2026-12-18 23:00 CET)
Export audit button: pure buildAuditExport (no state mutation, so the
anchor cannot stale itself), JSON download with format/head/count/
digest; verifyAuditExport re-checks digest + chain + anchors
(tamper/truncation/garbage refused, probed). Archive button: only
against the exact exported head+count (memory-only anchor; growth
after export = stale, refused with export-again notice); core
ARCHIVE_AUDIT fail-closed on empty/broken/forged anchor, bypasses the
audit cap (it is the remedy), seeds new chain with entries+head
anchor. Honest limit: download-save unprovable, labelled in UI.
Pinned by hour-25 test in tests/allfunctions.test.mjs. WARN stays.

## hour-26 audit import/verify UI (2026-12-19 00:00 CET)
Verify pasted audit export button + textarea: verifyAuditExport
(digest + chain + head/count anchors), relation stated (matches
current / archived anchor / standalone-not-merged), empty/oversize
(>8M chars, refused before parse)/tampered/garbage refused with
reason. Verify-only: no dispatch, no audit entry, no merge/restore,
state byte-identical (pinned). Pinned by hour-26 test. WARN stays.

## hour-27 sensitive-action plan UI (2026-12-19 01:00 CET)
Plan textarea in approval queue. classifySensitiveAction (core, word-
boundary heuristic; SENSITIVE_ACTION_KINDS single source, Actor imports
it) gates REQUEST_APPROVAL at core: sensitive kinds (fill-form/buy/
sign-in/send/delete/download/upload + login/purchase/fill form
variants) without a written plan are refused, no mutation. Card shows
SENSITIVE (kind) + Plan + "will not execute in this web shell" warning;
legacy sensitive records without plan reload and render deny-and-
re-request warning. Plan text never enters audit (kind+planChars only,
pinned with secret marker). Heuristic is not the security gate — Actor
lease kind+plan+fingerprint+Broker remains that. Pinned by hour-27
test. WARN stays.

## hour-28 audit file-picker verify (2026-12-19 02:00 CET)
File input beside paste verify, one shared verifyAuditText path (no
drift). Exactly one file; size >8,000,000 refused by file.size BEFORE
reading (text() never called, pinned); empty/tampered/read-error/
multiple/no-file refused with reason; filename shown via textContent;
input reset for re-pick. Verify-only: no dispatch/audit/merge, state
byte-identical (pinned). Pinned by hour-28 test. WARN stays.

## hour-31 history export (2026-12-19 05:00 CET)
Export tab history button: pure buildHistoryExport (no dispatch/audit/
mutation, state byte-identical pinned), tab-history URLs only — page
text/messages/approvals/audit never included (markers pinned absent).
URLs re-redacted at export (userinfo/sensitive params stripped,
non-http(s) -> about:blank) even from forged in-memory state; full
URLs incl. search queries labelled in UI. Digest self-verifying;
verifyHistoryExport refuses tamper, truncation, and any non-redacted
URL even with recomputed digest (adversarial probe). Hours 29-30 left
no log; baseline re-measured 164/164, suite 165/165 x2. Pinned by
hour-31 test. WARN stays.

## hour-35 history verify UI (2026-12-19 09:00 CET)
Verify pasted/file-picked history export: shared verifyHistoryText +
wireVerifyFile (audit file picker refactored onto same helper, hour-28
still green). Digest + redaction checked by verifyHistoryExport;
relation = digest equality vs fresh pure export of current tab
history (matches exactly / verified standalone, not imported).
Verify-only: no dispatch/audit/restore/merge, state byte-identical
pinned; oversize refused before read (text() never called, pinned);
tampered/garbage/empty/multiple/read-error/no-file refused.
Adversarial probe: secret URL with recomputed digest refused,
null/array/number refused, genuine verifies. Hours 32-34 left no
log; baseline 165/165, suite 166/166 x2. Pinned by hour-35 test.
WARN stays (digest is tamper-evidence, not a signature; Tauri/Rust +
local AI absent, Manager PC retest deciding).

## hour-39 vault metadata export (2026-12-19 13:00 CET)
buildVaultExport/verifyVaultExport in src/vault.mjs (core only, not
UI-wired — shell has no vault store yet, stated honestly). Redacted
metadata only: id/kind/createdAt/titleChars/textChars + kind counts;
record text/title markers pinned absent; pure (state byte-identical);
empty vault = 0 entries, never canned; cloud-on/invalid/duplicate-id
refused. Verify refuses text/title/extra fields, bad kind, oversize
lengths, counts lie, duplicate ids even with recomputed digest
(adversarial probe), plus tamper/truncation. Hours 36-38 left no log;
baseline 166/166, suite 167/167 x2. Pinned by hour-39 test. WARN stays
(digest is tamper-evidence, not a signature; Tauri/Rust + local AI
absent, Manager PC retest deciding).

## hour-43 vault verify UI (2026-12-19 17:00 CET)
vault-import/verify-vault/vault-file/vault-verify-note; paste+file one
shared wireVerifyFile path (oversize refused before read, one-file/
read-error refusals, input reset). Verify-only: no dispatch/audit/
import, state byte-identical pinned; honest standalone (shell has no
vault store, no relation claim). Tamper, content-field forgery,
garbage/empty/oversize refused; adversarial title-forge with
recomputed digest, null/array/truncated refused, genuine verifies.
Baseline 167/167, suite 168/168 x2. Pinned by hour-43 test. WARN stays
(digest is tamper-evidence, not a signature; Tauri/Rust + local AI
absent, Manager PC retest deciding).

## hour-45 bookmarks export (2026-12-19 19:00 CET)
buildBookmarksExport/verifyBookmarksExport in src/history.mjs (core
only, not UI-wired — shell has no bookmarks store yet, stated
honestly). Pure; url+title re-redacted (userinfo/sensitive
params/fragment stripped, redactedUrls disclosed + digest-covered,
id recomputed from redacted URL, URL-like title -> hostname);
history/vault never included; empty = 0 entries; cloud-on/invalid/
duplicate/collision-after-redaction refused. Verify refuses
secret/non-canonical URL, URL-like title, extra fields, dup id/url,
entries/digest mismatch even with recomputed digest; adversarial
userinfo/fragment/javascript:/redacted-lie/array/null/truncated
refused, genuine verifies. Baseline 168/168, suite 169/169 x2.
Pinned by hour-45 test. WARN stays (digest is tamper-evidence, not a
signature; Tauri/Rust + local AI absent, Manager PC retest deciding).

## hour-47 bookmarks verify UI (2026-12-19 21:00 CET)
bookmarks-import/verify-bookmarks/bookmarks-file/
bookmarks-verify-note; paste+file one shared wireVerifyFile path
(oversize refused before read, one-file/read-error refusals, input
reset). Verify-only: no dispatch/audit/import, state byte-identical
pinned; honest standalone (shell has no bookmarks store, no relation
claim), redactedUrls disclosed. Tamper, secret-url/extra-field
forgery, garbage/empty/oversize refused; adversarial userinfo/
fragment/javascript:/dup/null/array/truncated/wrong-format with
recomputed digest refused, genuine verifies. Residual: redactedUrls
is exporter-asserted (recomputed-digest lie verifies; digest is
tamper-evidence, not a signature). Baseline 169/169, suite 170/170
x2. Pinned by hour-47 test. WARN stays (Tauri/Rust + local AI
absent, Manager PC retest deciding).

## hour-49 records export-all (2026-12-19 23:00 CET)
buildRecordsExport/verifyRecordsExport in src/records.mjs (core only,
not UI-wired, stated honestly). Pure all-or-nothing bundle of the
audit/history/bookmarks/vault-metadata section exports at one
exportedAt; each section built + re-verified by its own module, so
vault text/titles and URL secrets (query + fragment params) never
enter the file; empty records = honest zeros; invalid/cloud-on/
broken-audit input refused whole. Verify refuses missing/extra/
stale-instant sections, extra fields, entries lies, secret-URL and
vault-content section forgery even with recomputed section+bundle
digests, oversize >32M chars; adversarial section-swap/negative-
entries/string-timestamp/null-section/truncated/array/wrong-format/
audit-tamper refused, genuine verifies. Baseline 170/170, suite
171/171 x2. Pinned by hour-49 test. WARN stays (digest is
tamper-evidence, not a signature; Tauri/Rust + local AI absent,
Manager PC retest deciding).

## hour-53 records verify UI (2026-12-20 03:00 CET)
records-import/verify-records/records-file/records-verify-note;
verifyRecordsText shared paste/file via wireVerifyFile (now
maxBytes-parameterised: records uses core bundle cap 32M refused
before read, other verifies keep 8M). Verify-only: no dispatch/
audit/import, state byte-identical; tamper, missing-section,
entries-lie and stale-instant forgery with recomputed bundle digest,
garbage/empty/oversize, multiple/read-error/no-file refused;
genuine paste+file verifies with per-section entries disclosed,
honest standalone (no bookmarks/vault store, no relation claim),
no secret/vault-content leak into note. Baseline 171/171, suite
172/172 x2 (see BUILD-LOG). Pinned by hour-53 test. WARN stays
(digest is tamper-evidence, not a signature; records export still
has no UI button; Tauri/Rust + local AI absent, Manager PC retest
deciding).

## hour-58 records export UI (2026-12-20 08:00 CET)
export-records button + records-export fallback textarea; pure
buildRecordsExport over real audit/history, bookmarks/vault honestly
empty (no store, disclosed, never fabricated), cloudEnabled passed
truthfully so cloud ON refuses whole bundle. No dispatch/audit,
state byte-identical; secret/page-text/chat leak absent; round-trips
through hour-53 verify UI; tamper refused. Baseline 172/172, suite
173/173 x2 (see BUILD-LOG). Pinned by hour-58 test. WARN stays
(digest is tamper-evidence, not a signature; Tauri/Rust + local AI
absent, Manager PC retest deciding).

## hour-59 bookmarks store wiring (2026-12-20 09:00 CET)
bookmark-tab + bookmarks-list (open/remove data-act); existing pure
records store persisted under flow-browser-records-v1, corrupt
envelope refused whole with honest empty + note. About:blank refused,
dedupe no-op with no fabricated audit, title=hostname (search query
never stored), add/remove audited by bookmark id only via core
BOOKMARK_EVENT (forged event/id/count refused), audit-cap refuses
before mutation, open navigates via NAVIGATE from store lookup.
Records export now carries real bookmarks (vault still honestly
empty, cloud ON refuses whole); bookmarks verify states relation to
current bookmarks. Baseline 173/173, suite 174/174 x2 (see
BUILD-LOG). Pinned by hour-59 test. WARN stays (no vault store yet;
Tauri/Rust + local AI absent, Manager PC retest deciding).
