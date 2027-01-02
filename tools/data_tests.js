#!/usr/bin/env node
const { strykerContext, realmContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Data validation tests: load each data file the way the page does and check its shape, counts and
// ranges against what the build tools and the Details page state. Run: node tools/data_tests.js
// Exit code 1 if any test fails.
const vm = require("vm"),
  fs = require("fs"),
  path = require("path"),
  assert = require("assert");
const ctx = strykerContext({});
const load = (f) => {
  const p = path.join(__dirname, "..", "site", f);
  new vm.Script(source(p), { filename: p }).runInContext(ctx);
};
const run = (s) => vm.runInContext(s, ctx);
[
  "data-map.js",
  "data-hexes.js",
  "data-hexreg.js",
  "data-rivers-osm.js",
  "data-regency.js",
  "page-data.js",
  "horizon-world-elev.js",
  "data-world-names.js",
  "data-world-names-invented.js",
].forEach(load);
/**
 * The realm-history note, as text: one page, a section per realm, and prose that states the year a
 * realm starts where the record gives one (bendang #5, the start-year check).
 */
const NOTE = fs.readFileSync(
  path.join(__dirname, "..", "site", "notes", "realm-history", "index.html"),
  "utf8",
);
/** One section of the note, tags off and whitespace closed up, so a sentence can be found in it. */
function noteSection(id) {
  const at = NOTE.indexOf('<section id="' + id + '">');
  const end = NOTE.indexOf("</section>", at);
  return NOTE.slice(at, end)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
/** The realm data, loaded the way the game loads it, for the years a realm starts at. */
function realmYears() {
  // The game's own dateT, from the file that defines it, rather than a copy kept in step by hand:
  // the copy read 1946.97968 where the game reads 1946.97741, most of a day out.
  const c = realmContext(path.join(__dirname, "..", "site"));
  return c.KINGDOMS.map((k) => ({ id: k.id, year: k.year }));
}

const { makeHarness } = require("./test_harness.js");
const { t, counts, code } = makeHarness(console.log);

t("regency: 514 regencies and cities in 38 provinces, none missing", () => {
  assert.strictEqual(run("REGENCY.length"), 514);
  assert.strictEqual(run("REGENCY_MISSING.length"), 0);
  assert.strictEqual(run("new Set(REGENCY.map(r => r[1])).size"), 38);
});
t(
  "regency: every row is name, province, area, outline path, population, PDRB",
  () => {
    const bad = run(
      `REGENCY.filter(r => r.length !== 6 || typeof r[0] !== "string" || typeof r[1] !== "string" ||
      !(r[2] > 0) || !/^M[0-9. -]+L/.test(r[3]) || !(r[4] > 0) || !(r[5] > 0)).map(r => r[0])`,
    );
    assert.strictEqual(bad.length, 0, bad.join(","));
  },
);
t("regency: name and province pairs are unique", () => {
  assert.strictEqual(
    run("new Set(REGENCY.map(r => r[0] + '|' + r[1])).size"),
    514,
  );
});
t("regency: outline coordinates stay inside the game map", () => {
  const bad = run(
    `REGENCY.filter(r => r[3].match(/[-0-9.]+ [-0-9.]+/g).some(p => {
      const [x, y] = p.split(" ").map(Number);
      return x < -50 || y < -50 || x > 3000 || y > 1500; })).map(r => r[0])`,
  );
  assert.strictEqual(bad.length, 0, bad.join(","));
});
t("hexes: 4,505 game hexes, each a pair of finite numbers", () => {
  assert.strictEqual(run("HEXES.length"), 4505);
  assert(
    run(
      "HEXES.every(h => h.length >= 2 && Number.isFinite(h[0]) && Number.isFinite(h[1]))",
    ),
  );
});
t(
  "hex regency data: 4 digits per hex (province, density, money rank, area)",
  () => {
    assert.strictEqual(run("HEXREG.length"), 4505 * 4);
    assert(run("/^[0-9]+$/.test(HEXREG)"));
  },
);
t(
  "hexReg: reads 4 digits per hex, and gives the default row for a missing or out-of-range hex",
  () => {
    const dflt = "[1,0,3,0]";
    assert.strictEqual(run("JSON.stringify(hexReg(null))"), dflt);
    assert.strictEqual(run("JSON.stringify(hexReg(-1))"), dflt);
    assert.strictEqual(run("JSON.stringify(hexReg(4505))"), dflt);
    assert.strictEqual(
      run("JSON.stringify(hexReg(0))"),
      run("JSON.stringify([+HEXREG[0], +HEXREG[1], +HEXREG[2], +HEXREG[3]])"),
    );
  },
);
t(
  "hexRid: every hex with a regency maps to a real regency index; others give -1",
  () => {
    assert.strictEqual(run("hexRid(null)"), -1);
    assert.strictEqual(run("hexRid(-1)"), -1);
    assert.strictEqual(run("hexRid(4505)"), -1);
    const ids = run("Array.from({length: 4505}, (_, h) => hexRid(h))");
    assert(ids.every((r) => r === -1 || (r >= 0 && r < 514)));
    assert(
      ids.filter((r) => r >= 0).length > 4000,
      "most hexes sit in a regency",
    );
  },
);
t("horizon world: 128 land polygons of x,y pairs", () => {
  assert.strictEqual(run("WORLD.length"), 128);
  assert(
    run(
      "WORLD.every(p => p.length >= 6 && p.length % 2 === 0 && p.every(Number.isFinite))",
    ),
  );
});
t(
  "horizon world tiles: one elevation (2 digits) and one land-cover letter per tile",
  () => {
    assert.strictEqual(run("WE_N1 + WE_N2"), 26290);
    assert.strictEqual(run("WE.length"), 2 * 26290);
    assert(run("/^[0-9a-z]+$/.test(WE)"));
  },
);
t("map: ll2xy and worldProj agree at the equator and are monotonic", () => {
  const a = run("ll2xy(100, 0)"),
    b = run("ll2xy(110, 0)");
  assert(b[0] > a[0]);
  const p = run("worldProj(ll2xy(110, 0)[0], ll2xy(110, 0)[1])");
  assert(Math.abs(p[0] - b[0]) < 1e-6 && Math.abs(p[1] - b[1]) < 1e-6);
  assert(run("robTab(ROB_X, 0)") === 1 && run("robTab(ROB_Y, 90)") === 1);
});

load("data-war-entry.js");
t(
  "war entry: nine rows, one per realm, in date order, kinds from the set",
  () => {
    const rows = run("WAR_ENTRY");
    assert.strictEqual(rows.length, 9);
    assert.strictEqual(new Set(rows.map((r) => r.realmId)).size, 9);
    const kinds = new Set(["armed", "capital", "split", "federal", "transfer"]);
    for (const r of rows) {
      assert(kinds.has(r.kind), r.realmId + " kind " + r.kind);
      assert(r.y > 1945 && r.y < 1963.5, r.realmId + " year " + r.y);
      assert(
        typeof r.src === "string" && r.src.length > 10,
        r.realmId + " src",
      );
    }
    for (let i = 1; i < rows.length; i++)
      assert(rows[i].y >= rows[i - 1].y, "rows out of date order at " + i);
    const kutai = rows.find((r) => r.realmId === "kutai");
    assert.strictEqual(kutai.kind, "federal");
    assert.strictEqual(
      kutai.y,
      run("dateT(1950, 4, 10)"),
      "Kutai is 10 April 1950",
    );
  },
);

for (const [kind, ids] of Object.entries({
  armed: ["bali", "gowa", "pajajaran", "perlak", "srivijaya"],
  capital: ["medang"],
  split: ["ternate-tidore"],
  federal: ["kutai"],
  transfer: ["raja-ampat"],
}))
  t("war entry: " + kind + " belongs to its reviewed realms", () => {
    const rows = run("WAR_ENTRY");
    assert.deepStrictEqual(
      Array.from(
        rows.filter((r) => r.kind === kind),
        (r) => r.realmId,
      ).sort(),
      ids,
    );
  });

t(
  "world yields: every tile's surface matches the shares it was built from",
  () => {
    load("data-world-yields.js");
    const csv = fs
      .readFileSync(
        path.join(__dirname, "..", "docs", "world_tile_shares.csv"),
        "utf8",
      )
      .trim()
      .split("\n")
      .slice(1);
    const surf = run("WSURF");
    const y = run("WYIELD");
    assert.strictEqual(
      surf.length,
      csv.length,
      "one surface character per tile",
    );
    assert.strictEqual(
      y.length,
      csv.length * 3,
      "three yield characters per tile",
    );
    const want = { l: 0, w: 0, i: 0 };
    csv.forEach((line, k) => {
      const r = line.split(","),
        n = (i) => Number(r[i]),
        land = n(4) + n(5) + n(6) + n(7) + n(8) + n(9) + n(12) + n(13) + n(14);
      const ch = land > 0 ? "l" : n(10) > n(11) ? "i" : "w";
      want[ch]++;
      assert.strictEqual(
        surf.charAt(k),
        ch,
        "tile " + r[0] + " is " + ch + " by its shares",
      );
      assert.strictEqual(
        y.slice(k * 3, k * 3 + 3) === "---",
        ch !== "l",
        "tile " + r[0] + " has a yield exactly when it has land",
      );
    });
    assert.ok(
      want.l > 20000,
      "most of the world's tiles are land (" + want.l + ")",
    );
    assert.ok(want.i > 1000, "the polar cap is ice (" + want.i + ")");
    assert.ok(want.w > 0, "and some tiles are water (" + want.w + ")");
  },
);

// What a page pays to open. The two holder tables are read on the founding path rather than with the
// page, so they are not part of that first view, but they are part of what a phone on a slow line has
// to fetch before it can raise the far card, and a table that doubles in silence is how 3 MB becomes
// 6. The band is printed every run and a page over it says so and carries on: the weekly Lighthouse
// run already watches weight (bendang #59, Irvan 22 December 2026), so this is a warning and not a
// gate.
t("the page's own weight, and the weight of the tables read on demand", () => {
  const zlib = require("zlib");
  const weight = require("./page_weight.js");
  const gz = (f) =>
    zlib.gzipSync(fs.readFileSync(path.join(__dirname, "..", "site", f)), {
      level: 9,
    }).length;
  const html = fs.readFileSync(
    path.join(__dirname, "..", "site", "index.html"),
    "utf8",
  );
  const own = [
    ...html.matchAll(/<script src="([a-z0-9-]+\.js)"><\/script>/g),
  ].map((m) => m[1]);
  let eager = 0;
  for (const f of own) eager += gz(f);
  const lazy = {
    "data-far-holders.js": gz("data-far-holders.js"),
    "data-borders-world.js": gz("data-borders-world.js"),
  };
  /** The weights, and the ones over their band, printed the way the tool prints them. */
  const printWeights = (w) => {
    for (const l of weight.lines(w)) console.log("     " + l);
    for (const o of weight.over(w)) console.log("warn " + weight.line(o));
  };
  printWeights({ eager, lazy });
  // Today's tree is inside both bands, so nothing is warned about above. The line that names an
  // over-weight script is measured by asking with a weight no page could carry.
  const warned = [];
  const say = console.log;
  console.log = (m) => warned.push(m);
  try {
    printWeights({ eager: 1e9, lazy: { "data-big.js": 1e9 } });
  } finally {
    console.log = say;
  }
  assert.deepStrictEqual(
    warned.filter((l) => l.startsWith("warn ")).length,
    2,
    "an over-weight script was not named",
  );
  assert.ok(
    !own.includes("data-far-holders.js") &&
      !own.includes("data-borders-world.js"),
    "the holder tables are not page scripts",
  );
});

t(
  "osm rivers: 722 hexes over 47 islands, each a row of island, rank and distance",
  () => {
    assert.strictEqual(run("Object.keys(OSM_RIVER_HEX).length"), 722);
    assert.strictEqual(run("OSM_ISLANDS.length"), 47);
    const bad = run(`Object.entries(OSM_RIVER_HEX).filter(([h, r]) =>
    !(Number(h) >= 0 && Number(h) < HEXES.length) || !OSM_ISLANDS[r[0]] ||
    !OSM_RIVERS[r[0]] || !OSM_RIVERS[r[0]][r[1]] || !(r[2] >= 0 && r[2] <= 12)).length`);
    assert.strictEqual(bad, 0);
  },
);
t("osm rivers: every listed rank is inside its island's river count", () => {
  const bad = run(
    `Object.keys(OSM_RIVERS).filter(k => {
      const listed = Object.keys(OSM_RIVERS[k]).map(Number);
      return listed.some(r => r < 1 || r > OSM_ISLANDS[k][3]); })`,
  );
  assert.strictEqual(bad.length, 0, bad.join(","));
});
t(
  "osm rivers: the file carries the ODbL credit and no OpenStreetMap geometry",
  () => {
    const text = fs.readFileSync(
      path.join(__dirname, "..", "site", "data-rivers-osm.js"),
      "utf8",
    );
    assert(/ODbL/.test(text), "the licence is named");
    assert(
      text.includes("\u00a9 OpenStreetMap contributors"),
      "the credit line",
    );
    assert(!/[0-9]\.[0-9]{3,},-?[0-9]/.test(text), "no coordinate pairs");
  },
);

t(
  "world names: 26,290 tiles carry a place, each a name, a distance and a source",
  () => {
    // The big table is not one of the page's scripts: site/world-names.js fetches it the first time
    // a rule needs a name out there, so a run that never plays that far never reads it. This is the
    // one run that does, and it holds the shape the fetcher and worldTileName() expect.
    assert.strictEqual(run("Object.keys(WORLD_NAMES.tiles).length"), 26290);
    const bad = run(
      `Object.entries(WORLD_NAMES.tiles).filter(([k, r]) => !/^[0-9]+$/.test(k) ||
        !Array.isArray(r) || r.length !== 3 || typeof r[0] !== "string" || !r[0].trim() ||
        typeof r[1] !== "number" || !(r[1] >= 0) || !(r[1] <= 40) ||
        !["geonames", "wikidata", "invented"].includes(r[2])).length`,
    );
    assert.strictEqual(
      bad,
      0,
      bad + " rows are not a name, a distance and a source",
    );
  },
);
t(
  "world names: the sources are counted the way the table's header says",
  () => {
    assert.deepStrictEqual(
      JSON.parse(
        run(`(() => {
        const s = {};
        for (const r of Object.values(WORLD_NAMES.tiles)) s[r[2]] = (s[r[2]] || 0) + 1;
        return JSON.stringify(s);
      })()`),
      ),
      { geonames: 23990, invented: 2289, wikidata: 11 },
    );
  },
);
t("invented names: 2,289 rows, every one of them labelled invented", () => {
  assert.strictEqual(run("WORLD_NAMES_INVENTED.tiles.length"), 2289);
  assert.strictEqual(
    run(`WORLD_NAMES_INVENTED.tiles.filter((r) => !Array.isArray(r) || r.length !== 3 ||
      typeof r[0] !== "number" || typeof r[1] !== "string" || !r[1].trim() ||
      r[2] !== "invented").length`),
    0,
  );
  assert.strictEqual(
    run(
      "new Set(WORLD_NAMES_INVENTED.tiles.map((r) => r[0])).size === WORLD_NAMES_INVENTED.tiles.length",
    ),
    true,
    "a tile is named twice",
  );
});

// The river build's own default is the file the page loads, and every caller in the estate names
// another one (the drift check and the tools' own tests write beside the tree), so the default was
// the one path nothing ever took. The build answers where it would write when handed an
// environment, so the answer can be asked for without writing anything, and the build itself is
// still checked from the same module rather than by running it.
t("the river build names the page's file when nothing else does", () => {
  const rivers = require("./build_rivers.js");
  const rows = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "..", "site", "data-rivers.json"),
      "utf8",
    ),
  );
  assert.strictEqual(
    rivers.outPath({}),
    path.join(__dirname, "..", "site", "data-rivers.js"),
    "an empty environment did not name the file the page loads",
  );
  assert.strictEqual(
    rivers.outPath({ BENDANG_BUILD_OUT: "/tmp/elsewhere.js" }),
    "/tmp/elsewhere.js",
    "a named output was not used",
  );
  // and what the build makes is the table, not an empty file with the right name
  // the page gives the helper ll2xy; here it only has to be a function, because what is
  // counted is the rows that reached the file, not the projection they go through
  const ctx2 = vm.createContext({ ll2xy: (lon, lat) => [lon, lat] });
  new vm.Script(rivers.build(rows), {
    filename: "built-rivers.js",
  }).runInContext(ctx2);
  assert.strictEqual(
    vm.runInContext("RIVERS.length", ctx2),
    rows.length,
    "the build does not carry the table's rows",
  );
  assert.ok(
    vm.runInContext("RIVERPTS.length", ctx2) > 0,
    "the build carries no river points",
  );
});

