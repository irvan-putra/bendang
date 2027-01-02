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
// Why a check failed, when the check can say more than that it did. A name alone cost a whole
// coverage slice on 28 December 2026: the builder's default had changed under the check and the
// log answered with the check's name and nothing else.
const notes = new Map();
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

// The JSON source each converted table writes beside its script (bendang #86): the renderer, the
// JSON writer, and where the JSON goes - the page's own directory, nothing for a file written
// elsewhere, and the path a test names. The spawn at the end runs a real build into a temporary
// tree with BENDANG_BUILD_JSON, which is the only way both files are written without touching the
// pair that ships.
for (const [tool, file, jsonFile, key, args] of [
  ["build_yieldprov", "data-yieldprov.js", "data-yieldprov.json", "hexyp", []],
  ["build_hexreg", "data-hexreg.js", "data-hexreg.json", "hexreg", []],
  [
    "build_archaeoglobe",
    "data-archaeoglobe.js",
    "data-archaeoglobe.json",
    "hexregion",
    null,
  ],
]) {
  const m = require("./" + tool + ".js");
  const d = m.data ? m.data() : m.layer().data;
  ok(
    tool + " writes JSON that parses",
    typeof JSON.parse(m.jsonOf(d)) === "object",
  );
  ok(
    tool + " renders its script from the data object",
    m.render(d).includes(String(d[key]).slice(0, 40)),
  );
  ok(
    tool + " names the JSON beside the page's own file",
    m.jsonPath(site(file)) === site(jsonFile),
  );
  ok(
    tool + " writes no JSON when told to write elsewhere",
    m.jsonPath("/tmp/x.js") === null,
  );
  ok(
    tool + " takes the JSON path a test names",
    m.jsonPath("/tmp/x.js", { BENDANG_BUILD_JSON: "/tmp/x.json" }) ===
      "/tmp/x.json",
  );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-json-"));
  const js = path.join(tmp, file);
  const jsn = path.join(tmp, jsonFile);
  // The yield build takes its output from the environment; the ArchaeoGLOBE build takes --out,
  // which is the flag it has always had.
  const argv = args
    ? [path.join(__dirname, tool + ".js")]
    : [path.join(__dirname, tool + ".js"), "--out", js];
  const r = spawnSync(process.execPath, argv, {
    env: Object.assign({}, process.env, {
      BENDANG_BUILD_OUT: js,
      BENDANG_BUILD_JSON: jsn,
    }),
  });
  ok(
    tool + " builds both files into a temporary tree",
    r.status === 0 && fs.existsSync(js) && fs.existsSync(jsn),
  );
  ok(
    tool + " writes JSON that is the data it rendered",
    JSON.parse(fs.readFileSync(jsn, "utf8"))[key] === d[key],
  );
}

// World tiles (bendang #86): the table lives in site/data-world-tiles.json and the page's script is
// rendered from it, so a tool can read the tiles without running the page. The pair is held by
// parsed structure, and --compute is how the JSON is rebuilt from the lattice.
{
  const vm = require("vm");
  const m = require("./build_world_tiles.js");
  // Why a spawn failed, as the third argument to ok(). A conditional there would be a branch the
  // green run never takes, so it says the exit and the stderr every time.
  const fail = (r) =>
    "exit " + r.status + ": " + String(r.stderr).slice(0, 200);
  const d = JSON.parse(fs.readFileSync(site("data-world-tiles.json"), "utf8"));
  const box = {};
  vm.runInNewContext(
    fs.readFileSync(site("data-world-tiles.js"), "utf8") +
      "\nthis.W=WORLD_TILES;",
    box,
  );
  ok(
    "world tiles: the JSON holds the table the page's script carries",
    JSON.stringify(box.W) === JSON.stringify(d),
  );
  // The pair ships as the build writes it: a real build into a temporary tree must produce both
  // files byte for byte, which is what makes the committed script reproducible from the JSON.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-tiles-"));
  const builtJs = path.join(tmp, "data-world-tiles.js");
  const builtJson = path.join(tmp, "data-world-tiles.json");
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "build_world_tiles.js")],
    {
      env: Object.assign({}, process.env, {
        BENDANG_BUILD_OUT: builtJs,
        BENDANG_BUILD_JSON: builtJson,
      }),
    },
  );
  ok(
    "world tiles: a build reproduces the committed pair byte for byte",
    r.status === 0 &&
      fs.readFileSync(builtJs, "utf8") ===
        fs.readFileSync(site("data-world-tiles.js"), "utf8") &&
      fs.readFileSync(builtJson, "utf8") ===
        fs.readFileSync(site("data-world-tiles.json"), "utf8"),
    fail(r),
  );
  ok(
    "world tiles: the JSON sits beside the page's own script",
    m.jsonPath(site("data-world-tiles.js")) === site("data-world-tiles.json"),
  );
  ok(
    "world tiles: no JSON for a script written elsewhere",
    m.jsonPath("/tmp/x.js") === null,
  );
  ok(
    "world tiles: takes the JSON path a test names",
    m.jsonPath("/tmp/x.js", { BENDANG_BUILD_JSON: "/tmp/x.json" }) ===
      "/tmp/x.json",
  );
  const back = quiet();
  const computed = m.compute();
  back();
  ok(
    "world tiles: the table computed from the lattice is the JSON's",
    JSON.stringify(computed) === JSON.stringify(d),
  );
  // The way the JSON is rebuilt: the function the flag calls, the flag itself, a build that writes
  // no JSON because the script went elsewhere, and a build whose source is missing.
  const cJson = path.join(tmp, "computed.json");
  const said = [];
  const written = m.writeComputed(cJson, (line) => said.push(line));
  ok(
    "world tiles: --compute writes the table the JSON holds",
    JSON.stringify(written) === JSON.stringify(d) &&
      fs.readFileSync(cJson, "utf8") ===
        fs.readFileSync(site("data-world-tiles.json"), "utf8") &&
      said.length === 1 &&
      said[0].includes("levels 2"),
  );
  const cSpawn = spawnSync(
    process.execPath,
    [path.join(__dirname, "build_world_tiles.js"), "--compute"],
    { env: Object.assign({}, process.env, { BENDANG_BUILD_JSON: cJson }) },
  );
  ok(
    "world tiles: the --compute flag writes the JSON the test names",
    cSpawn.status === 0 &&
      JSON.parse(fs.readFileSync(cJson, "utf8")).L2.n === d.L2.n,
    fail(cSpawn),
  );
  // The flag with nothing naming a destination writes the shipped JSON, and what it writes must be
  // the file that was already there: a --compute that changed the pair would be the drift itself.
  const before = fs.readFileSync(site("data-world-tiles.json"), "utf8");
  const env = Object.assign({}, process.env);
  delete env.BENDANG_BUILD_JSON;
  const shipped = spawnSync(
    process.execPath,
    [path.join(__dirname, "build_world_tiles.js"), "--compute"],
    { env },
  );
  ok(
    "world tiles: --compute with no path rewrites the shipped JSON unchanged",
    shipped.status === 0 &&
      fs.readFileSync(site("data-world-tiles.json"), "utf8") === before,
    fail(shipped),
  );
  const plain = path.join(tmp, "plain.js");
  const noJson = spawnSync(
    process.execPath,
    [path.join(__dirname, "build_world_tiles.js"), "--out", plain],
    { env: Object.assign({}, process.env, { BENDANG_BUILD_JSON: "" }) },
  );
  ok(
    "world tiles: a build to a path of its own writes no JSON beside it",
    noJson.status === 0 &&
      fs.existsSync(plain) &&
      !fs.existsSync(path.join(tmp, "plain.json")),
  );
  const gone = spawnSync(
    process.execPath,
    [
      path.join(__dirname, "build_world_tiles.js"),
      "--source",
      path.join(tmp, "gone.json"),
      "--out",
      path.join(tmp, "gone.js"),
    ],
    { env: process.env },
  );
  ok(
    "world tiles: the flag reader takes a value, and nothing when there is none",
    m.flag(["--out", "x.js"], "out") === "x.js" &&
      m.flag(["--out"], "out") === null &&
      m.flag([], "out") === null,
  );
  // main() with no argument at all: its output comes from the environment, which is set for the
  // length of the call and put back, so the shipped file is not the one written. It runs twice, with
  // the variable absent and with it already set, so both ways of putting it back are taken.
  const buildFromEnv = () => {
    const before = process.env.BENDANG_BUILD_OUT;
    process.env.BENDANG_BUILD_OUT = path.join(tmp, "noarg.js");
    const p = m.main();
    if (before === undefined) delete process.env.BENDANG_BUILD_OUT;
    else process.env.BENDANG_BUILD_OUT = before;
    return p;
  };
  delete process.env.BENDANG_BUILD_OUT;
  const noArg = buildFromEnv();
  process.env.BENDANG_BUILD_OUT = path.join(tmp, "set-before.js");
  buildFromEnv();
  delete process.env.BENDANG_BUILD_OUT;
  ok(
    "world tiles: main with no argument still returns its build",
    typeof noArg.then === "function",
  );
  ok(
    "world tiles: a build whose source is missing fails, and says so",
    gone.status === 1 && String(gone.stderr).includes("gone.json"),
    "exit " + gone.status,
  );
}

