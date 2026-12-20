// Oracle for src/records.mjs — records export-all bundle (hour-49).
// Presence + efficacy + leak, per constitutional build method.
import test from "node:test";
import assert from "node:assert/strict";
import { createShellState, shellReduce, sha256Hex } from "../src/core.mjs";
import { createRecordsState, addBookmark, addVaultRecord } from "../src/history.mjs";
import { buildRecordsExport, verifyRecordsExport } from "../src/records.mjs";

const NOW = 1_700_000_100_000;
function fixture() {
  let shell = createShellState(NOW);
  shell = shellReduce(shell, { type: "NAVIGATE", input: "https://example.com/a", now: NOW + 1 });
  // Forged/legacy in-memory secret must be re-redacted by section export.
  shell.tabs[0].history.push("https://user:pw49@example.com/b?token=SEKRET49&page=2#token=SEKRET49");
  shell.tabs[0].historyIndex = shell.tabs[0].history.length - 1;
  let records = createRecordsState();
  records = addBookmark(records, { url: "https://user:pw49@news.example.org/?token=SEKRET49",
    title: "News", now: NOW }).state;
  records = addVaultRecord(records, { kind: "note", title: "VAULTTITLE49",
    text: "VAULTSECRET49", now: NOW }).state;
  return { shell, records };
}

test("hour-49 records export-all: pure bundle, sections verified, leak/tamper/forgery refused", () => {
  const { shell, records } = fixture();
  const before = JSON.stringify({ shell, records });
  const r = buildRecordsExport(shell, records, NOW + 2);
  assert.equal(r.ok, true, r.reason);
  assert.equal(JSON.stringify({ shell, records }), before, "pure: inputs unchanged");
  assert.deepEqual(r.entries, { audit: shell.audit.length, history: 3, bookmarks: 1, vault: 1 });
  for (const leak of ["SEKRET49", "pw49@", "token=", "VAULTSECRET49", "VAULTTITLE49"])
    assert.ok(!r.text.includes(leak), `leak: ${leak}`);
  assert.ok(r.text.includes("page=2"), "ordinary param preserved");
  const v = verifyRecordsExport(r.text);
  assert.equal(v.ok, true, v.reason);
  assert.deepEqual(v.entries, r.entries);
  assert.equal(v.digest, r.digest);
  const body = JSON.parse(r.text);
  assert.equal(body.format, "flow-browser-records-export");
  assert.deepEqual(Object.keys(body.sections).sort(),
    ["audit", "bookmarks", "history", "vault"]);
  for (const s of Object.values(body.sections))
    assert.equal(s.exportedAt, NOW + 2, "one export instant, no mix-and-match");

  // Empty records = honest zeros, never canned; shell still has 1 tab.
  const empty = buildRecordsExport(createShellState(NOW), createRecordsState(), NOW);
  assert.equal(empty.ok, true, empty.reason);
  assert.deepEqual(empty.entries, { audit: 0, history: 1, bookmarks: 0, vault: 0 });
  assert.equal(verifyRecordsExport(empty.text).ok, true);

  // Invalid input refused whole, never a partial bundle.
  assert.equal(buildRecordsExport(null, records, NOW).ok, false);
  assert.equal(buildRecordsExport(shell, null, NOW).ok, false);
  assert.equal(buildRecordsExport(shell, { ...records, cloudEnabled: true }, NOW).ok, false);
  assert.equal(buildRecordsExport(shell, records, NaN).ok, false);
  const brokenAudit = { ...shell, audit: [{ bogus: true }] };
  assert.equal(buildRecordsExport(brokenAudit, records, NOW).ok, false);

  // Tamper + forgery with recomputed bundle digest refused.
  const forge = mutate => { const b = JSON.parse(r.text); mutate(b);
    b.digest = sha256Hex(JSON.stringify({ entries: b.entries, sections: b.sections }));
    return JSON.stringify(b); };
  assert.equal(verifyRecordsExport(r.text.replace("example.com", "evil.example")).ok, false, "tamper");
  assert.equal(verifyRecordsExport(forge(b => { delete b.sections.vault; })).ok, false, "missing section");
  assert.equal(verifyRecordsExport(forge(b => { b.sections.extra = {}; })).ok, false, "extra section");
  assert.equal(verifyRecordsExport(forge(b => { b.note = "x"; })).ok, false, "extra field");
  assert.equal(verifyRecordsExport(forge(b => { b.entries.bookmarks = 99; })).ok, false, "entries lie");
  assert.equal(verifyRecordsExport(forge(b => {
    b.sections.bookmarks.records[0].url = "https://news.example.org/?token=SEKRET49";
    b.sections.bookmarks.records[0].id =
      `b-${sha256Hex(b.sections.bookmarks.records[0].url).slice(0, 16)}`;
    b.sections.bookmarks.digest = sha256Hex(JSON.stringify(
      { records: b.sections.bookmarks.records, redactedUrls: b.sections.bookmarks.redactedUrls }));
  })).ok, false, "secret url in section, digests recomputed");
  assert.equal(verifyRecordsExport(forge(b => {
    b.sections.vault.records[0].text = "VAULTSECRET49";
    b.sections.vault.digest = sha256Hex(JSON.stringify(b.sections.vault.records));
  })).ok, false, "vault content smuggled, digests recomputed");
  assert.equal(verifyRecordsExport(forge(b => {
    b.sections.history.exportedAt = NOW - 999;
  })).ok, false, "stale section mix-and-match");
  assert.equal(verifyRecordsExport("not json").ok, false);
  assert.equal(verifyRecordsExport(null).ok, false);
  assert.equal(verifyRecordsExport("[]").ok, false);
  assert.equal(verifyRecordsExport("x".repeat(32_000_001)).ok, false, "oversize refused");
});
