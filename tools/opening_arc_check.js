#!/usr/bin/env node
// The opening arc's guard (bendang #54). The design note asks the first ten turns to teach the
// loop by themselves ("Teach by the first ten turns, not by text"), and #54 fixes what those ten
// turns say. This walks a fresh Srivijaya twice and holds both walks to the arc:
//
//   1. ten cards, one a turn, on turns 2 to 11, in the order the issue records;
//   2. every card offers its documented option, and taking it moves the arc on;
//   3. the first build is taken by the opening itself: the granary counter is up by the time the
//      arc ends;
//   4. a run that skips the opening reaches the same turn count and the same first build as one
//      that answers every card. If those two paths diverge the check fails rather than accepting
//      both: a skip that plays a different game is the bug, not a second allowed path.
//
// Run: node tools/opening_arc_check.js
const vm = require("vm");
const { load, startAt } = require("./core_sim.js");

const REALM = "Srivijaya";
const FIRST_STEP_TURN = 2; // the founding turn is turn 1 and serves no card
const STEPS = 10;
const fail = [];

/**
 * The fault a self-test run plants, or the walk untouched.
 *
 * Every rule below prints a message when it fails, and a check that has never printed one is a
 * check nobody has seen work. OPENING_ARC_BREAK names exactly one thing to break, and
 * tools/opening_arc_check_tests.js runs the check once per word and holds it to the sentence it
 * should say. Nothing here can fire in a normal run: the variable is unset there.
 */
function broken(r, skipAt) {
  const first = (patch) => {
    r.seen[0] = Object.assign({}, r.seen[0], patch);
    return r;
  };
  switch (process.env.OPENING_ARC_BREAK) {
    case "few-cards":
      r.seen = r.seen.slice(0, STEPS - 1);
      return r;
    case "wrong-cid":
      return first({ cid: "opening:99" });
    case "wrong-turn":
      return first({ turn: FIRST_STEP_TURN + 3 });
    case "no-text":
      return first({ text: "   " });
    case "one-option":
      return first({ opts: 1 });
    case "no-label":
      return first({ labels: [] });
    case "no-granary":
      r.granary = 0;
      return r;
    case "no-build":
      r.firstBuildTurn = null;
      return r;
    case "arc-short":
      r.arcStep = STEPS - 1;
      return r;
    case "skip-served":
      if (skipAt !== null) r.seen = r.seen.concat(r.seen[0]);
      return r;
    case "skip-step":
      if (skipAt !== null) r.arcStep += 1;
      return r;
    case "skip-done":
      if (skipAt !== null) r.arcDoneTurn = Number(r.arcDoneTurn) + 1;
      return r;
    case "skip-build":
      if (skipAt !== null) r.firstBuildTurn = Number(r.firstBuildTurn) + 1;
      return r;
    case "skip-granary":
      if (skipAt !== null) r.granary += 1;
      return r;
    case "skip-clock":
      if (skipAt !== null) r.turn += 1;
      return r;
    default:
      return r;
  }
}

/** Play REALM for `calls` advances, answering the arc with the documented option unless
 *  `skipAt` names the step where the player takes the skip instead. Records what the arc did. */
function play(skipAt) {
  const ctx = load(7);
  const run = (s) => vm.runInContext(s, ctx);
  startAt(run, REALM);
  const seen = [];
  let arcDoneTurn = null;
  let firstBuildTurn = null;
  const mark = () => {
    if (run("G.arc ? G.arc.step : 0") >= STEPS && arcDoneTurn === null)
      arcDoneTurn = run("G.turn");
    if (run("G.builds.granary") > 0 && firstBuildTurn === null)
      firstBuildTurn = run("G.turn");
  };
  for (let i = 0; i < 20; i++) {
    run("skipAhead()");
    mark();
    if (run("G.pending")) {
      const cid = run('G.pending.cid || ""');
      const opts = run("G.pending.opts ? G.pending.opts.length : 0");
      const labels = run(
        "G.pending.opts ? G.pending.opts.map((o) => o[0]) : []",
      );
      if (cid.indexOf("opening:") === 0) {
        seen.push({
          turn: run("G.turn"),
          cid,
          opts,
          labels,
          text: run("G.pending.text"),
        });
      }
      const take = skipAt !== null && cid === "opening:" + skipAt ? 1 : 0;
      run("G.pending.opts[" + take + "][1]()");
      run("G.pending = null");
      mark();
    }
  }
  return broken(
    {
      seen,
      arcDoneTurn,
      firstBuildTurn,
      granary: run("G.builds.granary"),
      turn: run("G.turn"),
      cities: run("G.cities.length"),
      arcStep: run("G.arc ? G.arc.step : 0"),
    },
    skipAt,
  );
}

