#!/usr/bin/env node
// Records the peak state each realm's first view replays (bendang #39).
//
// The state is produced by normal play, not typed in: the rules core is started at the realm's
// start year and played with the same seeded, documented-option policy the balance runs use,
// until the realm's peak year, and the state at that moment is written out as a save. A test then
// replays the same walk and fails when the peak year can no longer be reached, so a rules change
// cannot leave a first view showing a state the game could not have produced.
//
// The peak years come from the realm history pages (site/notes/realm-history/), where each one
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
      "Realm history: Srivijaya (site/notes/realm-history/#srivijaya): year 3 of the realm, " +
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
      "Realm history: Ternate and Tidore (site/notes/realm-history/#ternate-tidore), which cites " +
      '"Sultanate of Ternate" on en.wikipedia.org: the sultanate at its greatest extent in the ' +
      "reign of Sultan Baabullah (1570-1583), c. 1582, with influence over most of eastern " +
      "Sulawesi, the Ambon and Seram area, Timor and parts of the Papuan islands.",
    card:
      "Ternate & Tidore, around the year 1582. Two volcanic islands off Halmahera, " +
      "and between them the world's one great supply of cloves. The courts are rivals " +
      "that have learned to use each other, and Portuguese, Spanish and Dutch ships " +
      "come for the crop. Ternate's reach runs to Ambon and Seram, most of eastern " +
      "Sulawesi, Timor and the Papuan islands. In 1683 a treaty will demote the " +
      "sultanate to a vassal of a trading company. You are the unknown factor.",
  },
  {
    id: "gowa",
    realm: "Gowa",
    year: 1658,
    source:
      "Realm history: Gowa (site/notes/realm-history/#gowa): the realm's greatest extent is " +
      "placed around 1658, before the 1667 treaty, and the page names that year as the one to " +
      "draw the first view from.",
    card:
      "Gowa, around the year 1658. A trading realm on the south-west coast of " +
      "Sulawesi, at its widest: the harbour at Makassar takes the spice, cloth and " +
      "sandalwood trade that European and Chinese ships come for. In 1667 a treaty " +
      "with the Dutch East India Company will bar every European but the Dutch from " +
      "the harbour and make the realm a vassal. The line carries on under that " +
      "treaty: the sultans keep their court, and what the treaty ends is the " +
      "realm's independence, not the realm. You are the unknown factor.",
  },
  {
    id: "medang",
    realm: "Medang",
    year: 1000,
    source:
      "Realm history: Medang (site/notes/realm-history/#medang): the inscriptions of the reign " +
      "of 899-910 read as a territorial expansion into Central and East Java, and the move east " +
      "in 929 that follows it. Irvan moved this view from 907 to 1000 on 23 Dec 2026 so that the " +
      "realm's later capitals (Tamwlang 929, Watugaluh 937, Wwatan 990, Hujung Galuh 1000) fall " +
      "inside the year the view is drawn at. Tjahjono and Rangkuti, Berkala Arkeologi (2024); " +
      "Yamasaki, Southeast Asian Studies 44 (2015).",
    card:
      "Medang, around the year 1000. A rice kingdom that began in the plain around " +
      "what is now Yogyakarta, with its temples behind it: Borobudur finished in 825, " +
      "Prambanan raised beside it. The charters record land given tax-free to " +
      "temples, which is how rice became stone, and the court has moved east to " +
      "Hujung Galuh at the mouth of the Brantas. In 1017 a vassal will break the " +
      "realm apart. You are the unknown factor.",
  },
  {
    id: "raja-ampat",
    realm: "Raja Ampat",
    year: 1582,
    source:
      "Realm history: Raja Ampat (site/notes/realm-history/#raja-ampat): no source states a height. " +
      "1582 is the year of the Portuguese account that describes the rajas, and this view replays " +
      "that documented moment rather than a height. Approved by Irvan on 25 December 2026, who " +
      "took it once he saw that 1582 sits 100 turns into play, further from the start than " +
      "Srivijaya, Medang, Pajajaran and Perlak. Clark et al., Journal of Pacific History (2024).",
    card:
      "Raja Ampat, around the year 1582. Four island kingdoms off the western tip of " +
      "New Guinea, each with its own raja, in the orbit of a sultanate far to the " +
      "west: spices travel one way, sea cucumbers, turtle shell and birds of paradise " +
      "the other. A Portuguese account of this year counts a few thousand men on " +
      "Misool and Waigeo. In 1911 the islands will pass to a colonial residency. You " +
      "are the unknown factor.",
  },
  {
    id: "perlak",
    realm: "Perlak",
    year: 1345,
    source:
      "Realm history: Perlak (site/notes/realm-history/#perlak): the realm begins as Perlak in 840 and " +
      "is Samudera Pasai from 1267; the view shows Samudera Pasai in the fourteenth century, when it " +
      "was the chief port on the north Sumatran coast; 1345 is the year of Ibn Battuta's " +
      "description of the court. Kenneth R. Hall, Asian Review of World Histories 5:1 (2017); " +
      'Toyo Bunko, "The Rise of Muslim Coastal States in North Sumatra".',
    card:
      "Perlak, around the year 1345. The realm began as Perlak in 840 and carries on " +
      "as Samudera Pasai from 1267, when the contemporary record takes over. The map " +
      "shows the coast it holds, its capital " +
      "at Perlak and its chief port at Pasai, with gold, forest produce and pepper " +
      "coming down from the interior. A traveller from Morocco found a pious ruler, " +
      "scholars and ships. In 1524 Aceh will take the port. You are the unknown " +
      "factor.",
  },
  {
    id: "pajajaran",
    realm: "Pajajaran",
    year: 1513,
    source:
      "Realm history: Pajajaran (site/notes/realm-history/#pajajaran): the golden age placed in " +
      "the reign of 1482-1521; 1513 is the year of the Portuguese account of the capital and " +
      "its six north-coast harbours. Nina Herlina, Kabuyutan 3:3 (2024).",
    card:
      "Pajajaran, around the year 1513. A Sundanese Hindu kingdom in western Java, " +
      "called Sunda until 1482, when the two crowns of Sunda and Galuh passed to one " +
      "ruler and the realm took the name Pajajaran. It holds both coasts of the Sunda " +
      "Strait, its capital inland at Pakuan. Six harbours run along the north coast, " +
      "from Banten and Kalapa east to Cimanuk, and a Portuguese account of this year " +
      "calls the capital a great city. In 1527 Demak will take the harbour at Kalapa. " +
      "You are the unknown factor.",
  },
  {
    id: "kutai",
    realm: "Kutai",
    year: 1806,
    source:
      "Realm history: Kutai (site/notes/realm-history/#kutai): the yupa kingdom has no documented " +
      "extent, so the view shows the sultanate of Kutai Kartanegara at 1806, the year of the last " +
      "of its documented sites (Muara Badak). Irvan set the year on 23 December 2026.",
    card:
      "Kutai, around the year 1806. The sultanate of Kutai Kartanegara on the Mahakam river in " +
      "east Kalimantan, its seat at Tepian Pandan since 1782 and its old capital at Kutai Lama " +
      "downstream. The realm the game plays began at 400 with the yupa stones, the earliest " +
      "kingdom on the Indonesian record, and was taken in 1635 by this same line from downstream. " +
      "Coal, timber and the river trade are what the coast is worth. You are the unknown factor.",
  },
  {
    id: "bali",
    realm: "Bali",
    year: 1550,
    source:
      "Realm history: Bali (site/notes/realm-history/#bali): the golden age placed in the " +
      "middle of the sixteenth century, under the fourth ruler of the Gelgel line; 1550 is the " +
      "end of that reign as the Balinese chronicle gives it. Helen Creese, Bijdragen tot de " +
      'Taal-, Land- en Volkenkunde 147 (1991); "Gambuh: A Dance-Drama of the Balinese ' +
      'Courts", Explorations (University of Hawaii).',
    card:
      "Bali, around the year 1550. An island of wet rice, irrigation societies and " +
      "temple networks, ruled from Gelgel by the line a Javanese conquest installed " +
      "two centuries before. Its reach runs past the island: Blambangan in East Java, " +
      "Lombok and Sumbawa answer to it, and Java's courtly arts meet Balinese forms. " +
      "In 1651 a succession dispute will break the united kingdom; the Dutch columns " +
      "of 1906 and 1908 end its independence, and from 1946 the island sits inside " +
      "the state of East Indonesia. You are the unknown factor.",
  },
];

