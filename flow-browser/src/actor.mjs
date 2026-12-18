// Flow Browser Actor lease — clean-room, zero dependencies, pure transitions.
// Master law sections 6-8, 10: Task Envelope required, Broker capability
// token checked on EVERY action, Actor lease max 10 min / 20 actions,
// plan + one-action user approval for sensitive actions, deny wins,
// hash-chained audit (core exports), cloud OFF (no cloud path exists here).
// This module authorizes; it performs no IO itself. The Kernel (L1) runs
// the real tab effect, optionally via the injected synchronous callback,
// which is invoked only after every gate passes, exactly once per approval.

import {
  brokerCheck, validateEnvelope, createAudit, appendAudit, verifyAudit, sha256Hex,
} from "./core.mjs";

export const ACTOR_MAX_TTL_MS = 600_000; // 10 minutes
export const ACTOR_MAX_ACTIONS = 20;
export const SENSITIVE_ACTIONS = Object.freeze(
  ["fill-form", "buy", "sign-in", "send", "delete", "download", "upload"]);
export const ACTOR_ACTION_KINDS = Object.freeze(
  ["click", "navigate", "read", "scroll", "focus", "write", ...SENSITIVE_ACTIONS]);

export function isSensitiveAction(kind) {
  return SENSITIVE_ACTIONS.includes(String(kind ?? "").trim().toLowerCase());
}

function canonical(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("action is not JSON-serializable");
    return Object.is(value, -0) ? "-0" : JSON.stringify(value);
  }
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  throw new Error("action is not JSON-serializable");
}

// Approval binds to this fingerprint: any change to kind/tab/domain/path/
// plan/payload is a different action and needs its own approval.
export function actionFingerprint(action) {
  return sha256Hex(canonical(action));
}

function deepFreeze(v) {
  if (v && typeof v === "object") { for (const x of Object.values(v)) deepFreeze(x); Object.freeze(v); }
  return v;
}
const clone = v => structuredClone(v);
const finiteNow = now => typeof now === "number" && Number.isFinite(now);

// Audit detail carries ids/kind/domain/path/fingerprint prefix only.
// Payload and plan text are never written to the audit log.
function detail(lease, action, approvalId, extra = "") {
  const parts = [`task=${lease?.taskId ?? "none"}`];
  if (approvalId) parts.push(`approval=${approvalId}`);
  if (action?.kind) parts.push(`kind=${String(action.kind).trim().toLowerCase()}`);
  const domain = actionDomain(action);
  if (domain) parts.push(`domain=${domain}`);
  if (action?.path) parts.push(`path=${action.path}`);
  if (extra) parts.push(extra);
  return parts.join(" ");
}
function audit(lease, kind, text, now) {
  // Log time never goes backwards: caller clock skew clamps to the
  // last entry instead of throwing inside a pure transition.
  const at = lease.audit.length ? Math.max(now, lease.audit[lease.audit.length - 1].at) : now;
  lease.audit = appendAudit(lease.audit,
    { kind, detail: text, taskId: lease?.taskId ?? null, evidence: text }, at);
}
function voidOpenApprovals(lease) {
  for (const a of lease.approvals) {
    if (a.status === "pending" || a.status === "approved") a.status = "void";
  }
}

function actionDomain(action) {
  if (!action || typeof action !== "object") return null;
  if (action.url) {
    try {
      const u = new URL(String(action.url));
      if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
      return u.hostname.toLowerCase();
    } catch { return null; }
  }
  if (action.domain) {
    const d = String(action.domain).trim().toLowerCase();
    return /^[a-z0-9.-]+$/.test(d) && d.includes(".") ? d : null;
  }
  return null;
}

function envelopeDenyHit(envelope, { kind, domain, path }) {
  for (const entry of envelope.deny ?? []) {
    const e = typeof entry === "string" ? entry : entry?.path ?? entry?.domain ?? "";
    if (!e) continue;
    if (kind === e) return e;
    if (domain && (domain === e || domain.endsWith(`.${e}`))) return e;
    if (path && path.startsWith(e)) return e;
  }
  return null;
}
function envelopeAllowPathOk(envelope, path) {
  const prefixes = (envelope.allow ?? [])
    .map(a => (typeof a === "string" ? a : a?.path ?? ""))
    .filter(p => p.startsWith("/"));
  if (!prefixes.length) return true; // no path-shaped allow entries; token still gates
  return prefixes.some(p => (path + "/").startsWith(p.endsWith("/") ? p : p + "/"));
}

