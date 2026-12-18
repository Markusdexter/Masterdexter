import test from "node:test";
import assert from "node:assert/strict";
import { issueToken, verifyAudit, OUTPUT_CONTRACT, DENY_ALWAYS } from "../src/core.mjs";
import {
  ACTOR_MAX_TTL_MS, ACTOR_MAX_ACTIONS, SENSITIVE_ACTIONS,
  createActorLease, requestApproval, decideApproval, executeAction,
  revokeLease, tickLease, leaseStatus, actionFingerprint, isSensitiveAction,
} from "../src/actor.mjs";

const NOW = 1_700_000_000_000;
const envelope = (over = {}) => ({
  taskId: "t1", goal: "buy the approved item", constraints: ["cloud off"],
  outputContract: OUTPUT_CONTRACT, maxTokens: 8000,
  allow: ["/work/t1/"], deny: [...DENY_ALWAYS],
  successCriteria: ["item bought"], failureCriteria: ["denied or expired"],
  ...over,
});
const token = (over = {}) => issueToken({
  taskId: "t1", agentId: "actor", now: NOW, ttlMs: 600_000,
  allow: [{ path: "/work/t1/", perm: "write" }, { path: "/work/t1/", perm: "read" }],
  network: { mode: "allowlist", domains: ["example.com"] },
  maxActions: 20, maxFiles: 20, ...over,
});
function makeLease(over = {}, tokOver = {}, envOver = {}) {
  const r = createActorLease({ envelope: envelope(envOver), token: token(tokOver), tabId: "tab-1", now: NOW, ...over });
  assert.equal(r.ok, true, r.reason ?? (r.errors ?? []).join(";"));
  return r.lease;
}
const buy = (over = {}) => ({
  kind: "buy", tabId: "tab-1", domain: "example.com",
  plan: "buy 1 item for 10 EUR", detail: "checkout", payload: { amount: 10 }, ...over,
});
function approved(lease, action, now = NOW + 1) {
  const req = requestApproval(lease, action, now);
  assert.equal(req.ok, true, req.reason);
  const dec = decideApproval(req.lease, req.approvalId, "approved", now + 1, { by: "user" });
  assert.equal(dec.ok, true, dec.reason);
  return { lease: dec.lease, approvalId: req.approvalId };
}

test("lease caps: 10 min / 20 actions even if token allows more, cloud off", () => {
  const lease = makeLease({}, { ttlMs: 3_600_000, maxActions: 50 });
  assert.equal(ACTOR_MAX_TTL_MS, 600_000);
  assert.equal(ACTOR_MAX_ACTIONS, 20);
  assert.equal(lease.expiresAt - lease.issuedAt, 600_000);
  assert.equal(lease.maxActions, 20);
  assert.equal(lease.cloud, false);
  assert.equal(lease.status, "active");
  assert.equal(verifyAudit(lease.audit).ok, true);
  assert.ok(lease.audit.some(e => e.kind === "actor-lease-created"));
});

test("no envelope / bad envelope / no token / task mismatch = no lease, refusal audited", () => {
  for (const args of [
    { envelope: null, token: token(), tabId: "tab-1", now: NOW },
    { envelope: envelope({ goal: "" }), token: token(), tabId: "tab-1", now: NOW },
    { envelope: envelope(), token: null, tabId: "tab-1", now: NOW },
    { envelope: envelope(), token: token({ taskId: "other" }), tabId: "tab-1", now: NOW },
    { envelope: envelope(), token: token(), tabId: "", now: NOW },
    { envelope: envelope({ cloudEnabled: true }), token: token(), tabId: "tab-1", now: NOW },
  ]) {
    const r = createActorLease(args);
    assert.equal(r.ok, false);
    assert.equal(r.lease, null);
    assert.equal(verifyAudit(r.audit).ok, true);
    assert.ok(r.audit.some(e => e.kind === "actor-lease-refused"));
  }
});

test("explicit ttl over 10 min refused; expired token refused; shorter token bounds lease", () => {
  assert.equal(createActorLease({ envelope: envelope(), token: token(), tabId: "tab-1", now: NOW, ttlMs: 600_001 }).ok, false);
  assert.equal(createActorLease({ envelope: envelope(), token: token(), tabId: "tab-1", now: NOW + 600_000 }).ok, false);
  const lease = makeLease({}, { ttlMs: 60_000 });
  assert.equal(lease.expiresAt, NOW + 60_000);
});