/**
 * The walk itself: from where `run` stands, play the documented option at every card until the
 * clock reaches `until`, then answer whatever is still open on that turn. `run` is the game's own
 * evaluator, so a test can hand in one that answers for a game of its own.
 * @param {(source: string) => any} run the evaluator, already standing at the realm's start year
 * @param {number} until the peak year the walk has to land on
 * @param {string} realm the realm's name, for the messages
 */
function walk(run, until, realm) {
  let documented = 0;
  const misses = [];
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
      const opened = run("openExpedition()");
      if (opened) continue;
    }
    // One turn at a time, not a run to the next card: the peak has to land on the documented
    // year, and skipAhead() stops at whatever card the clock reached, which can be years past it
    // (Irvan, 23 Dec 2026: the first view stops on the year the card and the realm history name).
    // But a turn is not just the clock: skipAhead() follows endTurn() with rollEvent(), and that is
    // where every event card is served. A walk that called endTurn() alone recorded a realm that
    // answered no event card at all, which is not a game a player can play (issue #95).
    run("endTurn()");
    // A loss card is a card the player would answer the moment it appears, not one to leave open
    // until the peak turn: the walk that waited let Kutai's press streak run unanswered and took
    // Kutai Lama at 1806, which models a bad player rather than the game (bendang, 27 December
    // 2026). Answered here, in the run, the same way the settle loop answers one on the peak turn.
    if (run("!!G.lossCard")) run("G.pending = G.lossCard; G.lossCard = null;");
    if (!run("!!G.pending")) {
      run(
        "G.__ev = rollEvent(); if (G.__ev && G.__ev.choice) G.pending = withReturn(G.__ev.choice);",
      );
      if (run("!!G.pending")) continue;
      run("if (G.__ev && G.__ev.note) G.note = G.__ev.note; G.__ev = null;");
    }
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
    // The same for a loss card open on the turn: it sits in its own slot, and a player standing on
    // this year answers it rather than leaving a town's fate hanging in a saved state (Kutai's
    // press on Kutai Lama at 1806, 27 December 2026).
    if (run("!!G.lossCard")) run("G.pending = G.lossCard; G.lossCard = null;");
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
    state: withoutArc(run("saveText(saveStateFor(G))")),
  };
}

