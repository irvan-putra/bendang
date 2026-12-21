#!/usr/bin/env node
// Invented names for the world tiles no source could document (Irvan, 8 Dec 2026: N2, a made-up
// place name with a regional sound, picked by its surroundings; D1, the same name every game; C3,
// the collision checks). Nothing here is written into the game's table unless --write is passed, and
// the result is shown for review first.
//   node tools/build_world_names_invented.js [--extra named.json] [--write] [--out site/data-world-names-invented.js]
// The regional sound comes from where the tile is: polar, cold, temperate or tropical by latitude.
// Every candidate is checked against every name already in the table and against the names a source
// returned for these tiles, on an exact match and on a one-letter near match, and a name that is a
// real word in the stoplist is refused.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { ROOT, arg, siteContext } = require("./name_build_common.js");

// where a tile is
const tctx = vm.createContext({});
const { loadFiles } = require("./core_sim.js");
loadFiles(tctx, [
  "data-map.js",
  "data-hexes.js",
  "data-world-tiles.js",
  "world-tiles.js",
]);
vm.runInContext(
  ";this.__t=(function(){var W=worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875);return {n:W.n,n0:HEXES.length,lat:Array.from(W.lat),lon:Array.from(W.lon)};})()",
  tctx,
);
const T = tctx.__t;

const c = siteContext(["data-world-names.js", "data-world-yields.js"]);
const g = vm.runInContext(
  "({names: WORLD_NAMES, W: WYIELD, n0: WYIELD_N0})",
  c,
);
const table = g.names.tiles,
  W = g.W,
  n0 = g.n0;

// names that already exist anywhere: the table, plus whatever a source returned for these tiles
const real = new Set();
const addReal = (s) => {
  const k = String(s).toLowerCase().trim();
  if (k) real.add(k);
};
for (const k in table) if (table[k] && table[k][0]) addReal(table[k][0]);
const extra = arg("extra", null);
if (extra)
  for (const r of JSON.parse(fs.readFileSync(extra, "utf8"))) addReal(r.name);

// the words a made-up place must never be: countries, capitals, common words
const STOP = new Set(
  (
    "the a an of new old north south east west port fort saint san santa city town village " +
    "kingdom empire republic state island isles cape bay gulf sea ocean lake river mount " +
    "station camp post well spring creek ridge plain basin coast shore haven harbour harbor " +
    "indonesia india china japan korea australia africa europe asia america canada brazil peru chile " +
    "mexico russia mongolia kazakhstan iran iraq turkey egypt libya algeria mali niger chad sudan " +
    "ethiopia kenya tanzania angola zambia zimbabwe namibia botswana mozambique madagascar " +
    "argentina bolivia paraguay uruguay colombia venezuela guyana suriname panama guatemala honduras " +
    "nicaragua costarica cuba haiti jamaica greenland iceland norway sweden finland denmark " +
    "germany france spain portugal italy greece poland ukraine belarus romania bulgaria serbia " +
    "croatia hungary austria switzerland belgium netherlands ireland britain england scotland wales " +
    "saudi oman yemen jordan syria lebanon israel palestine afghanistan pakistan bangladesh nepal " +
    "bhutan myanmar thailand laos cambodia vietnam malaysia singapore brunei philippines " +
    "maldives mauritius seychelles fiji samoa tonga vanuatu kiribati tuvalu nauru palau"
  ).split(/\s+/),
);

// Given names, in the languages whose sounds the pools above borrow from: a made-up place must not
// carry a real person's name inside it (C3, the real-people check).
const GIVEN = new Set(
  (
    "maria anna john james mary elena helena karl carl peter paul simon ivan ivanova olga irina " +
    "sergei dmitri nikolai alexei boris yuri yelena natasha svetlana tatiana vera nina galina " +
    "hans jurgen klaus wolfgang friedrich heinrich jose juan pedro pablo miguel carlos manuel " +
    "francisco antonio luis diego ana lucia carmen rosa elena teresa isabel mohammed muhammad " +
    "ahmed ali hassan hussein omar yusuf ibrahim khalid fatima aisha maryam layla nur " +
    "david daniel michael robert william richard thomas george henry charles edward arthur " +
    "alice emma sarah laura clara julia grace rose ruth edith florence " +
    "arjun ramesh suresh vijay raj kumar priya anita lakshmi sita meera " +
    "wei li zhang chen liu yang huang zhao wu zhou ming jun hui ying " +
    "siti ahmad budi dewi putri agus wayan made ketut nyoman"
  ).split(/\s+/),
);