// The resistance build's own default, for the reason the river build's is here: every caller names
// another file (the drift check writes beside the tree), so the default was the one path nothing
// took, and the coverage gate named it (tools/build_resist.js: 29, 31 December 2026). The build is
// asked where it would write rather than run, so nothing is written to measure the answer.
t("the resistance build names the page's file when nothing else does", () => {
  const resist = require("./build_resist.js");
  const rows = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "..", "site", "data-resist.json"),
      "utf8",
    ),
  );
  assert.strictEqual(
    resist.outPath({}),
    path.join(__dirname, "..", "site", "game-cards-resist.js"),
    "an empty environment did not name the file the page loads",
  );
  assert.strictEqual(
    resist.outPath({ BENDANG_BUILD_OUT: "/tmp/elsewhere.js" }),
    "/tmp/elsewhere.js",
    "a named output was not used",
  );
  // and the build carries the table, so the rows are what the page reads
  const ctx = vm.createContext({});
  new vm.Script(resist.build(rows), {
    filename: "built-resist.js",
  }).runInContext(ctx);
  assert.strictEqual(
    vm.runInContext("RESIST.length", ctx),
    rows.length,
    "the build does not carry the table's rows",
  );
  assert.strictEqual(
    vm.runInContext("RESIST[0].id", ctx),
    rows[0].id,
    "the first row did not survive the build",
  );
});