/**
 * A peak with the opening arc taken out of it.
 *
 * The peak is a picture of the realm at its height, and the state is what a game is started from:
 * site/page.js openFirstView() restores it under the first view's Start button. The arc's progress
 * lives in G.arc, so a state saved after the arc had been played carried `"arc": {"step": 10}`
 * and every game that started from that peak began with the arc already answered - the ten cards
 * never appeared to the player or to the playthrough, and the walk ran 20 clicks short while the
 * record still claimed the arc (found 28 December 2026, the arc's first day on main). A fresh game
 * always starts its own arc, so the peak carries none.
 */
function withoutArc(text) {
  const state = JSON.parse(text);
  delete state.arc;
  return JSON.stringify(state, null, 2);
}

// A realm whose first view is held out of the file, and why. The view is a promise of the mid
// game, so a realm whose documented path cannot reach a state that reads as a peak has no honest
// picture to draw, and the file carries none rather than a bad one (Irvan, 27 December 2026: a
// first view that opens with a town about to be lost and happiness at 3 is not a peak). The check
// fails if a realm is neither played nor held, so a view cannot vanish quietly, and it fails if a
// held realm is played again while this entry is still here.
const HELD = [];

/** The peak state of one realm, played from its start year in the game's own rules core. */
function peakState(realm, until) {
  const ctx = load(SEED);
  const run = (s) => vm.runInContext(s, ctx);
  if (!startAt(run, realm)) throw new Error("no realm " + realm);
  run("G.sv = SAVE_FORMAT");
  return walk(run, until, realm);
}

/** The file's own text, from the entries the walk produced. */
/** The JSON source (bendang #86): the same entries the script carries, so a tool, a test or another
 * data file can read the first views without running the page. */
function jsonOf(entries) {
  return (
    JSON.stringify(
      {
        // Keyed by realm id, the same shape the script's FIRST_VIEW carries, so a reader of the
        // JSON and a reader of the script see one table.
        realms: Object.fromEntries(
          entries.map((e) => [
            e.id,
            {
              peak: e.year,
              year: e.got.year,
              source: e.source,
              card: e.card,
              state: e.got.state,
            },
          ]),
        ),
      },
      null,
      2,
    ) + "\n"
  );
}

/**
 * Where the JSON goes: beside the page's own file, and nowhere else. BENDANG_BUILD_JSON names
 * another path, which is how a test writes both files into a temporary tree.
 */
function jsonPath(out, env = process.env) {
  if (env.BENDANG_BUILD_JSON) return env.BENDANG_BUILD_JSON;
  return out === OUT ? path.join(ROOT, "site", "data-first-view.json") : null;
}

function render(entries) {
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
  return (
    "// bendang rules core: the peak state each realm's first view replays. Generated by\n" +
    "// tools/build_peak_state.js from normal play, never typed in; the check in\n" +
    "// tools/first_view_check.js replays the same walk and fails when a peak is no longer\n" +
    "// reachable. Do not edit by hand.\n" +
    "const FIRST_VIEW = {\n" +
    body +
    "\n};\n"
  );
}

/**
 * The run: every realm played to its peak and the states written out. The realms to play, the file
 * to write and the walk itself are arguments, so a test can hand in a realm of its own and a walk
 * that answers without playing a game.
 * @param {{peaks?: object[], out?: string, walk?: Function, log?: Function, err?: Function}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    {
      peaks: PEAKS,
      out: OUT,
      env: process.env,
      walk: peakState,
      log: console.log,
      err: console.error,
    },
    o,
  );
  try {
    const entries = opt.peaks.map((p) => ({
      ...p,
      got: opt.walk(p.realm, p.year),
    }));
    // Formatted through prettier here rather than by hand, so the file the generator writes is the
    // file the format check expects: the same arrangement build_walkthrough.js uses.
    const formatted = await prettier.format(render(entries), {
      filepath: opt.out,
    });
    fs.writeFileSync(opt.out, formatted);
    const json = jsonPath(opt.out, opt.env);
    if (json) fs.writeFileSync(json, jsonOf(entries));
    for (const e of entries)
      opt.log(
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
    return 0;
  } catch (e) {
    opt.err("peak state: " + String(e && e.message ? e.message : e));
    return 1;
  }
}

module.exports = {
  peakState,
  walk,
  render,
  jsonOf,
  jsonPath,
  main,
  PEAKS,
  HELD,
  OUT,
};

if (require.main === module)
  main().then((code) => {
    process.exitCode = code;
  });
