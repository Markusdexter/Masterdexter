import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";

const root = new URL("..", import.meta.url);
const read = p => readFile(new URL(p, root), "utf8");

test("every element app.mjs looks up exists in index.html", async () => {
  const [html, app] = await Promise.all([read("index.html"), read("src/app.mjs")]);
  const ids = [...app.matchAll(/\$\("([\w-]+)"\)/g)].map(m => m[1]);
  assert.ok(ids.length >= 20, `expected many lookups, got ${ids.length}`);
  for (const id of new Set(ids)) assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
});

test("no banned markers or fake claims in shipped code", async () => {
  const files = ["index.html", "src/app.mjs", "src/core.mjs", "tools/serve.mjs", "src-tauri/src/main.rs"];
  for (const f of files) {
    const text = await read(f);
    assert.doesNotMatch(text, /TODO|FIXME|lorem/i, f);
    assert.doesNotMatch(text, /trust[^<]{0,20}\d+\s*%/i, f);
  }
  const app = await read("src/app.mjs");
  assert.match(app, /No tab loaded/);
  assert.match(app, /Approval queue empty/);
  assert.match(app, /No records yet/);
  assert.match(app, /Trust: <b>UNVERIFIED<\/b>/);
});

test("provenance v1.1 statements present", async () => {
  const p = await read("PROVENANCE.md");
  for (const line of ["Not a fork.", "Clean-room replacement of Freebuff snapshot on 2026-12-17.",
    "Original snapshot in branch archive/freebuff-snapshot.", "No upstream code copied on trust.",
    "Fork candidates Forkit/Taser UNVERIFIED"]) assert.ok(p.includes(line), line);
});

test("server serves shell, core and build log on localhost", async () => {
  const port = 18765;
  const proc = spawn(process.execPath, ["tools/serve.mjs"], {
    cwd: root, env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
  try {
    let html = "";
    for (let i = 0; i < 50 && !html; i++) {
      try { html = await (await fetch(`http://127.0.0.1:${port}/`)).text(); }
      catch { await new Promise(r => setTimeout(r, 100)); }
    }
    assert.match(html, /FLOW BROWSER/);
    const core = await (await fetch(`http://127.0.0.1:${port}/src/core.mjs`)).text();
    assert.match(core, /brokerCheck/);
    const log = await (await fetch(`http://127.0.0.1:${port}/BUILD-LOG.md`)).text();
    assert.match(log, /build-001/);
    const escape = await fetch(`http://127.0.0.1:${port}/../EVALUATION-2026-12-17.md`);
    assert.ok([403, 404].includes(escape.status), `path escape status ${escape.status}`);
  } finally { proc.kill(); }
});
