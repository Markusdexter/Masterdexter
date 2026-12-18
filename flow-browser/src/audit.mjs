// Flow Browser audit log — clean-room, zero dependencies, pure.
// Hour-04: every entry carries timestamp, category
// (approval/denial/file/network/system), task_id (or null for shell
// events with no task) and evidence; append-only hash chain, canonical
// hashing, fail-closed append (never extends a broken chain), strict
// verify (seq=index, monotonic time, exact key set). Legacy build-001
// entries (seq/at/kind/detail/prev/hash) still verify under their
// original hash formula so persisted state is not orphaned; new
// entries are always the strict shape. Truncation is only detectable
// against a known head/length anchor — verifyAudit accepts
// {expectedHead, expectedEntries}; without an anchor a valid prefix
// verifies, and that limit is stated, not hidden. Hash chain is
// tamper-evidence, not a signature: cryptographic signing arrives
// with the Rust Broker secret (SKIPPED, see BUILD-LOG).
import { sha256Hex } from "./sha256.mjs";

export const AUDIT_CATEGORIES = Object.freeze(
  ["approval", "denial", "file", "network", "system"]);
const EVIDENCE_REQUIRED = new Set(["approval", "denial", "file", "network"]);
const KIND_RE = /^[a-z][a-z0-9-]{0,63}$/;
const TASK_RE = /^[A-Za-z0-9_-]{1,128}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const MAX_DETAIL = 2048, MAX_EVIDENCE = 1024;

// Category is derived from kind, never caller-chosen: a denial cannot
// be relabelled as a routine system event.
export function auditCategory(kind) {
  const k = String(kind ?? "");
  if (/(^|-)denied$|^deny$|(^|-)refused$/.test(k)) return "denial";
  if (k.startsWith("approval") || k.includes("-approval-")) return "approval";
  if (k.startsWith("file-") || k === "file") return "file";
  if (k.startsWith("network") || ["navigate", "back", "forward", "cloud"].includes(k))
    return "network";
  return "system";
}