// Every action must declare a real effect (domain and/or file path), so the
// Broker capability token is checked via core brokerCheck on every action.
// An action with no declared effect is denied: fail closed, no fake IO path.
function gateAction(lease, action, now) {
  const deny = reason => ({ ok: false, reason });
  if (!action || typeof action !== "object") return deny("action required");
  const kind = String(action.kind ?? "").trim().toLowerCase();
  if (!ACTOR_ACTION_KINDS.includes(kind)) return deny(`unknown action kind: ${kind || "(none)"}`);
  if (action.tabId !== lease.tabId) return deny("action tab is not the leased tab");
  if (action.cloud === true || action.cloudEnabled === true) return deny("cloud is OFF for Actor");
  const sensitive = isSensitiveAction(kind);
  if (sensitive && !String(action.plan ?? "").trim()) return deny(`plan required for ${kind}`);
  if (action.url && action.domain && actionDomain(action) !== String(action.domain).toLowerCase()) {
    return deny("domain does not match url");
  }
  const domain = actionDomain(action);
  if ((action.url || action.domain) && !domain) return deny("invalid domain/url");
  const path = action.path ? String(action.path) : null;
  if (!domain && !path) return deny("action must declare domain or path effect");
  // Sensitive kinds must declare their real effect: web kinds need the
  // allowlisted domain, file kinds the in-scope path, transfer kinds both.
  if (["fill-form", "buy", "sign-in", "send"].includes(kind) && !domain)
    return deny(`${kind} requires a domain effect`);
  if (kind === "delete" && !path) return deny("delete requires a path effect");
  if (["download", "upload"].includes(kind) && (!domain || !path))
    return deny(`${kind} requires both domain and path effects`);
  let perm = action.perm ?? null;
  if (path && !perm) {
    if (kind === "download" || kind === "write" || kind === "delete") perm = "write";
    else if (kind === "read") perm = "read";
    else return deny("perm required for path effect");
  }
  const denyHit = envelopeDenyHit(lease.envelope, { kind, domain, path });
  if (denyHit) return deny(`envelope deny wins: ${denyHit}`);
  if (path && !envelopeAllowPathOk(lease.envelope, path)) return deny("path outside envelope allow");
  if (domain) {
    const r = brokerCheck(lease.token, { networkDomain: domain, now, actionCount: lease.actionCount });
    if (!r.allowed) return deny(`broker: ${r.reason}`);
  }
  if (path) {
    const r = brokerCheck(lease.token, {
      path, perm, now, actionCount: lease.actionCount, fileCount: lease.fileCount,
    });
    if (!r.allowed) return deny(`broker: ${r.reason}`);
  }
  if (lease.actionCount >= lease.maxActions) return deny("max actions reached");
  return { ok: true, kind, domain, path, perm, sensitive };
}

