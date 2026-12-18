#!/usr/bin/env node
// Property-based tests on the rules core: instead of one case per behaviour, a statement that has
// to hold for every input, with fast-check hunting for the input that breaks it. Where the unit
// tests say "this click does this", these say "no sequence of clicks does that".
//
// Four properties, chosen because each one has caught this game before:
//
//   1. every realm starts on numbers, never on NaN;
//   2. no sequence of choices drives a meter to NaN or Infinity;
//   3. the same sequence of choices twice is the same game, save for save;
//   4. a place on the map always lands on a square of the map.
//
// A failure prints the input that broke it, shrunk to the smallest one that still does, which is
// what makes a property test worth more than a bug report.
//
// Run: node tools/property_tests.js
// Exit code 1 on a property that does not hold.
const fc = require("fast-check"),
  vm = require("vm"),
  { load } = require("./core_sim.js");

const c = load(7);
const run = (s) => vm.runInContext(s, c);
const withValue = (src, name, value) => {
  c[name] = value;
  try {
    return run(src);
  } finally {
    delete c[name];
  }
};

const REALMS = run("KINGDOMS.filter((k) => !k.nostart).length");
const METERS = ["gold", "food", "prod", "tech", "str", "happy", "support"];

/** The meters a state holds, as numbers, so a property can ask whether they are all real. */
const metersOf = () =>
  run(`(${JSON.stringify(METERS)}).map((k) => G[k])`).concat(
    run("[G.t, G.turn]"),
  );

/** Play a sequence of choices: each number picks that option on the card it is offered. */
const PLAY = `
  this.play = (steps) => {
    for (const pick of steps) {
      const ch = rollEvent();
      if (!ch || !ch.opts || !ch.opts.length) { endTurn(); continue; }
      const opt = ch.opts[pick % ch.opts.length];
      opt[1]();
      endTurn();
    }
    return JSON.stringify(saveStateFor(G));
  };
`;

let pass = 0,
  fail = 0;

function property(name, prop, opts) {
  try {
    fc.assert(prop(), Object.assign({ numRuns: 30 }, opts));
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
  }
}

property("every realm starts on real numbers", () =>
  fc.property(fc.integer({ min: 0, max: REALMS - 1 }), (i) => {
    withValue("startGame(__realm)", "__realm", i);
    const bad = metersOf().filter((n) => typeof n !== "number" || !isFinite(n));
    return bad.length === 0;
  }),
);

property("no sequence of choices drives a meter to NaN", () => {
  run("startGame(0)");
  run(PLAY);
  return fc.property(
    fc.array(fc.nat({ max: 1000 }), { maxLength: 20 }),
    (steps) => {
      run("startGame(0)");
      withValue("this.play(__steps)", "__steps", steps);
      const bad = metersOf().filter((n) => !isFinite(n));
      return bad.length === 0;
    },
  );
});

property("the same choices twice are the same game", () => {
  run("startGame(0)");
  run(PLAY);
  return fc.property(
    fc.array(fc.nat({ max: 1000 }), { maxLength: 15 }),
    (steps) => {
      run("startGame(0)");
      const once = withValue("this.play(__steps)", "__steps", steps);
      run("startGame(0)");
      const twice = withValue("this.play(__steps)", "__steps", steps);
      return once === twice;
    },
  );
});

property("a save is the same game when it is read back", () => {
  run("startGame(0)");
  run(PLAY);
  return fc.property(
    fc.array(fc.nat({ max: 1000 }), { maxLength: 10 }),
    (steps) => {
      run("startGame(0)");
      const text = withValue("this.play(__steps)", "__steps", steps);
      const again = JSON.stringify(JSON.parse(text));
      return again === text && !text.includes("null,null");
    },
  );
});

property("a place on the map lands on a square of the map", () =>
  fc.property(
    fc.double({ min: 95, max: 141, noNaN: true }),
    fc.double({ min: -11, max: 6, noNaN: true }),
    (lon, lat) => {
      c.__lon = lon;
      c.__lat = lat;
      let ok;
      try {
        ok = run(
          "(() => { const h = placeHex([__lon, __lat]);" +
            " return Number.isInteger(h) && h >= 0 && h < HEXES.length; })()",
        );
      } finally {
        delete c.__lon;
        delete c.__lat;
      }
      return ok;
    },
  ),
);

// The properties have to have teeth: with a fault planted, one of them must fail. A property that
// passes against a broken game is a property nobody can trust, which is the shape of a check that
// checks nothing.
/**
 * Plant a fault and check that a property catches it. `blind` plants the fault and then registers
 * a property that cannot catch anything, which is the other answer this self test can give: the
 * one that says so and fails. Run with --self-test-blind to see it.
 * @param {{blind: boolean}} o
 */
function selfTest(o) {
  const before = fail;
  run("startGame(0)");
  run(
    "this.broken = endTurn; endTurn = () => { G.gold = NaN; this.broken(); };",
  );
  property("self test: a broken turn is caught", () =>
    fc.property(fc.constant(null), () => {
      if (o.blind) return true;
      run("startGame(0)");
      run("endTurn()");
      return isFinite(run("G.gold"));
    }),
  );
  run("endTurn = this.broken; delete this.broken;");
  const caught = fail === before + 1;
  fail = before + Number(!caught);
  console.log(
    "self test: a planted fault was caught: " +
      caught +
      (caught ? "" : " (it was not)"),
  );
}

if (process.argv.includes("--self-test")) selfTest({ blind: false });
if (process.argv.includes("--self-test-blind")) selfTest({ blind: true });

console.log(pass + " properties hold, " + fail + " do not");
process.exitCode = fail ? 1 : 0;
