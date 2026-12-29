# Provenance

Not a fork. Clean-room replacement of Freebuff snapshot on 2026-12-17.
Original snapshot in branch archive/freebuff-snapshot.
No upstream code copied on trust.
Fork candidates Forkit/Taser UNVERIFIED, idea references only, zero code copy, not fetched.

- What was kept: nothing from the Freebuff/Codebuff snapshot in this directory. Its LICENSE/NOTICE stay with that snapshot in the archive branch; no Freebuff/Codebuff trademark is used here.
- What was written: all code in `flow-browser/` is new clean-room code for Manager's Flow Browser v1.1 direction, zero external dependencies. Build-002 (2026-12-25) added the real index.html UI shell. Build-003 (2026-12-29) replaced PLACEHOLDER_APP with full UI wiring in src/app.mjs and real BUILD-LOG.md.
- What was deleted: nothing in this slice. The snapshot in `../repo/` was not run, modified, or deleted; archiving/replacing it on GitHub is the parent agent's batched push step.
- Dependencies: none. Runtime proof uses Node built-ins only.
- Tauri scaffold in `src-tauri/` is new code, UNVERIFIED: rustc/cargo absent on this machine (measured 2026-12-17), no binary claimed.