// Forged/tampered lease defence: shape, caps, cloud flag, task binding and
// the audit hash chain are re-verified before any transition trusts it.
function leaseShapeError(lease) {
  if (!lease || typeof lease !== "object") return "invalid lease";
  if (lease.cloud !== false) return "invalid lease: cloud must be off";
  if (!lease.envelope || !lease.token) return "invalid lease: envelope/token missing";
  if (lease.token.taskId !== lease.taskId || lease.envelope.taskId !== lease.taskId) {
    return "invalid lease: task binding mismatch";
  }
  if (!(lease.expiresAt - lease.issuedAt > 0) || lease.expiresAt - lease.issuedAt > ACTOR_MAX_TTL_MS) {
    return "invalid lease: ttl over Actor max";
  }
  if (!(lease.maxActions > 0) || lease.maxActions > ACTOR_MAX_ACTIONS) {
    return "invalid lease: maxActions over Actor max";
  }
  if (!Number.isFinite(lease.issuedAt) || !Number.isFinite(lease.expiresAt)) return "invalid lease: times";
  if (lease.expiresAt > lease.token.expiresAt) return "invalid lease: expiry beyond token";
  if (!Number.isInteger(lease.maxActions)) return "invalid lease: maxActions not integer";
  if (!Number.isInteger(lease.actionCount) || lease.actionCount < 0) return "invalid lease: actionCount";
  if (!Number.isInteger(lease.fileCount) || lease.fileCount < 0) return "invalid lease: fileCount";
  if (!Number.isInteger(lease.nextApproval) || lease.nextApproval < 0) return "invalid lease: nextApproval";
  if (!Array.isArray(lease.approvals) || !Array.isArray(lease.audit)) return "invalid lease: state missing";
  const ids = new Set();
  for (const a of lease.approvals) {
    if (!a || typeof a.id !== "string" || ids.has(a.id)) return "invalid lease: approval ids";
    if (!["pending", "approved", "denied", "consumed", "void"].includes(a.status)) return "invalid lease: approval status";
    ids.add(a.id);
  }
  if (!verifyAudit(lease.audit).ok) return "audit hash chain broken, refusing";
  return null;
}

// Applies expiry kill if due. Returns {lease, expired} with a fresh clone.
function applyExpiry(lease, now) {
  const next = clone(lease);
  if ((next.status === "active" || next.status === "exhausted") && now >= next.expiresAt) {
    next.status = "killed";
    voidOpenApprovals(next);
    audit(next, "actor-lease-expired", detail(next, null, null, "lease killed at expiry"), now);
    return { lease: deepFreeze(next), expired: true };
  }
  return { lease: deepFreeze(next), expired: false };
}

export function createActorLease({ envelope, token, tabId, now, ttlMs, maxActions } = {}) {
  const errors = [];
  const envCheck = validateEnvelope(envelope);
  if (!envCheck.ok) errors.push(...envCheck.errors);
  if (envelope?.cloud === true || envelope?.cloudEnabled === true) errors.push("cloud is OFF for Actor");
  if (!token) errors.push("capability token required");
  else if (envelope?.taskId && token.taskId !== envelope.taskId) errors.push("token taskId does not match envelope");
  if (!tabId || typeof tabId !== "string") errors.push("leased tabId required");
  if (!finiteNow(now)) errors.push("now required");
  if (ttlMs !== undefined && (!Number.isInteger(ttlMs) || !(ttlMs > 0) || ttlMs > ACTOR_MAX_TTL_MS)) {
    errors.push(`ttl must be 1..${ACTOR_MAX_TTL_MS} ms for Actor`);
  }
  if (maxActions !== undefined && (!Number.isInteger(maxActions) || !(maxActions > 0) || maxActions > ACTOR_MAX_ACTIONS)) {
    errors.push(`maxActions must be 1..${ACTOR_MAX_ACTIONS} for Actor`);
  }
  if (token && finiteNow(now) && now >= token.expiresAt) errors.push("token expired");
  if (token && !(token.maxActions > 0)) errors.push("token maxActions must be positive");
  if (errors.length) {
    const auditLog = appendAudit(createAudit(),
      { kind: "actor-lease-refused", detail: `task=${envelope?.taskId ?? "none"} ${errors.join("; ")}`,
        taskId: /^[A-Za-z0-9_-]{1,128}$/.test(envelope?.taskId ?? "") ? envelope.taskId : null,
        evidence: errors.join("; ") },
      finiteNow(now) ? now : 0);
    return { ok: false, lease: null, errors, reason: errors.join("; "), audit: auditLog };
  }
  const lease = {
    taskId: envelope.taskId, agentId: token.agentId, tabId,
    envelope: clone(envelope), token: clone(token),
    issuedAt: now,
    expiresAt: Math.min(now + (ttlMs ?? ACTOR_MAX_TTL_MS), token.expiresAt),
    maxActions: Math.min(maxActions ?? ACTOR_MAX_ACTIONS, token.maxActions, ACTOR_MAX_ACTIONS),
    actionCount: 0, fileCount: 0, status: "active", cloud: false,
    approvals: [], nextApproval: 0, audit: createAudit(),
  };
  audit(lease, "actor-lease-created",
    detail(lease, null, null, `tab=${tabId} expires=${lease.expiresAt} maxActions=${lease.maxActions} cloud=off`), now);
  return { ok: true, lease: deepFreeze(lease), audit: lease.audit };
}