console.log(`\n${counts.pass} passed, ${counts.fail} failed`);
// The start year the note gives each realm, quoted so an edit to the note fails here rather than
// letting the two drift: the sentence has to still be on the page, and the year in it has to be the
// year the realm data starts the realm at (bendang #5; Mataram's 1584 against the note's 1586 is the
// case that made this a check rather than a reading).
const START_IN_NOTE = [
  { id: "perlak", sentence: "begins as Perlak in 840", year: 840 },
  { id: "bali", sentence: "runs from 914", year: 914 },
  { id: "kutai", sentence: "runs from about 400 to 1635", year: 400 },
  { id: "pajajaran", sentence: "from 932 until about 1579", year: 932 },
  { id: "singhasari", sentence: "takes its place in 1222", year: 1222 },
  { id: "majapahit", sentence: "founded in 1293", year: 1293 },
  {
    id: "mataram-sultanate",
    sentence: "dates its independence from Pajang to 1584",
    year: 1584,
  },
];
// The realms whose note states no start year, named rather than skipped: a realm added to the data
// has to be decided here, either with a sentence and a year or with the reason it has none.
const NO_START_IN_NOTE = [
  "aceh",
  "demak",
  "gowa",
  "medang",
  "pajang",
  "raja-ampat",
  "srivijaya",
  "ternate-tidore",
];

