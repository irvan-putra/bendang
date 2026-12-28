#!/usr/bin/env node
// Presses in a recorded walk that change nothing (bendang #5).
//
// A recorded press that leaves the game exactly as it found it is a click a player spends and
// learns nothing from. Gowa's were replayed and had none; Raja Ampat's three were the last ones
// known, and nobody could name them without replaying the walk card by card, which is what this
// does.
//
// It replays a realm's recorded walkthrough against the rules core, matching each recorded card
// to the card the game serves and each recorded pick to the option it was, then compares a digest
// of the game state before and after the press. A press whose digest is unchanged is reported with
// the card, the year and the label it pressed.
//
// Run: node tools/dead_press_check.js                 every realm the walkthrough records
//      node tools/dead_press_check.js "Raja Ampat"    one realm
const fs = require("fs");
const path = require("path");
const core = require("./core_sim.js");

const WALK = path.join(__dirname, "walkthrough.json");

/** Text with markup and spacing flattened, so a card read off the page and a card in the core
 *  compare on what they say rather than on how they are drawn. */
function flat(text) {
  return String(text)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&amp;|&#39;|&quot;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * What a press is for, as an explicit list, and the whole of what this tool compares.
 *
 * A press is not dead because a hidden counter stayed put; it is dead when none of these moved:
 * the clock, the four stocks, tech, strength, happiness and support, the towns and their people,
 * the budget split, what has been built, the court's own numbers (money, fear, greed, its hidden
 * grievance and attention), the pressure counter a card reads to decide what comes next, and the
 * flags that say the realm's story moved (the alternate line, the fictional era, the realm's end,
 * the successor it hands over to, the record rows it has served, and the family-planning switch
 * that changes how the towns grow), and the counters a chapter keeps for itself.
 *
 * The chapter counters are here for the same reason the pressure counter is: the waiting-years,
 * capital, federal, transfer and split-court cards read their own numbers (voice, trust, terms,
 * the struggle's step and score) to decide what the chapter serves next, so a press that moves one
 * has moved the game even when no stock did. Without them a whole class of real presses reads as
 * dead: Medang's "Carry the city", the war's "Back a decisive campaign", the split court's "Answer
 * with one voice".
 *
 * Everything else in G is bookkeeping that answering a card always rewrites: the card being
 * drawn, the record of which row was pressed, the turn counter, the lists of what has been seen
 * and the stamp of the last event. Comparing those is what made an earlier version of this tool
 * report zero every time.
 */
const COMPARED = [
  "the clock: t",
  "the stocks: gold, food, prod",
  "the growth numbers: tech, str, happy, support",
  "the towns: name and pop",
  "the budget split",
  "what has been built",
  "the court: mon, fear, greed, hid",
  "the pressure counter",
  "the budget panel being open: bOpen",
  "the story flags: alt, fic, realmEnded, ended, succN, statusDone, famPlan",
  "the chapter counters: trans, fed, cap, split, vassal, and the struggle's war record",
  // A treaty signed is a change of state even when the money and the pressure it costs both clamp
  // at their ceilings (bendang #5: Ternate & Tidore at 1842.5, where a press moved nothing).
  "the treaties signed: signed",
  // The opening arc's own step. Its ten cards are the first ten turns of a realm and most of them
  // move nothing in the list above - they are the opening's own business, and what they change is
  // how far along the arc is. Without this, every one of them reads as a dead press the moment the
  // arc plays at all (28 December 2026, the arc's first day: 72 presses, eight per realm).
  "the opening arc's step: arc",
];
function digest(run) {
  return run(
    "JSON.stringify([" +
      " Math.round(G.t * 1000), G.gold, G.food, G.prod, G.tech, G.str, G.happy, G.support," +
      " JSON.stringify((G.cities || []).map((c) => [c.name, c.pop]))," +
      " JSON.stringify(G.budget || null), JSON.stringify(G.builds || null)," +
      " G.mon, G.fear, G.greed, JSON.stringify(G.hid || null), G.pressure," +
      " !!G.bOpen," +
      " !!G.alt, !!G.fic, !!G.realmEnded, G.ended || '', G.succN," +
      " JSON.stringify(G.statusDone || []), !!G.famPlan," +
      " JSON.stringify([G.trans || null, G.fed || null, G.cap || null, G.split || null," +
      "  G.vassal || null, G.war || null])," +
      " JSON.stringify(G.signed || [])," +
      " JSON.stringify(G.arc || null)" +
      "])",
  );
}

/**
 * The replay of one realm's walk. The rules core is a parameter, so a test can hand in a core whose
 * runner answers from a script instead of playing the game.
 * @param {string} realm
 * @param {object[]} steps
 * @param {object} [sim]
 */
function replay(realm, steps, sim) {
  const game = sim;
  const { run } = game.runner(7);
  game.startAt(run, realm);
  run("G.sv = SAVE_FORMAT");
  const dead = [];
  let misses = 0;
  const blocked = [];
  for (const step of steps) {
    // The walk's first step is the realm link itself, recorded with no card and the realm's own
    // name as its pick: the replay has already started the realm by then.
    if (!step.card && step.pick === realm) continue;
    let guard = 0;
    while (!run("G.pending") && guard++ < 80) run("skipAhead()");
    if (!run("G.pending")) break;
    const served = flat(run("G.pending.text"));
    const wanted = flat(step.card);
    // The walk's first step is recorded with no card text (the harness reads it as the realm is
    // entered), so an empty record matches whatever is served: the pick is what identifies it.
    if (wanted && served.slice(0, 70) !== wanted.slice(0, 70)) {
      misses++;
      // Step past a card the record does not name, the way a player would: answer it as drawn.
      run(
        "(() => { const p = G.pending; for (let j = 0; j < p.opts.length; j++)" +
          " if (!gateReason(p.opts[j])) return choose(j); return null; })()",
      );
      continue;
    }
    const head = (t) => flat(t).split(" (")[0];
    const pick = head(step.pick);
    const i = run(
      "(() => { const p = G.pending; const want = " +
        JSON.stringify(pick) +
        ";" +
        " for (let j = 0; j < p.opts.length; j++) {" +
        "  const label = String(p.opts[j][0]).split(' (')[0].replace(/\\s+/g, ' ').trim();" +
        "  if (label === want) return j; }" +
        " return -1; })()",
    );
    if (i < 0) {
      misses++;
      run(
        "(() => { const p = G.pending; for (let j = 0; j < p.opts.length; j++)" +
          " if (!gateReason(p.opts[j])) return choose(j); return null; })()",
      );
      continue;
    }
    const before = digest(run);
    const label = run("String(G.pending.opts[" + i + "][0])");
    const cid = run("G.pending.cid || ''");
    const year = run("G.t");
    // A row the game will not let a player press is not a press that changes nothing: it cannot
    // be pressed at all. The recorded walk still pressed it, because the record was taken before
    // the row was gated, so the replay presses it to stay aligned and reports it as blocked.
    const why = run("gateReason(G.pending.opts[" + i + "])");
    // No option is carried past its gate (Irvan, 24 December 2026), so there is no press the
    // button announces as a wait: a row it cannot take is greyed and lands in `blocked`.
    run("choose(" + i + ")");
    if (why)
      blocked.push({
        realm,
        year: +year.toFixed(1),
        cid,
        label: flat(label),
        why,
      });
    else if (digest(run) === before)
      dead.push({
        realm,
        year: +year.toFixed(1),
        cid,
        label: flat(label),
        why: "",
      });
  }
  return { dead, misses, blocked };
}

/**
 * The command line entry: every realm the walkthrough records, or the one named, and the exit code.
 * @param {{walk?: object, only?: string, sim?: object, log?: Function}} [o]
 */
function main(o) {
  const opt = o || {};
  const walk = opt.walk || JSON.parse(fs.readFileSync(WALK, "utf8"));
  const sim = opt.sim || core;
  const log = opt.log || console.log;
  const only = opt.only;
  const realms = [...new Set(walk.runs.map((r) => r.realm))].filter(
    (r) => !only || r === only,
  );
  log("comparing " + COMPARED.length + " things, and nothing else:");
  for (const c of COMPARED) log("  - " + c);
  let total = 0;
  for (const realm of realms) {
    const steps = walk.runs.find((r) => r.realm === realm).steps;
    const { dead, misses, blocked } = replay(realm, steps, sim);
    total += dead.length;
    log(
      realm +
        ": " +
        steps.length +
        " recorded presses, " +
        misses +
        " the replay could not line up, " +
        dead.length +
        " that change nothing",
    );
    for (const d of dead) log("  " + d.year + " " + d.cid + " | " + d.label);
    for (const b of blocked)
      log(
        "  blocked, not dead: " +
          b.year +
          " " +
          b.cid +
          " | " +
          b.label +
          " | " +
          b.why,
      );
  }
  log(total + " press(es) that change nothing");
  return total ? 1 : 0;
}

module.exports = { replay, flat, digest, main, COMPARED };
if (require.main === module) process.exit(main({ only: process.argv[2] }));