export function requestApproval(lease, action, now) {
  const shape = leaseShapeError(lease);
  if (shape) return { ok: false, lease: lease ?? null, reason: shape };
  if (!finiteNow(now)) return { ok: false, lease, reason: "now required" };
  const { lease: current, expired } = applyExpiry(lease, now);
  if (expired) return { ok: false, lease: current, reason: "lease expired, task killed" };
  const next = clone(current);
  const fail = reason => {
    audit(next, "actor-action-denied", detail(next, action, null, `reason=${reason}`), now);
    return { ok: false, lease: deepFreeze(next), reason };
  };
  if (next.status !== "active") return fail(`lease is ${next.status}`);
  const open = next.approvals.filter(a => a.status === "pending" || a.status === "approved").length;
  if (open >= ACTOR_MAX_ACTIONS) return fail("too many open approvals");
  const gate = gateAction(next, action, now);
  if (!gate.ok) return fail(gate.reason);
  let fingerprint;
  try { fingerprint = actionFingerprint(action); } catch { return fail("action is not JSON-serializable"); }
  const id = `approval-${++next.nextApproval}`;
  next.approvals.push({
    id, fingerprint, kind: gate.kind, domain: gate.domain, path: gate.path,
    sensitive: gate.sensitive, status: "pending", requestedAt: now,
    decidedAt: null, decidedBy: null, consumedAt: null,
  });
  audit(next, "actor-approval-requested",
    detail(next, action, id, `fp=${fingerprint.slice(0, 12)} sensitive=${gate.sensitive}`), now);
  return { ok: true, lease: deepFreeze(next), approvalId: id, fingerprint, sensitive: gate.sensitive };
}

export function decideApproval(lease, approvalId, decision, now, { by } = {}) {
  const shape = leaseShapeError(lease);
  if (shape) return { ok: false, lease: lease ?? null, reason: shape };
  if (!finiteNow(now)) return { ok: false, lease, reason: "now required" };
  const { lease: current, expired } = applyExpiry(lease, now);
  if (expired) return { ok: false, lease: current, reason: "lease expired, task killed" };
  const next = clone(current);
  const fail = reason => {
    audit(next, "actor-action-denied", detail(next, null, approvalId, `reason=${reason}`), now);
    return { ok: false, lease: deepFreeze(next), reason };
  };
  // Never approve your own approval: only the user decides.
  if (by !== "user") return fail("only the user can decide approvals");
  if (!["approved", "denied"].includes(decision)) return fail("invalid decision");
  const a = next.approvals.find(x => x.id === approvalId);
  if (!a) return fail("approval not found");
  // Deny wins and is terminal; an approval may still be revoked by deny.
  const allowed = a.status === "pending" || (a.status === "approved" && decision === "denied");
  if (!allowed) return fail(`approval already ${a.status}, deny wins`);
  a.status = decision; a.decidedAt = now; a.decidedBy = by;
  audit(next, decision === "approved" ? "actor-approval-approved" : "actor-approval-denied",
    detail(next, { kind: a.kind, domain: a.domain, path: a.path }, a.id, `fp=${a.fingerprint.slice(0, 12)}`), now);
  return { ok: true, lease: deepFreeze(next), approvalId: a.id, status: a.status };
}

