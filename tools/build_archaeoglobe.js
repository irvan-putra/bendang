#!/usr/bin/env node
// The ArchaeoGLOBE yield model, built from the release and the board (bendang #50).
//
// The source is an assessment of expert consensus, not a grid: 146 regions by 10 time slices by five
// land-use variables on a five-level ordinal scale, with no per-hex number in it. The two rules that
// turn it into one are written down in docs/archaeoglobe-rules.md, and this tool is their only
// implementation: the ordinal-to-multiplier ladder, and the island mapping that gives a hex the
// region of the island it is on.
//
// The layer is never hand-edited. tools/archaeoglobe_check.js rebuilds it from the source and fails
// unless the bytes match, so a number on a page cannot drift from the rule.
//
// Run: node tools/build_archaeoglobe.js [--source ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab] [--out FILE]
//      node tools/build_archaeoglobe.js --check     rebuild and compare with the committed layer
//
// A run at the page's own file writes site/data-archaeoglobe.json beside it (bendang #86): the same
// table as a source another tool can read, held to the script by tools/data_tests.js.
// The uncovered choice defaults to indonesia, the choice the game ships; --uncovered none asks for
// the other one. A plain run reproduces site/data-archaeoglobe.js byte for byte.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { load } = require("./core_sim.js");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-archaeoglobe.js");
// The same table as JSON, beside the script the page loads (bendang #86): a tool, a test or another
// data file can read it without running the page. It is written by this build and held to the
// script by tools/data_tests.js, which compares the parsed structures rather than the bytes.
const JSON_OUT = path.join(ROOT, "site", "data-archaeoglobe.json");

// The release, pinned. docs/archaeoglobe-notice.md carries the same values for a reader.
const PIN = {
  dataset: "ArchaeoGLOBE",
  release: "3.0",
  released: "2019-06-02",
  doi: "10.7910/DVN/CNCANQ",
  file: "ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab",
  md5Published: "a4284f8eff6878e79ac2f49e82d101ba",
  md5Served: "f6531e1cc5cada1eba4aa48c18765bef",
  licence: "CC0 1.0",
};

// The four slices inside or nearest the years bendang plays, with the year each one states.
const SLICES = [
  ["1KBP", -1000],
  ["1500CE", 1500],
  ["1750CE", 1750],
  ["1850CE", 1850],
];

// The five regional rows the model reads. "Indonesia" (134) is the union of the others, so a hex in
// it would take two assessments at once, which is why the rows above are the five and not six.
const ROWS = {
  "peninsular-malaysia": 129,
  sumatra: 130,
  "java-timor": 131,
  borneo: 132,
  philippines: 133,
};
// The row the uncovered choice may read. It is never one of the five, and it is read only when
// --uncovered indonesia asks for it; its multiplier is measured the same way, against the five's mean.
const INDONESIA_ROW = 134;

// The ordinal scale, onto 0 to 3. Urban centres are a separate, mostly binary assessment.
const LEVEL = {
  None: 0,
  Absent: 0,
  Minimal: 1,
  Common: 2,
  Widespread: 3,
  Present: 1,
  Split: 0.5,
};

// What a hex outside all five regions gets. This is the one constant the choice turns on: "none"
// leaves it unmodified and the game says nothing about it, "indonesia" reads row 134 for it. The
// issue carries the choice; nothing else in the build changes with it.
// The default is indonesia; `--uncovered none` switches it, so the choice is one flag rather than a rewrite.
// The choice is indonesia, and that is the default, because that is what the game ships and what the
// committed layer records. Before this the default was "none", so the documented run wrote a layer
// whose region list and 46 grid rows disagreed with the committed one, and nothing failed: the check
// rebuilt with whatever choice the layer recorded, so it always agreed with itself.
// `--uncovered none` or AG_UNCOVERED=none asks for the other choice; nothing else in the build changes.
const UNCOVERED = (() => {
  const i = process.argv.indexOf("--uncovered");
  if (i > 0) return chooseUncovered(process.argv[i + 1], "--uncovered");
  if (process.env.AG_UNCOVERED)
    return chooseUncovered(process.env.AG_UNCOVERED, "AG_UNCOVERED");
  return "indonesia";
})();