test("happy path: request -> user approve -> execute runs effect exactly once, consumed", () => {
  const lease0 = makeLease();
  const { lease, approvalId } = approved(lease0, buy());
  let runs = 0;
  const r = executeAction(lease, approvalId, buy(), NOW + 10, () => { runs++; return "receipt-1"; });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.executed, true);
  assert.equal(r.result, "receipt-1");
  assert.equal(runs, 1);
  assert.equal(r.lease.actionCount, 1);
  assert.equal(r.lease.approvals.find(a => a.id === approvalId).status, "consumed");
  assert.equal(verifyAudit(r.lease.audit).ok, true);
  // immutability: prior lease untouched
  assert.equal(lease.actionCount, 0);
  assert.equal(lease0.approvals.length, 0);
  assert.throws(() => { r.lease.actionCount = 99; });
  // replay: one-action approval is spent
  const replay = executeAction(r.lease, approvalId, buy(), NOW + 11, () => { runs++; });
  assert.equal(replay.ok, false);
  assert.equal(runs, 1);
});

test("execute without approval / while pending / unknown approval denied, effect never runs", () => {
  const lease = makeLease();
  let runs = 0;
  const effect = () => { runs++; };
  assert.equal(executeAction(lease, "approval-99", buy(), NOW + 1, effect).ok, false);
  const req = requestApproval(lease, buy(), NOW + 1);
  assert.equal(req.ok, true);
  assert.equal(executeAction(req.lease, req.approvalId, buy(), NOW + 2, effect).ok, false);
  assert.equal(runs, 0);
});

test("deny wins: denied approval is terminal, approved can be revoked by deny, neither executes", () => {
  let runs = 0;
  const effect = () => { runs++; };
  const req = requestApproval(makeLease(), buy(), NOW + 1);
  const denied = decideApproval(req.lease, req.approvalId, "denied", NOW + 2, { by: "user" });
  assert.equal(denied.ok, true);
  assert.equal(decideApproval(denied.lease, req.approvalId, "approved", NOW + 3, { by: "user" }).ok, false);
  assert.equal(executeAction(denied.lease, req.approvalId, buy(), NOW + 4, effect).ok, false);

  const a = approved(makeLease(), buy());
  const revoked = decideApproval(a.lease, a.approvalId, "denied", NOW + 5, { by: "user" });
  assert.equal(revoked.ok, true);
  assert.equal(executeAction(revoked.lease, a.approvalId, buy(), NOW + 6, effect).ok, false);
  assert.equal(runs, 0);
  assert.equal(verifyAudit(revoked.lease.audit).ok, true);
});

test("approval is bound to exact action fingerprint; swapped payload denied, exact still works", () => {
  const { lease, approvalId } = approved(makeLease(), buy());
  let runs = 0;
  const swapped = executeAction(lease, approvalId, buy({ payload: { amount: 999 } }), NOW + 10, () => { runs++; });
  assert.equal(swapped.ok, false);
  assert.match(swapped.reason, /fingerprint/);
  assert.equal(runs, 0);
  const exact = executeAction(swapped.lease, approvalId, buy(), NOW + 11, () => { runs++; });
  assert.equal(exact.ok, true, exact.reason);
  assert.equal(runs, 1);
  assert.equal(actionFingerprint(buy()), actionFingerprint({ ...buy() }));
  assert.notEqual(actionFingerprint(buy()), actionFingerprint(buy({ payload: { amount: 11 } })));
});

test("broker deny wins at request: vault path, unallowlisted domain, write outside work scope", () => {
  const lease = makeLease();
  for (const action of [
    { kind: "write", tabId: "tab-1", path: "/vault/key", perm: "write" },
    { kind: "navigate", tabId: "tab-1", domain: "evil.example.com" },
    { kind: "write", tabId: "tab-1", path: "/etc/passwd", perm: "write" },
    { kind: "click", tabId: "tab-1" }, // no declared effect: fail closed
    { kind: "teleport", tabId: "tab-1", domain: "example.com" }, // unknown kind
  ]) {
    const r = requestApproval(lease, action, NOW + 1);
    assert.equal(r.ok, false, JSON.stringify(action));
    assert.equal(r.lease.approvals.length, 0);
    assert.ok(r.lease.audit.some(e => e.kind === "actor-action-denied"));
  }
});

