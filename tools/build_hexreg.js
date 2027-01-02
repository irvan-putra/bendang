#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Builds site/data-hexreg.js: for every hex, four digits taken from the regency its center lies in
// (design settings of 6 Dec 2026, Irvan's Details-data picks; labeled on Details):
//   P population band 0-2 (tertiles of the 514 regencies), D density band 0-2 (tertiles of
//   population per km2), M money index 0-6 (ratio 0.7 + 0.6 * percentile rank, in steps of 0.1),
//   A land-area allowance 0-9 (floor of regency km2 / 5000), reading the Kemendagri 2025 area
//   (tools/data/kemendagri-area.json, v1.3.61); outline area is the fallback. Density D keeps the
//   outline area. A hex in no regency: P1 D0 M3 A0.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const S = (p) => source(path.join(__dirname, "..", "site", p));
const c = strykerContext({});
vm.runInContext(
  S("data-hexes.js") +
    ";" +
    S("data-regency.js") +
    ";this.H=HEXES;this.R=REGENCY",
  c,
);
const H = c.H,
  R = c.R;
const KEM = JSON.parse(
  fs.readFileSync(path.join(__dirname, "data", "kemendagri-area.json"), "utf8"),
).km2;
// A regency's area, from the table the build reads. The table is a parameter so a regency the
// table does not name can be handed in: tools/build_tools_tests.js does exactly that.
function areaA(r, table = KEM) {
  return (table[r[0] + "|" + r[1]] || [0, r[2]])[1];
}
const rank = (v) => {
  const s = v.slice().sort((a, b) => a - b);
  return (x) => s.filter((y) => y < x).length / (s.length - 1);
};
const popR = rank(R.map((r) => r[4])),
  denR = rank(R.map((r) => r[4] / r[2])),
  monR = rank(R.map((r) => r[5]));
const polys = R.map((r) =>
  r[3]
    .split("M")
    .filter(Boolean)
    .map((s) => s.split("L").map((q) => q.split(" ").map(Number))),
);
const bbox = polys.map((rs) => {
  let a = [1e9, 1e9, -1e9, -1e9];
  for (const ring of rs)
    for (const [x, y] of ring) {
      a[0] = Math.min(a[0], x);
      a[1] = Math.min(a[1], y);
      a[2] = Math.max(a[2], x);
      a[3] = Math.max(a[3], y);
    }
  return a;
});
function inRing(x, y, ring) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      ins = !ins;
  }
  return ins;
}
let out = "",
  rid = "",
  hit = 0;
for (const [x, y] of H) {
  let ri = -1;
  for (let k = 0; k < R.length && ri < 0; k++) {
    const b = bbox[k];
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    let n = 0;
    for (const ring of polys[k]) if (inRing(x, y, ring)) n++;
    if (n % 2) ri = k;
  }
  if (ri < 0) {
    out += "1" + "0" + "3" + "0";
    rid += "zzz";
    continue;
  }
  hit++;
  rid += ri.toString(36).padStart(3, "0");
  const P = Math.min(2, Math.floor(popR(R[ri][4]) * 3 * 0.9999)),
    D = Math.min(2, Math.floor(denR(R[ri][4] / R[ri][2]) * 3 * 0.9999));
  const M = Math.round(monR(R[ri][5]) * 6),
    A = Math.min(9, Math.floor(areaA(R[ri]) / 5000));
  out += P + "" + D + M + A;
}
// BENDANG_BUILD_OUT lets a check write the output somewhere else, so it can compare what the
// generator makes today with the file that is committed. The destination is a function so both of
// its arms can be reached: tools/build_tools_tests.js calls it with one and without.
function outPath(out) {
  return out || path.join(__dirname, "..", "site", "data-hexreg.js");
}

// The table as data, so a tool, a test or another data file can read it without running the page
// (bendang #86): the four-digit code per hex and the regency index per hex. The JSON is written
// beside the script and tools/data_tests.js holds the pair together by parsed structure.
function data() {
  return { hexreg: out, hexrid: rid };
}

/** The JSON source, exactly as the build writes it. */
function jsonOf(d) {
  return JSON.stringify(d, null, 2) + "\n";
}

/** The script the page loads, rendered from the data object alone. */
function render(d) {
  const { hexreg, hexrid } = d;
  return (
    "// bendang rules core: regency data per hex, built by tools/build_hexreg.js " +
    "(4 digits per hex: P, D, M, A).\n" +
    'const HEXREG = "' +
    hexreg +
    '";\n' +
    "function hexReg(h) { const o = h * 4; return h == null || h " +
    "< 0 || o + 4 > HEXREG.length ? [1, 0, 3, 0] :\n" +
    "  [+HEXREG[o], +HEXREG[o + 1], +HEXREG[o + 2], +HEXREG[o + 3]]; }\n" +
    "// regency index per hex (3 base-36 digits, zzz = none), for the land soft cap (rule 4)\n" +
    'const HEXRID = "' +
    hexrid +
    '";\n' +
    "function hexRid(h) { const o = h * 3; if (h == null || h < 0 " +
    "|| o + 3 > HEXRID.length) return -1;\n" +
    '  const t = HEXRID.slice(o, o + 3); return t === "zzz" ? -1 : parseInt(t, 36); }\n'
  );
}

/**
 * Where the JSON goes: beside the page's own file, and nowhere else. BENDANG_BUILD_JSON names
 * another path, which is how a test writes both files into a temporary tree.
 */
function jsonPath(out, env = process.env) {
  if (env.BENDANG_BUILD_JSON) return env.BENDANG_BUILD_JSON;
  return out === path.join(__dirname, "..", "site", "data-hexreg.js")
    ? path.join(__dirname, "..", "site", "data-hexreg.json")
    : null;
}

module.exports = { outPath, areaA, data, jsonOf, render, jsonPath };
if (require.main === module) {
  const dest = outPath(process.env.BENDANG_BUILD_OUT);
  const d = data();
  fs.writeFileSync(dest, render(d));
  const json = jsonPath(dest);
  if (json) fs.writeFileSync(json, jsonOf(d));
}
console.log("hexes", H.length, "in a regency", hit);
