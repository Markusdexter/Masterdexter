// Hour-04 audit oracle: approval/denial/file/network entries carry
// timestamp + task_id + evidence, hash chain strict, deny/fail-closed.
import test from "node:test";
import assert from "node:assert/strict";
import { createAudit, appendAudit, verifyAudit, auditHead, AUDIT_CATEGORIES } from "../src/audit.mjs";
import { sha256Hex } from "../src/core.mjs";

const NOW = 1_700_000_000_000;
const ev = (kind, extra = {}) => ({ kind, detail: "d", evidence: "measured:1", taskId: "task-1", ...extra });

test("presence: categories + entry carries at/taskId/category/evidence/hash", () => {
  assert.deepEqual([...AUDIT_CATEGORIES].sort(),
    ["approval", "denial", "file", "network", "system"]);
  let a = createAudit();
  a = appendAudit(a, ev("approval-approved"), NOW);
  a = appendAudit(a, ev("actor-action-denied"), NOW + 1);
  a = appendAudit(a, ev("file-write"), NOW + 2);
  a = appendAudit(a, ev("network-request"), NOW + 3);
  assert.deepEqual(a.map(e => e.category), ["approval", "denial", "file", "network"]);
  assert.deepEqual(a.map(e => e.seq), [0, 1, 2, 3]);
  assert.equal(a[0].at, NOW); assert.equal(a[0].taskId, "task-1");
  assert.equal(a[0].evidence, "measured:1");
  assert.match(a[0].hash, /^[0-9a-f]{64}$/);
  assert.equal(verifyAudit(a).ok, true);
  assert.equal(auditHead(a), a[3].hash);
  assert.equal(auditHead([]), "genesis");
});

test("efficacy: tamper/reorder/seq-forge/extra-field/truncation detected", () => {
  let a = appendAudit([], ev("approval"), NOW);
  a = appendAudit(a, ev("deny"), NOW + 1);
  const tampered = [{ ...a[0], detail: "forged" }, a[1]];
  assert.equal(verifyAudit(tampered).ok, false);
  assert.equal(verifyAudit([a[1], a[0]]).ok, false);
  const forged = [{ ...a[0], seq: 99, extra: "x" }];
  assert.equal(verifyAudit(forged).ok, false);
  // truncation only detectable against a known head/length anchor
  assert.equal(verifyAudit(a.slice(0, 1), { expectedHead: auditHead(a) }).ok, false);
  assert.equal(verifyAudit(a.slice(0, 1), { expectedEntries: 2 }).ok, false);
  assert.equal(verifyAudit(a, { expectedHead: auditHead(a), expectedEntries: 2 }).ok, true);
});

test("fail-closed append: bad time/kind/detail/evidence/taskId/category throws", () => {
  const a = appendAudit([], ev("approval"), NOW);
  for (const [event, now] of [
    [ev("approval"), NaN], [ev("approval"), Infinity], [ev("approval"), NOW - 1],
    [{ detail: "d", evidence: "e" }, NOW + 1],
    [ev("Bad Kind!"), NOW + 1], [ev("approval", { detail: "" }), NOW + 1],
    [ev("approval", { detail: "x".repeat(2049) }), NOW + 1],
    [ev("approval", { evidence: "" }), NOW + 1],
    [ev("file-read", { evidence: undefined }), NOW + 1],
    [ev("network-request", { evidence: "x".repeat(1025) }), NOW + 1],
    [ev("approval", { taskId: "../escape" }), NOW + 1],
    [ev("approval", { category: "network" }), NOW + 1], // category must match kind
    [ev("approval", { category: "bogus" }), NOW + 1],
  ]) assert.throws(() => appendAudit(a, event, now), Error, JSON.stringify(event));
  assert.throws(() => appendAudit(null, ev("approval"), NOW));
  assert.throws(() => appendAudit([{ seq: 0, at: 1, kind: "x", detail: "y", prev: "genesis", hash: "0".repeat(64) }],
    ev("approval"), NOW), /broken|invalid/); // never extend a broken chain
});

test("verify never crashes on garbage; legacy entries verify, then upgrade", () => {
  for (const g of [null, undefined, "x", [null], [42], [{}]])
    assert.equal(verifyAudit(g).ok, false, String(g));
  // legacy build-001 shape: seq/at/kind/detail/prev/hash, legacy hash formula
  const legacy = { seq: 0, at: NOW, kind: "navigate", detail: "https://example.com/", prev: "genesis" };
  legacy.hash = sha256Hex(JSON.stringify(legacy));
  assert.equal(verifyAudit([legacy]).ok, true);
  const upgraded = appendAudit([legacy], ev("approval"), NOW + 1);
  assert.equal(upgraded[1].category, "approval");
  assert.equal(verifyAudit(upgraded).ok, true);
  const badLegacy = [{ ...legacy, seq: 7 }];
  badLegacy[0].hash = sha256Hex(JSON.stringify((({ hash, ...r }) => r)(badLegacy[0])));
  assert.equal(verifyAudit(badLegacy).ok, false); // seq must equal index
});

test("leak: credentials redacted from detail+evidence, query terms kept", () => {
  const a = appendAudit([], { kind: "navigate", taskId: null,
    detail: "https://user:FAKESECRET@example.com/?token=abc123&q=hello",
    evidence: "password=hunter2 Authorization: Bearer xyz" }, NOW);
  const s = JSON.stringify(a);
  assert.doesNotMatch(s, /FAKESECRET|abc123|hunter2|Bearer xyz/);
  assert.match(a[0].detail, /q=hello/);
  assert.equal(verifyAudit(a).ok, true);
});

test("determinism: same inputs, same hashes; input array not mutated", () => {
  const build = () => appendAudit(appendAudit([], ev("approval"), NOW), ev("deny"), NOW + 1);
  assert.deepEqual(build().map(e => e.hash), build().map(e => e.hash));
  const a = build(); const before = a.length;
  appendAudit(a, ev("file-read"), NOW + 2);
  assert.equal(a.length, before);
});
