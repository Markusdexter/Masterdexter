import test from "node:test";
import assert from "node:assert/strict";
import {
  OUTPUT_CONTRACT, REQUIRED_OUTPUT_SECTIONS, ENVELOPE_DENY_ALWAYS,
  createEnvelope, validateEnvelope, validateTaskOutput, formatTaskOutput,
} from "../src/envelope.mjs";
import { DENY_ALWAYS, validateEnvelope as coreValidate } from "../src/core.mjs";

const NOW = 1_700_000_000_000;
const env = (over = {}) => ({
  taskId: "t1", goal: "do the thing", constraints: ["cloud off"],
  outputContract: OUTPUT_CONTRACT, maxTokens: 8000,
  allow: ["/work/t1/"], deny: [...ENVELOPE_DENY_ALWAYS],
  successCriteria: ["done"], failureCriteria: ["denied"], ...over,
});
const output = (over = {}) => ({
  taskId: "t1", status: "WARN",
  summary: "did the thing, measured",
  sources: [{ title: "core", url: "src/core.mjs" }],
  diff: "src/envelope.mjs added",
  testLog: { command: "node --test tests/envelope.test.mjs", passed: 8, failed: 0 },
  skipped: ["Tauri compile: toolchain absent"],
  provenance: { agentId: "hour-03", taskId: "t1", createdAt: NOW, inputs: ["BUILD-LOG.md"] },
  ...over,
});

test("contract names exactly the six mandatory sections", () => {
  assert.deepEqual([...REQUIRED_OUTPUT_SECTIONS],
    ["summary", "sources", "diff", "testLog", "SKIPPED", "PROVENANCE"]);
  for (const s of REQUIRED_OUTPUT_SECTIONS) assert.ok(OUTPUT_CONTRACT.includes(s), s);
  assert.deepEqual([...ENVELOPE_DENY_ALWAYS], [...DENY_ALWAYS]);
});

test("valid envelope passes; core re-export is the same strict validator", () => {
  assert.equal(validateEnvelope(env()).ok, true);
  assert.equal(coreValidate(env()).ok, true);
  assert.equal(coreValidate(env({ outputContract: "summary" })).ok, false);
});

test("outputContract must declare all six sections, string or list form", () => {
  for (const bad of ["summary", "summary+sources+diff", "", null, 42,
    ["summary", "sources", "diff", "testLog", "SKIPPED"],
    ["summary", "sources", "diff", "testLog", "skipped", "provenance"]])
    assert.equal(validateEnvelope(env({ outputContract: bad })).ok, false, JSON.stringify(bad));
  assert.equal(validateEnvelope(env({
    outputContract: [...REQUIRED_OUTPUT_SECTIONS, "audit"] })).ok, true);
});

test("envelope fields fail closed: ids, goal, tokens, lists, deny superset", () => {
  const bads = [
    { taskId: "../t1" }, { taskId: "" }, { taskId: 7 }, { goal: "  " }, { goal: null },
    { constraints: "cloud off" }, { constraints: [""] }, { constraints: [42] },
    { maxTokens: Infinity }, { maxTokens: NaN }, { maxTokens: 1.5 },
    { maxTokens: 0 }, { maxTokens: 1_000_001 },
    { allow: ["work/t1"] }, { allow: ["/work/../vault/"] }, { allow: "x" },
    { deny: [] }, { deny: ENVELOPE_DENY_ALWAYS.slice(1) },
    { successCriteria: "done" }, { successCriteria: [] }, { successCriteria: [" "] },
    { failureCriteria: [] }, { cloudEnabled: true }, { cloud: true },
  ];
  for (const b of bads)
    assert.equal(validateEnvelope(env(b)).ok, false, JSON.stringify(b));
  assert.equal(validateEnvelope(null).ok, false);
  assert.equal(validateEnvelope([]).ok, false);
});

test("createEnvelope fills contract + deny defaults and refuses bad input", () => {
  const e = createEnvelope({ taskId: "t9", goal: "g", maxTokens: 100,
    allow: ["/work/t9/"], successCriteria: ["s"], failureCriteria: ["f"] });
  assert.equal(e.outputContract, OUTPUT_CONTRACT);
  assert.deepEqual(e.deny, [...ENVELOPE_DENY_ALWAYS]);
  assert.equal(validateEnvelope(e).ok, true);
  assert.throws(() => createEnvelope({ taskId: "t9" }), /goal/);
  assert.throws(() => createEnvelope(env({ deny: [] })), /deny/);
});

test("mandatory output: every section required and non-empty", () => {
  assert.equal(validateTaskOutput(output(), env()).ok, true);
  for (const key of ["summary", "sources", "diff", "testLog", "skipped", "provenance"]) {
    const o = output(); delete o[key];
    const r = validateTaskOutput(o, env());
    assert.equal(r.ok, false, key);
    assert.ok(r.errors.some(e => e.toLowerCase().includes(key.toLowerCase())), `${key}: ${r.errors}`);
  }
  for (const b of [{ summary: " " }, { sources: [] }, { sources: [""] },
    { sources: [{}] }, { diff: "" }, { diff: [] }, { skipped: "none" },
    { skipped: [""] }, { provenance: "me" }, { provenance: { agentId: "a" } },
    { testLog: "" }, { testLog: { command: "x", passed: 0, failed: 0 } },
    { testLog: { command: "x", passed: -1, failed: 0 } },
    { testLog: { command: "x", passed: 1.5, failed: 0 } }])
    assert.equal(validateTaskOutput(output(b), env()).ok, false, JSON.stringify(b));
});

test("output must belong to the envelope task; provenance must match", () => {
  assert.equal(validateTaskOutput(output({ taskId: "other" }), env()).ok, false);
  assert.equal(validateTaskOutput(output({
    provenance: { agentId: "a", taskId: "other", createdAt: NOW, inputs: [] } }), env()).ok, false);
  assert.equal(validateTaskOutput(output({
    provenance: { agentId: "a", taskId: "t1", createdAt: NaN, inputs: [] } }), env()).ok, false);
  assert.equal(validateTaskOutput(output(), null).ok, false);
});

test("no fake PASS: failures or skipped work forbid PASS status", () => {
  assert.equal(validateTaskOutput(output({ status: "PASS" }), env()).ok, false);
  assert.equal(validateTaskOutput(output({ status: "PASS", skipped: [] }), env()).ok, true);
  assert.equal(validateTaskOutput(output({ status: "PASS", skipped: [],
    testLog: { command: "x", passed: 3, failed: 1 } }), env()).ok, false);
  assert.equal(validateTaskOutput(output({ status: "FAIL",
    testLog: { command: "x", passed: 3, failed: 1 } }), env()).ok, true);
  assert.equal(validateTaskOutput(output({ status: "GREEN" }), env()).ok, false);
});

test("formatTaskOutput renders all six headings or refuses invalid output", () => {
  const r = formatTaskOutput(output(), env());
  assert.equal(r.ok, true);
  for (const h of ["Summary", "Sources", "Diff", "Test log", "SKIPPED", "PROVENANCE"])
    assert.ok(r.text.includes(h), h);
  assert.ok(r.text.includes("8 passed, 0 failed"));
  const bad = formatTaskOutput(output({ summary: "" }), env());
  assert.equal(bad.ok, false);
  assert.equal(bad.text, null);
});