/**
 * The realms whose note sentence and start year disagree, as the sentences that say so.
 *
 * It takes the years and the note text as arguments rather than reading them, so the case below can
 * hand it a pair that really disagrees: the message it builds had never been printed, because the
 * data and the note agree.
 */
function startYearFailures(years, noteOf) {
  return START_IN_NOTE.filter((r) => {
    const text = noteOf(r.id);
    const data = years.find((k) => k.id === r.id) || {};
    return !text.includes(r.sentence) || data.year !== r.year;
  }).map((r) => {
    const data = years.find((k) => k.id === r.id) || {};
    return (
      r.id +
      ": the note says " +
      r.year +
      ' ("' +
      r.sentence +
      '"), the realm data starts it at ' +
      data.year
    );
  });
}

t("every realm's start year is the year its own history note gives", () => {
  const years = realmYears();
  const bad = startYearFailures(years, noteSection);
  assert.deepStrictEqual(bad, [], bad.join("; "));
  const unlisted = years
    .map((k) => k.id)
    .filter((id) => !START_IN_NOTE.some((r) => r.id === id));
  assert.deepStrictEqual(
    unlisted,
    NO_START_IN_NOTE,
    "a realm whose note states no start year is not in the list: " +
      unlisted.filter((id) => !NO_START_IN_NOTE.includes(id)).join(", "),
  );
});

