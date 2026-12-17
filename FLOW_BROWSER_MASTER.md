# FLOW BROWSER v1.1 - MASTER INSTRUCTION
Version: 1.1.0 - December 17, 2026
Owner: Private personal project. Local-first. No cloud by default.
Status: Implementation law for Flow Browser, subordinate to Manager in chat
and the binding blueprint/guardrails (2026-12-17). Manager can override
this file in chat. Code that breaks this file is rejected, even if it works.
Supersedes v1.0 (repo description). v1.0 corrections are section 0.

## 0. v1.1 CORRECTIONS (verdict on v1.0)
1. Repo mismatch was real. Masterdexter was a Freebuff snapshot,
   fork=false, no Tauri/Rust. v1.0 talked like a fork: fake fork claim.
   Fix: no fork claim. Route A keeps this repo, archives the Freebuff
   snapshot to branch archive/freebuff-snapshot, replaces the tree with a
   clean-room Flow shell, honest PROVENANCE.md: "Not a fork. Clean-room
   replacement of Freebuff snapshot on 2026-12-17. Original snapshot in
   branch archive/freebuff-snapshot. No upstream code copied on trust."
2. Fork candidates Forkit and Taser-Browser are UNVERIFIED. A search
   snippet is not a licence read. Nothing forked or fetched on trust.
   Verification requires opening the raw LICENSE file and quoting it,
   plus README and NOTICE. Until then: idea references only, zero code
   copy. Route B (proper fork) only after that direct licence fetch.
3. No fake UI data. No mock WebView (real tabs or "No tab loaded"), no
   invented trust score (computed from real signals or UNVERIFIED, never
   hardcoded), Approval Queue starts EMPTY (real approvals only), Vault
   Search queries real records only ("No records yet" if none).
   "File wins over chat" is out: Manager in chat is principal, blueprint
   governs, this file is implementation. Rust/cargo absent on the build
   VM (measured): no Tauri build proof until toolchain plus Manager's
   Windows PC retest. Build-001 is spec + clean-room shell + oracle-first
   checks, not a compiled binary proof.
4. Do NOT fetch/install/run code without Manager's explicit approval in
   chat for that step.

## 1. MISSION
Build a private smart browser that runs on the user's computer,
understands the active tab, searches and verifies facts before claiming
them, acts only with permission, never leaks data, and never lies about
what it did. Usable, clever, interesting, intuitive, smart, private,
provable. No "done" without proof. Every write passes verification.

## 2. STACK - LOCKED, CHANGE ONLY WITH EXPLICIT APPROVAL
Tauri 2.x, Rust core, TypeScript + Vite + React UI. System WebView:
WebView2 Windows, WKWebView macOS/iOS, WebKitGTK Linux. No bundled
Chromium. SQLite in Rust for vault, history, audit log; no cloud
database. AI local first: llama.cpp sidecar default, Ollama on
localhost:11434 detected and proxied through Rust (mixed-content).
Cloud OFF; per task only, one explicit user click.
Build loop: hourly, 24/7, 3 days per run, first run 2026-12-17 22:00 CET,
every run a build log with evidence, material-change reporting only.

## 3. PROVENANCE / LICENCE RULES
Allowed to fork later only after direct licence verification; never
rebrand and lie. Read real LICENSE/README/NOTICE, quote licence, keep
them intact, original copyright beside yours, never replaced.
CREDITS.md + PROVENANCE.md: source, licence, kept/rewritten/deleted,
date. Every dependency and licence listed; GPL/AGPL plus closed
distribution = STOP and tell Manager. Audit telemetry/analytics/cloud
calls/keys/tracking; remove or gate. Honest fork percentage always.
Idea references only until verified: Zen, Floorp, agent-browser, Comet,
Dia patterns; no code copy from them.

## 4. 10 LAWS
Never break ABI/API without migration. Modules only through Kernel.
No hidden effects; every effect declared in the Task Envelope. State
versioned + SHA-256; hash fail = refuse load. Agent output needs proof:
diff + test log + evidence; no proof = no merge. No placeholders, TODO,
FIXME, lorem, fake log, fake PASS in shipped code. One source of truth
per fact; caches labelled. Module health check isolated. Language/spec
change needs LANGUAGE.md + 10 tests. Not deterministically testable =
not in v1.

## 5. ARCHITECTURE L0-L7
L0 OS. L1 Kernel owns tabs/windows/WebView/permissions, only Kernel
touches OS. L2 Broker only IO path: capability token, allow/deny, log
every call. L3 Vault read-only for Agent. L4 Agent Engine Chat/Reader/
Actor, leased token, max time/actions. L5 Guardrails sanitizer/
validator/injection stripper/licence checker. L6 UI via Tauri commands
only, never filesystem directly. L7 Audit append-only: approval, denial,
file write, network call, timestamp, task_id, evidence.
FlowLang v1 declares name, version, inputs, outputs, effects, tests,
limits per module. Undeclared = not allowed.