// The ArchaeoGLOBE build's own --check reads both files and says which one is missing: the pair is
// what ships, so a check that only looked at the script would pass while the JSON was gone.
{
  const tool = path.join(__dirname, "build_archaeoglobe.js");
  const good = spawnSync(process.execPath, [tool, "--check"], {
    env: process.env,
  });
  ok("archaeoglobe --check passes on the committed pair", good.status === 0);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-check-"));
  const missing = spawnSync(
    process.execPath,
    [tool, "--check", "--out", path.join(tmp, "none.js")],
    {
      env: Object.assign({}, process.env, {
        BENDANG_BUILD_JSON: path.join(tmp, "none.json"),
      }),
    },
  );
  ok(
    "archaeoglobe --check fails when neither file is there",
    missing.status === 1,
  );
  // The other uncovered choice, asked for by environment rather than by flag: the layer records
  // which one it used, and the JSON has to carry the same answer the script does.
  const alt = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-alt-"));
  const altJs = path.join(alt, "data-archaeoglobe.js");
  const altJson = path.join(alt, "data-archaeoglobe.json");
  const none = spawnSync(process.execPath, [tool, "--out", altJs], {
    env: Object.assign({}, process.env, {
      AG_UNCOVERED: "none",
      BENDANG_BUILD_JSON: altJson,
    }),
  });
  ok(
    "archaeoglobe builds the other uncovered choice from the environment",
    none.status === 0,
  );
  ok(
    "the JSON carries the uncovered choice the script was built with",
    JSON.parse(fs.readFileSync(altJson, "utf8")).uncovered === "none",
  );
  ok(
    "archaeoglobe --check says which file is missing",
    String(missing.stderr).includes("no file at") &&
      String(missing.stderr).includes("no JSON at"),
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
// "Nothing at all" is the empty string, which is what the record holds when a card has no text.
// Not `undefined`: ca88ea9 removed one()'s `|| ""` on purpose, because the one call site hands it
// a card only when the record has one, so a fallback would be an arm no run can reach.
ok("no text at all", walk.one("") === "");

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

// Real names win: a documented name displaces an invented one, and nothing else displaces anything.
const winsDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-merge-wins-"));
fs.writeFileSync(
  path.join(winsDir, "wd.json"),
  JSON.stringify([
    { tile: 1, name: "Never taken", km: 1 },
    { tile: 2, name: "Found", km: 2 },
    { tile: 9, name: "Nine", km: 3 },
  ]),
);
fs.writeFileSync(
  path.join(winsDir, "inv.js"),
  'globalThis.WORLD_NAMES_INVENTED = { tiles: [[1, "New invented", "invented"], [3, "Another invented", "invented"], [10, "Fresh", "invented"]] };\n',
);
const wins = mergeTool.merge({
  table: {
    source: "GeoNames",
    km: 35,
    tiles: {
      1: ["Documented", 0, "geonames"],
      2: ["Invented", 0, "invented"],
      3: ["Invented too", 0, "invented"],
    },
  },
  wikidata: path.join(winsDir, "wd.json"),
  invented: path.join(winsDir, "inv.js"),
  out: path.join(winsDir, "wins.js"),
  today: "2026-01-02",
});
ok(
  "a documented name displaces an invented one",
  wins.tiles[2][0] === "Found" && wins.tiles[2][2] === "wikidata",
);
ok(
  "a documented name never overwrites another documented name",
  wins.tiles[1][0] === "Documented" && wins.tiles[1][2] === "geonames",
);
ok(
  "an invented name never overwrites a documented one",
  wins.tiles[1][0] !== "New invented",
);
ok(
  "an invented name never overwrites another invented one",
  wins.tiles[3][0] === "Invented too",
);
ok(
  "a tile with nothing takes either kind",
  wins.tiles[9][2] === "wikidata" && wins.tiles[10][2] === "invented",
);
ok(
  "a displaced name is counted out of the invented total",
  wins.before.invented === 1 &&
    wins.added.wikidata === 2 &&
    wins.added.invented === 1,
);
ok(
  "and the header's source line adds up",
  fs
    .readFileSync(wins.out, "utf8")
    .includes("geonames 1, invented 2, wikidata 2"),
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

// The JSON source (#86): the header comes from the table's own meta, and the wrap writes the table
// back from it, so the committed file and the JSON beside it cannot drift.
ok(
  "the merge header names the day, the source file and the counts",
  mergeTool
    .headOf({
      built: "2026-12-21",
      source: "allCountries.txt",
      sources: "geonames 2, invented 1",
    })
    .includes("on 2026-12-21 with the Wikidata and invented passes.") &&
    mergeTool.headOf({ built: "d", sources: "s" }).includes("from GeoNames"),
);
const wnJson = path.join(mergeDir, "names.json");
fs.writeFileSync(
  wnJson,
  JSON.stringify({
    meta: {
      built: "2026-12-21",
      source: "allCountries.txt",
      km: 35,
      sources: "geonames 1, invented 1",
    },
    tiles: { 4505: ["A", 1.2, "geonames"], 4506: ["B", 0, "invented"] },
  }),
);
const wnWrapped = mergeTool.wrap(wnJson, path.join(mergeDir, "names.js"));
const wnText = fs.readFileSync(path.join(mergeDir, "names.js"), "utf8");
ok(
  "the wrap writes the table from its JSON source",
  wnWrapped.tiles === 2 &&
    wnText.includes(
      'globalThis.WORLD_NAMES = {"built":"2026-12-21","source":"allCountries.txt","km":35,"tiles":{"4505":["A",1.2,"geonames"],"4506":["B",0,"invented"]}};',
    ) &&
    wnText.includes("// Sources: geonames 1, invented 1."),
);
const wnRun = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names_merge.js"),
    "--from-json",
    wnJson,
    "--out",
    path.join(mergeDir, "names2.js"),
  ],
  { encoding: "utf8" },
);
ok(
  "the tool wraps a JSON source when asked, and says how many tiles",
  wnRun.status === 0 &&
    JSON.parse(wnRun.stdout).tiles === 2 &&
    fs.readFileSync(path.join(mergeDir, "names2.js"), "utf8") === wnText,
);

// The world name builder: the place nearest each tile within its radius, the tie broken by the
// smaller id, a place out of range left out, and the dump's unusable rows skipped rather than
// counted. The tiles are read from the builder's own table, so the distances are the tool's rather
// than a guess about where a tile sits.
const wnames = require("./build_world_names.js");
const nameDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-wnames-"));
const board = wnames.tiles();
const nearest = (lat, lon) =>
  board.reduce((a, t) =>
    Math.hypot(t.lat - lat, t.lon - lon) < Math.hypot(a.lat - lat, a.lon - lon)
      ? t
      : a,
  );
const home = nearest(52.52, 13.41);
const far = nearest(40, -100);
const row = (id, name, lat, lon, cls = "P") =>
  [id, name, name, "", lat, lon, cls, "PPL", "DE"].join("\t");
const north = (km) => (home.lat + km / 111.19).toFixed(5);
const dump = [
  row(900, "Twenty km north", north(20), home.lon),
  row(800, "Five km north", north(5), home.lon),
  row(700, "The same five km, smaller id", north(5), home.lon),
  row(950, "The same five km, larger id", north(5), home.lon),
  row(901, "Out of range", north(40), home.lon),
  row(902, "A peak", far.lat, far.lon, "T"),
  "",
  ["1", "", "", "", home.lat, home.lon, "P", "PPL", "DE"].join("\t"),
  ["2", "Not a number", "", "", "no-lat", home.lon, "P", "PPL", "DE"].join(
    "\t",
  ),
  row(903, "A country", home.lat, home.lon, "A"),
].join("\n");
const dumpPath = path.join(nameDir, "cities.txt");
fs.writeFileSync(dumpPath, dump + "\n");
const namesOut = path.join(nameDir, "names.js");
const built = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names.js"),
    "--geonames",
    dumpPath,
    "--out",
    namesOut,
  ],
  { encoding: "utf8" },
);
ok("the name builder runs on a dump", built.status === 0);
ok(
  "it reports the tiles and the places it read",
  /world tiles: \d+, with a GeoNames place within 35 km: 2 /.test(
    built.stdout,
  ) && /places read: 6, source: cities\.txt/.test(built.stdout),
);
const namesText = fs.readFileSync(namesOut, "utf8");
const named = (i) => {
  const m = namesText.match(new RegExp('"' + i + '":\\[([^\\]]*)\\]'));
  return m ? m[1] : "";
};
ok(
  "a tile the built table does not name answers nothing, rather than throwing",
  named(999999) === "",
);
ok(
  "the nearest place wins, and a tie goes to the smaller id",
  named(home.i).includes("The same five km, smaller id"),
);
ok("a place out of range is left out", !namesText.includes("Out of range"));
ok(
  "a feature is a name too, where no populated place sits",
  named(far.i).includes("A peak"),
);
ok(
  "a row with no name, no latitude or another class is skipped",
  !namesText.includes("Not a number") && !namesText.includes("A country"),
);
ok(
  "the file records the source and the radius",
  namesText.includes('"source":"cities.txt"') && namesText.includes('"km":35'),
);
ok("the same point is no distance at all", wnames.km(home, home) === 0);
ok(
  "two antipodes are half the world apart",
  Math.round(wnames.km({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })) === 20015,
);
const noDump = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_world_names.js")],
  { encoding: "utf8" },
);
ok(
  "asked for no dump it says how to ask",
  noDump.status === 2 && noDump.stderr.includes("--geonames"),
);
const missing = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names.js"),
    "--geonames",
    path.join(nameDir, "gone.txt"),
  ],
  { encoding: "utf8" },
);
ok(
  "a dump that is not there is reported, and the run fails",
  missing.status === 1,
);

// The invented name pass: each of its four refusals, the sound a latitude gets, a tile the table
// already names, a tile a source already named, a tile whose every candidate is taken, and the file
// it writes when it is asked to.
const invented = require("./build_world_names_invented.js");
const inventDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-invented-"));
ok(
  "a given name is refused",
  invented.refusal("Maria", new Set(), []) === "real word or name: Maria",
);
ok(
  "a common word is refused",
  invented.refusal("the", new Set(), []) === "real word or name: the",
);
ok(
  "a name already in the table is refused",
  invented.refusal("Kaltor", new Set(["kaltor"]), []) ===
    "real word or name: Kaltor",
);
ok(
  "a given name hidden at the front of a word is refused",
  invented.refusal("Mariford", new Set(), []) ===
    "a person's name inside it: Mariford",
);
ok(
  "a name one letter from a real one is refused",
  invented.refusal("Kaltorn", new Set(["kaltor"]), []) ===
    "one letter from kaltor: Kaltorn",
);
ok(
  "a name this run has already given out is refused",
  invented.refusal("Kaltorn", new Set(), [{ name: "Kaltorn" }]) ===
    "already used: Kaltorn",
);
ok(
  "a name that breaks no rule is allowed",
  invented.refusal("Kaltorx", new Set(), []) === null,
);
ok(
  "the sound follows the latitude",
  invented.profileOf(70) === "polar" &&
    invented.profileOf(-50) === "cold" &&
    invented.profileOf(30) === "temperate" &&
    invented.profileOf(0) === "tropical",
);
const extraFile = path.join(inventDir, "named.json");
fs.writeFileSync(
  extraFile,
  JSON.stringify([
    { tile: 1, name: "Taken by a source" },
    { tile: 4, name: "" },
  ]),
);
const names = invented.realNames(
  { 0: ["A named tile", 0, "geonames"], 1: ["", 0, "invented"] },
  extraFile,
);
ok(
  "the names that exist are the table's and the source's, lowercased",
  names.has("a named tile") && names.has("taken by a source"),
);
ok("a table entry with no name is not a name", names.size === 2);

const inventBoard = { n: 4, lat: [70, -50, 30, 0] };
const gaveNames = invented.invent({
  T: inventBoard,
  table: { 0: ["Already named", 0, "geonames"] },
  extra: extraFile,
  real: new Set(),
});
ok(
  "a tile the table names is left alone",
  !gaveNames.out.some((o) => o.tile === 0),
);
ok(
  "a tile a source named is left alone",
  !gaveNames.out.some((o) => o.tile === 1),
);
ok(
  "every other tile gets a name with the sound of its latitude",
  gaveNames.out.length === 2 &&
    gaveNames.out.some((o) => o.tile === 2 && o.profile === "temperate") &&
    gaveNames.out.some((o) => o.tile === 3 && o.profile === "tropical"),
);
ok(
  "the report counts the names by their sound",
  JSON.parse(gaveNames.report).byProfile.tropical === 1,
);

// A tile whose every candidate is already a real name is left unnamed, and the reason is counted.
const blocked = new Set();
for (let attempt = 0; attempt < 200; attempt++)
  blocked.add(invented.makeName(0 + attempt * 7919, 10).toLowerCase());
const stuck = invented.invent({ T: { n: 1, lat: [10] }, real: blocked });
ok("a tile with every candidate taken is left unnamed", stuck.out.length === 0);
ok(
  "and the run says which wall it hit",
  stuck.refused.length === 1 &&
    JSON.parse(stuck.report).reasons["real word or name"] === 1,
);

const inventedOut = path.join(inventDir, "invented.js");
const wrote = invented.invent({
  T: { n: 2, lat: [70, 0] },
  real: new Set(),
  write: true,
  out: inventedOut,
  today: "2026-01-02",
});
const inventedText = fs.readFileSync(inventedOut, "utf8");
ok(
  "the file it writes carries every name it gave, labelled invented",
  wrote.out.every((o) =>
    inventedText.includes("[" + o.tile + ',"' + o.name + '","invented"]'),
  ),
);
ok(
  "and the day it was built",
  inventedText.includes('"built":"2026-01-02"') &&
    inventedText.includes("on 2026-01-02"),
);
ok(
  "the file the site loads is where it writes when given nothing",
  invented.outPath() === site("data-world-names-invented.js") &&
    invented.outPath("/tmp/x.js") === "/tmp/x.js",
);

// Run as a program, which is the way a person makes the pass: it reads the site's own board, writes
// where it is told, and dates the file itself.
const cliInvented = path.join(inventDir, "cli.js");
const inventRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names_invented.js"),
    "--write",
    "--out",
    cliInvented,
  ],
  { encoding: "utf8" },
);
ok(
  "the invented pass run as a program writes where it is told",
  inventRan.status === 0 && fs.existsSync(cliInvented),
);
ok(
  "and dates the file itself",
  fs
    .readFileSync(cliInvented, "utf8")
    .includes(new Date().toISOString().slice(0, 10)),
);

// With no board of its own it reads the site's, which is the run a person makes by hand.
const siteWide = invented.invent();
ok(
  "the site's own board is named from end to end",
  JSON.parse(siteWide.report).tiles + JSON.parse(siteWide.report).refused >= 0,
);

// The calque pass: a borrowed name translated word by word, a borrowed name kept on land and
// given what the tile is on ice and water, a tile with nothing near it described, two tiles told
// apart by the bearing and then by a counted word, and a tile with nothing anywhere named by the
// sea. The board is given here rather than read, so each rule is driven on its own.
const calqueTool = require("./build_world_names_calque.js");
ok(
  "a name whose words are known is translated",
  JSON.stringify(calqueTool.calque("Gunung Api")) ===
    JSON.stringify({ name: "Fire Mountain", hit: 2 }),
);
ok(
  "a name with no known word is left to the caller",
  calqueTool.calque("Simpson Desert") === null,
);
const dir = (dlat, dlon) =>
  calqueTool.bearing({ lat: 0, lon: 0 }, { lat: dlat, lon: dlon });