t("a note the realm data disagrees with is named, three ways", () => {
  const years = realmYears();
  // The sentence is gone from the note.
  const noSentence = startYearFailures(years, (id) =>
    id === "bali" ? "a note that says nothing about 914" : noteSection(id),
  );
  assert.strictEqual(noSentence.length, 1, "one realm disagrees");
  assert.match(
    noSentence[0],
    /^bali: the note says 914 \("runs from 914"\), the realm data starts it at /,
  );
  // The sentence is there and the data moved under it.
  const movedYear = startYearFailures(
    years.map((k) => (k.id === "bali" ? { id: k.id, year: k.year + 1 } : k)),
    noteSection,
  );
  assert.match(
    movedYear[0],
    /^bali: the note says 914 /,
    "the same sentence, a different year",
  );
  // A realm the note names and the data does not carry at all.
  const noRealm = startYearFailures(
    years.filter((k) => k.id !== "bali"),
    noteSection,
  );
  assert.match(
    noRealm[0],
    /starts it at undefined$/,
    "a realm with no row says so rather than throwing",
  );
});

// The ArchaeoGLOBE table is one table in two shapes (bendang #86): site/data-archaeoglobe.json is
// the source another tool reads, and site/data-archaeoglobe.js is what the page loads. This
// compares the parsed structures, so a hand edit to either one fails here rather than at a page.
t("archaeoglobe: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-archaeoglobe.json"), "utf8"),
  );
  // the script declares its table as consts, which do not land on a sandbox object, so the
  // values are asked for by appending the expression, the way tools/archaeoglobe_check.js does
  const src = fs.readFileSync(
    path.join(root, "site", "data-archaeoglobe.js"),
    "utf8",
  );
  const layer = new vm.Script(
    src +
      "\n({ AG_PIN, AG_SLICES, AG_REGIONS, AG_HEXREGION, AG_LEVELS, AG_MULT, AG_UNCOVERED })",
    { filename: "data-archaeoglobe.js" },
  ).runInNewContext({});
  // the script's values come from another realm, so they are compared as plain data rather than
  // by reference: same table is the question, not same prototype
  const plain = (v) => JSON.parse(JSON.stringify(v));
  assert.deepStrictEqual(plain(layer.AG_PIN), doc.pin, "the pin");
  assert.deepStrictEqual(plain(layer.AG_SLICES), doc.slices, "the slices");
  assert.deepStrictEqual(plain(layer.AG_REGIONS), doc.regions, "the regions");
  assert.strictEqual(
    layer.AG_HEXREGION,
    doc.hexregion,
    "the per-hex region digits",
  );
  assert.deepStrictEqual(
    plain(layer.AG_LEVELS),
    doc.levels,
    "the intensities and urban values",
  );
  assert.deepStrictEqual(plain(layer.AG_MULT), doc.mult, "the multipliers");
  assert.deepStrictEqual(
    plain(layer.AG_UNCOVERED),
    doc.uncovered,
    "the uncovered choice",
  );
  assert.strictEqual(
    doc.hexregion.length,
    run("HEXES.length"),
    "one region digit per hex",
  );
});

// The province yield table is one table in two shapes (bendang #86): site/data-yieldprov.json is the
// source another tool reads, and site/data-yieldprov.js is what the page loads. This compares the
// parsed structures, so a hand edit to either one fails here rather than at a page.
t("yieldprov: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-yieldprov.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-yieldprov.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\n({ YP_MEAN, HEXYP })", {
    filename: "data-yieldprov.js",
  }).runInNewContext({});
  const plain = (v) => JSON.parse(JSON.stringify(v));
  assert.deepStrictEqual(plain(layer.YP_MEAN), doc.mean, "the mean scores");
  assert.strictEqual(layer.HEXYP, doc.hexyp, "the three-digit code per hex");
  assert.strictEqual(
    doc.hexyp.length,
    run("HEXES.length") * 3,
    "three digits per hex",
  );
});

