#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// Checks that every committed data file still matches what its generator makes from the sources
// in the repo. The generators write hand-formatted files, so the comparison is on the values,
// not the bytes: each file is loaded in a vm and its constants and helper functions are
// compared. The walkthrough page is compared byte for byte, because its generator formats it
// with prettier itself.
//   node tools/build_drift_check.js    exit 1 and name the file that drifted
// The world yields file is not here: its input is a CSV that lives outside the repo, so the generator
// cannot run from the repo alone.
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  vm = require("vm"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

/**
 * A file's own expression, evaluated in a bare context plus whatever a case needs: the river
 * script unpacks its course through the map's ll2xy, so its case hands that in (#86).
 */
const load = (file, expr, extra) => {
  // A fresh copy each time: strykerContext writes into the object it is handed, so two loads
  // sharing one case's extra would land in one context and redeclare the file's names.
  const c = strykerContext(Object.assign({}, extra || {}));
  vm.runInContext(fs.readFileSync(file, "utf8") + ";this.out=" + expr, c);
  return c.out;
};

/**
 * Run one generator with BENDANG_BUILD_OUT pointing at a file, plus the arguments its case names;
 * throw when it does not run.
 */
const run = (tool, out, root, args = []) => {
  const r = spawnSync(
    process.execPath,
    [path.join(root, "tools", tool), ...args],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, BENDANG_BUILD_OUT: out },
    },
  );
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
    // The river table's source is site/data-rivers.json and the page loads what the build wraps
    // it into (#86), so the committed script is compared with the JSON that produced it.
    committed: "site/data-rivers.js",
    tool: "build_rivers.js",
    extra: { ll2xy: (lo, la) => [lo, la] },
    exprs: ["JSON.stringify(RIVERS)", "JSON.stringify(RIVERPTS)"],
  },
  {
    // The resistance cards' source is site/data-resist.json and the page loads what the build wraps
    // it into (#86), so the committed script is compared with the JSON that produced it.
    committed: "site/game-cards-resist.js",
    tool: "build_resist.js",
    exprs: ["JSON.stringify(RESIST)"],
  },
  {
    committed: "site/data-world-tiles.js",
    tool: "build_world_tiles.js",
    exprs: ["JSON.stringify(WORLD_TILES)"],
  },
  // The realms: each script is written from site/data-realm-<id>.json, and the build formats it
  // with prettier itself, so the comparison is byte for byte (#86). The list is the committed
  // scripts rather than the JSON sources, so a script whose JSON went missing fails here instead of
  // being a case nobody lists.
  ...fs
    .readdirSync(path.join(ROOT, "site"))
    .filter((f) => /^data-realm-.+\.js$/.test(f))
    .map((f) => f.replace(/^data-realm-/, "").replace(/\.js$/, ""))
    .sort()
    .map((id) => ({
      committed: "site/data-realm-" + id + ".js",
      tool: "build_realm.js",
      args: ["--realm", id],
      bytes: true,
    })),
  {
    // The walkthrough is a page per realm plus the index, so the whole directory is compared:
    // every page the generator writes, and nothing committed that it no longer writes.
    committed: "site/walkthrough/index.html",
    tool: "build_walkthrough.js",
    bytes: true,
    dir: true,
  },
];

/**
 * Compare every case's committed file with what its generator writes. Takes its root, its case
 * list and its generator runner so a test can hand it a fixture tree instead of this repo.
 * @param {{root?: string, cases?: any[], run?: Function, tmp?: string}} [opts]
 */
function check(opts) {
  const o = Object.assign(
    {
      root: ROOT,
      cases,
      run,
      tmp: fs.mkdtempSync(path.join(os.tmpdir(), "bendang-drift-")),
    },
    opts,
  );
  let bad = 0;
  for (const c of o.cases) {
    const out = path.join(o.tmp, path.basename(c.committed));
    try {
      o.run(c.tool, out, o.root, c.args);
    } catch (e) {
      bad++;
      console.log("[FAIL] " + c.committed + ": " + e.message);
      continue;
    }
    if (c.dir) {
      const dirOf = (p) => path.dirname(path.join(o.root, p));
      const names = (d) => fs.readdirSync(d).filter((f) => f.endsWith(".html"));
      const gen = names(path.dirname(out));
      const com = names(dirOf(c.committed));
      for (const f of com)
        if (!gen.includes(f)) {
          bad++;
          console.log(
            "[FAIL] " +
              path.join(path.dirname(c.committed), f) +
              " is committed but " +
              c.tool +
              " no longer writes it",
          );
        }
      for (const f of gen) {
        const g = fs.readFileSync(path.join(path.dirname(out), f), "utf8");
        const cp = path.join(dirOf(c.committed), f);
        if (!fs.existsSync(cp)) {
          bad++;
          console.log(
            "[FAIL] " + cp + " is written by " + c.tool + " but not committed",
          );
          continue;
        }
        if (g === fs.readFileSync(cp, "utf8")) {
          console.log("ok   " + cp + " matches " + c.tool);
          continue;
        }
        bad++;
        const gl = g.split("\n"),
          ml = fs.readFileSync(cp, "utf8").split("\n");
        const at = gl.findIndex((l, i) => l !== ml[i]);
        console.log(
          "[FAIL] " +
            cp +
            " differs from what " +
            c.tool +
            " makes: first difference on line " +
            (at + 1),
        );
      }
      continue;
    }
    const gen = fs.readFileSync(out, "utf8"),
      com = fs.readFileSync(path.join(o.root, c.committed), "utf8");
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
      const a = load(out, expr, c.extra),
        b = load(path.join(o.root, c.committed), expr, c.extra);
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

  fs.rmSync(o.tmp, { recursive: true, force: true });
  if (bad) {
    console.log(
      bad +
        " committed file(s) no longer match their generator: run the generator and commit what it writes.",
    );
    return bad;
  }
  console.log(o.cases.length + " committed data files match their generators.");
  return 0;
}

/** The command line entry: the same check, with the exit code set from what it found. */
function cli(o) {
  const bad = check(o);
  if (bad) process.exitCode = 1;
  return bad;
}

if (require.main === module) cli();

module.exports = { check, cases, load, cli };