/** The uncovered choice, or a refusal that names where the bad value came from. */
function chooseUncovered(v, from) {
  if (v !== "none" && v !== "indonesia")
    throw new Error(from + " takes none or indonesia, not " + v);
  return v;
}

// The islands the board actually has, by where each one sits. A hex takes the region of the island
// it is connected to, and an island takes a region by this list, first match wins. The boxes are
// about islands, not about latitude: docs/archaeoglobe-rules.md records why a plain box rule failed.
const ISLANDS = [
  { region: "peninsular-malaysia", lon: [99, 104.5], lat: [1, 6.5] },
  { region: "sumatra", lon: [94, 106.8], lat: [-6.5, 6.5] },
  { region: "borneo", lon: [108.5, 119.6], lat: [-4.5, 4.5] },
  { region: "java-timor", lon: [105, 127], lat: [-11, -5.5] },
  { region: "philippines", lon: [118, 127], lat: [5, 21] },
];

/** The MD5 of a file, as the archive lists it. */
const md5 = (buf) => crypto.createHash("md5").update(buf).digest("hex");

/** The release's table, as rows keyed by the region number. */
function readSource(file) {
  const buf = fs.readFileSync(file);
  const got = md5(buf);
  if (got !== PIN.md5Served && got !== PIN.md5Published)
    throw new Error(
      "the source is not the pinned release: md5 " +
        got +
        ", expected " +
        PIN.md5Served +
        " (served) or " +
        PIN.md5Published +
        " (published)",
    );
  const lines = buf
    .toString("utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const head = lines[0].split("\t").map((c) => c.replace(/"/g, "").trim());
  const rows = new Map();
  for (const line of lines.slice(1)) {
    const cells = line.split("\t").map((c) => c.replace(/"/g, "").trim());
    rows.set(
      Number(cells[0]),
      Object.fromEntries(head.map((h, i) => [h, cells[i]])),
    );
  }
  return { head, rows };
}

/** The column that holds a variable at a slice: the file spells them EXAGR_10KBP and EXAG_1KBP. */
function column(head, variable, slice) {
  const want = variable.toUpperCase();
  const at = head.find(
    (h) =>
      h.toUpperCase().replace(/_/g, "").startsWith(want) &&
      h.toUpperCase().replace(/_/g, "").endsWith(slice.toUpperCase()),
  );
  return at;
}

/** A region's intensity at a slice: the mean of its four land-use variables, 0 to 3. */
function intensity(row, head, slice) {
  const four = ["FHG", "EXAG", "INAG", "PAS"].map(
    (v) => LEVEL[row[column(head, v, slice)]],
  );
  return four.reduce((a, b) => a + b, 0) / 4;
}

const urban = (row, head, slice) => LEVEL[row[column(head, "URBAN", slice)]];

/** The multiplier per region per slice, measured against the five regions' mean at that slice. */
function multipliers({ head, rows }) {
  const out = {};
  for (const slice of SLICES.map((s) => s[0])) {
    const I = {},
      U = {};
    for (const [region, n] of Object.entries(ROWS)) {
      const row = rows.get(n);
      I[region] = intensity(row, head, slice);
      U[region] = urban(row, head, slice);
    }
    const names = Object.keys(ROWS);
    const Ibar = names.reduce((a, r) => a + I[r], 0) / names.length;
    const Ubar = names.reduce((a, r) => a + U[r], 0) / names.length;
    out[slice] = {};
    for (const r of names)
      out[slice][r] =
        Math.round((1 + 0.08 * (I[r] - Ibar) + 0.03 * (U[r] - Ubar)) * 1000) /
        1000;
    if (UNCOVERED === "indonesia") {
      const row = rows.get(INDONESIA_ROW);
      out[slice].indonesia =
        Math.round(
          (1 +
            0.08 * (intensity(row, head, slice) - Ibar) +
            0.03 * (urban(row, head, slice) - Ubar)) *
            1000,
        ) / 1000;
    }
  }
  return out;
}

/** The board's islands: connected components of land hexes, each taking a region by ISLANDS. */
function hexRegions() {
  const c = load(7);
  const H = vm.runInContext("HEXES.map((h) => [h[0], h[1]])", c);
  const n = H.length;
  const lonlat = H.map(([x, y]) => [
    (x + 2418.5375) / 25.574645,
    (y - 157.7717) / -24.677241,
  ]);
  // A hex lattice: neighbours sit 4.3 across and 2.45 up or down, or 4.9 straight up or down. The
  // stored coordinates are rounded to a tenth, so a neighbour is found by distance, not by key.
  const cell = new Map();
  const ck = (x, y) => Math.floor(x / 5) + ":" + Math.floor(y / 5);
  H.forEach(([x, y], i) => {
    const k = ck(x, y);
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k).push(i);
  });
  const near = (i) => {
    const [x, y] = H[i];
    const cx = Math.floor(x / 5),
      cy = Math.floor(y / 5),
      out = [];
    for (let a = cx - 1; a <= cx + 1; a++)
      for (let b = cy - 1; b <= cy + 1; b++)
        for (const j of cell.get(a + ":" + b) || [])
          if (j !== i && Math.hypot(H[j][0] - x, H[j][1] - y) < 5.3)
            out.push(j);
    return out;
  };
  const seen = new Uint8Array(n),
    region = new Array(n).fill("none");
  const tally = {};
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const stack = [i],
      mem = [];
    seen[i] = 1;
    while (stack.length) {
      const v = stack.pop();
      mem.push(v);
      for (const w of near(v))
        if (!seen[w]) {
          seen[w] = 1;
          stack.push(w);
        }
    }
    let lo = 1e9,
      hi = -1e9,
      la = 1e9,
      lb = -1e9;
    for (const v of mem) {
      lo = Math.min(lo, lonlat[v][0]);
      hi = Math.max(hi, lonlat[v][0]);
      la = Math.min(la, lonlat[v][1]);
      lb = Math.max(lb, lonlat[v][1]);
    }
    const clon = (lo + hi) / 2,
      clat = (la + lb) / 2;
    const found = ISLANDS.find(
      (a) =>
        clon >= a.lon[0] &&
        clon <= a.lon[1] &&
        clat >= a.lat[0] &&
        clat <= a.lat[1],
    );
    const r = found ? found.region : "none";
    for (const v of mem) region[v] = r;
    tally[r] = (tally[r] || 0) + mem.length;
  }
  return { region, tally, hexes: n };
}

