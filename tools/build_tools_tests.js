#!/usr/bin/env node
// The build tools' destination: each takes it as an argument, and its own default is the file the
// site loads. Both arms are checked here, so neither is a line that nothing runs. The walkthrough's
// two run cells are checked the same way, with runs a real sweep does not produce. The tools print
// while they load, so their output is collected rather than shown.
// Run: node tools/build_tools_tests.js
const path = require("path");

const failed = [];
let checks = 0;
const ok = (name, cond) => {
  checks++;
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

// The regency area from the table the build reads, including a regency the table does not name.
const hexreg = loaded.find(([t]) => t === "build_hexreg")[1];
ok(
  "a regency the area table names",
  hexreg.areaA(["11", "22", 9], { "11|22": [0, 42] }) === 42,
);
ok(
  "a regency the area table does not name",
  hexreg.areaA(["11", "33", 9], { "11|22": [0, 42] }) === 9,
);

// The walkthrough's whitespace collapse, with text and with nothing at all.
ok(
  "a card quoted with its runs of whitespace collapsed",
  walk.one("  a\n  b ") === "a b",
);
ok("no text at all", walk.one(undefined) === "");

// The tile builder's path unwrapping: a step that jumps the dateline each way, and a path that
// spans enough of the board to be closed over a pole.
const tiles = loaded.find(([t]) => t === "build_world_tiles")[1];
ok(
  "a step east across the dateline",
  tiles.pathBounds([0, 0, 8000, 0]).n === 2,
);
ok(
  "a step west across the dateline",
  tiles.pathBounds([179, 0, -179, 0]).n === 2,
);
const polar = tiles.pathBounds([0, 0, 4000, 0, 8000, 0, 12000, 0]);
ok("a path closed over a pole", polar.n === 6);
ok("the pole it is closed over", polar.la[polar.la.length - 1] === 90);
const southern = tiles.pathBounds([
  0, 2000, 4000, 2000, 8000, 2000, 12000, 2000,
]);
ok(
  "a path closed over the southern pole",
  southern.la[southern.la.length - 1] === -90,
);

// The walkthrough's followable sequence: a run with steps in two eras, and a run that recorded
// none at all.
const follow = walk.followFor({
  realm: "Pasai",
  steps: [
    { era: "war", year: 1945.0, card: "a card", pick: "Press" },
    { era: "modern", year: 2000.0, pick: "Advance" },
  ],
});
ok("the follow heading counts the steps", /Pasai, 2 steps<\/h3>/.test(follow));
ok(
  "a quoted card",
  /<span class="q">a card<\/span> then <b>Press<\/b>/.test(follow),
);
ok(
  "a pick from the realm bar",
  /<span class="yr">2000\.0<\/span> Pick <b>Advance<\/b> from the realm bar/.test(
    follow,
  ),
);
ok(
  "the second era opens its own list",
  /<ol class="steps" start="2">/.test(follow),
);
ok(
  "a run with no steps",
  walk.followFor({ realm: "Pasai", steps: [] }) ===
    '      <h3 id="follow-pasai">Pasai, 0 steps</h3>\n',
);
ok(
  "a run that recorded no steps at all",
  walk.followFor({ realm: "Pasai" }) ===
    '      <h3 id="follow-pasai">Pasai, 0 steps</h3>\n',
);

// How the run ends: a failed check is named and the run exits 1, a clean run says how many passed.
// It takes its sink and its exit, so both arms are driven from here instead of waiting for a
// check to fail.
function report(failed, checks, log = console.log, exit = process.exit) {
  if (failed.length) {
    for (const f of failed) log("[FAIL] " + f);
    exit(1);
    return;
  }
  log(
    "build tools: " +
      (checks - failed.length) +
      " of " +
      checks +
      " checks passed",
  );
}

const named = [];
let code = null;
report(
  ["a check"],
  3,
  (m) => named.push(m),
  (c) => (code = c),
);
ok("a failed check is named", named[0] === "[FAIL] a check");
ok("a failed check exits 1", code === 1);
const passing = [];
report(
  [],
  3,
  (m) => passing.push(m),
  (c) => void c,
);
ok(
  "a clean run says how many passed",
  passing[0] === "build tools: 3 of 3 checks passed",
);

// The runner's own failure line: a check that fails has to be named, and the name has to reach the
// list the run reports at the end. The failure is taken back out of the list and the count so this
// file's own total is not the deliberate one.
ok("a check that fails on purpose", false);
const namedFailure = failed.pop();
checks--;
ok(
  "a failed check is named in the list",
  namedFailure === "a check that fails on purpose",
);

report(failed, checks);