export function executeAction(lease, approvalId, action, now, effect) {
  const shape = leaseShapeError(lease);
  if (shape) return { ok: false, lease: lease ?? null, reason: shape, authorized: false, executed: false };
  if (!finiteNow(now)) return { ok: false, lease, reason: "now required", authorized: false, executed: false };
  const { lease: current, expired } = applyExpiry(lease, now);
  if (expired) {
    return { ok: false, lease: current, reason: "lease expired, task killed", authorized: false, executed: false };
  }
  const next = clone(current);
  const a = next.approvals.find(x => x.id === approvalId);
  const fail = (reason, voidApproval = false) => {
    if (voidApproval && a && (a.status === "approved" || a.status === "pending")) a.status = "void";
    audit(next, "actor-action-denied", detail(next, action, approvalId, `reason=${reason}`), now);
    return { ok: false, lease: deepFreeze(next), reason, authorized: false, executed: false };
  };
  if (!a) return fail("approval not found");
  if (a.status === "denied") return fail("approval denied, deny wins");
  if (a.status === "consumed") return fail("approval already consumed (one action only)");
  if (a.status === "void") return fail("approval void");
  let fingerprint;
  try { fingerprint = actionFingerprint(action); } catch { return fail("action is not JSON-serializable"); }
  if (fingerprint !== a.fingerprint) return fail("action fingerprint does not match approval");
  if (a.status !== "approved") return fail("approval not approved");
  if (next.status !== "active") return fail(`lease is ${next.status}`, true);
  // Broker token re-checked at execution time, not only at request time:
  // expiry and action/file caps may have moved since approval.
  const gate = gateAction(next, action, now);
  if (!gate.ok) return fail(gate.reason, true);

  // Consume before running the effect: a failing effect cannot be retried
  // on the same approval, and the action counts against the lease cap.
  a.status = "consumed"; a.consumedAt = now;
  next.actionCount++;
  if (gate.path && gate.perm === "write") next.fileCount++;
  let result, executed = false, failure = null;
  if (typeof effect === "function") {
    try { result = effect(clone(action)); executed = true; }
    catch (err) { failure = err instanceof Error ? err.message : String(err); }
  }
  if (failure !== null) {
    audit(next, "actor-action-failed",
      detail(next, action, a.id, `fp=${a.fingerprint.slice(0, 12)} effect-error`), now);
  } else {
    audit(next, executed ? "actor-action-executed" : "actor-action-authorized",
      detail(next, action, a.id, `fp=${a.fingerprint.slice(0, 12)}`), now);
  }
  if (next.actionCount >= next.maxActions && next.status === "active") {
    next.status = "exhausted";
    voidOpenApprovals(next);
    audit(next, "actor-lease-exhausted", detail(next, null, null, `actions=${next.actionCount}`), now);
  }
  const frozen = deepFreeze(next);
  if (failure !== null) {
    return { ok: false, lease: frozen, reason: `effect failed: ${failure}`, authorized: true, executed: false };
  }
  return { ok: true, lease: frozen, authorized: true, executed, result };
}

export function revokeLease(lease, now, { by } = {}) {
  const shape = leaseShapeError(lease);
  if (shape) return { ok: false, lease: lease ?? null, reason: shape };
  if (!finiteNow(now)) return { ok: false, lease, reason: "now required" };
  const next = clone(lease);
  if (next.status === "revoked" || next.status === "killed") {
    return { ok: false, lease: deepFreeze(next), reason: `lease already ${next.status}` };
  }
  next.status = "revoked";
  voidOpenApprovals(next);
  audit(next, "actor-lease-revoked",
    detail(next, null, null, `by=${by === "user" ? "user" : "agent"}`), now);
  return { ok: true, lease: deepFreeze(next) };
}

// Explicit expiry tick (anticheat: Actor lease kill at 10 min). Pure:
// returns the killed lease, or the lease unchanged if still alive/terminal.
export function tickLease(lease, now) {
  if (leaseShapeError(lease) || !finiteNow(now)) return lease;
  return applyExpiry(lease, now).lease;
}

export function leaseStatus(lease, now) {
  if (!lease || typeof lease !== "object") return { status: "invalid", cloud: false, expired: true };
  const expired = finiteNow(now) ? now >= lease.expiresAt : false;
  return {
    status: expired && lease.status === "active" ? "expired" : lease.status,
    taskId: lease.taskId, tabId: lease.tabId, cloud: false, expired,
    remainingMs: finiteNow(now) ? Math.max(0, lease.expiresAt - now) : null,
    actionsUsed: lease.actionCount,
    actionsRemaining: Math.max(0, lease.maxActions - lease.actionCount),
    pendingApprovals: (lease.approvals ?? []).filter(a => a.status === "pending").length,
  };
}