test("envelope deny wins over token allow and approval flow", () => {
  const lease = makeLease({}, {}, { deny: [...DENY_ALWAYS, "example.com"] });
  assert.equal(requestApproval(lease, buy(), NOW + 1).ok, false);
  const lease2 = makeLease({}, {}, { deny: [...DENY_ALWAYS, "/work/t1/secret"] });
  assert.equal(requestApproval(lease2,
    { kind: "write", tabId: "tab-1", path: "/work/t1/secret.txt", perm: "write" }, NOW + 1).ok, false);
});

test("sensitive actions need a plan; non-sensitive click with domain does not", () => {
  const lease = makeLease();
  for (const kind of SENSITIVE_ACTIONS) assert.equal(isSensitiveAction(kind), true);
  assert.equal(requestApproval(lease, buy({ plan: "" }), NOW + 1).ok, false);
  assert.equal(requestApproval(lease, { kind: "send", tabId: "tab-1", domain: "example.com" }, NOW + 1).ok, false);
  assert.equal(requestApproval(lease, { kind: "click", tabId: "tab-1", domain: "example.com" }, NOW + 1).ok, true);
});

test("cloud off: cloud action denied even on allowlisted domain", () => {
  const lease = makeLease();
  const r = requestApproval(lease, buy({ cloud: true }), NOW + 1);
  assert.equal(r.ok, false);
  assert.match(r.reason, /cloud/);
  assert.equal(leaseStatus(lease, NOW + 1).cloud, false);
});

test("leased tab only: wrong or missing tabId denied", () => {
  const lease = makeLease();
  assert.equal(requestApproval(lease, buy({ tabId: "tab-2" }), NOW + 1).ok, false);
  const noTab = buy(); delete noTab.tabId;
  assert.equal(requestApproval(lease, noTab, NOW + 1).ok, false);
});

test("agent cannot approve its own approval; only user decides", () => {
  const req = requestApproval(makeLease(), buy(), NOW + 1);
  for (const by of ["actor", "agent", undefined]) {
    const r = decideApproval(req.lease, req.approvalId, "approved", NOW + 2, { by });
    assert.equal(r.ok, false, String(by));
    assert.equal(r.lease.approvals[0].status, "pending");
  }
  assert.equal(decideApproval(req.lease, req.approvalId, "approved", NOW + 3, { by: "user" }).ok, true);
});

test("lease expiry kills task: tick voids approvals, execute/request after expiry denied", () => {
  const { lease, approvalId } = approved(makeLease({}, { ttlMs: 60_000 }), buy());
  let runs = 0;
  const late = executeAction(lease, approvalId, buy(), NOW + 60_000, () => { runs++; });
  assert.equal(late.ok, false);
  assert.equal(late.lease.status, "killed");
  assert.equal(late.lease.approvals[0].status, "void");
  assert.ok(late.lease.audit.some(e => e.kind === "actor-lease-expired"));
  assert.equal(runs, 0);
  assert.equal(requestApproval(late.lease, buy(), NOW + 60_001).ok, false);

  const ticked = tickLease(makeLease({}, { ttlMs: 60_000 }), NOW + 60_000);
  assert.equal(ticked.status, "killed");
  const alive = tickLease(makeLease({}, { ttlMs: 60_000 }), NOW + 59_999);
  assert.equal(alive.status, "active");
});

test("max actions enforced at execute: cap reached denies second approved action", () => {
  let lease = makeLease({ maxActions: 2 });
  const a1 = approved(lease, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "one" });
  const a2 = approved(a1.lease, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "two" });
  const a3 = approved(a2.lease, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "three" });
  let runs = 0;
  const effect = () => { runs++; };
  const e1 = executeAction(a3.lease, a1.approvalId, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "one" }, NOW + 10, effect);
  assert.equal(e1.ok, true, e1.reason);
  const e2 = executeAction(e1.lease, a2.approvalId, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "two" }, NOW + 11, effect);
  assert.equal(e2.ok, true, e2.reason);
  assert.equal(e2.lease.status, "exhausted");
  const e3 = executeAction(e2.lease, a3.approvalId, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "three" }, NOW + 12, effect);
  assert.equal(e3.ok, false);
  assert.equal(runs, 2);
  assert.equal(requestApproval(e2.lease, { kind: "click", tabId: "tab-1", domain: "example.com" }, NOW + 13).ok, false);
});

