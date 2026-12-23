#!/usr/bin/env node
// Records the peak state each realm's first view replays (bendang #39).
//
// The state is produced by normal play, not typed in: the rules core is started at the realm's
// start year and played with the same seeded, documented-option policy the balance runs use,
// until the realm's peak year, and the state at that moment is written out as a save. A test then
// replays the same walk and fails when the peak year can no longer be reached, so a rules change
// cannot leave a first view showing a state the game could not have produced.
//
// The peak years come from the realm history pages (site/notes/realm-history-*), where each one
// carries its source. Where the record cannot support a year, the entry carries a range and says
// why, and no state is recorded until a year is picked.
//
// Run: node tools/build_peak_state.js
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  prettier = require("prettier");
const { load, startAt } = require("./core_sim.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-first-view.js");
const SEED = 7;

// realm id, the name the core knows it by, peak year, and the source for that year.
const PEAKS = [
  {
    id: "srivijaya",
    realm: "Srivijaya",
    year: 1000,
    source:
      "Realm history: Srivijaya (site/notes/realm-history-srivijaya/): year 3 of the realm, " +
      "decided by Irvan on 8 December 2026; the wealth and trade height just before the 1025 " +
      "Chola raid.",
    card:
      "Srivijaya, around the year 1000. A trading realm on the Musi river in south Sumatra. " +
      "Its ports on both sides of the Strait of Malacca decide who may sail between China and " +
      "India. A ruler in 903 was said to be richer than any other king. Java is a rival: it " +
      "attacked in 990 and failed by 1006. In 1025 a Chola fleet from south India will raid " +
      "your ports. You are the unknown factor.",
  },
  {
    id: "ternate-tidore",
    realm: "Ternate & Tidore",
    year: 1582,
    source:
      "Realm history: Ternate and Tidore (site/notes/realm-history-ternate-tidore/), which cites " +
      '"Sultanate of Ternate" on en.wikipedia.org: the sultanate at its greatest extent in the ' +
      "reign of Sultan Baabullah (1570-1583), c. 1582, with influence over most of eastern " +
      "Sulawesi, the Ambon and Seram area, Timor and parts of the Papuan islands.",
    card:
      "Ternate & Tidore, around the year 1582. Two volcanic islands off Halmahera, and between " +
      "them the world's one great supply of cloves. The courts of Ternate and Tidore are rivals " +
      "that have learned to use each other: Portuguese, Spanish and Dutch ships come for the " +
      "crop, and each court plays them against the other. Ternate's reach runs to Ambon and " +
      "Seram, most of eastern Sulawesi, Timor and the Papuan islands. In 1575 the Portuguese " +
      "were driven out after a five-year siege; in 1683 a treaty will demote the sultanate to a " +
      "vassal of a trading company. You are the unknown factor.",
  },
  {
    id: "gowa",
    realm: "Gowa",
    year: 1658,
    source:
      "Realm history: Gowa (site/notes/realm-history-gowa/): the realm's greatest extent is " +
      "placed around 1658, before the 1667 treaty, and the page names that year as the one to " +
      "draw the first view from.",
    card:
      "Gowa, around the year 1658. A trading realm on the south-west coast of Sulawesi, at its " +
      "widest: the harbour at Makassar takes the spice, cloth and sandalwood trade that " +
      "European and Chinese ships come for, and the realm's influence runs inland into the " +
      "peninsula and along the neighbouring coasts. In 1667 a treaty with the Dutch East India " +
      "Company will bar every European but the Dutch from the harbour, hand its dependencies " +
      "over and make the realm a vassal. You are the unknown factor.",
  },
  {
    id: "medang",
    realm: "Medang",
    year: 907,
    source:
      "Realm history: Medang (site/notes/realm-history-medang/): the inscriptions of the reign " +
      "of 899-910, read as a territorial expansion into Central and East Java; 907 is the year " +
      "of the dated charter that lists the realm's kings from its founder. Tjahjono and " +
      "Rangkuti, Berkala Arkeologi (2024); Yamasaki, Southeast Asian Studies 44 (2015).",
    card:
      "Medang, around the year 907. A rice kingdom in the plain around what is now Yogyakarta, " +
      "with its temples behind it: Borobudur finished in 825, Prambanan raised beside it. In " +
      "this reign the charters run from Central Java into East Java, and the court records " +
      "land given tax-free to temples, which is how rice became stone. In 929 the centre will " +
      "move east, in 1017 a vassal will break the realm apart, and in 1042 it will divide " +
      "between heirs. You are the unknown factor.",
  },
  {
    id: "raja-ampat",
    realm: "Raja Ampat",
    year: 1582,
    source:
      "Realm history: Raja Ampat (site/notes/realm-history-raja-ampat/): no source states a height. " +
      "1582 is the year of the Portuguese account that describes the rajas, and the snapshot is " +
      "that moment, not a peak. Clark et al., Journal of Pacific History (2024).",
    card:
      "Raja Ampat, around the year 1582. Four island kingdoms off the western tip of New Guinea, " +
      "each with its own raja, in the orbit of a sultanate far to the west: spices travel one way, " +
      "sea cucumbers, turtle shell and birds of paradise the other. A Portuguese account of this " +
      "year counts a few thousand men on Misool and Waigeo and names a lesser raja near Kofiau. " +
      "In 1667 a trading company will claim the monopoly of that trade, and in 1911 the islands " +
      "will pass to a colonial residency. You are the unknown factor.",
  },
];

