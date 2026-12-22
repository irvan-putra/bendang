#!/usr/bin/env node
// The preview gate's own test: a preview may publish only when main's tip carries a green Code
// checks run. Every answer is driven, including the one that fails while the check is missing.
// Run: node tools/preview_gate_check_tests.js
const assert = require("assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { gateCheck } = require("./preview_gate_check.js");

const TIP = "a".repeat(40);
const OTHER = "b".repeat(40);

function run(id, sha, status, conclusion) {
  return { id, head_sha: sha, status, conclusion };
}

let failures = 0;
function ok(label, fn) {
  try {
    fn();
    console.log("ok   " + label);
  } catch (e) {
    console.log("FAIL " + label + ": " + e.message);
    failures++;
  }
}

ok("a green run on the tip deploys", () => {
  const r = gateCheck(
    { workflow_runs: [run(7, TIP, "completed", "success")] },
    TIP,
  );
  assert.strictEqual(r.deploy, true);
  assert.strictEqual(r.exitCode, 0);
  assert.match(r.line, /passed Code checks/);
});

ok("no run at all stops it", () => {
  const r = gateCheck({ workflow_runs: [] }, TIP);
  assert.strictEqual(r.deploy, false);
  assert.strictEqual(r.exitCode, 1);
  assert.match(r.line, /no Code checks run is recorded/);
});

ok("a green run for another commit stops it", () => {
  const r = gateCheck(
    { workflow_runs: [run(8, OTHER, "completed", "success")] },
    TIP,
  );
  assert.strictEqual(r.deploy, false);
  assert.match(r.line, /no Code checks run is recorded/);
});

ok("a run still going stops it", () => {
  const r = gateCheck(
    { workflow_runs: [run(9, TIP, "in_progress", null)] },
    TIP,
  );
  assert.strictEqual(r.deploy, false);
  assert.match(r.line, /has not finished/);
});

ok("a red run stops it", () => {
  const r = gateCheck(
    { workflow_runs: [run(10, TIP, "completed", "failure")] },
    TIP,
  );
  assert.strictEqual(r.deploy, false);
  assert.match(r.line, /did not pass/);
});

ok("a red run and a green one for the same tip deploys on the green", () => {
  const r = gateCheck(
    {
      workflow_runs: [
        run(11, TIP, "completed", "failure"),
        run(12, TIP, "completed", "success"),
      ],
    },
    TIP,
  );
  assert.strictEqual(r.deploy, true);
});

ok("an unreadable answer stops it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preview-gate-"));
  const file = path.join(dir, "runs.json");
  fs.writeFileSync(file, "not json");
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "preview_gate_check.js"), file, TIP],
    { encoding: "utf8" },
  );
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /could not be read/);
  fs.rmSync(dir, { recursive: true, force: true });
});

ok("the command line answers both ways", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preview-gate-"));
  const green = path.join(dir, "green.json");
  const red = path.join(dir, "red.json");
  fs.writeFileSync(
    green,
    JSON.stringify({ workflow_runs: [run(13, TIP, "completed", "success")] }),
  );
  fs.writeFileSync(
    red,
    JSON.stringify({ workflow_runs: [run(14, TIP, "completed", "failure")] }),
  );
  const g = spawnSync(
    process.execPath,
    [path.join(__dirname, "preview_gate_check.js"), green, TIP],
    { encoding: "utf8" },
  );
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "preview_gate_check.js"), red, TIP],
    { encoding: "utf8" },
  );
  assert.strictEqual(g.status, 0, g.stderr);
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /Stopped, not broken/);
  fs.rmSync(dir, { recursive: true, force: true });
});

if (failures) {
  console.error("preview gate: " + failures + " case(s) failed");
  process.exit(1);
}
console.log("preview gate: all cases passed");