// Credentials never enter the log: URL userinfo, token/password-style
// query or key=value pairs, and Bearer tokens are redacted at append.
export function redactAuditText(text) {
  return String(text)
    .replace(/([a-z][a-z0-9+.-]{0,31}:\/\/)[^/@\s]+@/gi, "$1[redacted]@") // scheme bounded: unbounded quantifier backtracks O(n^2) on long word runs (hour-07)
    .replace(/\b(token|password|passwd|secret|api[-_]?key|auth)=([^\s&#]+)/gi, "$1=[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [redacted]");
}

function canonical(entry) {
  const keys = Object.keys(entry).filter(k => k !== "hash").sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${JSON.stringify(entry[k])}`).join(",")}}`;
}
const entryHash = entry => sha256Hex(canonical(entry));

export function createAudit() { return []; }
export function auditHead(audit) {
  return Array.isArray(audit) && audit.length ? audit[audit.length - 1].hash : "genesis";
}

function shapeError(e, index, prev, prevAt) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return "entry not an object";
  if (e.seq !== index) return "seq does not equal index";
  if (!Number.isFinite(e.at)) return "timestamp not finite";
  if (prevAt !== null && e.at < prevAt) return "timestamp goes backwards";
  if (typeof e.kind !== "string" || !KIND_RE.test(e.kind)) return "kind malformed";
  if (typeof e.detail !== "string" || !e.detail || e.detail.length > MAX_DETAIL)
    return "detail malformed";
  if (e.prev !== prev) return "prev link broken";
  if (typeof e.hash !== "string" || !HASH_RE.test(e.hash)) return "hash malformed";
  const keys = Object.keys(e).sort().join(",");
  if (keys === "at,detail,hash,kind,prev,seq") { // legacy build-001 shape
    const { hash, ...rest } = e;
    // Legacy hash covered JSON.stringify in insertion order; rebuild
    // that exact order rather than trusting stored key order.
    const legacy = { seq: e.seq, at: e.at, kind: e.kind, detail: e.detail, prev: e.prev };
    if (sha256Hex(JSON.stringify(legacy)) !== hash) return "hash mismatch";
    return null;
  }
  if (keys !== "at,category,detail,evidence,hash,kind,prev,seq,taskId")
    return "entry keys malformed";
  if (e.category !== auditCategory(e.kind)) return "category does not match kind";
  if (e.taskId !== null && (typeof e.taskId !== "string" || !TASK_RE.test(e.taskId)))
    return "taskId malformed";
  if (typeof e.evidence !== "string" || e.evidence.length > MAX_EVIDENCE)
    return "evidence malformed";
  if (EVIDENCE_REQUIRED.has(e.category) && !e.evidence)
    return "evidence required for approval/denial/file/network";
  if (entryHash(e) !== e.hash) return "hash mismatch";
  return null;
}

export function verifyAudit(audit, anchor = {}) {
  if (!Array.isArray(audit)) return { ok: false, reason: "audit is not an array" };
  let prev = "genesis", prevAt = null;
  for (let i = 0; i < audit.length; i++) {
    const err = shapeError(audit[i], i, prev, prevAt);
    if (err) return { ok: false, atSeq: i, reason: err };
    prev = audit[i].hash; prevAt = audit[i].at;
  }
  if (anchor.expectedEntries !== undefined && anchor.expectedEntries !== audit.length)
    return { ok: false, reason: `entries ${audit.length} != expected ${anchor.expectedEntries} (truncated or extended)` };
  if (anchor.expectedHead !== undefined && anchor.expectedHead !== prev)
    return { ok: false, reason: "head does not match anchor (truncated or extended)" };
  return { ok: true, entries: audit.length, head: prev };
}

export function appendAudit(audit, event, now) {
  if (!Array.isArray(audit)) throw new Error("audit must be an array");
  const check = verifyAudit(audit);
  if (!check.ok) throw new Error(`refusing to extend broken audit chain: ${check.reason}`);
  if (!event || typeof event !== "object") throw new Error("audit event required");
  if (!Number.isFinite(now)) throw new Error("audit timestamp must be finite");
  if (audit.length && now < audit[audit.length - 1].at)
    throw new Error("audit timestamp goes backwards");
  const { kind } = event;
  if (typeof kind !== "string" || !KIND_RE.test(kind)) throw new Error("audit kind malformed");
  const category = auditCategory(kind);
  if (event.category !== undefined && event.category !== category)
    throw new Error(`audit category ${event.category} does not match kind ${kind} (${category})`);
  if (typeof event.detail !== "string" || !event.detail || event.detail.length > MAX_DETAIL)
    throw new Error("audit detail required, max 2048 chars");
  const evidence = event.evidence ?? "";
  if (typeof evidence !== "string" || evidence.length > MAX_EVIDENCE)
    throw new Error("audit evidence must be a string, max 1024 chars");
  if (EVIDENCE_REQUIRED.has(category) && !evidence)
    throw new Error(`audit evidence required for ${category} entry ${kind}`);
  const taskId = event.taskId ?? null;
  if (taskId !== null && (typeof taskId !== "string" || !TASK_RE.test(taskId)))
    throw new Error("audit taskId malformed");
  const entry = {
    seq: audit.length, at: now, category, kind, taskId,
    detail: redactAuditText(event.detail),
    evidence: redactAuditText(evidence),
    prev: auditHead(audit),
  };
  entry.hash = entryHash(entry);
  return [...audit, entry];
}

// hour-25: export/archive — the remedy the shell cap refusal names.
// Export is pure (mutates nothing, so its anchor cannot go stale from
// exporting itself) and self-verifying: format tag, entry count, head
// anchor and a digest over the entries; verifyAuditExport re-checks
// chain + anchors + digest, so truncation/tamper of the file is
// detectable. Archive (core ARCHIVE_AUDIT) only replaces the exact
// exported head+count and seeds the new chain with that anchor —
// evidence moves to the export file, never silently evicted. Honest
// limit: the shell cannot prove the user saved the download; the
// archive click is the user's assertion, labelled as such in the UI.
export function buildAuditExport(audit, now) {
  const check = verifyAudit(audit);
  if (!check.ok) return { ok: false, reason: `audit chain broken: ${check.reason}` };
  if (!Number.isFinite(now)) return { ok: false, reason: "export timestamp must be finite" };
  const body = { format: "flow-browser-audit-export", version: 1,
    exportedAt: now, entries: audit.length, head: check.head,
    digest: sha256Hex(JSON.stringify(audit)), audit };
  return { ok: true, entries: body.entries, head: body.head,
    digest: body.digest, text: JSON.stringify(body, null, 2) };
}
export function verifyAuditExport(text) {
  let body;
  try { body = JSON.parse(text); } catch { return { ok: false, reason: "export is not JSON" }; }
  if (!body || body.format !== "flow-browser-audit-export" || body.version !== 1
      || !Number.isInteger(body.entries) || typeof body.head !== "string"
      || typeof body.digest !== "string" || !Array.isArray(body.audit))
    return { ok: false, reason: "export shape malformed" };
  if (sha256Hex(JSON.stringify(body.audit)) !== body.digest)
    return { ok: false, reason: "export digest mismatch (tampered)" };
  const check = verifyAudit(body.audit,
    { expectedHead: body.head, expectedEntries: body.entries });
  if (!check.ok) return { ok: false, reason: check.reason };
  return { ok: true, entries: body.entries, head: body.head };
}
