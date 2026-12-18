// Flow Browser Task Envelope — clean-room, zero dependencies, pure.
// Law (v1.2 hour-03): every task output MUST carry summary + sources +
// diff + test log + SKIPPED + PROVENANCE. An envelope that does not
// declare all six, and an output missing any of them, fail closed.
// PASS is forbidden when tests failed or work was skipped (no fake PASS).

export const REQUIRED_OUTPUT_SECTIONS = Object.freeze(
  ["summary", "sources", "diff", "testLog", "SKIPPED", "PROVENANCE"]);
export const OUTPUT_CONTRACT = REQUIRED_OUTPUT_SECTIONS.join("+");
// Must stay identical to DENY_ALWAYS in core.mjs (asserted by test);
// duplicated here so this module has no import cycle with core.
export const ENVELOPE_DENY_ALWAYS = Object.freeze(
  ["/system/", "/vault/", "/keys/", "/modules/", "/.git/"]);

const MAX_TOKENS = 1_000_000;
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
const nonEmptyStr = v => typeof v === "string" && v.trim().length > 0;
const strList = v => Array.isArray(v) && v.every(nonEmptyStr);
const safePath = v => typeof v === "string" && v.startsWith("/")
  && !v.includes("\\") && !v.split("/").includes("..");

function contractOk(c) {
  if (typeof c === "string")
    return REQUIRED_OUTPUT_SECTIONS.every(s => c.split("+").map(x => x.trim()).includes(s));
  if (Array.isArray(c))
    return REQUIRED_OUTPUT_SECTIONS.every(s => c.includes(s));
  return false;
}

export function validateEnvelope(env) {
  const errors = [];
  if (!isObj(env)) return { ok: false, errors: ["envelope missing"] };
  if (typeof env.taskId !== "string" || !/^[A-Za-z0-9_-]+$/.test(env.taskId))
    errors.push("taskId required (safe charset)");
  if (!nonEmptyStr(env.goal) || env.goal.length > 4000) errors.push("goal required (non-empty string)");
  if (!strList(env.constraints)) errors.push("constraints must be a list of non-empty strings");
  if (!contractOk(env.outputContract))
    errors.push(`outputContract must declare all of ${OUTPUT_CONTRACT}`);
  if (!Number.isInteger(env.maxTokens) || env.maxTokens < 1 || env.maxTokens > MAX_TOKENS)
    errors.push(`maxTokens must be an integer 1..${MAX_TOKENS}`);
  if (!Array.isArray(env.allow) || !env.allow.every(safePath))
    errors.push("allow must be a list of absolute paths without ..");
  // Deny entries may be paths or domains (Actor checks both); the
  // always-deny paths must always be present — deny is additive only.
  if (!Array.isArray(env.deny) || !env.deny.every(d => nonEmptyStr(d) && !d.includes(".."))
      || !ENVELOPE_DENY_ALWAYS.every(d => env.deny.includes(d)))
    errors.push("deny must include the always-deny list (additive only)");
  if (!strList(env.successCriteria) || !env.successCriteria.length)
    errors.push("successCriteria required (non-empty list)");
  if (!strList(env.failureCriteria) || !env.failureCriteria.length)
    errors.push("failureCriteria required (non-empty list)");
  if (env.cloud === true || env.cloudEnabled === true)
    errors.push("cloud is OFF by default; envelope cannot enable it");
  return { ok: errors.length === 0, errors };
}

export function createEnvelope({ taskId, goal, constraints = [], maxTokens,
  allow = [], deny, successCriteria, failureCriteria } = {}) {
  const env = { taskId, goal, constraints, outputContract: OUTPUT_CONTRACT,
    maxTokens, allow, deny: deny ?? [...ENVELOPE_DENY_ALWAYS],
    successCriteria, failureCriteria };
  const check = validateEnvelope(env);
  if (!check.ok) throw new Error(`invalid envelope: ${check.errors.join("; ")}`);
  return Object.freeze(env);
}