/** The layer file, as the site reads it. */
function layer() {
  const src = readSource(SOURCE);
  const mult = multipliers(src);
  const { region, tally, hexes } = hexRegions();
  const names =
    UNCOVERED === "indonesia"
      ? [...Object.keys(ROWS), "indonesia"]
      : ["none", ...Object.keys(ROWS)];
  const idx = (r) => names.indexOf(r);
  const body = region
    .map((r) =>
      (r === "none" && UNCOVERED === "indonesia"
        ? idx("indonesia")
        : idx(r)
      ).toString(36),
    )
    .join("");
  const levels = {};
  for (const [slice] of SLICES) {
    levels[slice] = {};
    for (const [region, n] of Object.entries(ROWS)) {
      const row = src.rows.get(n);
      levels[slice][region] = [
        Math.round(intensity(row, src.head, slice) * 1000) / 1000,
        urban(row, src.head, slice),
      ];
    }
    if (UNCOVERED === "indonesia") {
      const row = src.rows.get(INDONESIA_ROW);
      levels[slice].indonesia = [
        Math.round(intensity(row, src.head, slice) * 1000) / 1000,
        urban(row, src.head, slice),
      ];
    }
  }
  const data = {
    pin: PIN,
    slices: SLICES,
    regions: names,
    hexregion: body,
    mult,
    levels,
    uncovered: UNCOVERED,
  };
  return { text: render(data), data, tally, hexes };
}

/** The JSON source, exactly as the build writes it. */
function jsonOf(data) {
  return JSON.stringify(data, null, 2) + "\n";
}

/**
 * The script the page loads, from the JSON source alone: every number it carries comes from the
 * data object, so the two files are one table in two shapes rather than two tables.
 */
