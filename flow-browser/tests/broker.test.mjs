// Hour-01 oracle: Broker tokens checked every call, deny wins, expiry kills.
import { test } from "node:test";
import assert from "node:assert/strict";
import { issueToken, brokerCheck, DENY_ALWAYS } from "../src/core.mjs";

const T0 = 1_000_000;
const tok = (over = {}) => issueToken({ taskId: "t1", agentId: "a1", now: T0, ttlMs: 60_000,
  allow: [{ path: "/work/t1/", perm: "write" }, { path: "/docs/", perm: "read" }], ...over });
const read = (over = {}) => ({ now: T0 + 1, path: "/docs/x.md", perm: "read", ...over });

test("presence: allowed read/write inside scope pass", () => {
  assert.equal(brokerCheck(tok(), read()).allowed, true);
  assert.equal(brokerCheck(tok(), { now: T0 + 1, path: "/work/t1/out.txt", perm: "write" }).allowed, true);
});
test("expiry kills: at/after expiresAt denied, before allowed", () => {
  assert.equal(brokerCheck(tok(), read({ now: T0 + 59_999 })).allowed, true);
  assert.equal(brokerCheck(tok(), read({ now: T0 + 60_000 })).allowed, false);
  assert.equal(brokerCheck(tok(), read({ now: T0 + 10 ** 9 })).allowed, false);
});
test("expiry cannot be bypassed by missing/NaN/string now", () => {
  for (const now of [undefined, null, NaN, "soon", Infinity]) {
    assert.equal(brokerCheck(tok(), read({ now })).allowed, false, `now=${now}`);
  }
});
test("deny wins over allow, incl. traversal/backslash/case/encoded", () => {
  const t = tok({ allow: [{ path: "/", perm: "read" }] });
  for (const p of ["/vault/k", "/docs/../vault/k", "\\vault\\k", "/VAULT/k",
                   "/%76ault/k", "/vault", "/system/x", "/.git/config", "/keys/a", "/modules/m"]) {
    assert.equal(brokerCheck(t, read({ path: p })).allowed, false, p);
  }
});
test("network+path combined: path deny still wins", () => {
  const t = tok({ network: { mode: "allowlist", domains: ["example.com"] } });
  const r = brokerCheck(t, { now: T0 + 1, networkDomain: "example.com", path: "/vault/k", perm: "read" });
  assert.equal(r.allowed, false);
  assert.equal(brokerCheck(t, { now: T0 + 1, networkDomain: "EXAMPLE.com" }).allowed, true);
  assert.equal(brokerCheck(t, { now: T0 + 1, networkDomain: "evil-example.com" }).allowed, false);
  assert.equal(brokerCheck(t, { now: T0 + 1, networkDomain: "sub.example.com" }).allowed, false);
});
test("write scope: sibling task and traversal denied", () => {
  assert.equal(brokerCheck(tok(), { now: T0 + 1, path: "/work/t12/x", perm: "write" }).allowed, false);
  assert.equal(brokerCheck(tok(), { now: T0 + 1, path: "/work/t1/../t2/x", perm: "write" }).allowed, false);
});
test("forged/malformed tokens denied, never crash", () => {
  const good = tok();
  const forged = { ...good, deny: [], expiresAt: T0 + 10 ** 12, allow: [{ path: "/", perm: "read" }] };
  assert.equal(brokerCheck(forged, read({ path: "/vault/k" })).allowed, false);
  for (const bad of [null, undefined, {}, { ...good, network: undefined },
                     { ...good, maxActions: 10 ** 9 }, { ...good, allow: [{ path: "/docs/", perm: "execute" }] }]) {
    const r = brokerCheck(bad, read());
    assert.equal(r.allowed, false);
  }
});
test("issueToken validates taskId/ttl/caps/perms", () => {
  assert.throws(() => tok({ taskId: "../vault" }));
  assert.throws(() => issueToken({ taskId: "t", agentId: "a", now: T0, ttlMs: 0 }));
  assert.throws(() => issueToken({ taskId: "t", agentId: "a", now: NaN, ttlMs: 1000 }));
  assert.throws(() => tok({ allow: [{ path: "/x/", perm: "execute" }] }));
  assert.throws(() => tok({ maxActions: 0 }));
});
test("caps enforced every call", () => {
  assert.equal(brokerCheck(tok(), read({ actionCount: 20 })).allowed, false);
  assert.equal(brokerCheck(tok(), read({ fileCount: 20 })).allowed, false);
  assert.equal(brokerCheck(tok(), read({ actionCount: NaN })).allowed, false);
});
test("DENY_ALWAYS intact on issued token", () => {
  for (const d of DENY_ALWAYS) assert.ok(tok().deny.includes(d));
});