function testLogOk(t) {
  if (nonEmptyStr(t)) return { ok: true, failed: null };
  if (isObj(t) && nonEmptyStr(t.command)
      && Number.isInteger(t.passed) && t.passed >= 0
      && Number.isInteger(t.failed) && t.failed >= 0
      && t.passed + t.failed > 0)
    return { ok: true, failed: t.failed };
  return { ok: false, failed: null };
}

export function validateTaskOutput(output, envelope) {
  const errors = [];
  const envCheck = validateEnvelope(envelope);
  if (!envCheck.ok) errors.push(`envelope invalid: ${envCheck.errors.join("; ")}`);
  if (!isObj(output)) return { ok: false, errors: [...errors, "output missing"] };
  if (envelope && output.taskId !== envelope.taskId)
    errors.push("output taskId does not match envelope");
  if (!nonEmptyStr(output.summary)) errors.push("summary required (non-empty)");
  if (!Array.isArray(output.sources) || !output.sources.length
      || !output.sources.every(s => nonEmptyStr(s)
        || (isObj(s) && (nonEmptyStr(s.url) || nonEmptyStr(s.title)))))
    errors.push("sources required (non-empty list of urls/titles)");
  if (!(nonEmptyStr(output.diff)
      || (Array.isArray(output.diff) && output.diff.length
        && output.diff.every(d => nonEmptyStr(d) || (isObj(d) && nonEmptyStr(d.path))))))
    errors.push("diff required (non-empty string or list of paths)");
  const tl = testLogOk(output.testLog);
  if (!tl.ok) errors.push("testLog required (log text or {command, passed, failed} with counts)");
  if (!strList(output.skipped)) errors.push("SKIPPED required (list, empty only if nothing skipped)");
  const p = output.provenance;
  if (!isObj(p) || !nonEmptyStr(p.agentId) || p.taskId !== output.taskId
      || !Number.isFinite(p.createdAt) || !Array.isArray(p.inputs)
      || !p.inputs.every(nonEmptyStr))
    errors.push("PROVENANCE required ({agentId, taskId matching output, finite createdAt, inputs list})");
  if (output.status !== undefined && !["PASS", "WARN", "FAIL"].includes(output.status))
    errors.push("status must be PASS, WARN or FAIL");
  if (output.status === "PASS") {
    if (tl.failed === null || tl.failed > 0)
      errors.push("PASS forbidden: testLog must show measured 0 failures");
    if (Array.isArray(output.skipped) && output.skipped.length)
      errors.push("PASS forbidden: SKIPPED is non-empty, use WARN");
  }
  return { ok: errors.length === 0, errors };
}

export function formatTaskOutput(output, envelope) {
  const check = validateTaskOutput(output, envelope);
  if (!check.ok) return { ok: false, text: null, errors: check.errors };
  const src = output.sources.map(s => typeof s === "string" ? s
    : [s.title, s.url].filter(Boolean).join(" — ")).join("\n");
  const diff = Array.isArray(output.diff)
    ? output.diff.map(d => typeof d === "string" ? d : d.path).join("\n")
    : output.diff;
  const tl = typeof output.testLog === "string" ? output.testLog
    : `${output.testLog.command}: ${output.testLog.passed} passed, ${output.testLog.failed} failed`;
  const p = output.provenance;
  const text = [
    `## Summary\n${output.summary}`,
    `## Sources\n${src}`,
    `## Diff\n${diff}`,
    `## Test log\n${tl}`,
    `## SKIPPED\n${output.skipped.length ? output.skipped.join("\n") : "none"}`,
    `## PROVENANCE\nagent=${p.agentId} task=${p.taskId} at=${p.createdAt} inputs=${p.inputs.join(", ") || "none"}`,
    `status: ${output.status ?? "WARN"}`,
  ].join("\n\n");
  return { ok: true, text, errors: [] };
}
