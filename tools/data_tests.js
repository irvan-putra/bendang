#!/usr/bin/env node
// Data validation tests: load each data file the way the page does and check its shape, counts and
// ranges against what the build tools and the Details page state. Run: node tools/data_tests.js
// Exit code 1 if any test fails.
const vm = require("vm"),
  fs = require("fs"),
  path = require("path"),
  assert = require("assert");
const ctx = vm.createContext({});
const load = (f) => {
  const p = path.join(__dirname, "..", "site", f);
  new vm.Script(fs.readFileSync(p, "utf8"), { filename: p }).runInContext(ctx);
};
const run = (s) => vm.runInContext(s, ctx);
[
  "data-map.js",
  "data-hexes.js",
  "data-hexreg.js",
  "data-regency.js",
  "horizon-world.js",
  "horizon-data.js",
  "horizon-world-elev.js",
  "horizon-world-cover.js",
  "horizon-world-vec.js",
].forEach(load);
let pass = 0,
  fail = 0;
function t(name, fn) {
  try {
    fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
  }
}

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
t(
  "horizon data: 4,505 Indonesia hexes with centre, terrain class, elevation and colour",
  () => {
    assert.strictEqual(run("HX.length"), 4505 * 2);
    assert.strictEqual(run("HT.length"), 4505);
    assert.strictEqual(run("HE.length"), 4505);
    assert.strictEqual(run("HC.length"), 12);
    assert(run("HC.every(c => /^#[0-9a-f]{6}$/i.test(c))"));
    assert(run("HX.every(Number.isFinite)"));
    const lo = run("Math.min(...HE)"),
      hi = run("Math.max(...HE)");
    assert(
      lo > -12000 && hi < 9000 && hi > 3000,
      "elevation range " + lo + " to " + hi,
    );
    assert(run("new Set(HT).size") <= 12);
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
    assert.strictEqual(run("WC_N"), 26290);
    assert.strictEqual(run("WC.length"), 26290);
    assert(run("/^[2-9aiz]+$/.test(WC)"));
  },
);
t(
  "horizon world lines: rivers, rail, roads and lakes are non-empty encoded strings",
  () => {
    assert.strictEqual(run("WV_Q"), 20);
    const n = run(
      "Object.fromEntries(Object.entries(WV).map(([k, v]) => [k, v.length]))",
    );
    assert.strictEqual(n.rivers, 2073);
    assert.strictEqual(n.rail, 8286);
    assert.strictEqual(n.roads, 9898);
    assert.strictEqual(n.lakes, 1298);
    assert(
      run(
        "Object.values(WV).every(a => a.every(s => s.length > 0 && /^[-0-9a-zA-Z,;. ]+$/.test(s)))",
      ),
    );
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
    assert.strictEqual(new Set(rows.map((r) => r.realm)).size, 9);
    const kinds = new Set(["armed", "capital", "split", "federal", "transfer"]);
    for (const r of rows) {
      assert(kinds.has(r.kind), r.realm + " kind " + r.kind);
      assert(r.y > 1945 && r.y < 1963.5, r.realm + " year " + r.y);
      assert(typeof r.src === "string" && r.src.length > 10, r.realm + " src");
    }
    for (let i = 1; i < rows.length; i++)
      assert(rows[i].y >= rows[i - 1].y, "rows out of date order at " + i);
    const kutai = rows.find((r) => r.realm === "Kutai");
    assert.strictEqual(kutai.kind, "federal");
    assert.strictEqual(
      kutai.y,
      run("dateT(1950, 4, 10)"),
      "Kutai is 10 April 1950",
    );
  },
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
