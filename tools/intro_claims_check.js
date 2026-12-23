#!/usr/bin/env node
// The picker's lines, checked against the realm data (Irvan, 23 December 2026: "create checks so
// the intro stay true by code"). Not the wording: pinning an approved sentence against itself
// proves nothing. Each line names a fact, and this computes that fact from the realm data and
// fails when the line stops being true, so a rebalance that takes the best food off Bali or the
// most money at the start off Kutai turns this red instead of the picker quietly saying something
// false.
//
// The lines with nothing computable behind them are listed at the end of the run and are not
// tested: a check that has to invent its own number is worse than no check.
//
// Run: node tools/intro_claims_check.js
const vm = require("vm");
const { load } = require("./core_sim.js");

const PICKER = [
  "Perlak",
  "Kutai",
  "Srivijaya",
  "Pajajaran",
  "Medang",
  "Bali",
  "Gowa",
  "Ternate & Tidore",
  "Raja Ampat",
];

const c = load(7);
const facts = JSON.parse(
  vm.runInContext(
    `(() => {
      const out = {};
      hexGrid();
      for (let i = 0; i < KINGDOMS.length; i++) {
        const K = KINGDOMS[i];
        startGame(i);
        const y = yields();
        let ports = 0, west = 999;
        for (const nm of K.cities) {
          const s = K.sites[nm];
          if (Array.isArray(s)) { ports++; west = Math.min(west, s[0]); continue; }
          if (s == null) continue;
          if (HEDGE[s]) ports++;
          west = Math.min(west, hexLL(s)[0]);
        }
        const voy = VOYAGES[K.id] || [];
        out[K.name] = {
          year: K.year,
          region: K.region || "",
          religion: K.religion || "",
          people: K.people || "",
          kingdoms: K.kingdoms || 1,
          spice: K.spice || "",
          gold: y[2], food: y[0], prod: y[1],
          goldAtStart: G.gold,
          foodAtStart: G.food,
          towns: G.cities.length,
          ports,
          voyages: voy.length,
          // The figure a voyage pays, which is a single number on the voyage itself.
          topPay: Math.max(0, ...voy.map((v) => v.pay || 0)),
          caps: (K.caps || [K.cap]).length,
          join: sovereigntyT(K),
          west,
          even: Math.max(y[0], y[1], y[2]) - Math.min(y[0], y[1], y[2]),
        };
      }
      return JSON.stringify(out);
    })()`,
    c,
  ),
);

const held = (realm, key, dir = "max") =>
  PICKER.reduce((a, b) =>
    dir === "max"
      ? facts[b][key] > facts[a][key]
        ? b
        : a
      : facts[b][key] < facts[a][key]
        ? b
        : a,
  ) === realm;

const problems = [];
const checked = [];
const claim = (line, ok, detail) => {
  if (ok) checked.push(line + " :: " + detail);
  else problems.push(line + " :: " + detail);
};
const f = (realm) => facts[realm];
const round = (n) => Math.round(n * 100) / 100;

