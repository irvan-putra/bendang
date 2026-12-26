#!/usr/bin/env node
// The build tools' destination: each takes it as an argument, and its own default is the file the
// site loads. Both arms are checked here, so neither is a line that nothing runs. The walkthrough's
// two run cells are checked the same way, with runs a real sweep does not produce. The tools print
// while they load, so their output is collected rather than shown.
// Run: node tools/build_tools_tests.js
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawnSync } = require("child_process");
const { reportArms } = require("./test_common.js");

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
      realm: "Perlak",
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
  "a distinct entry chapter gives the documented date rather than a missing war card",
  walk.entryCell(
    run({ realm: "Kutai", warEntry: null, entryCards: ["ku1950"] }),
  ) === "10 April 1950 (federal entry)",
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
  realm: "Perlak",
  steps: [
    { era: "war", year: 1945.0, card: "a card", pick: "Press" },
    { era: "modern", year: 2000.0, pick: "Advance" },
  ],
});
ok("the follow heading counts the steps", /Perlak, 2 steps<\/h3>/.test(follow));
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
  walk.followFor({ realm: "Perlak", steps: [] }) ===
    '      <h3 id="follow-perlak">Perlak, 0 steps</h3>\n',
);
ok(
  "a run that recorded no steps at all",
  walk.followFor({ realm: "Perlak" }) ===
    '      <h3 id="follow-perlak">Perlak, 0 steps</h3>\n',
);

// The world name merge: a pass adds a name to a tile that has none and refuses a tile that already
// has one, a rewritten invented pass replaces the invented names already in the table, a table with
// no source recorded is credited to GeoNames, and the table is written where it is told rather than
// only where the site loads it.
const mergeTool = require("./build_world_names_merge.js");
const mergeDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-merge-"));
const fixtureTable = () => ({
  source: "GeoNames",
  km: 35,
  tiles: {
    1: ["A place", 2, "geonames"],
    2: ["An invented place", 0, "invented"],
    3: ["An older invented place", 0, "invented"],
    4: ["A place with no source recorded", 1],
  },
});
fs.writeFileSync(
  path.join(mergeDir, "found.json"),
  JSON.stringify([
    { tile: 1, name: "Never taken", km: 3 },
    { tile: 9, name: "Found", km: 4 },
  ]),
);
fs.writeFileSync(
  path.join(mergeDir, "invented.js"),
  'globalThis.WORLD_NAMES_INVENTED = { tiles: [[2, "Replaced", "invented"], [9, "Also taken", "invented"], [10, "Made up", "invented"]] };\n',
);

ok(
  "the world name merge writes the file the site loads when given nothing",
  mergeTool.outPath() === site("data-world-names.js"),
);
ok(
  "and writes where it is told",
  mergeTool.outPath("/tmp/x.js") === "/tmp/x.js",
);

const realOut = path.join(mergeDir, "real.js");
const real = mergeTool.merge({ out: realOut });
ok(
  "the merge reads the table the site loads when it is given none",
  Object.keys(real.tiles).length > 20000,
);
ok(
  "it writes the table where it is told",
  fs.existsSync(realOut) &&
    /^globalThis\.WORLD_NAMES = /m.test(fs.readFileSync(realOut, "utf8")),
);
ok(
  "it records the day it ran",
  fs
    .readFileSync(realOut, "utf8")
    .includes("on " + new Date().toISOString().slice(0, 10)),
);

const both = mergeTool.merge({
  table: fixtureTable(),
  wikidata: path.join(mergeDir, "found.json"),
  invented: path.join(mergeDir, "invented.js"),
  out: path.join(mergeDir, "both.js"),
  today: "2026-01-02",
});
ok(
  "a documented name is added to a tile that has none",
  both.tiles[9][0] === "Found" && both.tiles[9][2] === "wikidata",
);
ok(
  "a tile that already has a name keeps it",
  both.tiles[1][0] === "A place" && both.added.wikidata === 1,
);
ok(
  "an invented name is added to the tile its pass names",
  both.tiles[10][0] === "Made up" && both.added.invented === 1,
);
ok(
  "a tile named by the documented pass is not renamed by the invented one",
  both.tiles[9][0] === "Found",
);
ok(
  "a tile with no source recorded is counted as unknown",
  both.before.unknown === 1,
);
ok(
  "the header records the day the merge ran",
  fs.readFileSync(both.out, "utf8").includes("on 2026-01-02"),
);
ok(
  "the header names every source and how many tiles carry it",
  fs.readFileSync(both.out, "utf8").includes("wikidata 1"),
);

const replaced = mergeTool.merge({
  table: fixtureTable(),
  replaceInvented: true,
  invented: path.join(mergeDir, "invented.js"),
  out: path.join(mergeDir, "replaced.js"),
  today: "2026-01-02",
});
ok(
  "a rewritten invented pass replaces the invented name already there",
  replaced.tiles[2][0] === "Replaced",
);
ok(
  "and the invented name it does not name is dropped",
  replaced.tiles[3] === undefined,
);
ok(
  "the invented count falls by what it replaced",
  replaced.before.invented === 0,
);

const noSource = mergeTool.merge({
  table: { tiles: { 1: ["A place", 2, "geonames"] } },
  out: path.join(mergeDir, "nosource.js"),
  today: "2026-01-02",
});
ok(
  "a table with no source recorded is credited to GeoNames",
  fs.readFileSync(noSource.out, "utf8").includes("from GeoNames,"),
);

// Run as a program, which is how the passes are merged by hand: it prints what it merged.
const ran = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names_merge.js"),
    "--out",
    path.join(mergeDir, "cli.js"),
  ],
  { encoding: "utf8" },
);
ok(
  "the tool run as a program prints what it merged",
  ran.status === 0 && JSON.parse(ran.stdout).tiles > 20000,
);
// A destination named with no file after it is refused rather than written to a file called "true".
const noValue = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_world_names_merge.js"), "--out"],
  { encoding: "utf8" },
);
ok("a destination with no value is refused", noValue.status !== 0);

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

reportArms(report, "build tools: 3 of 3 checks passed", ok);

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