// The regency table is one table in two shapes (bendang #86): site/data-hexreg.json is the source
// another tool reads, and site/data-hexreg.js is what the page loads. This compares the parsed
// structures, so a hand edit to either one fails here rather than at a page.
t("hexreg: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-hexreg.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-hexreg.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\n({ HEXREG, HEXRID })", {
    filename: "data-hexreg.js",
  }).runInNewContext({});
  assert.strictEqual(layer.HEXREG, doc.hexreg, "the four-digit code per hex");
  assert.strictEqual(layer.HEXRID, doc.hexrid, "the regency index per hex");
  assert.strictEqual(
    doc.hexreg.length,
    run("HEXES.length") * 4,
    "four digits per hex",
  );
  assert.strictEqual(
    doc.hexrid.length,
    run("HEXES.length") * 3,
    "three digits per hex",
  );
});

// The world tile yield table is one table in two shapes (bendang #86): site/data-world-yields.json
// is the source another tool reads, and site/data-world-yields.js is what the page loads. This
// compares the parsed structures, so a hand edit to either one fails here rather than at a page.
t("borders: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  // The Indonesia layer and the world layer are built by the same tool from the same release,
  // so they are held the same way: the script carries the JSON source's own text, and the
  // figures the page reads are the ones in the file.
  for (const [name, globalName, box] of [
    ["data-borders", "BORDERS", [90, -14, 145, 24]],
    ["data-borders-world", "BORDERS_WORLD", [-180, -58, 180, 84]],
  ]) {
    const text = fs.readFileSync(
      path.join(root, "site", name + ".json"),
      "utf8",
    );
    const doc = JSON.parse(text);
    const src = fs.readFileSync(path.join(root, "site", name + ".js"), "utf8");
    const at = "globalThis." + globalName + " = ";
    const payload = src.slice(
      src.indexOf(at) + at.length,
      src.lastIndexOf(";"),
    );
    assert.strictEqual(
      payload,
      text.trim(),
      name + ": the script carries the JSON source's own text",
    );
    assert.ok(doc.polities.length > 0, name + ": no polities recorded");
    assert.ok(doc.windows.length > 0, name + ": no change windows recorded");
    assert.deepStrictEqual(doc.box, box, name + ": the box it was clipped to");
    assert.match(
      src,
      /CC BY 4\.0/,
      name + ": the licence line stays on the layer",
    );
  }
});

t("far holders: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-far-holders.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-far-holders.js"),
    "utf8",
  );
  const at = "var FAR_HOLDERS_PEOPLES = ";
  const payload = src.slice(src.indexOf(at) + at.length, src.lastIndexOf(";"));
  assert.strictEqual(
    payload,
    JSON.stringify({ names: doc.names, tiles: doc.tiles }),
    "the script carries the source's table",
  );
  assert.ok(doc.names.length > 0, "no holder names recorded");
  assert.ok(Object.keys(doc.tiles).length > 0, "no tiles recorded");
  assert.strictEqual(doc.meta.layer, "peoples", "the source names its layer");
  assert.match(src, /GPL-3\.0/, "the licence line stays on the table");
});

t("hyde: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-hyde.json"), "utf8"),
  );
  const src = fs.readFileSync(path.join(root, "site", "data-hyde.js"), "utf8");
  const layer = new vm.Script(
    src +
      "\n({ HYDE_Y, HYDE_AL, HYDE_LO, HYDE_HI, HYDE_CROP, HYDE_POP, HYDE_GRAZ })",
    { filename: "data-hyde.js" },
  ).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer.HYDE_Y),
    JSON.stringify(doc.years),
    "the anchor years",
  );
  assert.strictEqual(layer.HYDE_AL, doc.alphabet, "the alphabet");
  assert.strictEqual(layer.HYDE_LO, doc.lo, "the low clamp");
  assert.strictEqual(layer.HYDE_HI, doc.hi, "the high clamp");
  for (const [name, key] of [
    ["CROP", "crop"],
    ["POP", "pop"],
    ["GRAZ", "graz"],
  ]) {
    assert.strictEqual(
      JSON.stringify(layer["HYDE_" + name]),
      JSON.stringify(doc[key]),
      name + " rows",
    );
    assert.strictEqual(doc[key].length, doc.years.length, "one row per year");
  }
});

t("world names: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-world-names.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-world-names.js"),
    "utf8",
  );
  const at = "globalThis.WORLD_NAMES = ";
  const payload = src.slice(src.indexOf(at) + at.length, src.lastIndexOf(";"));
  assert.strictEqual(
    payload,
    JSON.stringify({
      built: doc.meta.built,
      source: doc.meta.source,
      km: doc.meta.km,
      tiles: doc.tiles,
    }),
    "the script carries the source's table",
  );
  assert.ok(Object.keys(doc.tiles).length > 0, "no tiles recorded");
  assert.match(src, /GeoNames|geonames/, "the source line stays on the table");
  assert.strictEqual(doc.meta.km, 35, "the radius the names were found within");
});