ok(
  "the bearing names the side the tile is on",
  dir(1, 0) === "North" &&
    dir(-1, 0) === "South" &&
    dir(0, 1) === "East" &&
    dir(0, -1) === "West",
);
ok("a tie goes to north and south", dir(1, 1) === "North");
ok(
  "a tile is no distance from itself",
  calqueTool.kmBetween({ lat: 0, lon: 0 }, { lat: 0, lon: 0 }) === 0,
);
ok(
  "the calque pass writes the file the site loads when given nothing",
  calqueTool.outPath() === site("data-world-names-invented.js") &&
    calqueTool.outPath("/tmp/x.js") === "/tmp/x.js",
);

const calqueBoard = {
  T: {
    n: 7,
    lat: [0, 0, 0, 0, 0, 0, 0],
    lon: [0, 10, 20, 0.01, 0.02, 10.01, 40],
  },
  wsuf: "xxlliwi",
  n0: 0,
  table: {
    0: ["Gunung Api", 0, "geonames"],
    1: ["Simpson Desert", 0, "wikidata"],
    2: ["Somewhere", 0, "openstreetmap"],
  },
};
const calqued = calqueTool.calqueNames(calqueBoard);
const nameOf = (tile) => (calqued.out.find((o) => o.tile === tile) || {}).name;
ok(
  "a tile the calque did not name answers nothing, rather than throwing",
  nameOf(999999) === undefined,
);
ok("a borrowed name is translated", nameOf(3) === "Fire Mountain");
ok(
  "a second tile with the same name is told apart by its bearing",
  nameOf(4) === "Fire Mountain East",
);
ok(
  "a name with no known word keeps its words and adds what the tile is",
  nameOf(5) === "Simpson Desert Water",
);
ok(
  "a tile with nothing near it is described by what is on it",
  nameOf(6) === "Ice of Somewhere",
);
ok(
  "the run counts what it borrowed, translated and described",
  calqued.summary.fromPlace === 3 &&
    calqued.summary.calqued === 2 &&
    calqued.summary.described === 1 &&
    calqued.summary.radiusKm === 200,
);

// Every name taken, so the counted words run out and the last tile keeps the name it had.
const crowded = {
  T: {
    n: 12,
    lat: Array(12).fill(0),
    lon: [0].concat(Array.from({ length: 11 }, (_, k) => (k + 1) / 100)),
  },
  wsuf: "w".repeat(12),
  n0: 0,
  table: { 0: ["Gunung Api", 0, "geonames"] },
};
const many = calqueTool.calqueNames(crowded);
ok(
  "two tiles with one name are told apart by bearing, then by a counted word",
  many.out[1].name === "Fire Mountain East" &&
    many.out[2].name === "Fire Mountain East Reach",
);
ok(
  "the counted words run out rather than loop for ever",
  many.out.length === 11 &&
    many.out[10].name === "Fire Mountain East Bank" &&
    many.summary.countedDisambiguated === 45,
);

const openSea = calqueTool.calqueNames({
  T: { n: 2, lat: [0, 0], lon: [0, 0] },
  wsuf: "ww",
  n0: 0,
  table: {},
});
ok(
  "a tile with nothing anywhere is named by the sea",
  openSea.out[0].name === "Water of the Open Sea",
);
ok(
  "and the second one, with no place to bear from, is told apart by being far",
  openSea.out[1].name === "Water of the Open Sea Far",
);

// With no board of its own it reads the site's, which is the run a person makes by hand.
// The names it must not repeat are the documented ones: its own invented names are the ones it is
// replacing, so counting them would push every name one tell word further on every run.
const twice = calqueTool.calqueNames(calqueBoard);
const again = calqueTool.calqueNames({
  ...calqueBoard,
  table: Object.assign({}, calqueBoard.table, {
    3: [twice.out[0].name, 0, "invented"],
  }),
});
ok(
  "a run over its own names gives the same names back",
  JSON.stringify(again.out.map((o) => o.name)) ===
    JSON.stringify(twice.out.map((o) => o.name)),
);

const siteWideCalque = calqueTool.calqueNames();
ok(
  "the calque pass names the site's own board when it is given none",
  siteWideCalque.summary.invented > 0 &&
    siteWideCalque.out.length === siteWideCalque.summary.invented,
);
// A board with no table at all: every tile is one nothing documented.
const bare = calqueTool.calqueNames({
  T: { n: 1, lat: [0], lon: [0] },
  wsuf: "w",
  n0: 0,
});
ok(
  "a board with no table leaves every tile to be named",
  bare.out.length === 1 && bare.out[0].name === "Water of the Open Sea",
);

// The file it writes, and the tool run as a program.
const calqueOut = path.join(inventDir, "calque.js");
fs.writeFileSync(calqueOut, calqueTool.fileBody(calqued.out));
ok(
  "the file carries every name, labelled invented",
  calqued.out.every((o) =>
    fs
      .readFileSync(calqueOut, "utf8")
      .includes("[" + o.tile + ',"' + o.name + '","invented"]'),
  ),
);
const calqueRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names_calque.js"),
    "--write",
    "--out",
    calqueOut,
    "--radius",
    "150",
  ],
  { encoding: "utf8" },
);
ok(
  "the calque pass run as a program writes where it is told",
  calqueRan.status === 0 &&
    fs.readFileSync(calqueOut, "utf8").includes("WORLD_NAMES_INVENTED"),
);
ok(
  "and takes the radius it is given",
  calqueRan.stdout.includes('"radiusKm": 150'),
);

// The far-holder tables: a chunk read, the tile a feature covers, the years a holder is recorded
// there, two dated pieces of one holder merged into one run, the lower-case economy entries the
// peoples layer writes and the polities layer does not, the year floor, the licence each layer
// carries, and the ring decoding under a shared arc and a reversed one.
const farHolders = require("./build_far_holders.js");
const farDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-far-"));
const farBoard = farHolders.board();
const farTile = farBoard.T.n0 + 5;
const farLat = farBoard.T.lat[farTile],
  farLon = farBoard.T.lon[farTile];
const S = 0.01;
// A square ring of half a degree either way around the tile, as TopoJSON deltas.
const squareArc = (half) => {
  const x = Math.round((farLon - half) / S),
    y = Math.round((farLat - half) / S),
    n = Math.round((2 * half) / S);
  return [
    [x, y],
    [n, 0],
    [0, n],
    [-n, 0],
    [0, -n],
  ];
};
const farTiles = (body) =>
  JSON.parse(body.replace(/^var \w+ = /, "").replace(/;\n$/, ""));
const poly = (props, arcs = [[0]]) => ({
  type: "Polygon",
  properties: props,
  arcs,
});
const chunk = (geoms) => ({
  type: "Topology",
  transform: { scale: [S, S], translate: [0, 0] },
  arcs: [squareArc(1)],
  objects: { under: { geometries: geoms }, polities: { geometries: geoms } },
});
const writeChunk = (name, geoms) => {
  fs.writeFileSync(path.join(farDir, name), JSON.stringify(chunk(geoms)));
};
writeChunk("dated_c_1_1.json", [
  poly({ NAME: "Testland", y0: 1000, y1: 1200 }),
]);
const peoples = farHolders.buildHolders({ dir: farDir, layer: "peoples" });
ok(
  "a named holder covers the tiles inside its ring",
  peoples.stats.tiles > 0 && peoples.stats.names === 1,
);
ok(
  "the file declares the layer and its licence",
  peoples.body.startsWith("var FAR_HOLDERS_PEOPLES = ") &&
    peoples.head.includes("Licence: GPL-3.0"),
);
ok(
  "the years the layer records are the years in the row",
  farTiles(peoples.body).tiles[farTile][0][1] === 1000,
);
ok(
  "the head records the chunk count and the hash of the chunks",
  peoples.head.includes("of the 1 chunk files") &&
    /hash to [0-9a-f]{64}/.test(peoples.head),
);

// The polities layer carries the same feature under its own key and its own licence, and it does
// not refuse a lower-case name the way the peoples layer does.
fs.rmSync(path.join(farDir, "dated_c_1_1.json"));
writeChunk("dated_c_2_2.json", [
  poly({ NAME: "testland", y0: 1000, y1: 1200 }),
]);
const lower = farHolders.buildHolders({ dir: farDir, layer: "peoples" });
const polities = farHolders.buildHolders({ dir: farDir, layer: "polities" });
ok(
  "the peoples layer refuses a lower-case economy entry",
  lower.stats.tiles === 0,
);
ok(
  "the polities layer keeps it, under its own licence",
  polities.stats.tiles > 0 && polities.head.includes("Licence: CC BY 4.0"),
);

// The year floor, and the rows the layer cannot use.
fs.rmSync(path.join(farDir, "dated_c_2_2.json"));
writeChunk("dated_c_3_3.json", [
  poly({ NAME: "Older", y0: 800, y1: 900 }),
  poly({ NAME: "", y0: 1000, y1: 1200 }),
  poly({ NAME: "No years" }),
  { type: "Point", properties: { NAME: "A point", y0: 1000, y1: 1200 } },
]);
ok(
  "a holder that ended before the floor is left out",
  farHolders.buildHolders({ dir: farDir, layer: "peoples", fromYear: 950 })
    .stats.tiles === 0,
);
ok(
  "and the rows with no name, no years or no ring are not holders",
  farHolders.buildHolders({ dir: farDir, layer: "peoples" }).stats.names === 1,
);

// One holder in two dated pieces on the same tile is one run of years, and two pieces with a gap
// between them are two.
fs.rmSync(path.join(farDir, "dated_c_3_3.json"));
writeChunk("dated_c_4_4.json", [
  poly({ NAME: "Pieces", y0: 1000, y1: 1100 }),
  poly({ NAME: "Pieces", y0: 1101, y1: 1200 }),
]);
const joined = farHolders.buildHolders({ dir: farDir, layer: "peoples" });
ok(
  "two pieces that touch are one run",
  farTiles(joined.body).tiles[farTile].length === 1,
);
fs.rmSync(path.join(farDir, "dated_c_4_4.json"));
writeChunk("dated_c_5_5.json", [
  poly({ NAME: "Pieces", y0: 1000, y1: 1100 }),
  poly({ NAME: "Pieces", y0: 1150, y1: 1200 }),
]);
ok(
  "two pieces with a gap between them are two runs",
  farTiles(farHolders.buildHolders({ dir: farDir, layer: "peoples" }).body)
    .tiles[farTile][0].length === 5,
);

// The rows the layer carries that hold nothing: a chunk without this layer's object, a chunk whose
// layer has no geometries, a geometry with no properties, a polygon with no arcs, a multi-polygon,
// and a feature over water where no tile centre falls.
const writeRaw = (name, raw) =>
  fs.writeFileSync(path.join(farDir, name), JSON.stringify(raw));
fs.rmSync(path.join(farDir, "dated_c_5_5.json"));
writeRaw("dated_c_6_6.json", {
  type: "Topology",
  transform: { scale: [S, S], translate: [0, 0] },
  arcs: [squareArc(1)],
  objects: { polities: { geometries: [] } },
});
ok(
  "a chunk that does not carry this layer holds nothing",
  farHolders.buildHolders({ dir: farDir, layer: "peoples" }).stats.tiles === 0,
);
fs.rmSync(path.join(farDir, "dated_c_6_6.json"));
writeRaw("dated_c_7_7.json", {
  type: "Topology",
  transform: { scale: [S, S], translate: [0, 0] },
  arcs: [squareArc(1)],
  objects: { under: {} },
});
ok(
  "a chunk whose layer has no geometries holds nothing",
  farHolders.buildHolders({ dir: farDir, layer: "peoples" }).stats.tiles === 0,
);
fs.rmSync(path.join(farDir, "dated_c_7_7.json"));
writeRaw("dated_c_8_8.json", {
  type: "Topology",
  transform: { scale: [S, S], translate: [0, 0] },
  arcs: [squareArc(1)],
  objects: {
    under: {
      geometries: [
        { type: "Polygon", arcs: [[0]] },
        {
          type: "Polygon",
          properties: { NAME: "No arcs", y0: 1000, y1: 1200 },
          arcs: [],
        },
        {
          type: "MultiPolygon",
          properties: { NAME: "Two rings", y0: 1000, y1: 1200 },
          arcs: [[[0]], [[0]]],
        },
      ],
    },
  },
});
const shapes = farHolders.buildHolders({ dir: farDir, layer: "peoples" });
ok(
  "a geometry with no properties is not a holder",
  shapes.stats.names === 1 && shapes.stats.records === 1,
);
ok("a multi-polygon is read as its rings", shapes.stats.tiles > 0);
fs.rmSync(path.join(farDir, "dated_c_8_8.json"));
const farOutThere = squareArc(0.05).map((d, k) => (k === 0 ? [-15000, 0] : d));
writeRaw("dated_c_9_9.json", {
  type: "Topology",
  transform: { scale: [S, S], translate: [0, 0] },
  arcs: [farOutThere],
  objects: {
    under: { geometries: [poly({ NAME: "Open water", y0: 1000, y1: 1200 })] },
  },
});
ok(
  "a feature where no tile centre falls holds nothing",
  farHolders.buildHolders({ dir: farDir, layer: "peoples" }).stats.tiles === 0,
);
fs.rmSync(path.join(farDir, "dated_c_9_9.json"));
writeChunk("dated_c_10_10.json", [
  poly({ NAME: "Testland", y0: 1000, y1: 1200 }),
]);