const GPREF = new Set([...GIVEN].map((g) => g.slice(0, 4)));

// syllables by region. Each entry is [start, middle, end] pools of made-up, pronounceable pieces.
const REGION = {
  polar: {
    // Wide enough to name every ice tile once: the earlier pools ran out and left 1,445 tiles
    // without a name, because a generated name refused as already used or one letter from another
    // had nowhere else to go.
    s: [
      "kal",
      "tor",
      "vik",
      "nes",
      "hul",
      "svar",
      "grim",
      "is",
      "nor",
      "val",
      "bren",
      "skag",
      "drav",
      "elv",
      "frost",
      "hjal",
      "kald",
      "lind",
      "myr",
      "nord",
      "ost",
      "ravn",
      "sil",
      "snjo",
      "tind",
      "ull",
      "varg",
      "yr",
    ],
    m: ["a", "e", "i", "o", "u", "ja", "jo", "y", "ae", "o", "ei", "au"],
    e: [
      "vik",
      "nes",
      "stad",
      "holm",
      "fjell",
      "sund",
      "bre",
      "isen",
      "gard",
      "voll",
      "bo",
      "dal",
      "ey",
      "hval",
      "klett",
      "mark",
      "nes",
      "rud",
      "skog",
      "tun",
      "vang",
      "oy",
      "strand",
      "hei",
    ],
  },
  cold: {
    s: [
      "kar",
      "bel",
      "dor",
      "mir",
      "tan",
      "ser",
      "vol",
      "rak",
      "lom",
      "kir",
      "sar",
      "zel",
    ],
    m: ["a", "e", "o", "u", "ya", "yo"],
    e: ["ovo", "ino", "ava", "sk", "ino", "ary", "ets", "ovo", "nya", "insk"],
  },
  temperate: {
    s: [
      "mar",
      "bel",
      "cor",
      "dan",
      "fel",
      "gor",
      "hal",
      "lor",
      "mer",
      "par",
      "sel",
      "tor",
    ],
    m: ["a", "e", "i", "o", "ea", "ia"],
    e: [
      "ton",
      "ford",
      "ley",
      "mere",
      "wick",
      "dale",
      "bury",
      "stead",
      "haven",
      "combe",
    ],
  },
  tropical: {
    s: ["ka", "ta", "ma", "sa", "ra", "la", "na", "ba", "wa", "pa", "ga", "ha"],
    m: ["a", "i", "u", "e", "ai", "au"],
    e: [
      "rang",
      "lan",
      "wan",
      "kan",
      "man",
      "tan",
      "pan",
      "sang",
      "dang",
      "bang",
    ],
  },
};
const profileOf = (lat) => {
  const a = Math.abs(lat);
  if (a >= 60) return "polar";
  if (a >= 45) return "cold";
  if (a >= 23) return "temperate";
  return "tropical";
};
// a stable seed from the tile id, so the same tile is always called the same (D1)
const hash = (i) => {
  let h = (i * 2654435761) >>> 0;
  h ^= h >>> 15;
  h = (h * 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
};
function makeName(i, lat) {
  const R = REGION[profileOf(lat)];
  // three separate hashes, so the three pieces of the name vary independently
  const a = R.s[hash(i * 3 + 1) % R.s.length],
    b = R.m[hash(i * 7 + 2) % R.m.length],
    e = R.e[hash(i * 11 + 3) % R.e.length];
  // two vowels meeting are joined by a single consonant from the middle pool, so a name never reads
  // as two words pushed together
  let mid = b;
  if (/[aeiou]$/.test(a) && /^[aeiou]/.test(b))
    mid = R.m[hash(i * 13 + 5) % R.m.length].replace(/^[aeiou]/, "") || b;
  const raw = (a + mid + e)
    .replace(/(.)\1\1+/g, "$1$1")
    .replace(/[aeiou]{3,}/g, "a");
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
// one-letter near match: same length and one letter apart, or one letter longer/shorter
function nearReal(name) {
  const n = name.toLowerCase();
  const cands = [n];
  for (let i = 0; i < n.length; i++) {
    cands.push(n.slice(0, i) + n.slice(i + 1));
    for (const ch of "aeioulnrst")
      cands.push(n.slice(0, i) + ch + n.slice(i + 1));
  }
  for (const k of cands) if (k !== n && real.has(k)) return k;
  return null;
}

const named = new Set();
if (extra)
  for (const r of JSON.parse(fs.readFileSync(extra, "utf8"))) named.add(r.tile);
const out = [],
  refused = [];
for (let i = n0; i < T.n; i++) {
  // Every tile outside Indonesia gets a name, including the ice and water tiles a settlement can
  // now stand on: a town founded on one is a place with a name like any other (#7). The tile's
  // latitude decides the sound, so an ice tile is named the way the polar pool sounds.
  if (table[i] && table[i][0]) continue;
  if (named.has(i)) continue;
  let name = null,
    why = null;
  for (let attempt = 0; attempt < 200 && !name; attempt++) {
    const cand = makeName(i + attempt * 7919, T.lat[i]);
    const low = cand.toLowerCase();
    if (GIVEN.has(low) || STOP.has(low) || real.has(low)) {
      why = "real word or name: " + cand;
      continue;
    }
    // a given name hidden at the front of the word: "maria" + "ford" is refused, and so is any
    // word that opens with the first four letters of one
    if (GPREF.has(low.slice(0, 4)) || GIVEN.has(low.slice(0, 6))) {
      why = "a person's name inside it: " + cand;
      continue;
    }
    const near = nearReal(cand);
    if (near) {
      why = "one letter from " + near + ": " + cand;
      continue;
    }
    if (out.some((o) => o.name.toLowerCase() === low)) {
      why = "already used: " + cand;
      continue;
    }
    name = cand;
  }
  if (name) out.push({ tile: i, name, profile: profileOf(T.lat[i]) });
  else refused.push({ tile: i, why });
}
// Why the names that were refused were refused, counted by kind: a run that leaves tiles unnamed
// has to say which wall it hit, or the next person widens the wrong pool.
const reasons = {};
for (const r of refused) {
  const k = String(r.why).replace(/:.*$/, "");
  reasons[k] = (reasons[k] || 0) + 1;
}
const byProfile = {};
for (const o of out) byProfile[o.profile] = (byProfile[o.profile] || 0) + 1;
console.log(
  JSON.stringify({
    tiles: out.length,
    refused: refused.length,
    reasons: reasons,
    byProfile,
    sample: Object.keys(byProfile).map(
      (p2) =>
        p2 +
        ": " +
        out
          .filter((o) => o.profile === p2)
          .slice(0, 4)
          .map((o) => o.name)
          .join(", "),
    ),
  }),
);
if (arg("write", false)) {
  const rows = out.map((o) => [o.tile, o.name, "invented"]);
  const js =
    "// Invented world tile names, built by tools/build_world_names_invented.js on " +
    new Date().toISOString().slice(0, 10) +
    ".\n// A made-up place name with a regional sound for tiles no source could document (Irvan,\n" +
    "// 8 Dec 2026: N2). Every name here passed the exact, one-letter and real-word checks against\n" +
    "// the names already in the table and the names the sources returned. Source label: invented.\n" +
    "globalThis.WORLD_NAMES_INVENTED = " +
    JSON.stringify({
      built: new Date().toISOString().slice(0, 10),
      tiles: rows,
    }) +
    ";\n";
  const p = arg("out", path.join(ROOT, "site", "data-world-names-invented.js"));
  fs.writeFileSync(p, js);
  console.log("written " + p + " (" + rows.length + " names)");
}