function render(data) {
  const {
    pin: PIN,
    slices: SLICES,
    regions: names,
    hexregion: body,
    levels,
    mult,
    uncovered: UNCOVERED,
  } = data;
  const lines = [
    "// bendang world data: the ArchaeoGLOBE yield model, built by tools/build_archaeoglobe.js.",
    "// Source: " +
      PIN.dataset +
      " " +
      PIN.release +
      ", released " +
      PIN.released +
      ", doi:" +
      PIN.doi +
      ".",
    "// File: " +
      PIN.file +
      ", md5 " +
      PIN.md5Served +
      ". Licence " +
      PIN.licence +
      ".",
    "// The levels are expert assessments; the multiplier is ours. docs/archaeoglobe-rules.md.",
    "const AG_PIN = " + JSON.stringify(PIN) + ";",
    "const AG_SLICES = " + JSON.stringify(SLICES) + ";",
    "const AG_REGIONS = " + JSON.stringify(names) + ";",
    "// One base-36 digit per hex: its region, in AG_REGIONS order.",
    "const AG_HEXREGION = [",
    ...chunk(body, 96).map((s) => '  "' + s + '",'),
    '].join("");',
    "// Each region's intensity (the mean of its four land-use variables) and its urban value, per",
    "// slice: the ladder's own inputs, so the multipliers can be checked without the source to hand.",
    "const AG_LEVELS = " + JSON.stringify(levels) + ";",
    "const AG_MULT = " + JSON.stringify(mult) + ";",
    "// What a hex outside the five regions gets: " + UNCOVERED + ".",
    "const AG_UNCOVERED = " + JSON.stringify(UNCOVERED) + ";",
  ];
  return lines.join("\n") + "\n";
}

const chunk = (s, n) => s.match(new RegExp(".{1," + n + "}", "g"));

const SOURCE = (() => {
  const i = process.argv.indexOf("--source");
  return i > 0 ? process.argv[i + 1] : path.join(ROOT, "data", PIN.file);
})();
const outArg = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 ? process.argv[i + 1] : OUT;
})();

/**
 * The JSON is written beside the page's own file and nowhere else: a run pointed elsewhere with
 * --out writes only that file, so a test building into a temporary tree never touches the committed
 * JSON, and the pair that ships is the pair that is checked. BENDANG_BUILD_JSON names another path
 * for the same reason the yield table's build takes one: a test can write both files into a
 * temporary tree.
 */
function jsonPath(out, env = process.env) {
  if (env.BENDANG_BUILD_JSON) return env.BENDANG_BUILD_JSON;
  return out === OUT ? JSON_OUT : null;
}

if (require.main === module) {
  const jsonArg = jsonPath(outArg);
  const l = layer();
  const wantJson = jsonOf(l.data);
  if (process.argv.includes("--check")) {
    const have = fs.existsSync(outArg) ? fs.readFileSync(outArg, "utf8") : null;
    const haveJson = !jsonArg
      ? wantJson
      : fs.existsSync(jsonArg)
        ? fs.readFileSync(jsonArg, "utf8")
        : null;
    if (have === l.text && haveJson === wantJson) {
      console.log(
        "archaeoglobe: the committed layer and its JSON are what the builder writes, byte for byte",
      );
      process.exit(0);
    }
    console.error(
      "archaeoglobe: the committed layer is not what the builder writes" +
        (have === null ? " (there is no file at " + outArg + ")" : "") +
        (jsonArg && haveJson === null
          ? " (there is no JSON at " + jsonArg + ")"
          : "") +
        "; run node tools/build_archaeoglobe.js",
    );
    process.exit(1);
  }
  fs.writeFileSync(outArg, l.text);
  if (jsonArg) fs.writeFileSync(jsonArg, wantJson);
  console.log(
    "archaeoglobe: " +
      l.hexes +
      " hexes, " +
      Object.entries(l.tally)
        .map(([r, c]) => r + " " + c)
        .join(", ") +
      "; multipliers " +
      JSON.stringify(l.data.mult["1500CE"]),
  );
}

module.exports = {
  jsonOf,
  render,
  jsonPath,
  layer,
  readSource,
  multipliers,
  hexRegions,
  PIN,
  SLICES,
  ROWS,
  UNCOVERED,
  LEVEL,
};