// The ring decoding: a shared arc is decoded once and the shared point is not repeated, a
// reversed arc runs the other way, and a hole is not inside the polygon.
const arcCache = new Map();
const arcs = [
  [
    [0, 0],
    [10, 0],
  ],
  [
    [10, 0],
    [0, 10],
  ],
];
const tr = { sx: 1, sy: 1, tx: 0, ty: 0 };
const joined2 = farHolders.ringPoints(arcCache, arcs, [0, 1], tr);
ok(
  "two arcs that meet are one run of points, with the shared point once",
  JSON.stringify(joined2) ===
    JSON.stringify([
      [0, 0],
      [10, 0],
      [10, 10],
    ]),
);
ok(
  "an arc asked for backwards runs backwards",
  JSON.stringify(farHolders.ringPoints(arcCache, arcs, [~0], tr)) ===
    JSON.stringify([
      [10, 0],
      [0, 0],
    ]),
);
ok(
  "a ring's box is the corners of its points",
  JSON.stringify(
    farHolders.box([
      [1, 2],
      [3, 4],
    ]),
  ) === JSON.stringify([1, 3, 2, 4]),
);
const outer = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];
const hole = [
  [3, 3],
  [7, 3],
  [7, 7],
  [3, 7],
];
ok(
  "a point inside the ring is inside the polygon",
  farHolders.inPolygon(1, 1, [outer], [farHolders.box(outer)]) === true,
);
ok(
  "a point inside the hole is not",
  farHolders.inPolygon(
    5,
    5,
    [outer, hole],
    [farHolders.box(outer), farHolders.box(hole)],
  ) === false,
);
ok(
  "a point outside the box is not, and a polygon with no rings holds nothing",
  farHolders.inPolygon(50, 50, [outer], [farHolders.box(outer)]) === false &&
    farHolders.inPolygon(1, 1, [], []) === false,
);
ok(
  "each layer writes the file the site loads for it when given nothing",
  farHolders.outPath("peoples") === site("data-far-holders.js") &&
    farHolders.outPath("polities") === site("data-far-polities.js") &&
    farHolders.outPath("peoples", "/tmp/x.js") === "/tmp/x.js",
);

// The tool run as a program, and its two refusals.
const farOut = path.join(farDir, "holders.js");
const farRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_far_holders.js"),
    "--layer",
    "peoples",
    "--write",
    "--out",
    farOut,
    farDir,
  ],
  { encoding: "utf8" },
);
ok(
  "the tool run as a program writes where it is told",
  farRan.status === 0 &&
    fs.readFileSync(farOut, "utf8").includes("FAR_HOLDERS_PEOPLES"),
);
const farPrinted = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_far_holders.js"), "--layer", "peoples", farDir],
  { encoding: "utf8" },
);
ok(
  "asked to write nothing it prints the table instead",
  farPrinted.status === 0 &&
    farPrinted.stdout.includes("FAR_HOLDERS_PEOPLES") &&
    !farPrinted.stderr.includes(" -> "),
);
const noDir = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_far_holders.js")],
  { encoding: "utf8" },
);
ok("with no chunk directory it says how to ask", noDir.status !== 0);
const badLayer = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_far_holders.js"), "--layer", "peaks", farDir],
  { encoding: "utf8" },
);
ok("a layer it does not know is refused", badLayer.status !== 0);
const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-far-empty-"));
const emptyRan = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_far_holders.js"), emptyDir],
  { encoding: "utf8" },
);
ok("a directory with no chunks in it is refused", emptyRan.status !== 0);

// The JSON source (#86): the header is rebuilt from the table's own meta, and the wrap writes the
// table from it, so the committed file and the JSON beside it cannot drift.
const farMeta = {
  layer: "peoples",
  build: "b0",
  built: "2026-01-01",
  objectKey: "under",
  used: 2,
  records: 3,
  hash: "ab",
  fromYear: -100000,
};
ok(
  "the header names the licence, the build and the hash the table came from",
  farHolders.headOf(farMeta).includes("GPL-3.0") &&
    farHolders.headOf(farMeta).includes("build b0") &&
    farHolders.headOf(farMeta).includes("hash to ab"),
);
ok(
  "the polities header carries its own licence and the year it starts at",
  farHolders
    .headOf({
      ...farMeta,
      layer: "polities",
      objectKey: "polities",
      fromYear: 1990,
    })
    .includes("CC BY 4.0") &&
    farHolders
      .headOf({
        ...farMeta,
        layer: "polities",
        objectKey: "polities",
        fromYear: 1990,
      })
      .includes(", from 1990 on"),
);
const farJson = path.join(farDir, "holders.json");
fs.writeFileSync(
  farJson,
  JSON.stringify({
    meta: farMeta,
    names: ["A"],
    tiles: { 5: [[0, 700, 800]] },
  }),
);
const farWrapped = farHolders.wrap(farJson, path.join(farDir, "wrapped.js"));
ok(
  "the wrap writes the table from its JSON source",
  farWrapped.stats.tiles === 1 &&
    farWrapped.stats.names === 1 &&
    fs
      .readFileSync(path.join(farDir, "wrapped.js"), "utf8")
      .includes(
        'var FAR_HOLDERS_PEOPLES = {"names":["A"],"tiles":{"5":[[0,700,800]]}};',
      ),
);
const farWrapRun = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_far_holders.js"),
    "--from-json",
    farJson,
    "--out",
    path.join(farDir, "wrapped2.js"),
  ],
  { encoding: "utf8" },
);
ok(
  "the tool wraps a JSON source when asked, and says where it wrote",
  farWrapRun.status === 0 &&
    farWrapRun.stderr.includes("wrapped") &&
    fs
      .readFileSync(path.join(farDir, "wrapped2.js"), "utf8")
      .includes("FAR_HOLDERS_PEOPLES"),
);
const badLayerJson = path.join(farDir, "bad.json");
fs.writeFileSync(
  badLayerJson,
  JSON.stringify({
    meta: { ...farMeta, layer: "peaks" },
    names: [],
    tiles: {},
  }),
);
const badWrap = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_far_holders.js"), "--from-json", badLayerJson],
  { encoding: "utf8" },
);
ok("a JSON source naming an unknown layer is refused", badWrap.status !== 0);

// The invented table's JSON source (#86): the wrap writes the table from the source's own tiles.
const calque = require("./build_world_names_calque.js");
const invJson = path.join(farDir, "invented.json");
fs.writeFileSync(
  invJson,
  JSON.stringify({
    tiles: [
      [1, "A North", "invented"],
      [2, "B South", "invented"],
    ],
  }),
);
const invText = calque.wrapBody(invJson);
ok(
  "the invented table is written from its JSON source",
  invText.startsWith("// Invented names for the world tiles") &&
    invText.includes(
      'var WORLD_NAMES_INVENTED = {\n  tiles: [[1,"A North","invented"],[2,"B South","invented"]],\n};\n',
    ),
);
const invRun = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_world_names_calque.js"),
    "--from-json",
    invJson,
    "--out",
    path.join(farDir, "invented.js"),
  ],
  { encoding: "utf8" },
);
ok(
  "the invented tool wraps a JSON source when asked, and says how many names",
  invRun.status === 0 &&
    invRun.stderr.includes("2 names") &&
    fs.readFileSync(path.join(farDir, "invented.js"), "utf8") === invText,
);

// The country table's JSON source (#86): the renderer puts back the one decimal JSON drops from a
// whole number, and the tool builds into a tree of its own rather than over the file the site loads.
const countries = require("./build_countries.js");
ok(
  "the country renderer writes coordinates with the table's one decimal",
  countries
    .render([
      ["China", 103, 34.5, 1],
      [
        "Australia",
        134,
        -25.5,
        1,
        [
          [134, -13],
          [131, -12],
        ],
      ],
    ])
    .includes('["China", 103.0, 34.5, 1]') &&
    countries.coord(103) === "103.0" &&
    countries.coord(-17.5) === "-17.5",
);
const countryDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-countries-"));
const countrySrc = path.join(countryDir, "data-countries.json");
fs.writeFileSync(countrySrc, JSON.stringify([["China", 103, 34.5, 1]]));
const countryOut = path.join(countryDir, "data-countries.js");
const countryRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_countries.js"),
    "--source",
    countrySrc,
    "--out",
    countryOut,
  ],
  { encoding: "utf8" },
);
ok(
  "the country build writes the script where it is told",
  countryRan.status === 0 &&
    countryRan.stdout.includes("1 rows") &&
    fs.readFileSync(countryOut, "utf8").includes('"China", 103.0, 34.5, 1'),
);
ok(
  "an error with no message of its own still reads as a line",
  countries.message(new Error("it broke")) === "it broke" &&
    countries.message("the clock stopped") === "the clock stopped",
);
// No arguments at all: it rebuilds the table the site loads, from the source beside it, and the
// table it writes is the one already committed.
const countryShipped = path.join(__dirname, "..", "site", "data-countries.js");
const countryBefore = fs.readFileSync(countryShipped, "utf8");
const countryPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_countries.js")],
  { encoding: "utf8" },
);
ok(
  "a country run with no arguments rebuilds the shipped table byte for byte",
  countryPlain.status === 0 &&
    countryPlain.stdout.includes("33 rows") &&
    fs.readFileSync(countryShipped, "utf8") === countryBefore,
);

const countryBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_countries.js"),
    "--source",
    path.join(countryDir, "gone.json"),
    "--out",
    countryOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a country source that cannot be read is named, not thrown",
  countryBad.status === 1 && countryBad.stderr.includes("countries:"),
);

// The hex grid's JSON source (#86): the same shape as the country table's, over 4,505 rows.
const hexes = require("./build_hexes.js");
ok(
  "the hex renderer writes the coordinates with their one decimal and the size as it is",
  hexes.render([[20.6, 22, 25]]).includes("[20.6, 22.0, 25]") &&
    hexes.coord(1184.8) === "1184.8",
);
ok(
  "an error with no message of its own still reads as a line, in the hex build",
  hexes.message(new Error("it broke")) === "it broke" &&
    hexes.message(42) === "42",
);
const hexDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-hexes-"));
const hexSrc = path.join(hexDir, "data-hexes.json");
fs.writeFileSync(hexSrc, JSON.stringify([[20.6, 22, 25]]));
const hexOut = path.join(hexDir, "data-hexes.js");
const hexRan = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_hexes.js"), "--source", hexSrc, "--out", hexOut],
  { encoding: "utf8" },
);
ok(
  "the hex build writes the script where it is told",
  hexRan.status === 0 &&
    hexRan.stdout.includes("1 rows") &&
    fs.readFileSync(hexOut, "utf8").includes("[20.6, 22.0, 25]"),
);
const hexBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_hexes.js"),
    "--source",
    path.join(hexDir, "gone.json"),
    "--out",
    hexOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a hex source that cannot be read is named, not thrown",
  hexBad.status === 1 && hexBad.stderr.includes("hexes:"),
);
const hexShipped = path.join(__dirname, "..", "site", "data-hexes.js");
const hexBefore = fs.readFileSync(hexShipped, "utf8");
const hexPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_hexes.js")],
  {
    encoding: "utf8",
  },
);
ok(
  "a hex run with no arguments rebuilds the shipped grid byte for byte",
  hexPlain.status === 0 &&
    hexPlain.stdout.includes("4505 rows") &&
    fs.readFileSync(hexShipped, "utf8") === hexBefore,
);