function peakState(realm, until) {
  let documented = 0;
  const misses = [];
  const ctx = load(SEED);
  const run = (s) => vm.runInContext(s, ctx);
  if (!startAt(run, realm)) throw new Error("no realm " + realm);
  run("G.sv = SAVE_FORMAT");
  // The clock has a way to land on a chosen date: a focus window halves the step as the clock
  // comes near it (site/sim-time.js, the rule Irvan set on 10 Dec for the struggle dates). The
  // peak uses the same mechanism so the first view stands on the year its card and its realm
  // history name, not on the turn after it.
  run(
    "FOCUS.push({ a: " +
      until +
      ", b: " +
      until +
      ", step: 0.1, title: 'peak', sober: true, notes: [] })",
  );
  let guard = 0;
  while (guard++ < 12000) {
    const t = run("G.t");
    if (t >= until) break;
    if (run("!!G.pending")) {
      // The documented option, the one the golden border marks, is the scripted playthrough's choice: a peak
      // state has to be what the record says happened, not whatever the first open button was.
      const open = run(
        "G.pending.opts.map((o, i) => i).filter(i => !gateReason(G.pending.opts[i]))",
      );
      if (!open.length) throw new Error("stuck before the peak year: " + realm);
      const h = run("G.pending.hist == null ? -1 : G.pending.hist");
      if (h >= 0 && open.includes(h)) {
        documented++;
        run("choose(" + h + ")");
      } else {
        // Not offered, or offered and gated: that is a finding for the issue, not a fallback.
        misses.push({
          t: run("+G.t.toFixed(1)"),
          card: run("G.pending.cid || 'expedition'"),
          documented: h,
          open,
          label: run(
            "G.pending.opts[" +
              Math.max(0, h) +
              "] ? G.pending.opts[" +
              Math.max(0, h) +
              "][0] : ''",
          ),
        });
        run("choose(" + open[0] + ")");
      }
      continue;
    }
    if (run("G.era === 'early' || G.era === 'colonial'")) {
      const opened = run(
        "(()=>{ if (expeditionState()) return false; const ec = expeditionCard(); " +
          "if (!ec) return false; G.pending = withReturn(ec.choice); return true; })()",
      );
      if (opened) continue;
    }
    // One turn at a time, not a run to the next card: the peak has to land on the documented
    // year, and skipAhead() stops at whatever card the clock reached, which can be years past it
    // (Irvan, 23 Dec 2026: the first view stops on the year the card and the realm history name).
    run("endTurn()");
  }
  // A peak state has to be a state real play can be in, and one a saved state can carry. A card
  // still open at the snapshot is neither: a shock card's options are built with a handler and
  // written to a save as null (site/game-turn.js), so a first view that restored one would offer
  // buttons nothing can finish, and tools/playthrough_check.js dies in choose(). So answer
  // whatever is open on this turn, without moving the clock: serving the card is what the next
  // turn would do, and answering it is what a player standing on this year would do.
  for (let settle = 0; settle < 10; settle++) {
    if (run("!!G.shockCard"))
      run("G.pending = G.shockCard; G.shockCard = null;");
    if (!run("!!G.pending")) break;
    const open = run(
      "G.pending.opts.map((o, i) => i).filter(i => !gateReason(G.pending.opts[i]))",
    );
    if (!open.length) break;
    const h = run("G.pending.hist == null ? -1 : G.pending.hist");
    run("choose(" + (h >= 0 && open.includes(h) ? h : open[0]) + ")");
  }
  const t = run("+G.t.toFixed(1)");
  if (t < until)
    throw new Error(realm + " never reached " + until + ": stopped at " + t);
  return {
    year: t,
    cities: run("G.cities.length"),
    towns: run(
      "G.cities.map((c) => c.name + (c.hex == null ? ' (overseas)' : ''))",
    ),
    gold: run("Math.round(G.gold)"),
    documented,
    misses,
    state: run("saveText(saveStateFor(G))"),
  };
}

function main() {
  const entries = PEAKS.map((p) => {
    const got = peakState(p.realm, p.year);
    return { ...p, got };
  });
  const body = entries
    .map(
      (e) =>
        "  " +
        JSON.stringify(e.id) +
        ": {\n" +
        "    peak: " +
        e.year +
        ",\n" +
        "    year: " +
        e.got.year +
        ",\n" +
        "    source: " +
        JSON.stringify(e.source) +
        ",\n" +
        "    card: " +
        JSON.stringify(e.card) +
        ",\n" +
        "    state: " +
        JSON.stringify(e.got.state) +
        ",\n" +
        "  },",
    )
    .join("\n");
  const file =
    "// bendang rules core: the peak state each realm's first view replays. Generated by\n" +
    "// tools/build_peak_state.js from normal play, never typed in; the check in\n" +
    "// tools/first_view_check.js replays the same walk and fails when a peak is no longer\n" +
    "// reachable. Do not edit by hand.\n" +
    "const FIRST_VIEW = {\n" +
    body +
    "\n};\n";
  // Formatted through prettier here rather than by hand, so the file the generator writes is the
  // file the format check expects: the same arrangement build_walkthrough.js uses.
  prettier.format(file, { filepath: OUT }).then((formatted) => {
    fs.writeFileSync(OUT, formatted);
    for (const e of entries)
      console.log(
        e.id,
        "peak",
        e.got.year,
        "towns",
        e.got.cities,
        "gold",
        e.got.gold,
        "bytes",
        e.got.state.length,
      );
  });
}

if (require.main === module) main();
module.exports = { peakState, PEAKS };