t("invented names: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(
      path.join(root, "site", "data-world-names-invented.json"),
      "utf8",
    ),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-world-names-invented.js"),
    "utf8",
  );
  const at = "  tiles: ";
  const payload = src.slice(
    src.indexOf(at) + at.length,
    src.lastIndexOf(",\n};"),
  );
  assert.strictEqual(
    payload,
    JSON.stringify(doc.tiles),
    "the script carries the source's own tiles",
  );
  assert.ok(doc.tiles.length > 0, "no invented names recorded");
  assert.deepStrictEqual(
    doc.tiles[0].slice(2),
    ["invented"],
    "labelled invented",
  );
  assert.match(src, /build_world_names_calque\.js/, "the build is named");
});

t("countries: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-countries.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-countries.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\nCOUNTRY_LABELS", {
    filename: "data-countries.js",
  }).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer),
    JSON.stringify(doc),
    "the same rows",
  );
  assert.ok(doc.length > 0, "no countries recorded");
});

t("hexes: the JSON source and the script carry the same grid", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-hexes.json"), "utf8"),
  );
  const src = fs.readFileSync(path.join(root, "site", "data-hexes.js"), "utf8");
  const layer = new vm.Script(src + "\nHEXES", {
    filename: "data-hexes.js",
  }).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer),
    JSON.stringify(doc),
    "the same rows",
  );
  assert.ok(doc.length > 0, "no hexes recorded");
});

t("map: the JSON source and the script carry the same numbers", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-map.json"), "utf8"),
  );
  const src = fs.readFileSync(path.join(root, "site", "data-map.js"), "utf8");
  const layer = new vm.Script(src + "\n({ WLON, ROB_X, ROB_Y })", {
    filename: "data-map.js",
  }).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer.WLON),
    JSON.stringify(doc.wlon),
    "the frame numbers",
  );
  assert.strictEqual(
    JSON.stringify(layer.ROB_X),
    JSON.stringify(doc.robinson.x),
    "the Robinson x table",
  );
  assert.strictEqual(
    JSON.stringify(layer.ROB_Y),
    JSON.stringify(doc.robinson.y),
    "the Robinson y table",
  );
});

t("rail: the JSON source and the script carry the same segments", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-rail.json"), "utf8"),
  );
  const src = fs.readFileSync(path.join(root, "site", "data-rail.js"), "utf8");
  const layer = new vm.Script(src + "\n({ RAILSEGS, ROADSEGS })", {
    filename: "data-rail.js",
  }).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer.RAILSEGS),
    JSON.stringify(doc.rail),
    "the rail segments",
  );
  assert.strictEqual(
    JSON.stringify(layer.ROADSEGS),
    JSON.stringify(doc.road),
    "the roads",
  );
  assert.ok(doc.rail.length > 0 && doc.road.length > 0, "both tables recorded");
});

t("terrain: the JSON source and the script carry the same classes", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-terrain.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-terrain.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\nTERRAIN", {
    filename: "data-terrain.js",
  }).runInNewContext({});
  assert.strictEqual(layer, doc.perHex, "the same string");
  assert.match(doc.perHex, /^[a-n]+$/, "one letter per hex");
  assert.match(doc.encoding, /TCLASS/, "the source names the encoding");
  // One class per hex, checked against the grid rather than a number typed in here.
  const hexSrc = fs.readFileSync(
    path.join(root, "site", "data-hexes.js"),
    "utf8",
  );
  const hexes = new vm.Script(hexSrc + "\nHEXES", {
    filename: "data-hexes.js",
  }).runInNewContext({});
  assert.strictEqual(doc.perHex.length, hexes.length, "one class per hex");
});

t("regency: the JSON source and the script carry the same rows", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-regency.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-regency.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\n({ REGENCY, REGENCY_MISSING })", {
    filename: "data-regency.js",
  }).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer.REGENCY),
    JSON.stringify(doc.rows),
    "the same rows",
  );
  assert.strictEqual(
    JSON.stringify(layer.REGENCY_MISSING),
    JSON.stringify(doc.missing),
    "the same missing list",
  );
  assert.match(doc.transform, /ll2xy/, "the source names the transform");
  assert.ok(doc.rows.length > 0, "no regencies recorded");
});