test("download needs BOTH allowlisted domain and in-scope write path", () => {
  const lease = makeLease();
  const dl = over => ({ kind: "download", tabId: "tab-1", plan: "download report", ...over });
  assert.equal(requestApproval(lease, dl({ domain: "example.com", path: "/etc/report.pdf" }), NOW + 1).ok, false);
  assert.equal(requestApproval(lease, dl({ domain: "evil.example.com", path: "/work/t1/report.pdf" }), NOW + 1).ok, false);
  const okReq = requestApproval(lease, dl({ domain: "example.com", path: "/work/t1/report.pdf" }), NOW + 1);
  assert.equal(okReq.ok, true, okReq.reason);
});

test("max files cap from token enforced across executed writes", () => {
  let lease = makeLease({}, { maxFiles: 1 });
  const w = n => ({ kind: "write", tabId: "tab-1", path: `/work/t1/${n}.txt`, perm: "write" });
  const a1 = approved(lease, w("a"));
  const e1 = executeAction(a1.lease, a1.approvalId, w("a"), NOW + 10, () => {});
  assert.equal(e1.ok, true, e1.reason);
  assert.equal(requestApproval(e1.lease, w("b"), NOW + 11).ok, false);
});

test("tampered audit chain blocks execution (hash chain reuse)", () => {
  const { lease, approvalId } = approved(makeLease(), buy());
  const tampered = structuredClone(lease);
  tampered.audit[0] = { ...tampered.audit[0], detail: "forged" };
  let runs = 0;
  const r = executeAction(tampered, approvalId, buy(), NOW + 10, () => { runs++; });
  assert.equal(r.ok, false);
  assert.match(r.reason, /audit/);
  assert.equal(runs, 0);
});

test("effect failure still consumes approval and counts action (no silent retry)", () => {
  const { lease, approvalId } = approved(makeLease(), buy());
  const r = executeAction(lease, approvalId, buy(), NOW + 10, () => { throw new Error("tab crashed"); });
  assert.equal(r.ok, false);
  assert.match(r.reason, /tab crashed/);
  assert.equal(r.lease.actionCount, 1);
  assert.equal(r.lease.approvals[0].status, "consumed");
  assert.ok(r.lease.audit.some(e => e.kind === "actor-action-failed"));
  assert.equal(verifyAudit(r.lease.audit).ok, true);
  let runs = 0;
  assert.equal(executeAction(r.lease, approvalId, buy(), NOW + 11, () => { runs++; }).ok, false);
  assert.equal(runs, 0);
});

test("no effect callback = authorized only, never claimed executed", () => {
  const { lease, approvalId } = approved(makeLease(), buy());
  const r = executeAction(lease, approvalId, buy(), NOW + 10);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.authorized, true);
  assert.equal(r.executed, false);
  assert.ok(r.lease.audit.some(e => e.kind === "actor-action-authorized"));
});

test("revoke kills lease and voids approvals", () => {
  const { lease, approvalId } = approved(makeLease(), buy());
  const r = revokeLease(lease, NOW + 5, { by: "user" });
  assert.equal(r.ok, true);
  assert.equal(r.lease.status, "revoked");
  assert.equal(r.lease.approvals[0].status, "void");
  let runs = 0;
  assert.equal(executeAction(r.lease, approvalId, buy(), NOW + 6, () => { runs++; }).ok, false);
  assert.equal(runs, 0);
});

test("audit never leaks payload/plan secrets; deterministic hashes for same inputs", () => {
  const secret = buy({ plan: "use card 4242-secret", payload: { card: "4242-secret" } });
  const run = () => {
    const { lease, approvalId } = approved(makeLease(), secret);
    return executeAction(lease, approvalId, secret, NOW + 10, () => "ok").lease;
  };
  const l1 = run(), l2 = run();
  assert.doesNotMatch(JSON.stringify(l1.audit), /4242-secret/);
  assert.deepEqual(l1.audit.map(e => e.hash), l2.audit.map(e => e.hash));
  assert.equal(verifyAudit(l1.audit).ok, true);
});

