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

/**
 * The claims, checked against a realm table. The table is a parameter so a test can hand it a
 * realm that breaks a line, which the real data does not.
 * @param {object} facts
 */
function check(facts) {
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
  // Medang, "The second-richest voyage to send." The evenest start is no longer Medang's: the
  // population curve moved the yields, and the evenest of the nine is now Ternate & Tidore, whose
  // own line already claims its two capitals, so that fact goes unsaid rather than being relabelled
  // onto another realm. What Medang is, measured: its best voyage pays 90 money a run, and exactly
  // one realm pays more.
  claim(
    'Medang "The second-richest voyage to send."',
    PICKER.filter((n) => f(n).topPay > f("Medang").topPay).length === 1,
    "its best voyage pays " +
      f("Medang").topPay +
      " money a run, second to " +
      PICKER.filter((n) => f(n).topPay > f("Medang").topPay).join(", ") +
      "'s " +
      Math.max(...PICKER.map((n) => f(n).topPay)),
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
  return { checked, problems };
}

// The lines with no number behind them: named here so the gap is visible, not forgotten.
const DESCRIPTIVE = [
  'Srivijaya "The great early sea empire."',
  'Gowa "The spice emporium."',
];

/**
 * What the run prints: every line that held, the lines with no number behind them, and every
 * line that broke, then the count.
 * @param {string[]} checked
 * @param {string[]} problems
 */
function report(checked, problems) {
  const lines = checked.map((line) => "ok   " + line);
  for (const line of DESCRIPTIVE)
    lines.push("     no number behind it, not tested: " + line);
  for (const line of problems) lines.push("FAIL " + line);
  lines.push(
    (problems.length
      ? "claims check: " + problems.length + " false"
      : "claims check: " + checked.length + " claims still hold") +
      " (" +
      DESCRIPTIVE.length +
      " descriptive lines untested)",
  );
  return lines;
}

/**
 * The command line entry: the claims over the real data, or over a table a test hands in, and
 * the exit code the run ends with.
 * @param {{facts?: object}} [o]
 */
function cli(o) {
  const table = (o && o.facts) || facts;
  const { checked, problems } = check(table);
  for (const line of report(checked, problems)) console.log(line);
  return problems.length ? 1 : 0;
}

module.exports = { PICKER, DESCRIPTIVE, facts, check, report, cli };
if (require.main === module) process.exit(cli({}));
