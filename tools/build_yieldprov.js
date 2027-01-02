#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Builds site/data-yieldprov.js: for every hex, three digits 0-9 (food, production, science)
// from the
// province its regency lies in. Design settings of 6 Dec 2026 (labeled on Details). Square-root
// scale,
// 0 to 1 against the top province. Food: 2023 tonnage of seven crops (Ministry of Agriculture
// book).
// Production: 2024 manufacturing jobs, top 10 provinces only (Databoks), the rest get the
// median of those 10.
// Science: 2024 number of colleges (Databoks), a province with no figure gets the median.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const S = (p) => source(path.join(__dirname, "..", "site", p));
const c = strykerContext({});
vm.runInContext(
  S("data-regency.js") +
    ";" +
    S("data-hexreg.js") +
    ";" +
    S("data-hexes.js") +
    ";this.R=REGENCY;this.N=HEXES.length;this.rid=hexRid",
  c,
);
const csv = fs
  .readFileSync(
    require("path").join(
      __dirname,
      "../site/notes/yields-data/crops-by-province.csv",
    ),
    "utf8",
  )
  .trim()
  .split("\n")
  .slice(1);
const crop = {};
for (const l of csv) {
  const f = l.split(",");
  if (f[0] === "Indonesia") continue;
  crop[f[0]] = (crop[f[0]] || 0) + (+f[6] || 0);
}
const jobs = {
  "Jawa Barat": 2250000,
  "Jawa Tengah": 1450000,
  "Jawa Timur": 1220000,
  Banten: 846229,
  "Sumatera Utara": 220119,
  "Kepulauan Riau": 214773,
  "DKI Jakarta": 230299,
  Riau: 109370,
  "Sulawesi Tengah": 98507,
  "DI Yogyakarta": 81777,
};
const col = {
  "Jawa Timur": 344,
  "Jawa Barat": 367,
  "Jawa Tengah": 241,
  "Sulawesi Selatan": 180,
  "Sumatera Selatan": 91,
  Lampung: 65,
  "Sumatera Utara": 198,
  Banten: 102,
  "Nusa Tenggara Barat": 54,
  "Sumatera Barat": 88,
  Aceh: 83,
  "Kalimantan Selatan": 54,
  "Sulawesi Tengah": 33,
  "Nusa Tenggara Timur": 62,
  "Kalimantan Barat": 47,
  Bali: 56,
  "DI Yogyakarta": 105,
  "Sulawesi Tenggara": 48,
  "Kalimantan Tengah": 25,
  "Sulawesi Barat": 20,
  Bengkulu: 16,
  Jambi: 36,
  Gorontalo: 13,
  "Sulawesi Utara": 48,
  "Kalimantan Timur": 50,
  Riau: 75,
  Maluku: 29,
  "Kepulauan Bangka Belitung": 12,
  "Maluku Utara": 23,
  "Kalimantan Utara": 9,
  "Papua Barat": 11,
  "Papua Tengah": 11,
  Papua: 31,
  "DKI Jakarta": 250,
  "Papua Barat Daya": 12,
  "Kepulauan Riau": 31,
  "Papua Pegunungan": 9,
};
const med = (o) => {
  const v = Object.values(o).sort((a, b) => a - b);
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
};
const provs = [
  ...new Set(
    c.R.map((r) => r[1].replace("Daerah Istimewa Yogyakarta", "DI Yogyakarta")),
  ),
];
const miss = {};
function score(tab, name) {
  const mx = Math.max(...Object.values(tab)),
    m = med(tab);
  return provs.map((p) => {
    const v = tab[p];
    if (v == null) (miss[name] = miss[name] || []).push(p);
    return [p, Math.sqrt((v == null ? m : v) / mx)];
  });
}
const sc = {
  food: Object.fromEntries(score(crop, "food")),
  prod: Object.fromEntries(score(jobs, "prod")),
  sci: Object.fromEntries(score(col, "sci")),
};
let s = "",
  sum = [0, 0, 0],
  n = 0;
for (let h = 0; h < c.N; h++) {
  const id = c.rid(h);
  if (id < 0) {
    s += "zzz";
    continue;
  }
  const p = c.R[id][1].replace("Daerah Istimewa Yogyakarta", "DI Yogyakarta"),
    v = [sc.food[p], sc.prod[p], sc.sci[p]];
  s += v.map((x) => Math.round(x * 9)).join("");
  v.forEach((x, i) => (sum[i] += Math.round(x * 9) / 9));
  n++;
}
const mean = sum.map((x) => +(x / n).toFixed(3));
console.error(
  "provinces",
  provs.length,
  "hexes in a province",
  n,
  "mean scores",
  mean,
  "missing",
  JSON.stringify(miss),
);
// BENDANG_BUILD_OUT lets a check write the output somewhere else, so it can compare what the
// generator makes today with the file that is committed. The destination is a function so both of
// its arms can be reached: tools/build_tools_tests.js calls it with one and without.
function outPath(out) {
  return out || path.join(__dirname, "..", "site", "data-yieldprov.js");
}
// The table as data, so a tool, a test or another data file can read it without running the page
// (bendang #86): the three-digit code per hex and the mean scores. The JSON is written beside the
// script and tools/data_tests.js holds the pair together by comparing the parsed structures.
function data() {
  return { mean, hexyp: s };
}

/** The JSON source, exactly as the build writes it. */
function jsonOf(d) {
  return JSON.stringify(d, null, 2) + "\n";
}

/** The script the page loads, rendered from the data object alone. */
function render(d) {
  const { mean, hexyp } = d;
  return (
    "// bendang rules core: province yield scores per hex, built " +
    "by tools/build_yieldprov.js (3 digits 0-9: food, production," +
    " science).\n" +
    "// Design settings of 6 Dec 2026, labeled on Details. Data: " +
    "Ministry of Agriculture (crops 2023), Databoks/BPS (manufacturing " +
    "jobs 2024,\n" +
    "// top 10 provinces only, others get their median; colleges " +
    "2024). A hex in no province: score 0.5 (neutral).\n" +
    "const YP_MEAN = " +
    JSON.stringify(mean) +
    ';\nconst HEXYP = "' +
    hexyp +
    '";\n' +
    "function hexYP(h) { const o = h * 3; if (h == null || h < 0 " +
    "|| o + 3 > HEXYP.length) return null;\n" +
    '  const t = HEXYP.slice(o, o + 3); return t === "zzz" ? null ' +
    ": [+t[0] / 9, +t[1] / 9, +t[2] / 9]; }\n"
  );
}

/**
 * Where the JSON goes: beside the page's own file, and nowhere else. BENDANG_BUILD_JSON names
 * another path, which is how a test writes both files into a temporary tree without touching the
 * one that ships.
 */
function jsonPath(out, env = process.env) {
  if (env.BENDANG_BUILD_JSON) return env.BENDANG_BUILD_JSON;
  return out === path.join(__dirname, "..", "site", "data-yieldprov.js")
    ? path.join(__dirname, "..", "site", "data-yieldprov.json")
    : null;
}

module.exports = { outPath, jsonPath, data, jsonOf, render };
if (require.main === module) {
  const out = outPath(process.env.BENDANG_BUILD_OUT);
  const d = data();
  fs.writeFileSync(out, render(d));
  const json = jsonPath(out);
  if (json) fs.writeFileSync(json, jsonOf(d));
}