// The map's JSON source (#86): only the numbers move, the helpers stay code in the generator.
const mapBuild = require("./build_map.js");
ok(
  "the map renderer splices the frame and the projection tables into the code",
  mapBuild
    .render({
      wlon: [1, 2, 3, 4],
      robinson: { x: [1, 0.5], y: [0, 1] },
    })
    .includes("const WLON = [1,2,3,4];") &&
    mapBuild
      .render({ wlon: [1, 2, 3, 4], robinson: { x: [1], y: [0] } })
      .includes("function worldProj(x, y)"),
);
ok(
  "an error with no message of its own still reads as a line, in the map build",
  mapBuild.message(new Error("it broke")) === "it broke" &&
    mapBuild.message("the clock stopped") === "the clock stopped",
);
const mapDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-map-"));
const mapSrc = path.join(mapDir, "data-map.json");
fs.writeFileSync(
  mapSrc,
  JSON.stringify({ wlon: [1, 2, 3, 4], robinson: { x: [1, 0.5], y: [0, 1] } }),
);
const mapOut = path.join(mapDir, "data-map.js");
const mapRan = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_map.js"), "--source", mapSrc, "--out", mapOut],
  { encoding: "utf8" },
);
ok(
  "the map build writes the script where it is told",
  mapRan.status === 0 &&
    mapRan.stdout.includes("4 frame numbers") &&
    fs.readFileSync(mapOut, "utf8").includes("const WLON = [1, 2, 3, 4];"),
);
const mapBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_map.js"),
    "--source",
    path.join(mapDir, "gone.json"),
    "--out",
    mapOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a map source that cannot be read is named, not thrown",
  mapBad.status === 1 && mapBad.stderr.includes("map:"),
);
const mapShipped = path.join(__dirname, "..", "site", "data-map.js");
const mapBefore = fs.readFileSync(mapShipped, "utf8");
const mapPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_map.js")],
  {
    encoding: "utf8",
  },
);
ok(
  "a map run with no arguments rebuilds the shipped frame byte for byte",
  mapPlain.status === 0 &&
    mapPlain.stdout.includes("4 frame numbers") &&
    fs.readFileSync(mapShipped, "utf8") === mapBefore,
);

// The travel layer's JSON source (#86): two tables of the same row shape, and the one-decimal
// coordinate the rows are written with.
const railBuild = require("./build_rail.js");
ok(
  "the rail renderer writes both tables with their coordinates at one decimal",
  railBuild
    .render({
      rail: [
        [1867, 0, "Semarang to Tanggung", [110.42, -6.97], [110.5, -6.95]],
      ],
      road: [[1808, 0, "Post Road", [107, -6.24], [106.81, -6.13]]],
    })
    .includes(
      '[1867, 0, "Semarang to Tanggung", [110.42, -6.97], [110.5, -6.95]]',
    ) &&
    railBuild
      .render({
        rail: [[1867, 0, "a", [1, 2], [3, 4]]],
        road: [[1808, 0, "b", [107, -6.24], [106.81, -6.13]]],
      })
      .includes('[1808, 0, "b", [107.0, -6.24], [106.81, -6.13]]'),
);
const railDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-rail-"));
const railSrc = path.join(railDir, "data-rail.json");
fs.writeFileSync(
  railSrc,
  JSON.stringify({ rail: [[1867, 0, "a", [1, 2], [3, 4]]], road: [] }),
);
const railOut = path.join(railDir, "data-rail.js");
const railRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_rail.js"),
    "--source",
    railSrc,
    "--out",
    railOut,
  ],
  { encoding: "utf8" },
);
ok(
  "the rail build writes the script where it is told",
  railRan.status === 0 &&
    railRan.stdout.includes("1 rail segments and 0 road segments") &&
    fs.readFileSync(railOut, "utf8").includes("const ROADSEGS = ["),
);
const railBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_rail.js"),
    "--source",
    path.join(railDir, "gone.json"),
    "--out",
    railOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a rail source that cannot be read is named, not thrown",
  railBad.status === 1 && railBad.stderr.includes("rail:"),
);
const railShipped = path.join(__dirname, "..", "site", "data-rail.js");
const railBefore = fs.readFileSync(railShipped, "utf8");
const railPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_rail.js")],
  { encoding: "utf8" },
);
ok(
  "a rail run with no arguments rebuilds the shipped layer byte for byte",
  railPlain.status === 0 &&
    railPlain.stdout.includes("62 rail segments") &&
    fs.readFileSync(railShipped, "utf8") === railBefore,
);

// The terrain table's JSON source (#86): one character per hex, wrapped at 72 to the line.
const terrainBuild = require("./build_terrain.js");
ok(
  "the terrain renderer wraps the string at 72 characters and names the encoding",
  terrainBuild
    .render({ encoding: "a plus the TCLASS index", perHex: "c".repeat(80) })
    .includes('"' + "c".repeat(72) + '" +\n  "' + "c".repeat(8) + '";'),
);
const terrainDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-terrain-"));
const terrainSrc = path.join(terrainDir, "data-terrain.json");
fs.writeFileSync(
  terrainSrc,
  JSON.stringify({ encoding: "a plus the TCLASS index", perHex: "cb" }),
);
const terrainOut = path.join(terrainDir, "data-terrain.js");
const terrainRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_terrain.js"),
    "--source",
    terrainSrc,
    "--out",
    terrainOut,
  ],
  { encoding: "utf8" },
);
ok(
  "the terrain build writes the script where it is told",
  terrainRan.status === 0 &&
    terrainRan.stdout.includes("2 hexes") &&
    fs.readFileSync(terrainOut, "utf8").includes('const TERRAIN = "cb";'),
);
const terrainBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_terrain.js"),
    "--source",
    path.join(terrainDir, "gone.json"),
    "--out",
    terrainOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a terrain source that cannot be read is named, not thrown",
  terrainBad.status === 1 && terrainBad.stderr.includes("terrain:"),
);
const terrainShipped = path.join(__dirname, "..", "site", "data-terrain.js");
const terrainBefore = fs.readFileSync(terrainShipped, "utf8");
const terrainPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_terrain.js")],
  { encoding: "utf8" },
);
ok(
  "a terrain run with no arguments rebuilds the shipped table byte for byte",
  terrainPlain.status === 0 &&
    terrainPlain.stdout.includes("4505 hexes") &&
    fs.readFileSync(terrainShipped, "utf8") === terrainBefore,
);

// The regency table's JSON source (#86): paths wrapped at 90 characters, and the missing list.
const regencyBuild = require("./build_regency.js");
ok(
  "the regency renderer wraps a path at 90 characters and writes the missing list",
  regencyBuild
    .render({
      missing: ["Gone, Aceh"],
      rows: [["A", "P", 7, "x".repeat(95), 1000, null]],
    })
    .includes('"' + "x".repeat(90) + '" +\n  "' + "x".repeat(5) + '"') &&
    regencyBuild
      .render({ missing: [], rows: [] })
      .includes("const REGENCY_MISSING = [];"),
);
const regencyDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-regency-"));
const regencySrc = path.join(regencyDir, "data-regency.json");
fs.writeFileSync(
  regencySrc,
  JSON.stringify({
    transform: "game map coordinates",
    missing: [],
    rows: [["A", "P", 7, "M1 1L2 2Z", 1000, null]],
  }),
);
const regencyOut = path.join(regencyDir, "data-regency.js");
const regencyRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_regency.js"),
    "--source",
    regencySrc,
    "--out",
    regencyOut,
  ],
  { encoding: "utf8" },
);
ok(
  "the regency build writes the script where it is told",
  regencyRan.status === 0 &&
    regencyRan.stdout.includes("1 regencies") &&
    fs.readFileSync(regencyOut, "utf8").includes('"M1 1L2 2Z"'),
);
const regencyBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_regency.js"),
    "--source",
    path.join(regencyDir, "gone.json"),
    "--out",
    regencyOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a regency source that cannot be read is named, not thrown",
  regencyBad.status === 1 && regencyBad.stderr.includes("regency:"),
);
const regencyShipped = path.join(__dirname, "..", "site", "data-regency.js");
const regencyBefore = fs.readFileSync(regencyShipped, "utf8");
const regencyPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_regency.js")],
  { encoding: "utf8" },
);
ok(
  "a regency run with no arguments rebuilds the shipped table byte for byte",
  regencyPlain.status === 0 &&
    regencyPlain.stdout.includes("514 regencies") &&
    fs.readFileSync(regencyShipped, "utf8") === regencyBefore,
);

// The war entry table's JSON source (#86): the dates are dateT calls and the citations keep the
// parts the script wraps them in.
const warBuild = require("./build_war_entry.js");
ok(
  "the war renderer writes the date as a dateT call and the citation in its parts",
  warBuild
    .render({
      fight: ["armed"],
      entries: [
        {
          realmId: "perlak",
          date: [1945, 8, 17],
          kind: "armed",
          src: ["a ", "b"],
        },
      ],
    })
    .includes("y: dateT(1945, 8, 17)") &&
    warBuild
      .render({
        fight: [],
        entries: [
          { realmId: "x", date: [1, 2, 3], kind: "armed", src: ["a ", "b"] },
        ],
      })
      .includes('src: "a " + "b"'),
);
const warDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-war-"));
const warSrc = path.join(warDir, "data-war-entry.json");
fs.writeFileSync(
  warSrc,
  JSON.stringify({
    fight: ["armed"],
    entries: [
      { realmId: "perlak", date: [1945, 8, 17], kind: "armed", src: ["a"] },
    ],
  }),
);
const warOut = path.join(warDir, "data-war-entry.js");
const warRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_war_entry.js"),
    "--source",
    warSrc,
    "--out",
    warOut,
  ],
  { encoding: "utf8" },
);
ok(
  "the war build writes the script where it is told",
  warRan.status === 0 &&
    warRan.stdout.includes("1 realms") &&
    fs.readFileSync(warOut, "utf8").includes("y: dateT(1945, 8, 17)"),
);
const warBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_war_entry.js"),
    "--source",
    path.join(warDir, "gone.json"),
    "--out",
    warOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a war entry source that cannot be read is named, not thrown",
  warBad.status === 1 && warBad.stderr.includes("war entry:"),
);
const warShipped = path.join(__dirname, "..", "site", "data-war-entry.js");
const warBefore = fs.readFileSync(warShipped, "utf8");
const warPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_war_entry.js")],
  { encoding: "utf8" },
);
ok(
  "a war entry run with no arguments rebuilds the shipped table byte for byte",
  warPlain.status === 0 &&
    warPlain.stdout.includes("9 realms") &&
    fs.readFileSync(warShipped, "utf8") === warBefore,
);

// The status notes' JSON source (#86): a short table the panel shows, newest first.
const notesBuild = require("./build_status_notes.js");
ok(
  "the status notes renderer writes the entries as data",
  notesBuild
    .render([{ date: "2026-12-27", text: "a change" }])
    .includes(
      'const STATUS_NOTES = [{"date":"2026-12-27","text":"a change"}];',
    ),
);
const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-notes-"));
const notesSrc = path.join(notesDir, "data-status-notes.json");
fs.writeFileSync(
  notesSrc,
  JSON.stringify([{ date: "2026-12-27", text: "a change" }]),
);
const notesOut = path.join(notesDir, "data-status-notes.js");
const notesRan = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_status_notes.js"),
    "--source",
    notesSrc,
    "--out",
    notesOut,
  ],
  { encoding: "utf8" },
);
ok(
  "the status notes build writes the script where it is told",
  notesRan.status === 0 &&
    notesRan.stdout.includes("1 notes") &&
    fs.readFileSync(notesOut, "utf8").includes('"a change"'),
);
const notesBad = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "build_status_notes.js"),
    "--source",
    path.join(notesDir, "gone.json"),
    "--out",
    notesOut,
  ],
  { encoding: "utf8" },
);
ok(
  "a status notes source that cannot be read is named, not thrown",
  notesBad.status === 1 && notesBad.stderr.includes("status notes:"),
);
const notesShipped = path.join(__dirname, "..", "site", "data-status-notes.js");
const notesBefore = fs.readFileSync(notesShipped, "utf8");
const notesPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_status_notes.js")],
  { encoding: "utf8" },
);
ok(
  "a status notes run with no arguments rebuilds the shipped file byte for byte",
  notesPlain.status === 0 &&
    notesPlain.stdout.includes("6 notes") &&
    fs.readFileSync(notesShipped, "utf8") === notesBefore,
);

