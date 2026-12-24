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
 * The game with the bookkeeping taken out. What is left out is only what answering a card always
 * rewrites whatever the answer was: the card being drawn, the record of which row was pressed, the
 * turn counter, the lists of what has been seen, and the stamp of the last event. Everything else
 * counts, so a press that moves support, a budget share, a building, a pressure counter or a
 * diplomatic standing is not mistaken for a press that did nothing.
 */
const VOLATILE = [
  "look",
  "pv",
  "note",
  "turn",
  "lastEv",
  "evSeen",
  "seenCards",
  "dlog",
  "penTotal",
  "picks",
  "followed",
  "pickLabel",
  "pending",
  "deviated",
];
function digest(run) {
  return run(
    "JSON.stringify((() => { const skip = " +
      JSON.stringify(VOLATILE) +
      "; const c = {};" +
      " for (const k of Object.keys(G).sort()) if (skip.indexOf(k) < 0) c[k] = G[k];" +
      " return c; })())",
  );
}

function replay(realm, steps) {
  const { run } = core.runner(7);
  core.startAt(run, realm);
  run("G.sv = SAVE_FORMAT");
  const dead = [];
  let misses = 0;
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
    run("choose(" + i + ")");
    if (digest(run) === before)
      dead.push({ realm, year: +year.toFixed(1), cid, label: flat(label) });
  }
  return { dead, misses };
}

if (require.main === module) {
  const walk = JSON.parse(fs.readFileSync(WALK, "utf8"));
  const only = process.argv[2];
  const realms = [...new Set(walk.runs.map((r) => r.realm))].filter(
    (r) => !only || r === only,
  );
  let total = 0;
  for (const realm of realms) {
    const steps = walk.runs.find((r) => r.realm === realm).steps;
    const { dead, misses } = replay(realm, steps);
    total += dead.length;
    console.log(
      realm +
        ": " +
        steps.length +
        " recorded presses, " +
        misses +
        " the replay could not line up, " +
        dead.length +
        " that change nothing",
    );
    for (const d of dead)
      console.log("  " + d.year + " " + d.cid + " | " + d.label);
  }
  console.log(total + " press(es) that change nothing");
  process.exit(total ? 1 : 0);
}

module.exports = { replay, flat };