const answered = play(null);

// 1. Ten cards, one a turn, in order, on the turns the issue records.
if (answered.seen.length !== STEPS)
  fail.push(
    "answered run served " +
      answered.seen.length +
      " opening cards, expected " +
      STEPS,
  );
answered.seen.forEach((c, i) => {
  const wantTurn = FIRST_STEP_TURN + i;
  if (c.cid !== "opening:" + i)
    fail.push(
      "card " + (i + 1) + " has cid " + c.cid + ", expected opening:" + i,
    );
  if (c.turn !== wantTurn)
    fail.push(
      "card " +
        (i + 1) +
        " was served on turn " +
        c.turn +
        ", expected turn " +
        wantTurn,
    );
  if (!c.text || !String(c.text).trim())
    fail.push("card " + (i + 1) + " has no text");
  // 2. The documented option is there and is the first one; the skip is offered beside it.
  if (c.opts < 2)
    fail.push(
      "card " +
        (i + 1) +
        " offers " +
        c.opts +
        " options, expected the documented and skip",
    );
  if (!c.labels || !c.labels[0])
    fail.push("card " + (i + 1) + " has no documented option label");
});

// 3. The arc itself takes the first build.
if (!(answered.granary > 0))
  fail.push(
    "the opening never raised the granary: builds.granary is " +
      answered.granary,
  );
if (answered.firstBuildTurn === null)
  fail.push("the opening never built anything: no first build turn recorded");
if (answered.arcStep < STEPS)
  fail.push("the arc stopped at step " + answered.arcStep + " of " + STEPS);

// 4. Skipping the opening is the same game: same turn count, same first build.
const skipped = play(0);
if (skipped.seen.length !== 1)
  fail.push(
    "the skipping run should serve the card it skips and no more, it served " +
      skipped.seen.length,
  );
if (skipped.arcStep !== answered.arcStep)
  fail.push(
    "the skipping run reached step " +
      skipped.arcStep +
      " of the arc, the answering run " +
      answered.arcStep,
  );
if (skipped.arcDoneTurn !== answered.arcDoneTurn)
  fail.push(
    "the arc ends on turn " +
      answered.arcDoneTurn +
      " when answered and turn " +
      skipped.arcDoneTurn +
      " when skipped",
  );
if (skipped.firstBuildTurn !== answered.firstBuildTurn)
  fail.push(
    "the first build lands on turn " +
      answered.firstBuildTurn +
      " when answered and turn " +
      skipped.firstBuildTurn +
      " when skipped",
  );
if (skipped.granary !== answered.granary)
  fail.push(
    "granaries: " +
      answered.granary +
      " when answered, " +
      skipped.granary +
      " when skipped",
  );
if (skipped.turn !== answered.turn)
  fail.push(
    "after the same play the clock reads turn " +
      answered.turn +
      " when answered and turn " +
      skipped.turn +
      " when skipped",
  );

if (fail.length) {
  for (const f of fail) console.error("opening arc: " + f);
  process.exit(1);
}
console.log(
  "opening arc: " +
    STEPS +
    " cards on turns " +
    FIRST_STEP_TURN +
    " to " +
    (FIRST_STEP_TURN + STEPS - 1) +
    ", first build on turn " +
    answered.firstBuildTurn +
    ", arc done on turn " +
    answered.arcDoneTurn +
    ", skip path identical",
);
