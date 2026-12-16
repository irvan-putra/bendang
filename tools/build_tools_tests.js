#!/usr/bin/env node
// The build tools' destination: each takes it as an argument, and its own default is the file the
// site loads. Both arms are checked here, so neither is a line that nothing runs. The tools print
// while they load, so their output is collected rather than shown.
// Run: node tools/build_tools_tests.js
const path = require("path");

const failed = [];
const ok = (name, cond) => {
  if (!cond) failed.push(name);
};
const site = (f) => path.join(__dirname, "..", "site", f);

const quiet = () => {
  const log = console.log;
  console.log = (...a) => void a;
  return () => {
    console.log = log;
  };
};

const TOOLS = [
  ["build_hexreg", "data-hexreg.js"],
  ["build_world_tiles", "data-world-tiles.js"],
  ["build_yieldprov", "data-yieldprov.js"],
];

const restore = quiet();
const loaded = TOOLS.map(([tool]) => [tool, require("./" + tool + ".js")]);
restore();

for (const [tool, file] of TOOLS) {
  const m = loaded.find(([t]) => t === tool)[1];
  ok(
    tool + " writes the site file when given nothing",
    m.outPath() === site(file),
  );
  ok(tool + " writes where it is told", m.outPath("/tmp/x.js") === "/tmp/x.js");
  ok(
    tool + " falls back on an empty destination",
    m.outPath("") === site(file),
  );
}

if (failed.length) {
  for (const f of failed) console.log("[FAIL] " + f);
  process.exit(1);
}
console.log(
  "build tools: " +
    TOOLS.length * 3 +
    " of " +
    TOOLS.length * 3 +
    " destination checks passed",
);