t("war entry: the JSON source and the script carry the same rows", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-war-entry.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-war-entry.js"),
    "utf8",
  );
  // The script writes each date as dateT(y, m, d), so the stub records the three numbers in the
  // order the rows are built; that is what the source carries.
  const dates = [];
  const layer = new vm.Script(src + "\n({ WAR_ENTRY_FIGHT, WAR_ENTRY })", {
    filename: "data-war-entry.js",
  }).runInNewContext({
    dateT: (y, m, d) => {
      dates.push([y, m, d]);
      return y;
    },
    SOVEREIGNTY: 0,
  });
  assert.strictEqual(
    JSON.stringify(layer.WAR_ENTRY_FIGHT),
    JSON.stringify(doc.fight),
    "the kinds that show a fight",
  );
  const rows = layer.WAR_ENTRY.map((r, i) => ({
    realmId: r.realmId,
    date: dates[i],
    kind: r.kind,
    src: [r.src],
  }));
  const wanted = doc.entries.map((e) => ({
    realmId: e.realmId,
    date: e.date,
    kind: e.kind,
    src: [e.src.join("")],
  }));
  assert.strictEqual(
    JSON.stringify(rows),
    JSON.stringify(wanted),
    "the same rows",
  );
});

t("status notes: the JSON source and the script carry the same entries", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-status-notes.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-status-notes.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\nSTATUS_NOTES", {
    filename: "data-status-notes.js",
  }).runInNewContext({});
  assert.strictEqual(
    JSON.stringify(layer),
    JSON.stringify(doc),
    "the same notes",
  );
  assert.ok(doc.length > 0, "no notes recorded");
});

t("realms: each JSON source and its script carry the same realm", () => {
  const root = path.join(__dirname, "..");
  const site = path.join(root, "site");
  const files = fs
    .readdirSync(site)
    .filter((f) => /^data-realm-.+\.json$/.test(f))
    .sort();
  assert.ok(files.length > 0, "no realm sources");
  // The script writes a date as dateT(y, m, d) and a dated note as [dateT(...), text]; the source
  // holds both as data, so the two are compared in the source's own shape.
  const asSource = (v, key) => {
    if (Array.isArray(v)) {
      if (
        key === "notes" &&
        v.every((n) => Array.isArray(n) && n[0] && n[0].date)
      )
        return v.map((n) => ({ date: n[0].date, text: n[1] }));
      return v.map((x) => asSource(x));
    }
    if (v && typeof v === "object") {
      const out = {};
      for (const [k, x] of Object.entries(v))
        if (k !== "why" && k !== "whyFields") out[k] = asSource(x, k);
      return out;
    }
    return v;
  };
  for (const f of files) {
    const id = f.slice("data-realm-".length, -".json".length);
    const doc = JSON.parse(fs.readFileSync(path.join(site, f), "utf8"));
    const src = fs.readFileSync(path.join(site, `data-realm-${id}.js`), "utf8");
    const KINGDOMS = [];
    new vm.Script(src, { filename: `data-realm-${id}.js` }).runInNewContext({
      KINGDOMS,
      dateT: (y, m, d) => ({ date: [y, m, d] }),
    });
    assert.strictEqual(KINGDOMS.length, 1, `${id}: one realm`);
    // Compared as text: the script runs in its own context, so its objects are not this realm's.
    assert.strictEqual(
      JSON.stringify(asSource(KINGDOMS[0])),
      JSON.stringify(asSource(doc)),
      `${id}: the same realm`,
    );
    assert.strictEqual(KINGDOMS[0].id, id, `${id}: its own id`);
  }
});

t("world yields: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-world-yields.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-world-yields.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\n({ WYIELD_N0, WYIELD, WSURF })", {
    filename: "data-world-yields.js",
  }).runInNewContext({});
  assert.strictEqual(layer.WYIELD_N0, doc.n0, "the first world tile");
  assert.strictEqual(layer.WYIELD, doc.wyield, "three characters per tile");
  assert.strictEqual(layer.WSURF, doc.wsurf, "one surface character per tile");
  assert.strictEqual(doc.wyield.length % 3, 0, "three characters per tile");
});

// The first-view table is one table in two shapes (bendang #86): site/data-first-view.json is the
// source another tool reads, and site/data-first-view.js is what the page loads. This compares the
// parsed structures, so a hand edit to either one fails here rather than at a page.
t("first view: the JSON source and the script carry the same table", () => {
  const root = path.join(__dirname, "..");
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "site", "data-first-view.json"), "utf8"),
  );
  const src = fs.readFileSync(
    path.join(root, "site", "data-first-view.js"),
    "utf8",
  );
  const layer = new vm.Script(src + "\nFIRST_VIEW", {
    filename: "data-first-view.js",
  }).runInNewContext({});
  const ids = Object.keys(doc.realms);
  assert.ok(ids.length > 0, "no first views recorded");
  assert.deepStrictEqual(
    Object.keys(layer).sort(),
    ids.sort(),
    "the same realms",
  );
  for (const id of ids) {
    assert.strictEqual(
      layer[id].year,
      doc.realms[id].year,
      id + ": the peak year played",
    );
    assert.strictEqual(
      layer[id].peak,
      doc.realms[id].peak,
      id + ": the year it is recorded at",
    );
    assert.strictEqual(
      layer[id].state,
      doc.realms[id].state,
      id + ": the state replayed",
    );
  }
});

process.exit(code());