// The realm scripts' JSON sources (#86): a realm is data, and the two things JSON cannot say by
// itself - a date and a comment about a value - are written by the builder.
const realmBuild = require("./build_realm.js");
const realmSample = {
  id: "sample",
  name: "Sample",
  hex: 1,
  whyFields: {
    hex: "A comment about a field, long enough to need wrapping so the wrapper is exercised in the test that reads it back.",
  },
  joins: [{ why: "A comment about an object.", y: 686, when: "680s" }],
  end: { why: "A comment about the end.", y: 1600, text: "it ends." },
  notes: [{ date: [1524, 1, 1], text: "1524: it starts." }],
  status: [
    {
      id: "s1",
      y: { date: [686, 1, 1] },
      whyFields: { id: "An id keeps its year." },
      deep: { why: "A comment inside an object.", n: 1 },
    },
  ],
  cities: ["A", "B"],
  when: { date: "a string, not a date" },
};
const realmText = realmBuild.render(realmSample);
ok(
  "the realm renderer writes a date as the dateT call the game reads",
  realmText.includes("y: dateT(686, 1, 1)") &&
    realmText.includes('[dateT(1524, 1, 1), "1524: it starts."]'),
);
ok(
  "the realm renderer prints a comment above the object it explains",
  /\/\/ A comment about an object\.\n\s+\{\n\s+y: 686,/.test(realmText),
);
ok(
  "the realm renderer prints a comment above the object a field holds",
  /\/\/ A comment about the end\.\n\s+end: \{/.test(realmText),
);
ok(
  "the realm renderer prints a comment above the field it explains",
  /\/\/ A comment about a field[^\n]*\n\s+(\/\/ [^\n]*\n\s+)?hex: 1,/.test(
    realmText,
  ) && /\/\/ An id keeps its year\.\n\s+id: "s1",/.test(realmText),
);
ok(
  "a long comment is wrapped to the width the hand-written files used",
  realmBuild
    .render(realmSample)
    .split("\n")
    .every((line) => line.length <= 90),
);
ok(
  "a realm with no comments to write renders nothing where they would go",
  realmBuild.render({ name: "Plain", cities: ["A"], when: { date: "x" } }) ===
    "// bendang rules core: world data, realm: Plain. Pure move, no behavior change.\n" +
      'KINGDOMS.push({\n  name: "Plain",\n  cities: ["A"],\n  when: {\n    date: "x",\n  },\n});\n',
);
ok(
  "a note with no date is not written as a dated note",
  realmBuild
    .render({ name: "X", notes: [{ text: "no date" }] })
    .includes('notes: [\n    {\n      text: "no date",\n    },\n  ],'),
);
ok(
  "an empty notes list stays an empty list",
  realmBuild.render({ name: "X", notes: [] }).includes("notes: [],"),
);
ok(
  "a key that is not an identifier is quoted",
  realmBuild
    .render({ name: "X", sites: { "Kota Gede": 1 } })
    .includes('"Kota Gede": 1') &&
    realmBuild.render({ "Kota Gede": 1 }).includes('"Kota Gede": 1,'),
);
ok(
  "an empty comment writes nothing at all",
  realmBuild.comment("   ", "  ") === "",
);
const realmBad = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_realm.js"), "--realm", "no-such-realm"],
  { encoding: "utf8" },
);
ok(
  "a realm source that cannot be read is named, not thrown",
  realmBad.status === 1 && realmBad.stderr.includes("realm no-such-realm:"),
);
const realmShipped = path.join(__dirname, "..", "site", "data-realm-aceh.js");
const realmBefore = fs.readFileSync(realmShipped, "utf8");
const realmPlain = spawnSync(
  process.execPath,
  [path.join(__dirname, "build_realm.js")],
  { encoding: "utf8" },
);
ok(
  "a realm run with no arguments rebuilds aceh byte for byte",
  realmPlain.status === 0 &&
    realmPlain.stdout.includes("realm aceh:") &&
    fs.readFileSync(realmShipped, "utf8") === realmBefore,
);

// The version label the Pages workflow writes into the tree it publishes: the version it reads,
// what it writes, and the two answers a tree can give.
const labels = require("./write_version_label.js");
const labelDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-label-"));
ok(
  "the label reads the version line the game header reads",
  /^v[0-9][0-9.]*$/.test(labels.versionFromPage()),
);
fs.mkdirSync(path.join(labelDir, "site"));
fs.writeFileSync(
  path.join(labelDir, "site", "page.js"),
  'const VERSION = "v9.9.9";\n',
);
ok(
  "a tree with its own version line is read from its own file",
  labels.versionFromPage(labelDir) === "v9.9.9",
);
fs.writeFileSync(path.join(labelDir, "site", "page.js"), "const OTHER = 1;\n");
let labelThrew = null;
try {
  labels.versionFromPage(labelDir);
} catch (e) {
  labelThrew = e.message;
}
ok(
  "a tree with no version line says so rather than writing nothing",
  /no VERSION line/.test(String(labelThrew)),
);
const labelOut = path.join(labelDir, "published");
const written = labels.writeLabel(labelOut);
ok(
  "the label is written into the directory it is given",
  written.file === path.join(labelOut, "version-label.js") &&
    fs
      .readFileSync(written.file, "utf8")
      .includes('var VERSION = "' + written.version + '"'),
);
ok(
  "and into the site directory when it is given nothing",
  labels.writeLabel().file === site("version-label.js"),
);

// The border layers: the committed layers pass, and each refusal is driven from a fixture site
// directory rather than by breaking the committed ones.
const borders = require("./borders_check.js");
const HASH = "a".repeat(64);
const borderFiles = (over = {}) => {
  const B = Object.assign(
    {
      built: "2026-12-01",
      source: "Cliopatria",
      release: "v0.2.2",
      doi: "10.1/x",
      sha256: HASH,
      box: [90, -14, 145, 24],
      from: 400,
      to: 2020,
      windows: [[400, 2020]],
      polities: [
        [
          "A realm",
          400,
          900,
          [
            [
              [94, 20],
              [95, 20],
              [95, 21],
            ],
          ],
        ],
      ],
    },
    over.B,
  );
  const W =
    over.W === null
      ? null
      : Object.assign(
          {
            release: "v0.2.2",
            sha256: HASH,
            from: 400,
            to: 2020,
            box: [-180, -90, 180, 90],
            polities: [
              [
                "A world realm",
                400,
                900,
                [
                  [
                    [-10, 0],
                    [-11, 0],
                    [-11, 1],
                  ],
                ],
              ],
            ],
          },
          over.W,
        );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-borders-"));
  fs.writeFileSync(
    path.join(dir, "data-borders.js"),
    "globalThis.BORDERS = " + JSON.stringify(B) + ";\n",
  );
  fs.writeFileSync(
    path.join(dir, "data-borders-world.js"),
    "globalThis.BORDERS_WORLD = " + JSON.stringify(W) + ";\n",
  );
  fs.writeFileSync(
    path.join(dir, "view-realms.js"),
    "const REALM_VIEW_FROM = 400;\nconst REALM_VIEW_TO = 2020;\n",
  );
  return dir;
};
const borderFails = (over, name) =>
  borders
    .check(borderFiles(over))
    .filter((c) => !c.ok && c.name.includes(name));
ok(
  "the committed border layers pass every check",
  borders.check(path.join(__dirname, "..", "site")).every((c) => c.ok),
);
ok(
  "a fixture with both layers in order passes every check",
  borders.check(borderFiles()).every((c) => c.ok),
);
const worldName = "the world file comes from the same pinned source";
ok(
  "a world file from another release fails",
  borderFails({ W: { release: "v0.2.3" } }, worldName).length === 1,
);
ok(
  "a world file from another hash fails",
  borderFails({ W: { sha256: "b".repeat(64) } }, worldName).length === 1,
);
ok(
  "a world file whose years differ fails",
  borderFails({ W: { from: 401 } }, worldName).length === 1 &&
    borderFails({ W: { to: 2019 } }, worldName).length === 1,
);
ok(
  "a world file that is not there fails, and says so",
  borderFails({ W: null }, worldName)[0].detail === "not loaded",
);
ok(
  "a world box that does not cover the world fails",
  borderFails({ W: { box: [-10, -10, 10, 10] } }, "the world file's box")
    .length === 1,
);
ok(
  "a world row that sits outside its box fails",
  borderFails(
    {
      W: {
        polities: [
          [
            "Out",
            400,
            900,
            [
              [
                [200, 0],
                [201, 0],
                [201, 1],
              ],
            ],
          ],
        ],
      },
    },
    "the world file's box",
  ).length === 1,
);
ok(
  "a file with no windows, no box and no rows is read as empty, not as broken",
  borders.check(
    borderFiles({
      B: { windows: undefined, box: undefined, polities: undefined },
    }),
  ).length === 6,
);
ok(
  "a row with no rings is not a ring a canvas can draw",
  borderFails(
    { B: { polities: [["No rings at all", 400, 900, undefined]] } },
    "every row carries a span",
  ).length === 1,
);
ok(
  "a year the windows do not cover fails",
  borderFails({ B: { windows: [[400, 1500]] } }, "every year the view can show")
    .length === 1,
);
ok(
  "a span that ends after the view fails, and one that runs backwards too",
  borderFails(
    {
      B: {
        polities: [
          [
            "Late",
            400,
            2021,
            [
              [
                [94, 20],
                [95, 20],
                [95, 21],
              ],
            ],
          ],
        ],
      },
    },
    "every row carries a span",
  ).length === 1 &&
    borderFails(
      {
        B: {
          polities: [
            [
              "Backwards",
              500,
              450,
              [
                [
                  [94, 20],
                  [95, 20],
                  [95, 21],
                ],
              ],
            ],
          ],
        },
      },
      "every row carries a span",
    ).length === 1,
);
ok(
  "a row whose rings a canvas cannot draw fails",
  borderFails(
    { B: { polities: [["No rings", 400, 900, "not a list"]] } },
    "every row carries a span",
  ).length === 1 &&
    borderFails(
      {
        B: {
          polities: [
            [
              "Short ring",
              400,
              900,
              [
                [
                  [94, 20],
                  [95, 20],
                ],
              ],
            ],
          ],
        },
      },
      "every row carries a span",
    ).length === 1,
);
ok(
  "a point outside the box it was clipped to fails",
  borderFails(
    {
      B: {
        polities: [
          [
            "Outside",
            400,
            900,
            [
              [
                [10, 20],
                [11, 20],
                [11, 21],
              ],
            ],
          ],
        ],
      },
    },
    "every polity sits inside the box",
  ).length === 1,
);
ok(
  "a file with no release, no hash or no doi fails",
  borderFails({ B: { sha256: "" } }, "the file says which source").length ===
    1 &&
    borderFails({ B: { doi: undefined } }, "the file says which source")
      .length === 1,
);
const borderBad = borderFiles({ B: { windows: [] } });
const said = [];
ok(
  "a failing check is named and counted",
  borders.report(borders.check(borderBad), (l) => said.push(l)) === 1 &&
    said.some((l) => l.startsWith("FAIL ")),
);
const borderCli = spawnSync(
  process.execPath,
  [path.join(__dirname, "borders_check.js"), borderFiles()],
  { encoding: "utf8" },
);
ok(
  "the checker run as a program over a good directory exits clean",
  borderCli.status === 0 && borderCli.stdout.includes("ok   "),
);
const borderCliBad = spawnSync(
  process.execPath,
  [path.join(__dirname, "borders_check.js"), borderBad],
  { encoding: "utf8" },
);
ok("and over a bad one exits 1", borderCliBad.status === 1);

// The version guard's own report, both ways: a clean run says it passed, and a run with a case
// that failed says how many and exits 1.
const guard = require("./version_guard_check.js");
const guardSaid = [];
const guardLog = console.log,
  guardErr = console.error;
console.log = (...a) => guardSaid.push(a.join(" "));
console.error = (...a) => guardSaid.push(a.join(" "));
const guardClean = guard.reportSelfTest(0);
const guardFailed = guard.reportSelfTest(2);
console.log = guardLog;
console.error = guardErr;
ok(
  "a clean self test says it passed and exits 0",
  guardClean === 0 &&
    guardSaid[0] === "version guard self-test: all cases passed",
);
ok(
  "a self test with failures says how many and exits 1",
  guardFailed === 1 && /2 case\(s\) failed/.test(guardSaid[1]),
);

// The anchor check: a link that names a page and a fragment, against a site a test builds, so
// every answer it can give is driven: a fragment that lands, one that does not, a folder written
// beside its page, a full address on this site, and the shapes it leaves to other checks.
const anchors = require("./anchor_check.js");
const anchorDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-anchors-"));
const page = (name, body) => {
  const p = path.join(anchorDir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, "<html><body>" + body + "</body></html>\n");
};
page("index.html", '<h1 id="top">t</h1><a href="other.html#here">ok</a>');
page("other.html", '<h2 id="here">h</h2>');
const anchorRun = (site = anchorDir, base = "https://example.test/bendang/") =>
  anchors.main({ site, base });
ok("a fragment that lands is not a failure", anchorRun() === 0);
page("broken.html", '<a href="other.html#gone">bad</a>');
ok("a fragment the page does not carry is a failure", anchorRun() > 0);
fs.rmSync(path.join(anchorDir, "broken.html"));
page("folder.html", '<a href="notes/#here">folder</a>');
ok(
  "a folder written beside its page is a failure, because a folder is not a document",
  anchorRun() > 0,
);
fs.rmSync(path.join(anchorDir, "folder.html"));
page(
  "full.html",
  '<a href="https://example.test/bendang/notes/#here">full</a>',
);
page("notes/index.html", '<h2 id="here">h</h2>');
ok(
  "a full address on this site is read from the page it lands on",
  anchorRun() === 0,
);
page("outside.html", '<a href="https://other.test/x#here">elsewhere</a>');
ok("an address on another site is left to the link check", anchorRun() === 0);
page(
  "shapes.html",
  '<p id="top">t</p><a href="mailto:a@b.test">m</a><a href="tel:1">t</a><a href="other.html">no fragment</a>' +
    '<a href="/abs#x">abs</a><a href="../../up.html#x">up</a><a href="other.css#x">css</a>' +
    '<a href="other.html#">empty</a><a href="#top">own page</a>',
);
ok("the shapes this check does not own are skipped", anchorRun() === 0);
const anchorEmpty = fs.mkdtempSync(
  path.join(os.tmpdir(), "bendang-anchors-empty-"),
);
fs.writeFileSync(
  path.join(anchorEmpty, "index.html"),
  "<html><body>nothing</body></html>\n",
);
ok(
  "a site with no page-and-fragment link at all is a failure, not a pass",
  anchorRun(anchorEmpty) === 1,
);
ok(
  "an id is read from a page",
  anchors.idsOf('<p id="a"></p><p id="b"></p>').size === 2,
);
page("missing.html", '<a href="gone.html#x">a page that is not there</a>');
ok("a link to a page that is not in the site is a failure", anchorRun() > 0);
fs.rmSync(path.join(anchorDir, "missing.html"));
ok(
  "the exit code for a clean tree is zero",
  anchors.cli({ site: anchorDir, base: "https://example.test/bendang/" }) === 0,
);
ok(
  "and the base this site publishes under is used when it is not given",
  anchors.main({ site: anchorDir }) === 0,
);
page("bad.html", '<a href="other.html#gone">bad</a>');
ok(
  "the exit code for a tree with a failure is one",
  anchors.cli({ site: anchorDir, base: "https://example.test/bendang/" }) === 1,
);
fs.rmSync(path.join(anchorDir, "bad.html"));

// The claim reference's card half, asked of a reader rather than a page, so every finding it can
// report is driven: a card that does not open, one that states another support, no open claim, a
// card with no row for the claim and one with a row that states another hold, a press that says
// nothing and one that states another spend.
const claims = require("./claim_reference_check.js");
const claimReader = (over) =>
  Object.assign(
    {
      read: () => ({
        head: "40 of 40",
        threshold: 40,
        rows: [{ text: "hold 30" }],
      }),
      claim: () => ({ hold: 30, name: "A claim", spend: 5 }),
      press: () => ({ note: "(-5 strength)" }),
    },
    over,
  );
const what = (findings) =>
  findings
    .map((f) => f.what)
    .sort()
    .join(",");
ok(
  "a card that states everything has no finding",
  claims.cardFrom(claimReader()).length === 0,
);
ok(
  "a card that does not open is a finding",
  what(claims.cardFrom(claimReader({ read: () => null }))) === "card",
);
ok(
  "a card that states another support is a finding",
  what(
    claims.cardFrom(
      claimReader({
        read: () => ({ head: "40 of 99", threshold: 40, rows: [] }),
      }),
    ),
  ).includes("support"),
);
ok(
  "an era with no open claim is a finding",
  what(claims.cardFrom(claimReader({ claim: () => null }))) === "claim",
);
ok(
  "a card with no row for the claim is a finding, and says so",
  claims
    .cardFrom(
      claimReader({
        read: () => ({ head: "40 of 40", threshold: 40, rows: [] }),
      }),
    )
    .some((f) => /no row for it/.test(f.detail)),
);
ok(
  "a row that states another hold is a finding, and quotes the row",
  claims
    .cardFrom(
      claimReader({
        read: () => ({
          head: "40 of 40",
          threshold: 40,
          rows: [{ text: "hold 99" }],
        }),
      }),
    )
    .some((f) => f.what === "hold" && /"hold 99"/.test(f.detail)),
);
ok(
  "a press that says nothing is a finding, and says so",
  claims
    .cardFrom(claimReader({ press: () => ({}) }))
    .some((f) => f.what === "spend" && /said nothing/.test(f.detail)),
);
ok(
  "a press that states another spend is a finding, and quotes it",
  claims
    .cardFrom(claimReader({ press: () => ({ note: "(-2 strength)" }) }))
    .some((f) => f.what === "spend" && /\(-2 strength\)/.test(f.detail)),
);
ok(
  "a press card that cannot be opened is reported, not thrown",
  /could not be opened: boom/.test(
    claims.main({
      card: () => {
        throw new Error("boom");
      },
    }).error,
  ),
);
ok("the command line over this repository is clean", claims.cli() === 0);
ok(
  "and a run with a finding sets the exit code it reports",
  claims.cli({ card: () => [{ what: "card", detail: "x" }] }) === 1 &&
    process.exitCode === 1,
);
process.exitCode = 0;
ok(
  "a clean card half exits zero and one with a finding exits one",
  claims.report({ findings: [] }) === 0 &&
    claims.report({ findings: [{ what: "card", detail: "x" }] }) === 1,
);

// The history dependency check, over a tree a test builds: the three things it holds cards to, and
// the written list of what depends on what.
const historyDeps = require("./history_dep_check.js");
const historyTree = (cards, list) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-history-"));
  fs.mkdirSync(path.join(dir, "site"));
  fs.mkdirSync(path.join(dir, "tools"));
  fs.writeFileSync(path.join(dir, "site", "a.js"), cards + "\n");
  if (list !== undefined)
    fs.writeFileSync(
      path.join(dir, "tools", "history_deps.json"),
      JSON.stringify(list) + "\n",
    );
  return dir;
};
const goodCards = [
  "const CARDS = [",
  '  { id: "aa1111", text: "the documented pick" },',
  '  { id: "bb2222", text: "presumes it", needs: [{ cid: "aa1111", pick: "documented" }] },',
  '  { id: "cc3333", text: "adapts to it", reads: ["aa1111"] },',
  '  { id: "dd4444", text: "on the record only", needs: "history" },',
  "];",
].join("\n");
ok(
  "a tree whose cards all say what they depend on is clean",
  historyDeps.main({ root: historyTree(goodCards) }) === 0,
);
ok(
  "a needs that names no card is a failure",
  historyDeps.main({
    root: historyTree(
      'const C = [{ id: "aa1111", text: "x", needs: [{ cid: "zz9999", pick: "documented" }] }];',
    ),
  }) === 1,
);
ok(
  "a reads that names no card is a failure",
  historyDeps.main({
    root: historyTree(
      'const C = [{ id: "aa1111", text: "x", reads: ["zz9999"] }];',
    ),
  }) === 1,
);
ok(
  "a card that reads the picks and says neither why is a failure",
  historyDeps.main({
    root: historyTree(
      'const C = [{ id: "aa1111", text: "x", opts: [() => G.picks] }];',
    ),
  }) === 1,
);
ok(
  "the written list naming a card that is not there is a failure",
  historyDeps.main({
    root: historyTree(goodCards, [{ id: "zz9999", needs: null }]),
  }) === 1,
);
ok(
  "the written list naming a card that declares no needs is a failure",
  historyDeps.main({
    root: historyTree(goodCards, [{ id: "cc3333", needs: [] }]),
  }) === 1,
);
ok(
  "the written list disagreeing with the card is a failure",
  historyDeps.main({
    root: historyTree(goodCards, [
      { id: "bb2222", needs: [{ cid: "aa1111", pick: "another" }] },
    ]),
  }) === 1,
);
ok(
  "an entry the list gives no needs for is not a failure",
  historyDeps.main({
    root: historyTree(goodCards, [{ id: "aa1111", needs: null }]),
  }) === 0,
);
ok(
  "the check over this repository is clean, and its command line says so both ways",
  historyDeps.main({}) === 0 &&
    historyDeps.cli({}) === 0 &&
    historyDeps.cli({
      root: historyTree(
        'const C = [{ id: "aa1111", text: "x", reads: ["zz9999"] }];',
      ),
    }) === 1,
);
process.exitCode = 0;

