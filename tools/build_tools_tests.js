#!/usr/bin/env node
// The build tools' destination: each takes it as an argument, and its own default is the file the
// site loads. Both arms are checked here, so neither is a line that nothing runs. The walkthrough's
// two run cells are checked the same way, with runs a real sweep does not produce. The tools print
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
  ["build_walkthrough", "walkthrough/index.html"],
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

// The walkthrough's two run cells: a played run with a struggle card and with none, a run that
// ended and one that stopped early, and a realm the entry table does not name.
const walk = loaded.find(([t]) => t === "build_walkthrough")[1];
const run = (over) =>
  Object.assign(
    {
      realm: "Pasai",
      warEntry: 1945.3,
      warCards: 2,
      clicks: 9,
      eras: "war",
      snap: { t: 1900 },
      clock: 4,
    },
    over,
  );
ok(
  "a run with a struggle card and a dated entry",
  /^[0-9]{1,2} [A-Z][a-z]+ [0-9]{4}, at 1945\.30$/.test(
    walk.entryCell(run({})),
  ),
);
ok(
  "a run with a struggle card and no dated entry",
  walk.entryCell(run({ realm: "Nowhere" })) === "at 1945.30",
);
ok(
  "a run with no struggle card and a known entry kind",
  /^no struggle card \(.+ entry\)$/.test(
    walk.entryCell(run({ warEntry: null })),
  ),
);
ok(
  "a run with no struggle card and no entry kind",
  walk.entryCell(run({ warEntry: null, realm: "Nowhere" })) ===
    "no struggle card",
);
ok(
  "a run that ended",
  walk.endCell(run({ ending: "the realm ends" })) === "the realm ends",
);
ok(
  "a run that reached 2023",
  walk.endCell(run({ snap: { t: 2024 } })) === "ran to 2023",
);
ok(
  "a run that stopped early",
  walk.endCell(run({ snap: { t: 1900 } })) === "stopped at 1900.0",
);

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