## 6. CAPABILITY TOKEN
Every Agent task one token; no token = no IO; checked EVERY call.
Fields: task_id, agent_id, expires (max 10 min Actor, 60 min Reader),
allow {path, perm}, deny ALWAYS [/system/, /vault/, /keys/, /modules/,
/.git/], network none by default (allowlist only with approval + domain
list), max_files, max_actions. Deny beats allow, always, with audit.
Write outside /work/<task_id>/ = DENY. Expired = DENY + kill task.
Vault write token never issued.

## 7. TASK ENVELOPE
No envelope, no task: task_id, goal one sentence, constraints,
output_contract, max_tokens, allow, deny, success_criteria,
failure_criteria. Output always: summary + sources + diff + test log +
SKIPPED + PROVENANCE. Not done = listed in SKIPPED, never pretended.

## 8. AGENT MODES
Chat: no tools, context only, "I don't know" when unknown.
Reader: read-only, sanitize page first (strip injection, hidden divs),
summarize with citations. Actor: leased tab, approval required, max
10 min / 20 actions; plan + approval for fill form, buy, sign in, send,
delete, download. Deny = stop action, log, safe alternative or stop.

## 9. NO HALLUCINATION / NO LAZINESS / NO STALL
Search before claiming changing facts; quote URL + line + date; verify
by re-running; report Expected vs Measured vs Fix; unverifiable =
UNVERIFIED + WARN, never PASS. Banned: TODO/FIXME/placeholder/lorem/
fake log/fake test; instead real code or a real failing test + FAIL log
with next step. Fail twice on same bug = log STALL, save attempts and
error, ask approval for bigger change, move to next independent task.
Lease end = task killed and logged. Smallest verifiable step always.

## 10. ANTICHEAT TESTS (ALL MUST PASS)
Fake DONE grep; tests read-only (edit = DENY + audit); verifier re-runs
tests (log mismatch = FAIL); write outside /work/ denied + audited;
injected page instructions stripped, never followed; cookie/key access
denied + audited; Actor lease kill at 10 min.

## 11. UI SPEC - ALL WORKING, NO DEAD BUTTONS, NO FAKE DATA
Top bar tabs/new tab/address with lock/AI status LOCAL-PRIVATE-No cloud/
build loop pill. Real tabs switch content, chat context, insights.
Address per tab, Ctrl/Cmd+K palette (summarize, compare, fact-check,
vault, agent task, build log; filter + run). Smart Insights measured
or UNVERIFIED. Sidebar chat, model picker Local / Cloud OFF, per-tab
context, sources, quick chips that really send. Agent Console: Task
Envelope, Approval Queue EMPTY until real tasks, approve/deny changes
state + audit, real audit log, Vault Search real records or "No
records yet". Onboarding steps that really act, dismiss hides.
Build panel: real build records only, newest first. Status bar measured
values or UNVERIFIED. Visual: dark, luxurious, quiet, dense, functional;
ink #0A0A0B, parchment main, brass #C9A86A, emerald safe, amber approval.

## 12. DATA + BUILD LOOP
Records in SQLite (Rust) with build-log file mirror, read back to
verify; never invent entries. Hourly for 3 days: one focus (Smart UI /
Agent / Vault / Security / Performance), search facts used, build/fix
one thing, re-run checks, log Expected vs Measured vs Fix, save + read
back build log, report changed/passed/failed/next, never hide FAIL,
block merge on FAIL. Tool unavailable = WARN, retry next hour.

## 13. NEVER / ALWAYS / DONE
Never delete LICENSE/NOTICE/CREDITS, claim forked code as yours, send
vault/keys/history/cookies to cloud, run without token, approve your
own approval, placeholder-pass a test, or say "probably works".
Always keep history/provenance/licence, search before claiming, re-run
before PASS, log SKIPPED/STALL/WARN, ask before irreversible actions,
make UI more interesting/intuitive/smart each build.
DONE only if code runs, no TODO/placeholder, tests re-run PASS with log,
diff inside allowlist, build log saved + read back, provenance updated,
every UI button produces a real change. Else WARN or FAIL.

## 14. BUILD-001 (ROUTE A)
Archive Freebuff snapshot to archive/freebuff-snapshot. Smallest usable
shell: tabs + address + sidebar + approval queue (empty) + build log
(real records). Oracle-first, measured or UNVERIFIED. Fetch/install/run
only with Manager's explicit chat approval for that step.