// Kutai, "The oldest in Indonesia."
claim(
  'Kutai "The oldest in Indonesia."',
  held("Kutai", "year", "min"),
  "its start year " +
    f("Kutai").year +
    " is the earliest of the nine (next " +
    Math.min(...PICKER.filter((n) => n !== "Kutai").map((n) => f(n).year)) +
    ")",
);
// Perlak, "The first Islamic sultanate."
const islamic = PICKER.filter((n) => f(n).religion === "Islam");
claim(
  'Perlak "The first Islamic sultanate."',
  islamic.length > 0 &&
    islamic.every((n) => n === "Perlak" || f(n).year > f("Perlak").year) &&
    f("Perlak").religion === "Islam",
  "the realms the data records as Islamic are " +
    islamic.join(", ") +
    ", and Perlak starts earliest, in " +
    f("Perlak").year,
);
// Perlak, "The best initial economy." The measure is money a turn at the start, which is the
// economic figure the realm opens with and the one the line names; gold and food together also
// put Perlak first, but by 0.17 over Bali, which is too thin to hang a claim on.
claim(
  'Perlak "The best initial economy."',
  held("Perlak", "gold"),
  "money a turn at the start: its " +
    round(f("Perlak").gold) +
    " gold a turn is the most of the nine (next " +
    round(
      Math.max(...PICKER.filter((n) => n !== "Perlak").map((n) => f(n).gold)),
    ) +
    ")",
);
// Kutai, "Start with more than others." Two figures carry it: the treasury it opens with and
// the food it opens with, each the highest of the nine.
claim(
  'Kutai "Start with more than others."',
  held("Kutai", "goldAtStart") && held("Kutai", "foodAtStart"),
  "it starts with " +
    f("Kutai").goldAtStart +
    " treasury, the most of the nine (next " +
    Math.max(
      ...PICKER.filter((n) => n !== "Kutai").map((n) => f(n).goldAtStart),
    ) +
    "), and " +
    f("Kutai").foodAtStart +
    " food in store, the most of the nine (next " +
    Math.max(
      ...PICKER.filter((n) => n !== "Kutai").map((n) => f(n).foodAtStart),
    ) +
    ")",
);
// Bali, "The best food."
claim(
  'Bali "The best food."',
  held("Bali", "food"),
  "its " +
    round(f("Bali").food) +
    " food a turn is the most of the nine (next " +
    round(
      Math.max(...PICKER.filter((n) => n !== "Bali").map((n) => f(n).food)),
    ) +
    ")",
);
// Pajajaran, "The most ports of the realms."
claim(
  'Pajajaran "The most ports of the realms."',
  held("Pajajaran", "ports"),
  "it has " +
    f("Pajajaran").ports +
    " towns on the water, the most of the nine (next " +
    Math.max(
      ...PICKER.filter((n) => n !== "Pajajaran").map((n) => f(n).ports),
    ) +
    ")",
);
// Srivijaya, "The most voyages to send."
claim(
  'Srivijaya "The most voyages to send."',
  held("Srivijaya", "voyages"),
  "it has " +
    f("Srivijaya").voyages +
    " voyages in the table, the most of the nine (next " +
    Math.max(
      ...PICKER.filter((n) => n !== "Srivijaya").map((n) => f(n).voyages),
    ) +
    ")",
);
// Gowa, "The richest voyage to send."
claim(
  'Gowa "The richest voyage to send."',
  held("Gowa", "topPay"),
  "its best voyage pays " +
    f("Gowa").topPay +
    " money a run, the most of the nine (next " +
    Math.max(...PICKER.filter((n) => n !== "Gowa").map((n) => f(n).topPay)) +
    ")",
);
// Medang, "The evenest start."
claim(
  'Medang "The evenest start."',
  held("Medang", "even", "min"),
  "the gap between its best and worst yield at the start is " +
    round(f("Medang").even) +
    ", the smallest of the nine (next " +
    round(
      Math.min(...PICKER.filter((n) => n !== "Medang").map((n) => f(n).even)),
    ) +
    ")",
);
// Ternate & Tidore, "Two capitals at the start."
claim(
  'Ternate & Tidore "Two capitals at the start."',
  f("Ternate & Tidore").caps === 2 &&
    PICKER.filter((n) => f(n).caps > 1).length === 1,
  "it starts with " +
    f("Ternate & Tidore").caps +
    " seats and no other realm starts with more than one",
);
// Ternate & Tidore, "Two rival clove sultanates."
claim(
  'Ternate & Tidore "Two rival clove sultanates."',
  f("Ternate & Tidore").spice === "clove" && f("Ternate & Tidore").caps === 2,
  "the data records it as clove country, with two seats",
);
// Raja Ampat, "The last realm to join."
claim(
  'Raja Ampat "The last realm to join."',
  held("Raja Ampat", "join"),
  "it joins in " +
    Math.round(f("Raja Ampat").join) +
    ", later than every other realm (next " +
    Math.round(
      Math.max(
        ...PICKER.filter((n) => n !== "Raja Ampat").map((n) => f(n).join),
      ),
    ) +
    ")",
);
// Raja Ampat, "Four kingdoms in one realm."
claim(
  'Raja Ampat "Four kingdoms in one realm."',
  f("Raja Ampat").kingdoms === 4 &&
    PICKER.every((n) => n === "Raja Ampat" || f(n).kingdoms < 4),
  "the data records four kingdoms in it, and no other realm has more than " +
    Math.max(
      ...PICKER.filter((n) => n !== "Raja Ampat").map((n) => f(n).kingdoms),
    ),
);
// Bali, "An island kingdom."
claim(
  'Bali "An island kingdom."',
  f("Bali").region === "bali",
  "its region in the data is the island of Bali",
);
// Medang, "Java's great early realm."
claim(
  'Medang "Java\'s great early realm."',
  f("Medang").region === "java",
  "its region in the data is Java",
);
// Pajajaran, "The Sundanese homeland."
claim(
  'Pajajaran "The Sundanese homeland."',
  f("Pajajaran").people === "Sundanese" &&
    PICKER.filter((n) => f(n).people === "Sundanese").length === 1,
  "the data records its people as Sundanese, and no other realm claims them",
);

// The lines with no number behind them: named here so the gap is visible, not forgotten.
const DESCRIPTIVE = [
  'Srivijaya "The great early sea empire."',
  'Gowa "The spice emporium."',
];

for (const line of checked) console.log("ok   " + line);
for (const line of DESCRIPTIVE)
  console.log("     no number behind it, not tested: " + line);
for (const line of problems) console.log("FAIL " + line);
console.log(
  (problems.length
    ? "claims check: " + problems.length + " false"
    : "claims check: " + checked.length + " claims still hold") +
    " (" +
    DESCRIPTIVE.length +
    " descriptive lines untested)",
);
process.exit(problems.length ? 1 : 0);
