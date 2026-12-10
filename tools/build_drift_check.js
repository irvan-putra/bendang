#!/usr/bin/env node
// Checks that every committed data file still matches what its generator makes from the sources
// in the repo. The generators write hand-formatted files, so the comparison is on the values,
// not the bytes: each file is loaded in a vm and its constants and helper functions are
// compared. The walkthrough page is compared byte for byte, because its generator formats it
// with prettier itself.
//   node tools/build_drift_check.js    exit 1 and name the file that drifted
// The world yields file is not here: its input is a CSV that lives outside the repo (Kaji
// bendang/world-tile-shares), so the generator cannot run from the repo alone.
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  vm = require("vm"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-drift-"));

const load = (file, expr) => {
  const c = vm.createContext({});
  vm.runInContext(fs.readFileSync(file, "utf8") + ";this.out=" + expr, c);
  return c.out;
};

const run = (tool, out) => {
  const r = spawnSync(process.execPath, [path.join(__dirname, tool)], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, BENDANG_BUILD_OUT: out },
  });
  if (r.status !== 0)
    throw new Error(
      tool + " did not run: " + (r.stderr || r.stdout).slice(0, 800),
    );
};

// Every seventh hex, so a helper that reads a packed string is compared over the whole map
// without building the full list twice.
const SAMPLE =
  "JSON.stringify([...Array(4505).keys()].filter((i) => i % 7 === 0).map(";

const cases = [
  {
    committed: "site/data-hexreg.js",
    tool: "build_hexreg.js",
    exprs: ["HEXREG", SAMPLE + "hexRid))"],
  },
  {
    committed: "site/data-yieldprov.js",
    tool: "build_yieldprov.js",
    exprs: ["HEXYP", "JSON.stringify(YP_MEAN)", SAMPLE + "hexYP))"],
  },
  {
    committed: "site/data-world-tiles.js",
    tool: "build_world_tiles.js",
    exprs: ["JSON.stringify(WORLD_TILES)"],
  },
  {
    committed: "site/walkthrough/index.html",
    tool: "build_walkthrough.js",
    bytes: true,
  },
];

let bad = 0;
for (const c of cases) {
  const out = path.join(TMP, path.basename(c.committed));
  try {
    run(c.tool, out);
  } catch (e) {
    bad++;
    console.log("[FAIL] " + c.committed + ": " + e.message);
    continue;
  }
  const gen = fs.readFileSync(out, "utf8"),
    com = fs.readFileSync(path.join(ROOT, c.committed), "utf8");
  if (c.bytes) {
    if (gen === com) {
      console.log("ok   " + c.committed + " matches " + c.tool);
      continue;
    }
    bad++;
    const g = gen.split("\n"),
      m = com.split("\n");
    const at = g.findIndex((l, i) => l !== m[i]);
    console.log(
      "[FAIL] " +
        c.committed +
        " differs from what " +
        c.tool +
        " makes: first difference on line " +
        (at + 1) +
        ", " +
        (g.length - m.length) +
        " more lines generated",
    );
    continue;
  }
  const diffs = [];
  for (const expr of c.exprs) {
    const a = load(out, expr),
      b = load(path.join(ROOT, c.committed), expr);
    if (a !== b)
      diffs.push(
        expr.replace(/\s+/g, " ").slice(0, 60) +
          ": generated " +
          String(a).length +
          " chars, committed " +
          String(b).length +
          " chars",
      );
  }
  if (diffs.length) {
    bad++;
    console.log("[FAIL] " + c.committed + ": " + diffs.join("; "));
  } else console.log("ok   " + c.committed + " matches " + c.tool);
}

fs.rmSync(TMP, { recursive: true, force: true });
if (bad) {
  console.log(
    bad +
      " committed file(s) no longer match their generator: run the generator and commit what it writes.",
  );
  process.exit(1);
}
console.log(cases.length + " committed data files match their generators.");