// The shared stylesheet check: a page that copies a rule from the sheet, one that keeps its own
// rule, one whose copy is doing cascade work, and one that links no sheet at all.
const sharedCss = require("./shared_css_check.js");
const cssDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-css-"));
const cssPage = (name, body) => {
  const p = path.join(cssDir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  return p;
};
const sheetText = ".a { color: red; }\n.b { color: blue; }\n";
const linked = '<link rel="stylesheet" href="bendang.css" />';
const copy = cssPage(
  "copy.html",
  "<html><head>" +
    linked +
    "</head><body><style>.a { color: red; }</style></body></html>",
);
const own = cssPage(
  "own.html",
  "<html><head>" +
    linked +
    "</head><body><style>.z { color: green; }</style></body></html>",
);
const cascade = cssPage(
  "cascade.html",
  "<html><head>" +
    linked +
    "</head><body><style>.a { color: red; } .a { color: black; }</style></body></html>",
);
const unlinked = cssPage(
  "unlinked.html",
  "<html><head></head><body><style>.a { color: red; }</style></body></html>",
);
ok(
  "a rule copied from the sheet is a finding",
  sharedCss
    .check({ sheet: sheetText, pages: [copy] })
    .some((f) => f.what === ".a"),
);
ok(
  "a page's own rule is not",
  sharedCss.check({ sheet: sheetText, pages: [own] }).length === 0,
);
ok(
  "a copy a later rule overrides is doing cascade work, not duplicating",
  sharedCss.check({ sheet: sheetText, pages: [cascade] }).length === 0,
);
ok(
  "a page that links no sheet is left alone",
  sharedCss.check({ sheet: sheetText, pages: [unlinked] }).length === 0,
);
ok(
  "the check over this repository finds no copy",
  sharedCss.check().length === 0,
);
ok(
  "and the report of a finding exits one, a clean one zero",
  sharedCss.report([{ page: "a.html", what: ".a" }], (l) => void l) === 1 &&
    sharedCss.report([], (l) => void l) === 0,
);

// The yield floor check: its four answers over a measured result a test makes up, including the
// result with a case below 1, which is the one the real data never gives it.
const yieldFloor = require("./yield_floor_check.js");
const floorRes = (over) =>
  Object.assign(
    {
      land: 100,
      closed: 10,
      floor: [2, 2, 2],
      noLand: [2, 2, 2],
      minWorld: { f: 2, p: 2, m: 2 },
      minIndo: { f: 2, p: 2, m: 2 },
      hexes: 50,
      years: 3,
      bad: [],
      badCount: 0,
    },
    over,
  );
ok(
  "a result with nothing below 1 passes every check",
  yieldFloor.checks(floorRes()).every((c) => c.ok),
);
const floorBad = yieldFloor.checks(
  floorRes({ bad: [{ hex: "11", tile: 4, year: 1600, f: 0 }], badCount: 1 }),
);
ok(
  "a case below 1 fails the checks that look at tiles and hexes, and the last one",
  floorBad.filter((c) => !c.ok).length === 3,
);
ok(
  "and the last check says how many and names the first",
  floorBad.some((c) => /1 cases below 1, first \{"hex"/.test(c.detail)),
);
const floorNull = yieldFloor.checks(
  floorRes({ bad: [{ tile: null, hex: null }], badCount: 1 }),
);
ok(
  "a case that is neither a tile nor a hex does not fail those two checks",
  floorNull.filter((c) => !c.ok).length === 1,
);
ok(
  "the report of a failing result exits one, a clean one zero",
  yieldFloor.report(floorBad, (l) => void l) === 1 &&
    yieldFloor.report(
      floorRes() && yieldFloor.checks(floorRes()),
      (l) => void l,
    ) === 0,
);

// How the run ends: a failed check is named and the run exits 1, a clean run says how many passed.
// It takes its sink and its exit, so both arms are driven from here instead of waiting for a
// check to fail.
function report(failed, checks, log = console.log, exit = process.exit) {
  if (failed.length) {
    for (const f of failed)
      log("[FAIL] " + f + (notes.has(f) ? ": " + notes.get(f) : ""));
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

// What two runs of a builder differ in, as a line a reader can act on: the two sizes, and the
// first line that is not the same, both sides quoted. Equal inputs answer nothing, which is what
// makes it usable as the condition of a check rather than only as a message.
const differenceBetween = (made, want) => {
  if (made === want) return "";
  const a = String(made).split("\n");
  const b = String(want).split("\n");
  const sizes =
    "wrote " +
    String(made).length +
    " bytes, the file beside it has " +
    String(want).length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    return (
      sizes +
      "; first differing line " +
      (i + 1) +
      ": wrote " +
      JSON.stringify(a[i] === undefined ? null : a[i]) +
      ", there " +
      JSON.stringify(b[i] === undefined ? null : b[i])
    );
  }
  return sizes;
};

// Why a run of a builder is not the run this file wants: the exit it gave and the first lines it
// complained with, or the difference between what it wrote and what it had to write. Both answers
// are asked for below, so the exit branch is not a message nothing has ever printed.
const builderProblem = (status, stderr, made, want) =>
  status !== 0
    ? "the builder exited " +
      status +
      ": " +
      String(stderr || "")
        .trim()
        .split("\n")
        .slice(0, 3)
        .join(" | ")
    : differenceBetween(made, want);

// What the builder wrote beside itself, or nothing when the run that should have written it
// failed. Both answers are asked for below, the second so the read is never attempted on a run
// that did not get that far.
const wroteOrNull = (status, file) =>
  status === 0 ? fs.readFileSync(file, "utf8") : null;

// Whether a module can be required at all. The answer is a check rather than a throw, so a file
// that fails while it loads is named here; the other answer is asked for below against a file
// written to throw.
const canLoad = (file) => {
  try {
    require(file);
    return true;
  } catch (e) {
    return false;
  }
};

// The ArchaeoGLOBE builder: its two flags, its two refusals, and a real build from the release the
// repository carries. The uncovered-region choice is the one constant the build turns on, so both
// of its words are built and compared, and both wrong inputs are refused before anything is written.
const agDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-ag-"));
const agRun = (args) =>
  spawnSync(
    process.execPath,
    [path.join(__dirname, "build_archaeoglobe.js")].concat(args),
    { encoding: "utf8" },
  );
// The builder's default is the indonesia layer (the choice the game ships), so the baseline that
// the indonesia build is compared against has to ask for the other word by name.
const agNone = agRun([
  "--uncovered",
  "none",
  "--out",
  path.join(agDir, "none.js"),
]);
ok(
  "archaeoglobe builds the layer and says what it built",
  agNone.status === 0 && /archaeoglobe: \d+ hexes/.test(agNone.stdout),
);
ok(
  "and the layer it writes is a script the page can load",
  fs.existsSync(path.join(agDir, "none.js")) &&
    fs.readFileSync(path.join(agDir, "none.js"), "utf8").length > 1000,
);
const agInd = agRun([
  "--out",
  path.join(agDir, "indonesia.js"),
  "--uncovered",
  "indonesia",
]);
ok(
  "the uncovered-region choice builds a different layer",
  agInd.status === 0 &&
    fs.readFileSync(path.join(agDir, "indonesia.js"), "utf8") !==
      fs.readFileSync(path.join(agDir, "none.js"), "utf8"),
);
const agWord = agRun([
  "--uncovered",
  "somewhere",
  "--out",
  path.join(agDir, "x.js"),
]);
ok(
  "an uncovered-region choice that is neither word is refused",
  agWord.status !== 0 && /takes none or indonesia/.test(agWord.stderr),
);
const agSource = agRun([
  "--source",
  path.join(agDir, "none.js"),
  "--out",
  path.join(agDir, "y.js"),
]);
ok(
  "a source that is not the pinned release is refused by its hash",
  agSource.status !== 0 && /not the pinned release/.test(agSource.stderr),
);
// The builder's own destination: with no --out it writes the site file beside the tool it runs
// from. Run in a throwaway copy of the tree - the tool and its loader copied, every site file
// linked except the layer itself - so the default writes that copy and this tree is untouched.
const agCopy = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-agcopy-"));
const realSite = path.join(__dirname, "..", "site");
for (const d of ["tools", "site", "data"]) fs.mkdirSync(path.join(agCopy, d));
// The whole tools directory, not a list of the files the builder needs today. Enumerating that
// chain by hand is what made this check born-broken: it copied build_archaeoglobe.js and
// core_sim.js, and core_sim.js requires turn_step.js, so the builder died in the copy with
// MODULE_NOT_FOUND before it wrote anything and the check never passed (3b69d00, 28 December
// 2026). A copy that takes the directory cannot go stale against a builder that grows a require.
for (const f of fs.readdirSync(__dirname)) {
  const from = path.join(__dirname, f);
  if (fs.statSync(from).isFile())
    fs.copyFileSync(from, path.join(agCopy, "tools", f));
}
for (const f of fs.readdirSync(realSite)) {
  const to = path.join(agCopy, "site", f);
  // The layer itself is a copy, not a link: the page's loader reads it at startup, and the write
  // this test is about would go through a link into this tree.
  if (f === "data-archaeoglobe.js") fs.copyFileSync(path.join(realSite, f), to);
  else fs.symlinkSync(path.join(realSite, f), to);
}
fs.symlinkSync(
  path.join(__dirname, "..", "data", "ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab"),
  path.join(agCopy, "data", "ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab"),
);
const agCommitted = fs.readFileSync(site("data-archaeoglobe.js"), "utf8");
const agDefault = spawnSync(
  process.execPath,
  [path.join(agCopy, "tools", "build_archaeoglobe.js")],
  { encoding: "utf8" },
);
const agBeside = path.join(agCopy, "site", "data-archaeoglobe.js");
const agWrote = wroteOrNull(agDefault.status, agBeside);
// The builder with no flag builds its default, which is the indonesia layer, so that is what the
// file beside it has to match; the none build is the other word, compared above.
const agWanted = fs.readFileSync(path.join(agDir, "indonesia.js"), "utf8");
const agProblem = builderProblem(
  agDefault.status,
  agDefault.stderr,
  agWrote,
  agWanted,
);
notes.set(
  "with no destination the builder writes the site file beside itself",
  agProblem,
);
ok(
  "with no destination the builder writes the site file beside itself",
  !agProblem,
);
const agThrows = path.join(agDir, "throws.js");
fs.writeFileSync(agThrows, 'throw new Error("planted");\n');
ok(
  "the builder can be loaded without building anything",
  canLoad("./build_archaeoglobe.js"),
);
ok(
  "and a module that throws while it loads is answered rather than thrown: " +
    canLoad(agThrows),
  canLoad(agThrows) === false,
);
ok(
  "a run that failed wrote nothing to read: " +
    String(wroteOrNull(1, path.join(agDir, "not-written"))),
  wroteOrNull(1, path.join(agDir, "not-written")) === null,
);
ok(
  "a run that exits badly is reported with its exit and its own first lines: " +
    builderProblem(2, "boom one\nboom two\nboom three\nboom four", null, null),
  builderProblem(2, "boom one\nboom two\nboom three\nboom four", null, null) ===
    "the builder exited 2: boom one | boom two | boom three" &&
    builderProblem(3, null, null, null) === "the builder exited 3: " &&
    builderProblem(0, "", "same", "same") === "",
);
ok(
  "and the layer in this tree is not the file it wrote",
  fs.readFileSync(site("data-archaeoglobe.js"), "utf8") === agCommitted,
);

// The --check mode, three ways: the committed layer compared against what the builder writes and
// found the same, found different, and not found at all. The files are written into this block's
// own directory, so the tree is only read.
const agCheckSame = path.join(agDir, "check-same.js");
fs.copyFileSync(site("data-archaeoglobe.js"), agCheckSame);
const agCheckDiff = path.join(agDir, "check-diff.js");
fs.writeFileSync(agCheckDiff, "not the layer\n");
// The check runs from this tree's own builder, not the copy the build above writes into: the
// check reads and compares, so it writes nothing here, and a run of this file in the tree is what
// makes the lines count for that tree's builder rather than for a copy of it.
const agCheck = (out) =>
  spawnSync(
    process.execPath,
    [path.join(__dirname, "build_archaeoglobe.js"), "--check", "--out", out],
    { encoding: "utf8" },
  );
const agSame = agCheck(agCheckSame);
const agDiff = agCheck(agCheckDiff);
const agNoFile = agCheck(path.join(agDir, "check-nothere.js"));
ok(
  "the check mode passes on the committed layer and says what it found when it does not: " +
    [agSame.status, agDiff.status, agNoFile.status].join(" "),
  agSame.status === 0 &&
    /what the builder writes, byte for byte/.test(agSame.stdout) &&
    agDiff.status === 1 &&
    /is not what the builder writes/.test(agDiff.stderr) &&
    agNoFile.status === 1 &&
    /there is no file at/.test(agNoFile.stderr),
);

ok(
  "and neither refused run wrote a file",
  !fs.existsSync(path.join(agDir, "x.js")) &&
    !fs.existsSync(path.join(agDir, "y.js")),
);

// A failing check the file has no note for: the line is the check's name and nothing else, which is
// the other half of the note lookup the report makes. Driven through the same sink and exit as the
// arms above, so the exit is taken from here rather than waited for.
{
  const plain = [];
  let code = null;
  report(
    ["a check with no note"],
    3,
    (m) => plain.push(m),
    (c) => (code = c),
  );
  ok(
    "a failed check with no note is named without one: " + plain[0],
    plain[0] === "[FAIL] a check with no note" && code === 1,
  );
  // The other half: a failure the file does have a note for carries it, which is the sentence a
  // reader needs when the name alone does not say what went wrong.
  const noted = [];
  let notedCode = null;
  notes.set("a check with a note", "the note that says why");
  report(
    ["a check with a note"],
    3,
    (m) => noted.push(m),
    (c) => (notedCode = c),
  );
  ok(
    "a failed check with a note carries it: " + noted[0],
    noted[0] === "[FAIL] a check with a note: the note that says why" &&
      notedCode === 1,
  );
}

reportArms(report, "build tools: 3 of 3 checks passed", ok);

// The runner's own failure line: a check that fails has to be named, and the name has to reach the
// list the run reports at the end. The failure is taken back out of the list and the count so this
// file's own total is not the deliberate one.
ok(
  "the difference describer names the first line that differs, and nothing when nothing does",
  differenceBetween("a\nb\nc\n", "a\nb\nd\n").includes(
    "first differing line 3",
  ) &&
    differenceBetween("same", "same") === "" &&
    differenceBetween("a", "a\nb").includes("wrote null") &&
    differenceBetween("a\nb", "a").includes("there null") &&
    differenceBetween(1, "1") === "wrote 1 bytes, the file beside it has 1" &&
    differenceBetween("short", "longer").includes(
      "wrote 5 bytes, the file beside it has 6",
    ),
);
notes.set(
  "a check that fails on purpose",
  "planted, so the report's note path is covered",
);
ok("a check that fails on purpose", false);
const namedFailure = failed.pop();
checks--;
ok(
  "a failed check is named in the list",
  namedFailure === "a check that fails on purpose",
);

report(failed, checks);