test("leaseStatus is measured: remaining time/actions, expiry flag", () => {
  const lease = makeLease({ maxActions: 3 }, { ttlMs: 60_000 });
  const s = leaseStatus(lease, NOW + 15_000);
  assert.equal(s.status, "active");
  assert.equal(s.remainingMs, 45_000);
  assert.equal(s.actionsRemaining, 3);
  assert.equal(s.expired, false);
  assert.equal(leaseStatus(lease, NOW + 60_000).expired, true);
});

// hour-02 adversarial oracle (2026-12-17 23:00 CET): sensitive effect shape,
// fingerprint collisions, approval flood, forged lease counters/expiry.
test("hour02 sensitive kinds require their real effect shape", () => {
  const lease = makeLease();
  for (const kind of ["fill-form", "buy", "sign-in", "send"])
    assert.equal(requestApproval(lease, { kind, tabId: "tab-1", plan: "p", path: "/work/t1/x", perm: "write" }, NOW + 1).ok, false, kind);
  assert.equal(requestApproval(lease, { kind: "delete", tabId: "tab-1", plan: "p", domain: "example.com" }, NOW + 1).ok, false);
  assert.equal(requestApproval(lease, { kind: "download", tabId: "tab-1", plan: "p", path: "/work/t1/x.pdf" }, NOW + 1).ok, false);
  assert.equal(requestApproval(lease, { kind: "upload", tabId: "tab-1", plan: "p", domain: "example.com" }, NOW + 1).ok, false);
  assert.equal(requestApproval(lease, { kind: "delete", tabId: "tab-1", plan: "p", path: "/work/t1/x" }, NOW + 1).ok, true);
});
test("hour02 fingerprint rejects non-finite, distinguishes -0, url credentials denied", () => {
  assert.throws(() => actionFingerprint({ a: NaN }));
  assert.throws(() => actionFingerprint({ a: Infinity }));
  assert.notEqual(actionFingerprint({ a: -0 }), actionFingerprint({ a: 0 }));
  const lease = makeLease();
  assert.equal(requestApproval(lease, { kind: "click", tabId: "tab-1", url: "https://user:pass@example.com/x" }, NOW + 1).ok, false);
  const bad = requestApproval(lease, buy({ payload: { amount: NaN } }), NOW + 1);
  assert.equal(bad.ok, false);
});
test("hour02 open approvals capped at 20, fractional caps refused", () => {
  let lease = makeLease();
  for (let i = 0; i < 20; i++) {
    const r = requestApproval(lease, { kind: "click", tabId: "tab-1", domain: "example.com", detail: String(i) }, NOW + 1);
    assert.equal(r.ok, true, r.reason); lease = r.lease;
  }
  assert.equal(requestApproval(lease, { kind: "click", tabId: "tab-1", domain: "example.com", detail: "21" }, NOW + 1).ok, false);
  assert.equal(createActorLease({ envelope: envelope(), token: token(), tabId: "tab-1", now: NOW, maxActions: 2.5 }).ok, false);
  assert.equal(createActorLease({ envelope: envelope(), token: token(), tabId: "tab-1", now: NOW, ttlMs: 1.5 }).ok, false);
});
test("hour02 forged lease expiry beyond token / bad counters refused", () => {
  const lease = makeLease();
  const f1 = structuredClone(lease); f1.issuedAt = NOW + 599_000; f1.expiresAt = NOW + 1_199_000;
  assert.equal(requestApproval(f1, buy(), NOW + 599_500).ok, false);
  for (const mut of [l => l.actionCount = -1, l => l.actionCount = 1.5, l => l.fileCount = NaN,
                     l => l.maxActions = 2.5, l => l.nextApproval = -1,
                     l => l.approvals.push({ id: "approval-1", status: "approved", fingerprint: "x" }, { id: "approval-1", status: "approved", fingerprint: "y" })]) {
    const f = structuredClone(lease); mut(f);
    assert.equal(requestApproval(f, buy(), NOW + 1).ok, false);
  }
});
