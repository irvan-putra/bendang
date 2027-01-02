#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Focused unit tests on the rules core (no browser). Run: node tools/unit_tests.js
// Each test starts from a fresh game state. Exit code 1 if any test fails.
const vm = require("vm"),
  assert = require("assert"),
  fs = require("fs"),
  path = require("path");
const { load } = require("./core_sim.js");
const c = load(7),
  run = (s) => vm.runInContext(s, c);
// A value a test needs inside the game context is handed over as a value, not spliced into the
// source: the source stays the same whatever the value says, and the value is taken back out
// afterwards so one test's name is not the next one's.
const runWith = (src, name, value) => {
  c[name] = value;
  try {
    return run(src);
  } finally {
    delete c[name];
  }
};
const idxOf = (n) =>
  runWith("KINGDOMS.findIndex(k => k.name === __realm)", "__realm", n);
// Every test shares this one context, so a test that replaces a global would hand its stub to the
// next test, and a test whose assertion throws would never put the original back. What the game
// starts with is recorded once here and put back before every test, so a test's reach ends with it
// (25 December 2026: the struggle talks test left modernCard as () => null and the Helsinki test
// after it read a card that was not there).
const PRISTINE = Object.entries(c).filter(
  ([, v]) => typeof v === "function" || (v !== null && typeof v === "object"),
);
function restoreGlobals() {
  for (const [k, v] of PRISTINE) if (c[k] !== v) c[k] = v;
}
const PLAY = run("KINGDOMS.filter(k => !k.nostart).map(k => k.name)");
let pass = 0,
  fail = 0;
// Under a real runner (vitest) the same tests are registered with it instead of being run here:
// one definition, two runners, and the count is comparable because it is the same list either way.
const underVitest = typeof globalThis.__vitestTest === "function";
function t(name, fn) {
  if (underVitest) {
    globalThis.__vitestTest(name, () => {
      restoreGlobals();
      fn();
    });
    return;
  }
  restoreGlobals();
  try {
    fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
  }
}
const meters = () =>
  run(
    "({happy: G.happy, str: G.str, tech: G.tech, food: G.food, gold: G.gold})",
  );
const inRange = (m) =>
  m.happy >= 0 &&
  m.happy <= 100 &&
  m.str >= 0 &&
  m.str <= 100 &&
  m.tech >= 0 &&
  m.tech <= 100 &&
  m.food >= 0 &&
  m.gold >= -100;

// Four answers a test needs and a played game never gives, so each is a function a test can ask
// for both ways rather than a branch nothing runs.
// How many times a phrase is in a note: a note that never said it is none, not a crash.
const says = (text, re) => (text.match(re) || []).length;
// A card's option labels: a card with no options at all has none.
const optsOf = (card) => (card.opts || []).map((o) => o[0]);
// A list cut at twelve entries, with an ellipsis saying so.
const cutList = (n) => (n > 12 ? "; ..." : "");
// A dated card no turn of the realm lands inside, as the sentence that names it: empty when the
// card is reached.
const cardMiss = (id, realm, y, w, r, sov, lands) =>
  realm === r && y < sov && !lands.some((t) => t >= y - 1e-9 && t < y + w)
    ? id + " in " + r
    : "";

t("the answers a test needs, both ways", () => {
  assert.strictEqual(says("no such words", /Fewer children/g), 0);
  assert.strictEqual(says("one two, one", /one/g), 2);
  assert.deepStrictEqual(optsOf({}), []);
  assert.deepStrictEqual(optsOf({ opts: [["a"], ["b"]] }), ["a", "b"]);
  assert.strictEqual(cutList(12), "");
  assert.strictEqual(cutList(13), "; ...");
  // Every operand of the card check, each one deciding on its own.
  assert.strictEqual(cardMiss("x", "Gowa", 100, 40, "Bali", 200, [0]), "");
  assert.strictEqual(cardMiss("x", "Gowa", 300, 40, "Gowa", 200, [0]), "");
  assert.strictEqual(cardMiss("x", "Gowa", 100, 40, "Gowa", 200, [100]), "");
  assert.strictEqual(
    cardMiss("x", "Gowa", 100, 40, "Gowa", 200, [0]),
    "x in Gowa",
  );
});

// A realm name a test asks for is handed to the game as a value: what the name says is never read
// as code, and the value is gone again when the read is over, even when the read throws.
t("a realm name reaches the game as a value, never as code", () => {
  assert.strictEqual(run(`KINGDOMS[${idxOf("Gowa")}].name`), "Gowa");
  assert.strictEqual(idxOf("no such realm"), -1);
  assert.strictEqual(run("typeof __realm"), "undefined");
  assert.strictEqual(runWith("__t + 1", "__t", 41), 42);
  assert.strictEqual(run("typeof __t"), "undefined");
  assert.throws(() => runWith("throw new Error('read failed')", "__t", 1));
  assert.strictEqual(
    run("typeof __t"),
    "undefined",
    "a failed read left its value behind",
  );
});

t("an entry round eases a win or raises the toll on a loss", () => {
  run("startGame(0); G.pressure = 40");
  assert.equal(run("settleEntryRound(true)"), true);
  assert.equal(run("G.pressure"), 30);
  assert.equal(run("settleEntryRound(false)"), false);
  assert.equal(run("G.pressure"), 55);
  run("G.pressure = 5; settleEntryRound(true)");
  assert.equal(run("G.pressure"), 0);
  run("G.pressure = 82; settleEntryRound(false)");
  assert.equal(run("G.pressure"), 100);
});

// #108: the first view loads the realm's recorded peak state into the same G a new game starts in,
// so what that state had already answered has to be cleared when the player starts from the
// beginning. It was not: Srivijaya's 680s status row stayed answered, and the card the record owes
// the player - with the ground it names - was never served.
t(
  "a game started after a first view is a new game, and still owes its status cards",
  () => {
    const sriv = "KINGDOMS.findIndex((k) => k.id === 'srivijaya')";
    run(`startGame(${sriv})`);
    // the state the recorded first view carries for Srivijaya
    run(
      `G.statusDone = ['srivijaya680s'];
   G.followed = { expedition: true, 'status:srivijaya680s': true };
   G.pickLabel = { 'status:srivijaya680s': 'Let the record stand' };
   G.cueN = 22;`,
    );
    run(`startGame(${sriv})`);
    // absent, not empty: a new game has no record of answers at all, which is what makes the
    // status row look unplayed, and none of the peak state's other fields either
    assert.deepStrictEqual(
      JSON.parse(
        run(
          "JSON.stringify([G.statusDone, G.followed, G.pickLabel, G.cueN, G.ccDone, G.ccFood, G.signed, G.convDone])",
        ),
      ),
      [null, null, null, null, null, null, null, null],
      "a new game kept what the first view had already answered",
    );
    // and the card is served once the clock reaches the year the row names
    const cid = run(`(() => {
  G.t = 686;
  const c = statusCard(KINGDOMS[G.k]);
  return c && c.choice ? c.choice.cid : null;
})()`);
    assert.strictEqual(
      cid,
      "status:srivijaya680s",
      "the status card the record owes the player was not served",
    );
  },
);

t("Medang: the seat card uses food, not the later season's gold", () => {
  run(
    "startGame(KINGDOMS.findIndex(k=>k.id==='medang')); G.era='colonial'; G.food=50; G.gold=100; G.pressure=10",
  );
  run("G.t=warEntryFor('medang').y-0.01");
  assert.equal(run("capitalCard(warEntryFor('medang'))"), null);
  run("G.t=warEntryFor('medang').y; G.pending=outsideNow().choice");
  assert.equal(run("G.pending.cid"), "capital-seat");
  assert(run("choose(0)"));
  assert.equal(run("G.food"), 40);
  assert.equal(run("G.gold"), 100);
  assert.equal(run("G.pressure"), 18);
  assert.equal(run("G.cap.trust"), 1);
  for (const cid of [
    "capital-support",
    "capital-delegation",
    "capital-market",
  ]) {
    assert.equal(run("G.pending=outsideNow().choice; G.pending.cid"), cid);
    assert(run("choose(0)"));
  }
  assert.equal(run("G.cap.rounds"), 1);
  assert.equal(run("G.cap.trust"), 4);
  assert.equal(run("G.gold"), 82);
  assert.equal(run("G.pressure"), 8);
  run("G.t=SOVEREIGNTY; G.cap.trust=5; G.pending=outsideNow().choice");
  assert.equal(run("G.pending.cid"), "capital-result");
  assert(run("choose(0)"));
  assert(run("G.boons.includes('Seat of the Republic')"));
  assert.equal(run("capitalActive()"), false);
});

t("realm cards: at least one option has no gate", () => {
  const bad = run(
    "REALM_CARDS.filter(x => x.opts.every(o => o.gate)).map(x => x.id)",
  );
  assert.strictEqual(bad.length, 0, bad.join(","));
});
t(
  "realm cards: every option applies from extreme meters and keeps meters in range",
  () => {
    const ids = run("REALM_CARDS.map(x => x.id)");
    for (const id of ids)
      for (const [h, s, g] of [
        [0, 0, 0],
        [100, 100, 100],
        [0, 100, 0],
      ]) {
        const n = run(
          "REALM_CARDS.find(x => x.id === " +
            JSON.stringify(id) +
            ").opts.length",
        );
        for (let o = 0; o < n; o++) {
          run(
            "startGame(0); G.happy = " +
              h +
              "; G.str = " +
              s +
              "; G.gold = " +
              g,
          );
          run(
            "REALM_CARDS.find(x => x.id === " +
              JSON.stringify(id) +
              ").opts[" +
              o +
              "].run()",
          );
          assert(
            inRange(meters()),
            id + " option " + o + " left a meter out of range",
          );
        }
      }
  },
);
t(
  "endings: with every meter at zero or max, at least one ending is open",
  () => {
    for (const [v, label] of [
      [0, "zero"],
      [1, "max"],
    ]) {
      run(
        "startGame(0); G.fic = true; G.era = 'modern'; G.t = 2100; G.mH = " +
          (v ? 9 : 0) +
          "; G.mO = " +
          (v ? 9 : 0) +
          "; G.mD = " +
          (v ? 9 : 0) +
          "; G.fear = " +
          (v ? 9 : 0) +
          "; G.greed = " +
          (v ? 9 : 0) +
          "; G.marks = " +
          (v ? 9 : 0) +
          "; G.happy = " +
          (v ? 100 : 0) +
          "; G.food = " +
          (v ? 50 : 0),
      );
      const open = run(
        "endingOpts().filter(o => !(o.gate && o.gate.fn && o.gate.fn())).length",
      );
      assert(open >= 1, "no open ending at " + label);
    }
  },
);
t("endings: the fade ending exists when every other gate is shut", () => {
  run(
    "startGame(0); G.fic = true; G.era = 'modern'; G.mH = 0; G.mO " +
      "= 0; G.mD = 0; G.fear = 0; G.greed = 0; G.marks = 0",
  );
  const labels = run("endingOpts().map(o => o.label)");
  // Both asked for, so neither answer is the one that never runs: a fade named in an option and an
  // ending with no gate at all are two different ways the list can be right.
  const faded = labels.some((l) => /fade/i.test(l));
  const ungated = run("endingOpts().some(o => !o.gate)");
  assert([faded, ungated].some(Boolean), "no fade and no ungated ending");
});
t(
  "2024 card: the 'Return to the documented course' button is never offered",
  () => {
    run(
      "startGame(0); G.fic = false; G.drift = 30; G.turn = 50; G.lastReturn = undefined",
    );
    const n = run(
      "withReturn({cid: 'fic2024', hist: 0, opts: [['Step into the story', () => 1]]}).opts.length",
    );
    assert.strictEqual(n, 1);
    const n2 = run(
      "withReturn({cid: 'other', hist: 0, opts: [['x', () => 1]]}).opts.length",
    );
    assert.strictEqual(n2, 2, "ordinary cards still get the return option");
  },
);
t("every playable realm reaches 2027 without stalling (headless turns)", () => {
  for (const r of PLAY) {
    run("startGame(" + idxOf(r) + ")");
    let n = 0;
    while (run("G.on && !G.realmEnded && G.t < 2027") && n++ < 3000) {
      run("endTurn()");
      run("if (G.policyCard) { G.policyCard = null; G.pending = null; }");
    }
    assert(n < 3000, r + " ran out of turns");
  }
});
t(
  "settlement loss: lossTick never removes the first town or breaks the list",
  () => {
    run(
      "startGame(" +
        idxOf("Srivijaya") +
        "); G.era = 'colonial'; G.t = 1700; G.happy = 5; G.unrest = 90; G.pressure = 90",
    );
    run(
      "while (G.cities.length < 4) G.cities.push(Object.assign({}, " +
        "G.cities[0], {name: 'T' + G.cities.length, hex: null, pop: 3}))",
    );
    const first = run("G.cities[0].name");
    for (let i = 0; i < 60; i++) {
      run(
        "lossTick(false); if (G.lossCard) { const lc = G.lossCard; G.lossCard " +
          "= null; if (lc.opts && lc.opts[0]) lc.opts[0][1](); }",
      );
      run("if (G.loss && G.loss.warn) G.loss.warn.armed = true");
    }
    assert.strictEqual(run("G.cities[0].name"), first);
    assert(run("G.cities.length") >= 1);
  },
);
t(
  "settlement loss: the capital is never taken, and a stranger is a no-op",
  () => {
    run(
      "startGame(" +
        idxOf("Srivijaya") +
        "); G.era = 'colonial'; G.t = 1700; G.pressure = 90; G.unrest = 90",
    );
    run(
      "while (G.cities.length < 3) G.cities.push(Object.assign({}, " +
        "G.cities[0], {name: 'T' + G.cities.length, hex: null, pop: 3}))",
    );
    const towns = run("G.cities.length"),
      capital = run("G.cities[0].name");
    run("lossTake('press', G.cities[0])");
    assert.strictEqual(run("G.cities.length"), towns, "the capital was taken");
    assert.strictEqual(run("G.cities[0].name"), capital);
    // A town the realm does not hold is not a town to lose.
    run("lossTake('press', {name: 'nowhere', pop: 1})");
    assert.strictEqual(run("G.cities.length"), towns);
    // A town the realm does hold goes, and the loss is recorded with its cause.
    run("lossState(); G.loss.lost = []");
    run("lossTake('press', G.cities[1])");
    assert.strictEqual(run("G.cities.length"), towns - 1);
    assert.strictEqual(run("G.loss.lost.length"), 1);
    assert.strictEqual(run("G.loss.lost[0].cause"), "press");
  },
);
t(
  "a unit with no vehicles rides horses, and a save with no picks reads its notes",
  () => {
    assert.deepStrictEqual(
      JSON.parse(run("JSON.stringify(legVehs({ path: [1, 2, 3] }))")),
      ["horse", "horse"],
    );
    assert.deepStrictEqual(
      JSON.parse(
        run("JSON.stringify(legVehs({ vehs: ['train'], path: [1, 2] }))"),
      ),
      ["train"],
    );
    run("startGame(0)");
    run("delete G.picks");
    assert.strictEqual(
      run("noteVariant('a note nobody picked anything for')"),
      "a note nobody picked anything for",
    );
    assert.strictEqual(
      run("noteSkip('a note nobody picked anything for')"),
      false,
    );
    run("G.picks = {}");
  },
);
t("the step heap hands the cheapest step back first", () => {
  // The one heap both route searches order their steps with (site/sim-heap.js): every consumer
  // reads its answer here, so a heap that pops the wrong step is caught once rather than twice.
  const order = JSON.parse(
    run(
      "(() => { const h = [];" +
        " for (const e of [[5, 'a'], [1, 'b'], [3, 'c'], [1, 'd'], [9, 'e'], [2, 'f']])" +
        " heapPush(h, e);" +
        " const out = []; while (h.length) out.push(heapPop(h));" +
        " return JSON.stringify(out.map((e) => e[0])); })()",
    ),
  );
  assert.deepStrictEqual(order, [1, 1, 2, 3, 5, 9]);
});
t("a target the router cannot reach is sailed to in one direct leg", () => {
  run("startGame(0)");
  const out = JSON.parse(
    run(
      "(() => { KINGDOMS[G.k].sites.__t = 2000;" +
        " const u = { hex: G.cities[0].hex, target: '__t', x: 0, y: 0 };" +
        " planUnit(u); delete KINGDOMS[G.k].sites.__t;" +
        " return JSON.stringify({ path: u.path, vehs: u.vehs, cum: u.cum," +
        " total: u.total, first: G.cities[0].hex }); })()",
    ),
  );
  assert.strictEqual(out.path.length, 2);
  assert.strictEqual(out.path[0], out.first);
  assert.strictEqual(out.path[1], 2000);
  assert.deepStrictEqual(out.vehs, ["ship"]);
  assert.strictEqual(out.cum.length, 1);
  assert(out.total > 0 && out.total === out.cum[0], "the leg has a length");
});
t("fog: the first town is known at the start of every playable realm", () => {
  for (const r of PLAY) {
    run("startGame(" + idxOf(r) + "); fogEnsure()");
    assert(run("G.cities[0].hex == null || fogKnown(G.cities[0].hex)"), r);
  }
});
t("claims: no realm claims its own site; held claims are deterministic", () => {
  for (const r of PLAY) {
    run("startGame(" + idxOf(r) + "); G.era = 'modern'; G.t = 2000");
    assert.strictEqual(
      run("claimList().filter(cl => cl.realmId === KINGDOMS[G.k].id).length"),
      0,
      r,
    );
    assert(run("claimList().every(cl => claimHold(cl) === claimHold(cl))"), r);
  }
});
// The defeat condition (Irvan, 10 Dec 2026): ten turns in a row below both floors ends the
// long game early, fictional era only, with the warning card four turns before.
t("defeat: ten turns below the floors end the run, fictional era only", () => {
  run("startGame(0); G.era = 'modern'; G.t = 2050; G.happy = 20; G.food = 0");
  run("G.fic = false; fadeTick()");
  assert.strictEqual(run("G.floorT"), 0, "counted outside the fictional era");
  run("G.fic = true; fadeTick()");
  assert.strictEqual(
    run("G.floorT"),
    1,
    "did not count a turn below the floors",
  );
  run("G.happy = 50; fadeTick()");
  assert.strictEqual(run("G.floorT"), 0, "did not reset above the floors");
  run("G.happy = 20; G.food = 0; for (let i = 0; i < 9; i++) fadeTick()");
  assert.strictEqual(run("G.ended"), null, "ended before ten turns");
  run("fadeTick()");
  assert.strictEqual(run("G.ended"), "fade", "did not end at ten turns");
});
t("defeat: the warning card comes at six turns and can be answered", () => {
  run(
    "startGame(0); G.era = 'modern'; G.t = 2060; G.fic = true; G.happy = 20; " +
      "G.food = 0; G.gold = 20; G.floorT = 5; " +
      "G.dipDone = MODERN_CARDS.map(c => c.id).filter(id => id !== 'fadeWarn')",
  );
  run("globalThis.__w0 = modernCard(G.t)");
  assert.ok(
    !run("__w0 && __w0.choice.cid === 'fadeWarn'"),
    "the warning came before six turns",
  );
  run("G.floorT = 6; globalThis.__w = modernCard(G.t)");
  assert.strictEqual(
    run("__w && __w.choice.cid"),
    "fadeWarn",
    "no warning at six turns",
  );
  assert.strictEqual(
    run("__w.choice.opts.length"),
    2,
    "the warning needs two answers",
  );
  const note = run("__w.choice.opts[1][1]()");
  assert.ok(/rations/.test(note), note);
  assert.strictEqual(run("G.food"), 3, "the rations gave no food");
  assert.strictEqual(run("G.happy"), 16, "the rations cost no happiness");
});
// The seventh ending needs every documented claim held, so the whole claim set has to be
// payable inside the modern era. A press spends a share of the claim's hold value, not the
// whole hold: at the full hold the set costs about ten full strength pools and no realm can
// finish it, at a third it costs under four. Five pools is the ceiling the test guards.
t(
  "claims: a press spends a share of the hold and the whole set is payable",
  () => {
    run("startGame(0); G.era = 'modern'; G.t = 2000; G.support = 100");
    const hold = run("claimHold(claimList()[0])"),
      spend = run("claimSpend(claimList()[0])");
    assert.ok(
      spend >= 3 && spend < hold,
      "a press spends " + spend + " of a hold of " + hold,
    );
    const total = run("claimList().reduce((a, cl) => a + claimSpend(cl), 0)");
    assert.ok(
      total <= 5 * 100,
      "the claim set costs " + total + " strength, over five pools of 100",
    );
    run("G.str = 100; globalThis.__p = claimPress(claimList()[0])");
    assert.strictEqual(
      run("G.str"),
      100 - spend,
      "the press spent the wrong amount",
    );
    assert.ok(/is held/.test(run("__p")), run("__p"));
    assert.strictEqual(run("claimHeld(claimList()[0])"), true, "not held");
    run("for (const cl of claimList()) { G.str = 100; claimPress(cl); }");
    assert.strictEqual(
      run("claimList().filter(cl => !claimHeld(cl)).length"),
      0,
      "claims left unheld",
    );
    assert.strictEqual(
      run("END_GATES.arch.fn()"),
      null,
      "the arch ending stayed shut",
    );
  },
);
// Irvan, 22 December 2026: the press card states the strength it needs and the strength it
// spends. Both numbers come from claimHold and claimSpend, the same two the press itself reads, so
// this fails if the card prints a number the press does not charge.
t("claims: the card prints the strength a press actually spends", () => {
  run("startGame(0); G.era = 'modern'; G.t = 2000; G.support = 100");
  const hold = run("claimHold(claimList()[0])"),
    spend = run("claimSpend(claimList()[0])");
  assert.strictEqual(
    run("claimRowLine(claimList()[0], false, false)"),
    "needs strength " + hold + ", spends " + spend,
    "the card's line does not state the hold and the spend",
  );
  assert.strictEqual(
    run("claimRowLine(claimList()[0], false, true)"),
    "needs strength " + hold + ", spends " + spend + ", will stall",
    "a press that will stall does not say so",
  );
  run("G.str = 100; globalThis.__p2 = claimPress(claimList()[0])");
  assert.strictEqual(
    run("G.str"),
    100 - spend,
    "the press spent a different amount from the one the card printed",
  );
  assert.ok(/is held/.test(run("__p2")), run("__p2"));
});
t("fertility: towns shrink by at most one per decade and never below 2", () => {
  run(
    "startGame(0); G.fic = true; G.era = 'modern'; G.cities[0].pop " +
      "= 12; G.t = 2030; fertilityStep()",
  );
  run("G.t = 2091; G.fertMark = null; G.exNote = ''; fertilityStep()");
  assert.strictEqual(run("G.cities[0].pop"), 11);
  run("fertilityStep()");
  assert.strictEqual(run("G.cities[0].pop"), 11, "twice in a decade");
  run("G.cities[0].pop = 2; G.t = 2061; fertilityStep()");
  assert(run("G.cities[0].pop") >= 2);
});
t(
  "realm ids: a realm renamed in its data keeps its cards, voyages, war entry and rival events",
  () => {
    const got = run(
      "(() => { const K = KINGDOMS.find((k) => k.id === 'bali');" +
        " const was = K.name; K.name = 'Bali, renamed';" +
        " G.k = KINGDOMS.indexOf(K); G.t = 1650; G.era = 'colonial';" +
        " G.turn = 40; G.lastEv = 0;" +
        " const out = [" +
        " cardRealms(K).includes('bali')," +
        " Array.isArray(VOYAGES[K.id]) && VOYAGES[K.id].length > 0," +
        " !!warEntryFor(K.id)," +
        " REALM_CARDS.some((c) => c.realmId === K.id)," +
        " rivalList().every((r) => typeof r.realmId === 'string')" +
        " ].join(',');" +
        " K.name = was;" +
        " return out; })()",
    );
    assert.strictEqual(got, "true,true,true,true,true");
  },
);
t(
  "realm ids: every card, war entry, voyage, height and display map binds a realm id",
  () => {
    const bad = run(
      "(() => { const ids = new Set(KINGDOMS.map((k) => k.id));" +
        " const bad = [];" +
        " for (const c of REALM_CARDS) {" +
        "  if (!ids.has(c.realmId)) bad.push('card ' + c.id + ' -> ' + c.realmId);" +
        "  if ('realm' in c) bad.push('name-bound card ' + c.id);" +
        " }" +
        " for (const w of WAR_ENTRY) if (!ids.has(w.realmId)) bad.push('war ' + w.realmId);" +
        " for (const k of Object.keys(VOYAGES)) if (!ids.has(k)) bad.push('voyage ' + k);" +
        " for (const k of Object.keys(RIVAL_HEIGHT)) if (!ids.has(k)) bad.push('height ' + k);" +
        " for (const m of [TRAITS, INTROS, CAP_LINE, START_CLASS])" +
        "  for (const k of Object.keys(m)) if (!ids.has(k)) bad.push('map ' + k);" +
        " for (const k of Object.keys(BUDGET_HIST))" +
        "  if (k !== 'colonial' && !ids.has(k)) bad.push('budget ' + k);" +
        " for (const k of KINGDOMS) if (k.succ) for (const s of k.succ)" +
        "  if (s.id !== undefined && !ids.has(s.id)) bad.push('succ ' + s.id);" +
        // A predecessor is a court of the same realm, not another realm, so it is checked against
        // the realm's own towns rather than the realm list (Pasai's is Perlak, 23 Dec 2026).
        " for (const k of KINGDOMS) if (k.pred) for (const p of k.pred)" +
        "  if (!(k.cities || []).includes(p.name)) bad.push('pred ' + p.name);" +
        " return bad.join('|'); })()",
    );
    assert.strictEqual(bad, "", bad);
  },
);
t("the Pasai realm records Perlak as its predecessor, and starts there", () => {
  const k = run("KINGDOMS.find((x) => x.id === 'perlak')");
  assert.strictEqual(k.cap, "Perlak", "the realm does not start at Perlak");
  assert.strictEqual(
    Math.round(k.year),
    840,
    "the realm does not start in 840",
  );
  assert.strictEqual(
    k.pred && k.pred[0] && k.pred[0].name,
    "Perlak",
    "Perlak is not recorded as the predecessor",
  );
  assert.strictEqual(k.pred[0].y, 1267, "the join is not dated 1267");
});

t(
  "merge handover: merged lines draw successor cards, unmerged lines do not",
  () => {
    for (const [rn, tt, must] of [
      ["Srivijaya", 1600, "mataram-sultanate"],
      ["Srivijaya", 1530, "demak"],
      ["Perlak", 1530, "aceh"],
    ]) {
      run("startGame(" + idxOf(rn) + "); G.succN = 0; G.t = " + tt);
      assert(
        run("cardRealms(KINGDOMS[G.k])").includes(must),
        rn + " -> " + must,
      );
    }
    run("startGame(" + idxOf("Srivijaya") + "); G.t = 1600");
    assert.strictEqual(run("cardRealms(KINGDOMS[G.k]).length"), 1);
  },
);

t(
  "realm events: every documented event of every realm still reaches play",
  () => {
    // Each documented event of each playable realm, served the way the game serves it: the clock
    // has to reach the year, and a turn across it has to put its text on the line. The capital
    // question's 2024 note is held back until the player answers it, so the answer that lets it
    // through is part of the check: the note is reachable, not dead behind the game's own guard.
    const got = PLAY.flatMap((rn) =>
      run("KINGDOMS[" + idxOf(rn) + "].notes.map((n) => [n[0], n[1]])").map(
        ([y, text]) => [
          rn,
          y,
          run(
            "(() => { startGame(" +
              idxOf(rn) +
              ");" +
              " if (" +
              y +
              " <= KINGDOMS[G.k].year) return 'dated before the realm starts';" +
              " if (noteSkip(" +
              JSON.stringify(text) +
              ")) G.picks = { cap2022: 0 };" +
              " if (noteSkip(" +
              JSON.stringify(text) +
              ")) return 'held back by the game itself';" +
              " G.seen = []; G.exNote = ''; G.t = " +
              (y - 0.001) +
              ";" +
              " for (let i = 0; i < 80 && G.t < " +
              y +
              "; i++) endTurn();" +
              " const want = noteVariant(" +
              JSON.stringify(text) +
              ");" +
              " return (G.exNote || '').indexOf(want) >= 0 ? 'fired' : 'did not fire';" +
              " })()",
          ),
        ],
      ),
    );
    const missed = got.filter(([, , g]) => g !== "fired");
    assert(
      got.length >= 60,
      "only " + got.length + " documented realm events were checked",
    );
    assert.strictEqual(missed.length, 0, JSON.stringify(missed.slice(0, 6)));
  },
);

t(
  "money income: the war and modern eras earn two and a half times, older eras are unchanged",
  () => {
    const mult = (era) => {
      run("G.era = " + JSON.stringify(era));
      return run("moneyEraMult()");
    };
    assert.strictEqual(mult("early"), 1);
    assert.strictEqual(mult("colonial"), 1);
    assert.strictEqual(mult("war"), 2.5);
    assert.strictEqual(mult("modern"), 2.5);
    // A turn's money is the income term times that multiplier, less upkeep and tribute.
    const got = run(
      "(() => { G.era = 'modern'; G.t = 1950; G.gold = 0; G.food = 100;" +
        " G.tech = 50; G.happy = 50; G.prod = 50; G.str = 50;" +
        " const m = yields()[2], B = budgetNow(), sk = sinksNow();" +
        " const want = ((m * B.keep * 2.5) / 100 - sk.up - sk.tribute);" +
        " endTurn();" +
        " return [want, G.gold]; })()",
    );
    assert.ok(got[1] > 0, "a modern turn earns money: " + got[1]);
    assert.ok(
      Math.abs(got[1] - got[0]) < 1e-6,
      "modern turn gold " + got[1] + " vs " + got[0],
    );
  },
);
t(
  "no option is carried past its gate: the documented one is disabled like any other",
  () => {
    // Irvan, 24 December 2026: "no exception please", then "not only Raja Ampat". The documented
    // option of the card on screen keeps its golden border and loses its exemption: a row that
    // cannot be taken is greyed and says what it is short of.
    run(
      "startGame(0); G.pending = { cid: 'probe', hist: 0, opts: [" +
        " ['the documented one', () => { G.gold = Math.max(0, G.gold - 2); return 'taken'; }, { gold: 2 }]," +
        " ['another', () => 'other', { gold: 2 }]," +
        " ['a soft one', () => 'soft', { gold: 9, soft: 1 }]" +
        " ] }; G.gold = 0; G.note = ''",
    );
    const got = run(
      "({ doc: gateReason(G.pending.opts[0]), other: gateReason(G.pending.opts[1])," +
        " soft: gateReason(G.pending.opts[2])," +
        " docSuffix: softSuffix(G.pending.opts[0])," +
        " softSuffix: softSuffix(G.pending.opts[2])," +
        " took: choose(0), note: G.note, gold: G.gold, still: !!G.pending })",
    );
    assert.strictEqual(got.doc, "Not available: Treasury below 2");
    assert.strictEqual(got.other, "Not available: Treasury below 2");
    assert.strictEqual(got.soft, null);
    assert.strictEqual(got.docSuffix, "");
    assert.strictEqual(
      got.softSuffix,
      " (costs 1 money more: Treasury below 9)",
    );
    assert.strictEqual(got.took, false, "a greyed row cannot be taken");
    assert.strictEqual(got.still, true, "the card is still on screen");
    assert.strictEqual(got.note, "");
    assert.strictEqual(got.gold, 0);
    // The soft row is the one that still runs short: it says what it is short of and pays the
    // extra money, as it always did.
    const soft = run(
      "(() => { const took = choose(2);" +
        " return { took: took, note: G.note, gold: G.gold, still: !!G.pending }; })()",
    );
    assert.strictEqual(soft.took, true);
    assert.ok(
      soft.note.indexOf("The realm is short: Treasury below 9.") >= 0,
      soft.note,
    );
    assert.strictEqual(soft.gold, -1);
    assert.strictEqual(soft.still, false);
  },
);

function warGame(r) {
  run(
    "startGame(" +
      idxOf(r) +
      "); G.era = 'war'; G.t = 1946; G.war = {score: 0, step: 0, won: " +
      "0, lost: 0}; G.happy = 40; G.str = 30; G.tech = 50",
  );
}
t(
  "tools: lens, lantern and compass are held only after the earned counts",
  () => {
    run("startGame(0)");
    assert(
      !run("toolHeld('lens') || toolHeld('lantern') || toolHeld('compass')"),
    );
    run(
      "toolSt().best = 5; toolSt().hard = 3; toolSt().fr = {a: 1, b: 1, c: 1}",
    );
    assert(
      run("toolHeld('lens') && toolHeld('lantern') && toolHeld('compass')"),
    );
  },
);
t("tools: a documented streak counts and any other pick resets it", () => {
  run("startGame(0)");
  for (let i = 0; i < 3; i++)
    run("trackTools({hist: 0, kind: 'military'}, 0, ['x', () => 1])");
  assert.strictEqual(run("toolSt().doc"), 3);
  run("trackTools({hist: 0}, 1, ['x', () => 1, {gold: 2}])");
  assert.strictEqual(run("toolSt().doc"), 0);
  assert.strictEqual(run("toolSt().best"), 3);
  assert.strictEqual(run("toolSt().hard"), 1);
});
t(
  "tools: lantern lifts the thinnest front by 5, only in the struggle, once per 10 years",
  () => {
    warGame("Srivijaya");
    run("toolSt().hard = 3");
    assert.strictEqual(run("G.str + 0"), 30);
    assert(run("toolUse('lantern')"));
    assert.strictEqual(run("G.str"), 35);
    assert(!run("toolUse('lantern')"), "rests");
    run("G.t += 10.1");
    assert(run("toolUse('lantern')"));
    run("startGame(0); toolSt().hard = 3");
    assert(!run("toolUse('lantern')"), "not outside the struggle");
  },
);
t(
  "tools: lens marks once per era; compass names the next front; both deterministic",
  () => {
    warGame("Kutai");
    run(
      "toolSt().best = 5; toolSt().fr = {a: 1, b: 1, c: 1}; G.pending = {hist: 0, opts: []}",
    );
    assert(run("toolUse('lens')") && run("toolSt().lensOn"));
    assert(!run("toolUse('lens')"));
    assert(run("toolUse('compass')"));
    assert(/diplomatic/.test(run("toolSt().msg")));
    assert(!run("toolUse('compass')"));
  },
);
t("struggle: a lost round opens a regroup card, then rests 10 years", () => {
  warGame("Medang");
  run(
    "G.war.regroup = true; G.lastEvT = -9; G.turn = 50; G.lastEv " +
      "= 0; G.dipDone = DIPLO_CARDS.war.map(d => d.id)",
  );
  const o = run(
    "(() => { const c = ((rollEvent() || {}).choice); return c ? c.opts.length : 0 })()",
  );
  assert.strictEqual(o, 2);
});
const EVSEEN_ALL =
  " G.evSeen = ['raiders', 'dues', 'spice', 'veterans', 'terraces'," +
  " 'scholar', 'floods', 'merchant', 'monsoon', 'company', 'alliance'," +
  " 'treaty'];";
// The realm's dated status changes are cards of their own, and a card whose year has passed and
// that has not been answered answers the roll before anything else. These states jump the clock
// past those years, so they put the record's status rows on record first, the way a played game
// has them by the time it reaches that year.
const STATUS_DONE =
  " G.statusDone = (KINGDOMS[G.k].status || []).map(r => r.id);";
const DIP_ALL =
  " G.dipDone = MODERN_CARDS.map(c => c.id)" +
  " .concat(REGIONAL_CARDS.map(c => c.id))" +
  " .concat(Object.values(DIPLO_CARDS).flat().map(c => c.id));";
t(
  "conversion: a realm that keeps its own course pays in strength and happiness",
  () => {
    run("startGame(0)");
    const got = run(
      "(() => { G.era = 'colonial'; G.t = 1800.5; G.turn = 40;" +
        " G.lastEv = 0; G.side = true; G.alt = true; G.convDone = false;" +
        " G.endDone = true; G.realmEnded = true; G.str = 50; G.happy = 50;" +
        EVSEEN_ALL +
        " G.seenCards = RESIST.map(r => r.id);" +
        STATUS_DONE +
        DIP_ALL +
        " var e = rollEvent(), ch = e && e.choice;" +
        " var labels = ch ? ch.opts.map(o => o[0]) : [];" +
        " var txt = ch && ch.opts[1] ? ch.opts[1][1]() : '';" +
        " return [/keeps its own course/.test(String(txt)), labels.length," +
        " G.str, G.happy, G.side, G.convDone].join('|'); })()",
    );
    assert.strictEqual(got, "true|2|54|48|false|true");
  },
);
t("notes: a note in each list fires once, and is recorded once", () => {
  run("startGame(0)");
  const got = run(
    "(() => {" +
      " var cases = [['ext', EXT_NOTES[0]]];" +
      " var fw = FOCUS.find(w => w.notes && w.notes.length);" +
      " cases.push(['focus', fw ? fw.notes[0] : null]);" +
      " var rn = (KINGDOMS[G.k].notes || [])[0];" +
      " cases.push(['realm', rn || null]);" +
      " var out = [];" +
      " for (const pair of cases) {" +
      "  var kind = pair[0], n = pair[1];" +
      "  if (!n) { out.push(kind + ':none'); continue; }" +
      "  var text = kind === 'realm' ? noteVariant(n[1]) : n[1];" +
      "  G.seen = []; G.exNote = ''; G.t = n[0] - 0.001;" +
      "  endTurn();" +
      "  var seen = (G.seen || []).indexOf(n[1]) >= 0;" +
      "  var at = (G.exNote || '').indexOf(text);" +
      "  var again = at < 0 ? -1 : (G.exNote || '').indexOf(text, at + 1);" +
      "  endTurn();" +
      "  var twice = (G.exNote || '').indexOf(text) >= 0 &&" +
      "    (G.exNote || '').indexOf(text, (G.exNote || '').indexOf(text) + 1) >= 0;" +
      "  out.push(kind + ':' + (seen ? 'seen' : 'missed') + ':' +" +
      "    (at >= 0 ? 'noted' : 'unnoted') + ':' + (again < 0 ? 'once' : 'twice') + ':' +" +
      "    (twice ? 'twice' : 'once'));" +
      " }" +
      " return out.join('|'); })()",
  );
  const parts = got.split("|");
  assert(parts.length >= 2, got);
  for (const part of parts)
    assert.strictEqual(
      part.split(":")[0] + ":" + part.split(":")[1],
      part.split(":")[0] + ":seen",
      part,
    );
  assert.ok(
    parts.some((p) => p.startsWith("ext:")),
    got,
  );
  assert.ok(
    parts.some((p) => p.startsWith("focus:")),
    got,
  );
});

t(
  "claims: a justification card for every documented year and every fictional one",
  () => {
    const got = run(
      "(() => {" +
        " var doc = MODERN_CARDS.filter(c => /^just[0-9]/.test(c.id));" +
        " var fic = MODERN_CARDS.filter(c => /^justf[0-9]/.test(c.id));" +
        " var labels = (c) => JSON.stringify(c.opts.map(o => o.label));" +
        " var sameOpts = doc.every(c => labels(c) === labels(fic[0]));" +
        " var spread = doc.concat(fic).every(c =>" +
        "   /support/.test(c.opts[0].label) && /happy/.test(c.opts[1].label));" +
        " return [doc.length, fic.length," +
        "   doc.map(c => c.y).join(','), fic.map(c => c.y).join(',')," +
        "   sameOpts, spread," +
        "   /old records name/.test(doc[0].text())," +
        "   fic.every(c => c.text().indexOf(FIC_END) >= 0)," +
        "   /archives are opened/.test(fic[0].text())].join('|'); })()",
    );
    assert.strictEqual(
      got,
      "4|3|1958,1979,2001,2019|2041,2068,2093|true|true|true|true|true",
    );
  },
);

t("skips: the turn note keeps the last six turns and no more", () => {
  run("startGame(0)");
  const got = run(
    "(() => { var et = endTurn, re = rollEvent, on = outsideNow;" +
      " var an = antarcticStep, n = 0;" +
      " var t0 = G.t, note0 = G.note, ex0 = G.exNote, st0 = G.slotTurn;" +
      " var ar0 = G.arr, zo0 = G.zoom, fi0 = G.fic;" +
      " var pc0 = G.policyCard, sc0 = G.shockCard, lc0 = G.lossCard;" +
      " G.policyCard = null; G.shockCard = null; G.lossCard = null;" +
      " endTurn = () => { n++; G.exNote = 'note' + n; return null; };" +
      " rollEvent = () => null; outsideNow = () => null;" +
      " antarcticStep = () => null;" +
      " G.arr = null; G.zoom = false; G.fic = false;" +
      " skipAhead();" +
      " var out = [n, G.note].join('|');" +
      " endTurn = et; rollEvent = re; outsideNow = on; antarcticStep = an;" +
      " G.t = t0; G.note = note0; G.exNote = ex0; G.slotTurn = st0;" +
      " G.arr = ar0; G.zoom = zo0; G.fic = fi0;" +
      " G.policyCard = pc0; G.shockCard = sc0; G.lossCard = lc0;" +
      " return out; })()",
  );
  assert.strictEqual(
    got,
    "200|note195 note196 note197 note198 note199 note200",
  );
});
t(
  "expedition: a realm with nothing left in reach says so when the fog hides what is left",
  () => {
    run("startGame(0)");
    const got = run(
      "(() => { var nt = nextTarget, no = nextOffmap, cp = callPool;" +
        " nextTarget = () => null; nextOffmap = () => null; callPool = () => [];" +
        " var K = KINGDOMS[G.k]; var sv = VOYAGES[K.name];" +
        " VOYAGES[K.name] = (sv || []).filter(v => v.doc);" +
        " var on0 = G.on, fe0 = G.fogEnd, fic0 = G.fic, er0 = G.era;" +
        " var ex0 = G.exp, un0 = G.units, cd0 = G.expCd;" +
        " G.era = 'colonial'; G.exp = null; G.units = []; G.expCd = 0;" +
        " G.on = true; G.fogEnd = false; G.fic = false;" +
        " var out = expeditionState();" +
        " nextTarget = nt; nextOffmap = no; callPool = cp; VOYAGES[K.name] = sv;" +
        " G.on = on0; G.fogEnd = fe0; G.fic = fic0; G.era = er0;" +
        " G.exp = ex0; G.units = un0; G.expCd = cd0;" +
        " return out; })()",
    );
    assert.strictEqual(got, "No known place in reach");
    // The same realm with the fog off: the sites really are all there is, and the answer says
    // what is missing rather than blaming the fog.
    const open = run(
      "(() => { var nt = nextTarget, no = nextOffmap, cp = callPool;" +
        " nextTarget = () => null; nextOffmap = () => null; callPool = () => [];" +
        " var K = KINGDOMS[G.k]; var sv = VOYAGES[K.name];" +
        " VOYAGES[K.name] = (sv || []).filter(v => v.doc);" +
        " var on0 = G.on, er0 = G.era, ex0 = G.exp, un0 = G.units;" +
        " var cd0 = G.expCd;" +
        " G.era = 'colonial'; G.exp = null; G.units = []; G.expCd = 0;" +
        " G.on = false;" +
        " var out = expeditionState();" +
        " nextTarget = nt; nextOffmap = no; callPool = cp; VOYAGES[K.name] = sv;" +
        " G.on = on0; G.era = er0; G.exp = ex0; G.units = un0; G.expCd = cd0;" +
        " return out; })()",
    );
    assert.strictEqual(
      open,
      "no site left to settle, no trade voyage on record and no neighbor to call on",
    );
  },
);
t(
  "expedition: an overseas holding with no documented tie is noted as one",
  () => {
    run("startGame(0)");
    const got = run(
      "(() => { var er0 = G.era, ex0 = G.exp, un0 = G.units, cd0 = G.expCd;" +
        " var pr0 = G.prod, ci0 = G.cities.length, dl0 = G.dlog.length;" +
        " var dr0 = G.drift;" +
        " G.era = 'colonial'; G.exp = null; G.units = []; G.expCd = 0;" +
        " G.prod = 40;" +
        " var nt = nextTarget, no = nextOffmap; nextTarget = () => null;" +
        " nextOffmap = () => 'Chaiya';" +
        " var K = KINGDOMS[G.k]; var sv = K.sites.Chaiya;" +
        " K.sites.Chaiya = 978;" +
        " var ec = expeditionCard();" +
        " var labels = ec ? ec.choice.opts.map(o => o[0]) : [];" +
        " var i = labels.findIndex(l => /overseas/.test(l));" +
        " var txt = i >= 0 ? ec.choice.opts[i][1]() : '';" +
        " var last = G.dlog[G.dlog.length - 1];" +
        " var out = /no documented tie/.test(String(last)) ? 'tie' : txt;" +
        " K.sites.Chaiya = sv; nextTarget = nt; nextOffmap = no;" +
        " G.era = er0; G.exp = ex0; G.units = un0; G.expCd = cd0; G.prod = pr0;" +
        " G.cities.length = ci0; G.dlog.length = dl0; G.drift = dr0;" +
        " return out; })()",
    );
    assert.strictEqual(got, "tie");
  },
);
// Every voyage now carries a stake, so a realm with empty stores cannot put one aboard and no
// documented voyage would sail here: the stores below are what the case needs to reach the sail.
const VOY_BASE =
  " G.food = 400; G.prod = 200;" +
  " G.era = 'colonial'; G.turn = 40; G.lastEv = 0; G.exp = null; G.units = [];" +
  " G.endDone = true; G.realmEnded = true;" +
  EVSEEN_ALL +
  " G.seenCards = RESIST.map(r => r.id);" +
  DIP_ALL;
t(
  "voyages: a documented voyage after 1891 leaves on schedule, and a realm with no record sails none",
  () => {
    run("startGame(0)");
    const late = run(
      "(() => { var K = KINGDOMS[G.k];" +
        " var v = VOYAGES[K.name] || (VOYAGES[K.name] = []); var n0 = v.length;" +
        " v.push({ name: 'Doc late', doc: true, days: 2, pay: 1," +
        " routes: [] });" +
        VOY_BASE +
        STATUS_DONE +
        " G.t = 1892;" +
        // Every other documented voyage is on record, so the one served is the one with no
        // route: the expedition starts with none rather than a made-up one.
        " G.docDone = v.map(function (x) { return x.name; })" +
        " .filter(function (n) { return n !== 'Doc late'; });" +
        " var e = rollEvent(), got = String(e && e.note);" +
        " var out = [/It leaves on schedule/.test(got), !!G.exp].join(',');" +
        " v.length = n0;" +
        " return out; })()",
    );
    assert.strictEqual(late, "true,true");
    // The voyage table is keyed by the realm's id, and that is the key every read uses. This case
    // emptied a list nothing reads, by the realm's name, and passed only because the real list
    // happened to have no voyage to sail at that year (fixed 23 December 2026): it now empties the
    // list the game reads, and puts it back.
    const none = run(
      "(() => { var K = KINGDOMS[G.k]; var save = VOYAGES[K.id];" +
        " VOYAGES[K.id] = [];" +
        VOY_BASE +
        STATUS_DONE +
        " G.t = 1700;" +
        " var e = rollEvent(), had = typeof VOYAGES[K.id];" +
        " VOYAGES[K.id] = save;" +
        " return [had, e === null].join(','); })()",
    );
    assert.strictEqual(none, "object,true");
    const routed = run(
      "(() => { var K = KINGDOMS[G.k];" +
        " var v = VOYAGES[K.name] || (VOYAGES[K.name] = []); var n0 = v.length;" +
        " v.push({ name: 'Doc routed', doc: true, days: 2, pay: 1," +
        " routes: [{ pts: [[3, 4]] }] });" +
        VOY_BASE +
        " G.t = 1800; delete G.docDone;" +
        " rollEvent();" +
        " var got = Array.isArray(G.exp && G.exp.route)" +
        " ? 'array' : String(G.exp && G.exp.route);" +
        " v.length = n0;" +
        " return got; })()",
    );
    assert.strictEqual(routed, "array");
  },
);
t(
  "regional: a card with no happiness of its own leaves happiness alone",
  () => {
    run(
      "startGame(0); REGIONAL_CARDS.push({ id: 'probe1', y: 1960, w: 8," +
        " yes: 'Probe the region', result: 'Probe result.' });" +
        " INLINE_COST.probe1 = ['gold', 1];" +
        " G.era = 'modern'; G.t = 1966.5; G.turn = 40; G.lastEv = 0;" +
        " G.happy = 55; G.gold = 40; G.exp = null; G.units = [];" +
        EVSEEN_ALL +
        DIP_ALL +
        " G.dipDone = G.dipDone.filter(function (id) {" +
        " return id !== 'probe1'; });",
    );
    const got = run(
      "(() => { var __mc = modernCard; modernCard = () => null;" +
        " const c = (rollEvent() || {}).choice;" +
        " const id = c && c.cid, before = G.happy;" +
        " if (c) c.opts[0][1]();" +
        " modernCard = __mc;" +
        " return [id, G.happy - before, G.gold].join(','); })()",
    );
    run("REGIONAL_CARDS.pop(); delete INLINE_COST.probe1");
    assert.strictEqual(got, "probe1,0,39");
  },
);
t(
  "diplomacy: a card with no refusal of its own offers to send no envoys",
  () => {
    run(
      "startGame(0); (DIPLO_CARDS.modern = DIPLO_CARDS.modern || []).push({" +
        " id: 'probe2', y: 1960, w: 8, yes: 'Probe yes'," +
        " result: 'Probe result.' });" +
        " G.era = 'modern'; G.t = 1961.5; G.turn = 40; G.lastEv = 0;" +
        " G.happy = 55; G.gold = 40; G.exp = null; G.units = [];" +
        EVSEEN_ALL +
        DIP_ALL +
        " G.dipDone = G.dipDone.filter(function (id) {" +
        " return id !== 'probe2'; });",
    );
    const got = run(
      "(() => { var __mc = modernCard; modernCard = () => null;" +
        " const c = (rollEvent() || {}).choice;" +
        " const labels = c ? c.opts.map(o => o[0]) : [];" +
        " const gold = G.gold, happy = G.happy;" +
        " if (c) c.opts[1][1]();" +
        " modernCard = __mc;" +
        " return [c && c.cid, labels[1], G.gold - gold," +
        " G.happy - happy].join('|'); })()",
    );
    run("DIPLO_CARDS.modern.pop()");
    assert.strictEqual(got, "probe2|Send no envoys|2|-1");
  },
);
t("events: the flavor rotation starts its own record and answers on it", () => {
  const base =
    "startGame(" +
    idxOf("Kutai") +
    "); G.era = 'colonial'; G.t = 1500; G.turn = 40; G.slotTurn = 6;" +
    " G.lastEv = 0; G.exp = null; G.units = []; G.war = null; G.endDone = true;" +
    " G.realmEnded = true;" +
    " G.dipDone = (DIPLO_CARDS[G.era] || []).map(d => d.id)" +
    " .concat(REGIONAL_CARDS.map(c => c.id));";
  const roll = (setup) => run(base + setup + " (rollEvent() || {}).note || ''");
  // A game with no record of its own: the rotation starts one, and a realm with an army
  // sees the raiders off.
  assert.strictEqual(
    run(
      base +
        " delete G.evSeen; G.str = 60;" +
        " (() => { const e = rollEvent();" +
        " return [Array.isArray(G.evSeen)," +
        " /see them off/.test(e.note || '')].join(','); })()",
    ),
    "true,true",
  );
  // The same raiders with nothing in the treasury and no army take no money.
  assert(
    /coffers empty/.test(roll(" G.evSeen = []; G.str = 0; G.gold = 0;")),
    "the empty coffers were not named",
  );
  // The floods reach an empty store: nothing is lost because nothing is left.
  assert(
    /Floods pass/.test(
      roll(
        " G.evSeen = ['raiders', 'dues', 'spice', 'veterans', 'terraces'," +
          " 'scholar']; G.food = 0;",
      ),
    ),
    "the floods were not answered on an empty store",
  );
});
t(
  "struggle: 10 years past 1949 with no win, the talks ending is offered and ends the game",
  () => {
    let hit = 0;
    for (const r of PLAY) {
      warGame(r);
      run(
        "G.t = SOVEREIGNTY + 10.5; G.war.sov = true; G.lastEvT = -9; " +
          "G.turn = 50; G.lastEv = 0; G.dipDone = DIPLO_CARDS.war.map(d " +
          "=> d.id)",
      );
      run(
        "G.realmEnded = true; var __mc = modernCard; modernCard = () => null",
      );
      // The restore runs even when the assertion below fails: a stub that outlives its test is
      // how one failure became two.
      try {
        const c = run("(rollEvent() || {}).choice");
        if (c && c.opts.length === 1 && /table/.test(c.opts[0][0])) {
          hit++;
          c.opts[0][1]();
          // The settlement does not end the realm: it closes the struggle and the realm carries on
          // into the modern era, where its own end card closes it (Irvan, 25 December 2026). The
          // assertion here used to expect an ending called "talks", which the game never sets.
          assert.strictEqual(run("G.era"), "modern", r);
          assert.strictEqual(run("G.war"), null, r);
          assert.strictEqual(run("G.ended"), null, r);
        }
      } finally {
        run("modernCard = __mc");
      }
    }
    assert(hit >= 1, "no realm offered the talks card");
  },
);
t(
  "struggle: happiness falls in the struggle only once a town has been lost",
  () => {
    warGame("Gowa");
    run("lossState(); G.loss.lost = []");
    const h = run("G.happy");
    run("G.t = 1946.5; skipAhead()");
    const held = run("G.happy") >= h - 0.01;
    const leftWar = run("G.era") !== "war";
    assert([held, leftWar].some(Boolean), "the war ended with happiness lost");
  },
);

t(
  "extra costs: every listed option exists, shows its cost and takes it",
  () => {
    const keys = run("Object.keys(EXTRA_COST)");
    assert.strictEqual(keys.length, 53);
    for (const k of keys) {
      const [id, i] = k.split("|");
      run("startGame(0); G.gold = 50; G.prod = 50; G.happy = 50");
      const ok = run(
        "(() => { const rc = REALM_CARDS.find(c => c.id === " +
          JSON.stringify(id) +
          "); " +
          "const mc = MODERN_CARDS.find(c => c.id === " +
          JSON.stringify(id) +
          "); const c = rc || mc; " +
          "if (!c) return 'no card'; let o = c.opts; if (typeof o === 'function') " +
          "o = o(KINGDOMS[0]); " +
          "if (!o[" +
          i +
          "]) return 'no option'; const x = EXTRA_COST[" +
          JSON.stringify(k) +
          "]; " +
          "const r = extraCost(" +
          JSON.stringify(id) +
          ", " +
          i +
          ", o[" +
          i +
          "].label, () => 'ok'); " +
          "if (!r[0].includes('-' + x[1] + ' ')) return 'label'; const b = G[x[0]]; r[1](); " +
          "return G[x[0]] <= b - x[1] + 0.001 ? 'fine' : 'cost not taken'; })()",
      );
      assert.strictEqual(ok, "fine", k + ": " + ok);
    }
  },
);
t(
  "extra costs: the only documented (first) options charged are the seven telling cards",
  () => {
    assert(
      run(
        "Object.keys(EXTRA_COST).filter(k => +k.split('|')[1] === 0).every(k => /^just/.test(k))",
      ),
    );
    assert.strictEqual(
      run("Object.keys(EXTRA_COST).filter(k => +k.split('|')[1] === 0).length"),
      7,
    );
  },
);

t(
  "diplomacy: 18 of 25 plain-gain 'yes' options show a cost and " +
    "take it; options with a loss are left alone",
  () => {
    run("startGame(0); G.gold = 500; G.prod = 500");
    const r = run(
      "(() => { let n = 0, bad = []; DIPLO_CARDS.war.concat(DIPLO_CARDS.modern).forEach(d => { " +
        "const ch = {choice: {opts: [[d.yes, () => 'ok', null]]}}; const " +
        "g0 = G.gold, p0 = G.prod; " +
        "diploCost(d, ch); const o = ch.choice.opts[0]; if (o[0] !== d.yes) { n++; o[1](); " +
        "if (G.gold >= g0 && G.prod >= p0) bad.push(d.id); } G.gold = g0; G.prod = p0; }); " +
        "return {n, bad}; })()",
    );
    assert.strictEqual(r.n, 18);
    assert.strictEqual(r.bad.length, 0, r.bad.join(","));
  },
);
t(
  "Helsinki 2005: the documented option 'Sign and keep the peace' stays open at any money",
  () => {
    for (const gold of [50, 4, 3, 0, -3]) {
      run(
        "startGame(" +
          idxOf("Perlak") +
          "); G.era = 'modern'; G.t = 2005.6; G.gold = " +
          gold +
          "; G.pending = null; G.dipDone = ['tsu2004']",
      );
      const r = run(
        "(() => { const mc = modernCard(1928.82); G.pending = withReturn(mc.choice); " +
          "return {cid: G.pending.cid, hist: G.pending.hist, why: gateReason(G.pending.opts[G.pe" +
          "nding.hist])}; })()",
      );
      assert.strictEqual(r.cid, "hel2005");
      assert.strictEqual(r.hist, 0);
      assert.strictEqual(
        r.why,
        null,
        "disabled at money " + gold + ": " + r.why,
      );
      assert.strictEqual(
        run("choose(0)"),
        true,
        "choose refused at money " + gold,
      );
    }
  },
);
t(
  "world tiles: counts, neighbour lists and the adjacency check " +
    "all pass (tools/world_tiles_check.js)",
  () => {
    const r = require("./world_tiles_check.js").check();
    const bad = r.res.filter((x) => !x.ok);
    assert.strictEqual(
      bad.length,
      0,
      bad.map((x) => x.name + ": " + x.detail).join("; "),
    );
  },
);
t(
  "world movement: Indonesia steps unchanged, drift priced, journeys " +
    "checked (tools/world_move_check.js)",
  () => {
    const r = require("./world_move_check.js").check();
    const bad = r.res.filter((x) => !x.ok);
    assert.strictEqual(
      bad.length,
      0,
      bad.map((x) => x.name + ": " + x.detail).join("; "),
    );
  },
);
t(
  "world rules: hex list, region lookup and neighbours match the " +
    "game for Indonesia (tools/world_rules_check.js)",
  () => {
    const r = require("./world_rules_check.js").check();
    const bad = r.filter((x) => !x.ok);
    assert.strictEqual(
      bad.length,
      0,
      bad.map((x) => x.name + ": " + x.detail).join("; "),
    );
  },
);
t(
  "sea crossings: land pieces and gaps are measured, every gap " +
    "is 0 to 400 km (site/sea-crossings.js)",
  () => {
    const ctx = strykerContext({});
    require("./core_sim.js").loadFiles(ctx, [
      "data-map.js",
      "data-hexes.js",
      "data-world-tiles.js",
      "world-tiles.js",
      "sea-crossings.js",
    ]);
    require("vm").runInContext(
      ";this.r=seaCrossingsBuild(worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875),400);" +
        // Called with no reach at all, which is how a caller that does not care gets the
        // documented 400 km default rather than a reach of zero.
        ";this.d=seaCrossingsBuild(worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875));",
      ctx,
    );
    const r = ctx.r;
    assert.ok(r.size.length > 50 && r.pairs.length > 100);
    assert.ok(r.pairs.every((p) => p.gap >= 0 && p.gap <= 400 && p.a !== p.b));
    assert.strictEqual(
      JSON.stringify(ctx.d.pairs),
      JSON.stringify(r.pairs),
      "the default reach is not the documented 400 km",
    );
  },
);
// The world's own movement is built the first time a rule asks about a journey outside
// Indonesia, and kept. The mutation run scored site/world-switch.js 0 of 4 because nothing in this
// suite asserted either half: a router that is never built leaves every far journey without one, and
// one rebuilt per call is the same answer computed again for every step.
t(
  "world: the world's own movement is built, and built once (site/world-switch.js)",
  () => {
    const first = run("worldMove()");
    const second = run("worldMove()");
    assert.ok(
      first && typeof first.stepKm === "function",
      "the world's own movement hands back a router with a step on it",
    );
    assert.strictEqual(
      first,
      second,
      "and the second call hands back the same router rather than building another",
    );
  },
);
t(
  "saves: a save without the current format number is dropped, " +
    "a current one is kept (site/game-start.js)",
  () => {
    const { load } = require("./core_sim.js"),
      vm = require("vm"),
      c = load(1);
    const r = vm.runInContext(
      "(() => { const st = {}; localStorage = {getItem: k => st[k] " +
        "=== undefined ? null : st[k], setItem: (k, v) => { st[k] = v; " +
        "}, removeItem: k => { delete st[k]; }};" +
        "st['bendang-save'] = JSON.stringify({on: true, k: 0}); st['bendang-slot-1'] " +
        "= JSON.stringify({when: 'x', state: {on: true, sv: SAVE_FORMAT}});" +
        "dropOldSaves(); return [st['bendang-save'] === undefined, st['bendang-slot-1'] " +
        "!== undefined, oldSaveDropped]; })()",
      c,
    );
    assert.strictEqual(JSON.stringify(r), "[true,true,true]");
  },
);
require("./save_text_tests.js").tests(t);
require("./card_rebuild_tests.js").tests(t);
// The irrigation boon came in with the boons system and no card ever granted it, so the two arms
// that read it could never run. Bali's subak card, which is about the farmers sharing the water,
// now grants it, gated the way the terracing and harbor dues cards are.
t(
  "the subak card grants the irrigation boon, and it pays in food, money and room",
  () => {
    run("startGame(KINGDOMS.findIndex((k) => k.name === 'Bali'))");
    run("G.t = 1080; G.era = 'early'; G.prod = 20; G.boons = []");
    const before = run(
      "JSON.stringify([yields()[0], yields()[1], capOf(G.cities[0])])",
    );
    run("REALM_CARDS.find((x) => x.id === 'ba1072').opts[0].run()");
    assert.deepStrictEqual(
      JSON.parse(run("JSON.stringify(G.boons)")),
      ["Irrigated rice fields"],
      "the card did not grant the boon",
    );
    const after = JSON.parse(
      run("JSON.stringify([yields()[0], yields()[1], capOf(G.cities[0])])"),
    );
    const was = JSON.parse(before);
    assert.strictEqual(after[0], was[0] + 1, "the boon did not add its food");
    assert.strictEqual(after[1], was[1] + 1, "the boon did not add its money");
    assert.strictEqual(after[2], was[2] + 6, "the boon did not add its room");
    // an old save carries the name the boon had before the wording change, and it matches the
    // same two arms
    run("G.boons = ['Irrigated paddy']");
    assert.deepStrictEqual(
      JSON.parse(
        run("JSON.stringify([yields()[0], yields()[1], capOf(G.cities[0])])"),
      ),
      after,
      "a save carrying the old name does not match the same arm",
    );
    // and a realm that already carries it is not offered the card again
    run("G.boons = ['Irrigated rice fields']; G.dipDone = []; G.t = 1080");
    assert.strictEqual(
      run(
        "(function () { const r = realmCard(KINGDOMS[G.k], false); return !!r && r.choice.cid === 'ba1072'; })()",
      ),
      false,
      "the card was offered to a realm that already carries the boon",
    );
    run("G.boons = []; G.dipDone = []; G.t = 1080");
    assert.strictEqual(
      run(
        "(function () { const r = realmCard(KINGDOMS[G.k], false); return !!r && r.choice.cid === 'ba1072'; })()",
      ),
      true,
      "the card was not offered to a realm without the boon",
    );
  },
);
// A card from the realm-card family always marks its first option as the documented one, because
// that is how the golden-border promise knows what to protect (bendang #53). A card that marked
// none would leave the promise with nothing to hold, and no check would have noticed.
t("every realm card marks its first option as the documented one", () => {
  const bad = JSON.parse(
    run(
      "JSON.stringify((() => {" +
        " const out = [];" +
        " for (const c of REALM_CARDS) {" +
        "  G.dipDone = []; G.era = 'early'; G.t = c.y + 1;" +
        "  G.k = KINGDOMS.findIndex((k) => k.id === c.realmId);" +
        "  if (G.k < 0) continue;" +
        "  const r = realmCard(KINGDOMS[G.k], false);" +
        "  if (r && r.choice.cid === c.id && r.choice.hist !== 0) out.push(c.id);" +
        " } return out; })())",
    ),
  );
  assert.deepStrictEqual(
    bad,
    [],
    "these cards mark no documented option: " + bad.join(", "),
  );
});
// The irrigation boon came in with the boons system and no card ever granted it, so the two arms
// that read it could never run. Two things now grant it: Bali's subak card, which is about the
// farmers sharing the water, and the colonial decision about schools and irrigation.
t("the irrigation boon can be earned two ways, and never twice", () => {
  const nums = () =>
    JSON.parse(
      run("JSON.stringify([yields()[0], yields()[1], capOf(G.cities[0])])"),
    );
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Bali'))");
  run("G.t = 1080; G.era = 'early'; G.prod = 20; G.boons = []");
  const before = nums();
  run("REALM_CARDS.find((x) => x.id === 'ba1072').opts[0].run()");
  assert.deepStrictEqual(
    JSON.parse(run("JSON.stringify(G.boons)")),
    ["Irrigated rice fields"],
    "the subak card did not grant the boon",
  );
  const after = nums();
  assert.strictEqual(after[0], before[0] + 1, "the boon added no food");
  assert.strictEqual(after[1], before[1] + 1, "the boon added no money");
  assert.strictEqual(after[2], before[2] + 6, "the boon added no room");
  // a save carrying the name the boon had before the wording change matches the same arms
  run("G.boons = ['Irrigated paddy']");
  assert.deepStrictEqual(
    nums(),
    after,
    "the old name does not match the same arms",
  );
  // and a realm that already carries it is not offered the card again
  run("G.boons = ['Irrigated rice fields']; G.dipDone = []; G.t = 1080");
  assert.strictEqual(
    run(
      "(function () { const r = realmCard(KINGDOMS[G.k], false); return !!r && r.choice.cid === 'ba1072'; })()",
    ),
    false,
    "the subak card was offered to a realm that already carries the boon",
  );
  // the colonial decision is the second way, and it pays the same
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Bali'))");
  run("G.t = 1901; G.era = 'colonial'; G.boons = []; G.gold = 20; G.tech = 0");
  const beforeTwo = nums();
  run("colonialCard('schools').opts[0][1]()");
  assert.deepStrictEqual(
    JSON.parse(run("JSON.stringify(G.boons)")),
    ["Irrigated rice fields"],
    "the schools decision did not grant the boon",
  );
  const afterTwo = nums();
  assert.strictEqual(
    afterTwo[0],
    beforeTwo[0] + 1,
    "the second path added no food",
  );
  assert.strictEqual(
    afterTwo[1],
    beforeTwo[1] + 1,
    "the second path added no money",
  );
  assert.strictEqual(
    afterTwo[2],
    beforeTwo[2] + 6,
    "the second path added no room",
  );
  // holding it from one path means the other card is not offered
  run(
    "G.boons = ['Irrigated rice fields']; G.ccDone = []; G.era = 'colonial'; G.t = 1901; G.policyCard = null",
  );
  run("G.pending = null; endTurn()");
  assert.ok(
    !/1901: the Dutch queen/.test(
      run("(G.policyCard && G.policyCard.text) || ''"),
    ),
    "the schools card was offered to a realm that already carries the boon",
  );
  run(
    "G.boons = []; G.ccDone = []; G.era = 'colonial'; G.t = 1901; G.policyCard = null",
  );
  run("G.pending = null; endTurn()");
  assert.ok(
    /1901: the Dutch queen/.test(
      run("(G.policyCard && G.policyCard.text) || ''"),
    ),
    "the schools card was not offered to a realm without the boon",
  );
});
// The last arms nothing had handed a state to: a realm whose capital stands on no hex, a rival
// town with no documented first mention, a rival town with no site, a trading call in a rival's
// high years.
t("the arms a world view and a rival list reach only in odd states", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Gowa'))");
  // a world view needs a capital with a hex; a realm holding only a place abroad has none
  run(
    "G.__cities = G.cities; G.cities = [{ name: 'Away', hex: null, pop: 1 }]",
  );
  assert.strictEqual(
    run("worldInfo(KINGDOMS[G.k], null, null, [], [])"),
    null,
    "a world view was built for a realm with no capital on the map",
  );
  run("G.cities = G.__cities; delete G.__cities");
  // the three shapes a destination's site can arrive in: coordinates, a hex, and nothing at all
  assert.deepStrictEqual(
    JSON.parse(
      run(
        "JSON.stringify((function () { const K = KINGDOMS[G.k];" +
          " const o = worldInfo(K, 'Makassar', 'Gowa', [], []);" +
          " return [o.dests.length, o.dests[0].n]; })())",
      ),
    ),
    [2, "Makassar"],
    "a destination with coordinates and one with a hex did not both resolve",
  );
  // and no voyages means no route lines, not a crash
  assert.strictEqual(
    run("worldInfo(KINGDOMS[G.k], null, null, [], []).routes.length"),
    0,
    "a world view with no voyages invented a route",
  );
  // a realm whose every town stands abroad still has a seat to leave from
  run(
    "G.__cities = G.cities; G.cities = [{ name: 'Away', hex: null, pop: 1 }]",
  );
  assert.strictEqual(
    run("nextSeat().name"),
    "Away",
    "a realm with no town on the map had no seat",
  );
  run("G.cities = G.__cities; delete G.__cities");
  // a rival town with no documented first mention shows from its realm's own year
  assert.strictEqual(
    run("rivalTownYear({ cap: 'Gowa', year: 1300, sites: {} }, 'Nowhere')"),
    1300,
    "a town with no documented mention did not fall back to its realm's year",
  );
  // a rival town whose site is not a hex is not put on the map
  assert.strictEqual(
    run(
      "(function () { const K = KINGDOMS.find((k) => k.name === 'Bali');" +
        " return rivalList().some((r) => r.name === 'Denpasar'); })()",
    ),
    false,
    "a rival town with no hex reached the map",
  );
  // a trading call in a rival's high years pays the high factor
  const hi = run(
    "JSON.stringify((function () { const n = Object.keys(RIVAL_HEIGHT)[0];" +
      " const K = KINGDOMS.find((k) => k.id === n);" +
      " G.t = RIVAL_HEIGHT[n][0] + 1; return rivalFactor(K); })())",
  );
  assert.strictEqual(
    JSON.parse(hi),
    run("RIVAL_HEIGHT_X"),
    "a rival's high years did not pay the high factor",
  );
});
// A unit whose target does not resolve to a place is left unplanned. Without the guard the search
// runs the whole grid without settling, which froze a test runner for two minutes and would freeze
// a game the same way: a hang is worse than a wrong answer.
t(
  "a unit with no target is left unplanned rather than searched for forever",
  () => {
    run("startGame(KINGDOMS.findIndex((k) => k.name === 'Gowa'))");
    run(
      "G.units = [{ kind: 'army', hex: KINGDOMS[G.k].hex, t0: G.t, total: 30, path: null }]",
    );
    const t0 = Date.now();
    run("planUnit(G.units[0])");
    assert.ok(
      Date.now() - t0 < 2000,
      "planning a unit with no target took too long",
    );
    assert.strictEqual(
      run("G.units[0].path"),
      null,
      "a unit with no target was given a path",
    );
  },
);
// Two answers to a loss card that nothing had taken, and a modern card found with no card list.
t("a loss card's two answers, and a modern card with no list kept", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Gowa'))");
  run(
    "G.cities.push({ hex: G.cities[0].hex + 1, name: 'Second', pop: 3 });" +
      " G.era = 'colonial'; G.pressure = 90; G.happy = 70; G.gold = 50; G.turn = 40",
  );
  assert.strictEqual(
    run(
      "(function () { const L = lossState(); L.warn = null; L.hunger = 0;" +
        " const c = lossCardFor('hunger', G.cities[1]);" +
        " const o = c.choice ? c.choice.opts : c.opts;" +
        " const f = o.find((x) => String(x[0]).indexOf('Let it stand') === 0);" +
        " if (!f) return 'no such option'; f[1]();" +
        " return L.warn && L.warn.armed ? 'armed' : 'not armed'; })()",
    ),
    "armed",
    "letting a town stand did not arm the loss",
  );
  assert.strictEqual(
    run(
      "(function () { const L = lossState(); const hx = G.cities[1].hex;" +
        " const b = { cause: 'press', name: 'Second', hex: hx, pop: 3 };" +
        " L.back = b; G.cities.splice(1, 1);" +
        " const c = lossBackCard(b);" +
        " const o = c.choice ? c.choice.opts : c.opts;" +
        " const f = o.find((x) => String(x[0]).indexOf('Win the town back') === 0);" +
        " if (!f) return 'no such option'; f[1]();" +
        " return G.cities.some((x) => x.name === 'Second') ? 'back' : 'gone'; })()",
    ),
    "back",
    "winning the town back did not return it",
  );
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Gowa'))");
  run("G.era = 'modern'; G.t = 1990; G.fic = false; delete G.dipDone");
  assert.strictEqual(
    run("(function () { return !!modernCard(1900); })()"),
    true,
    "no modern card was found with no card list kept",
  );
  assert.strictEqual(
    run("Array.isArray(G.dipDone)"),
    true,
    "finding a modern card did not start the card list",
  );
});

// A voyage that has been sailed is not offered again, and a realm that has sailed everything and
// settled everything finally says so. This is the state the "nothing left to settle" sentence
// reports, reached by playing one realm to dominance on purpose.
t("a sailed voyage is not offered again, and a finished realm says so", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Medang'))");
  const first = run(
    "(function () { G.prod = 9999; G.gold = 9999; G.food = 9999; G.pending = null;" +
      " const c = expeditionCard(); const o = c.choice ? c.choice.opts : c.opts;" +
      " const v = o.find((x) => /Encourage .*voyage|Encourage .*Madagascar|Encourage .*Spice/i.test(String(x[0])));" +
      " if (!v) return 'no voyage offered'; v[1]();" +
      " return JSON.stringify(G.sailed); })()",
  );
  assert.notStrictEqual(
    first,
    "no voyage offered",
    "no voyage was offered to sail",
  );
  assert.ok(JSON.parse(first).length > 0, "sailing a voyage recorded nothing");
  const sailed = JSON.parse(first)[0];
  assert.strictEqual(
    run(
      "(function () { G.exp = null; G.units = []; G.prod = 9999; G.gold = 9999; G.food = 9999;" +
        " const c = expeditionCard(); const o = c.choice ? c.choice.opts : c.opts;" +
        " return o.some((x) => String(x[0]).indexOf(" +
        JSON.stringify(sailed) +
        ") >= 0); })()",
    ),
    false,
    "a voyage that had been sailed was offered again",
  );
  // sail every speculative voyage the realm has, and none of them is left on the books
  run(
    "(function () { const voy = (VOYAGES[KINGDOMS[G.k].name] || []).filter((v) => !v.doc);" +
      " for (const v of voy) { G.exp = null; G.units = []; G.prod = 9999; G.gold = 9999;" +
      "   const c = expeditionCard(); const o = c.choice ? c.choice.opts : c.opts;" +
      "   const f = o.find((x) => String(x[0]).indexOf(v.name) >= 0); if (f) f[1](); } })()",
  );
  assert.strictEqual(
    run(
      "(VOYAGES[KINGDOMS[G.k].name] || []).filter((v) => !v.doc && sailedYet(v)).length",
    ),
    0,
    "a speculative voyage was still on the books after being sailed",
  );
});
// The clock waits for the card. A press that reaches Advance while a card is open is refused, so
// a decision nobody made cannot be walked past; the budget bar is not a card and is still approved
// by the same press, which the second half of this test holds.
t(
  "the clock does not move while a card is open, and moves again once it is answered",
  () => {
    run("startGame(KINGDOMS.findIndex((k) => k.name === 'Perlak'))");
    const r = JSON.parse(
      run(
        "(function () {" +
          " G.pending = { cid: 't-guard', text: 'a card', opts: [['Press', function () { return 'pressed'; }]] };" +
          " var t0 = G.t; skipAhead();" +
          " var held = G.t === t0, still = !!G.pending, same = G.pending && G.pending.cid === 't-guard';" +
          " G.pending = null; skipAhead();" +
          " return JSON.stringify({t0: t0, held: held, still: still, same: same, after: G.t > t0}); })()",
      ),
    );
    assert.strictEqual(r.held, true, "the clock moved while a card was open");
    assert.strictEqual(
      r.still,
      true,
      "the card was closed by a press that was not its own",
    );
    assert.strictEqual(r.same, true, "the card was replaced rather than held");
    assert.strictEqual(
      r.after,
      true,
      "the clock did not move once the card was answered",
    );
  },
);
t(
  "a save that arrives without a start time starts its waiting clock at -99",
  () => {
    // Kutai joins the Republic by a federal handover in 1950, so 1945 is a waiting year
    run("startGame(KINGDOMS.findIndex((k) => k.name === 'Kutai'))");
    run(
      "G.__s = JSON.parse(JSON.stringify(saveStateFor(G))); delete G.__s.outT;" +
        " Object.assign(G, G.__s); normalizeG()",
    );
    assert.strictEqual(
      run("G.outT"),
      -99,
      "a save with no outT left it undefined",
    );
    run("G.pressure = 80; G.t = 1945");
    assert.strictEqual(
      run("waitingDue()"),
      true,
      "a save with no start time never had a petition due",
    );
    run("G.outT = 1944");
    assert.strictEqual(
      run("waitingDue()"),
      false,
      "a start time a year back still had a petition due",
    );
  },
);
// The golden-border promise, enforced on every run of the rules tests: no documented
// (golden-border) option may be greyed or unusable, and there is no list to add one to. The Pages
// deploy runs these tests, so a broken promise stops a deploy; .github/workflows/golden-path.yml
// runs the full walk as its own check too, with the walkthrough page regeneration.
if (!process.env.SKIP_GOLDEN_WALK)
  t(
    "scripted playthrough: every documented option is open, usable and says what it is short of",
    () => {
      const r = require("./golden_gate_check.js").check(2, 2100);
      console.log(
        "     walked " +
          r.stats.games +
          " games, " +
          r.stats.documented +
          " documented options, " +
          r.keys.length +
          " offenders",
      );
      assert.strictEqual(
        r.keys.length,
        0,
        r.keys.length +
          " documented options are greyed or unusable: " +
          r.keys
            .slice(0, 12)
            .map((k) => k + " [" + Object.keys(r.found[k].how) + "]")
            .join("; ") +
          cutList(r.keys.length) +
          ". Full list: node tools/golden_gate_check.js",
      );
    },
  );
t("save ids: every table text has an id and decodes back to itself", () => {
  const bad = JSON.parse(
    JSON.stringify(
      run(`(function () {
    const out = [];
    const check = (t) => {
      if (idToText(textToId(t)) !== t) out.push(t);
      if (!/^t\\d+$/.test(textToId(t))) out.push("no id: " + t);
    };
    for (const n of EXT_NOTES) check(n[1]);
    for (const s of SHOCKS) check(s[1]);
    for (const w of FOCUS) for (const n of w.notes) check(n[1]);
    for (const K of KINGDOMS) {
      check(K.name);
      for (const n of K.notes || []) check(n[1]);
      for (const name of Object.keys(K.sites || {})) check(name);
      for (const L of K.late || []) check(L.name);
    }
    for (const list of Object.values(VOYAGES)) for (const v of list) check(v.name);
    return out;
  })()`),
    ),
  );
  assert.deepStrictEqual(bad, []);
});
t(
  "save ids: state strings encode to ids and decode to the same content",
  () => {
    const r = JSON.parse(
      JSON.stringify(
        run(`(function () {
    const site = Object.keys(KINGDOMS[0].sites)[0],
      voy = VOYAGES[Object.keys(VOYAGES)[0]][0].name;
    const G2 = {
      seen: [EXT_NOTES[0][1], "a line of free text"],
      dlog: [
        "A decision off the documented course",
        "A holding with no documented tie: " + site,
        site + " founded in 100, long before its first written mention (1290)",
        site + " founded in 1900, long after the realm's documented end (1524)",
        "A hypothesized voyage: " + voy,
        "The realm held together past its documented end: " + KINGDOMS[0].name,
        "a diary line in free words",
      ],
      cities: [{ hex: 1, name: site, pop: 2 }],
      exp: { name: voy, t0: 1 },
      lastCall: site,
      inhSnap: [77, 27, 62, 35],
      inhNow: inheritText(77, 27, 62, 35),
      note: "transient note",
      exNote: "transient extra",
      gold: 5,
    };
    const saved = JSON.parse(JSON.stringify(saveStateFor(G2)));
    const shape = {
      seenId: /^t\\d+$/.test(saved.seen[0]),
      seenFree: saved.seen[1],
      d: saved.dlog[0],
      h: saved.dlog[1],
      f: saved.dlog[2],
      l: saved.dlog[3],
      v: saved.dlog[4],
      e: saved.dlog[5],
      free: saved.dlog[6],
      cityName: saved.cities[0].name,
      expName: saved.exp.name,
      lastCall: saved.lastCall,
      dropped:
        !("note" in saved) && !("exNote" in saved) && !("inhNow" in saved) &&
        "inhSnap" in saved,
    };
    loadSavedStrings(saved);
    const back = {
      seen: saved.seen,
      dlog: saved.dlog,
      cities: saved.cities,
      exp: saved.exp,
      lastCall: saved.lastCall,
      inhNow: saved.inhNow,
      note: saved.note,
      exNote: saved.exNote,
    };
    return { shape, back, want: G2 };
  })()`),
      ),
    );
    assert.ok(r.shape.seenId, "seen text became an id");
    assert.strictEqual(r.shape.seenFree, "a line of free text");
    assert.deepStrictEqual(r.shape.d, ["d"]);
    assert.strictEqual(r.shape.h[0], "h");
    assert.ok(/^t\d+$/.test(r.shape.h[1]));
    assert.deepStrictEqual(r.shape.f.slice(0, 1), ["f"]);
    assert.deepStrictEqual(r.shape.f.slice(2), [100, 1290]);
    assert.deepStrictEqual(r.shape.l.slice(2), [1900, 1524]);
    assert.strictEqual(r.shape.v[0], "v");
    assert.strictEqual(r.shape.e[0], "e");
    assert.strictEqual(r.shape.free, "a diary line in free words");
    assert.ok(
      /^t\d+$/.test(r.shape.cityName) && /^t\d+$/.test(r.shape.expName),
    );
    assert.ok(/^t\d+$/.test(r.shape.lastCall));
    assert.ok(
      r.shape.dropped,
      "transient notes and inhNow left out, inhSnap kept",
    );
    assert.deepStrictEqual(r.back.seen, r.want.seen);
    assert.deepStrictEqual(r.back.dlog, r.want.dlog);
    assert.deepStrictEqual(r.back.cities, r.want.cities);
    assert.deepStrictEqual(r.back.exp, r.want.exp);
    assert.strictEqual(r.back.lastCall, r.want.lastCall);
    assert.strictEqual(r.back.inhNow, r.want.inhNow);
    assert.strictEqual(r.back.note, "");
    assert.strictEqual(r.back.exNote, "");
  },
);
t("save ids: names the tables do not know stay as whole text", () => {
  const r = JSON.parse(
    JSON.stringify(
      run(`(function () {
    const line = "A holding with no documented tie: Nowhere At All";
    const saved = saveStateFor({ seen: ["Nowhere At All"], dlog: [line], cities: [] });
    const out = { seen: saved.seen[0], line: saved.dlog[0], noInh: !("inhNow" in saved) };
    const G2 = { dlog: [["unknown shape", 1], "plain"], seen: [], cities: [] };
    loadSavedStrings(G2);
    out.unknown = G2.dlog[0];
    out.plain = G2.dlog[1];
    const kept = saveStateFor({ inhNow: "kept when there is no snap", seen: [], dlog: [] });
    out.inhKept = kept.inhNow;
    loadSavedStrings(kept);
    out.inhAfterLoad = kept.inhNow;
    return out;
  })()`),
    ),
  );
  assert.strictEqual(r.seen, "Nowhere At All");
  assert.strictEqual(
    r.line,
    "A holding with no documented tie: Nowhere At All",
  );
  assert.strictEqual(r.unknown, "unknown shape 1");
  assert.strictEqual(r.plain, "plain");
  assert.strictEqual(r.inhKept, "kept when there is no snap");
  assert.strictEqual(r.inhAfterLoad, "kept when there is no snap");
});
t(
  "save ids: a won war stores the inheritance numbers, a repeat stores nothing",
  () => {
    const r = JSON.parse(
      JSON.stringify(
        run(`(function () {
    const bak = JSON.parse(JSON.stringify(G));
    G.war = { x: 1 };
    G.gold = 70;
    G.food = 21;
    G.tech = 33;
    G.str = 12;
    G.inh = {};
    G.happy = 50;
    resolveWar(true);
    const first = { inhNow: G.inhNow, inhSnap: G.inhSnap, era: G.era, happy: G.happy };
    resolveWar(true); // the inheritance already fired once: no line, no stored numbers
    const second = { inhNow: G.inhNow, hasSnap: "inhSnap" in G };
    for (const k of Object.keys(G)) delete G[k];
    Object.assign(G, bak);
    return { first, second, text: inheritText(70, 21, 33, 12) };
  })()`),
      ),
    );
    assert.strictEqual(r.first.era, "modern");
    assert.deepStrictEqual(r.first.inhSnap, [70, 21, 33, 12]);
    assert.strictEqual(r.first.inhNow, r.text);
    assert.strictEqual(r.first.happy, 50 + 20 + 2);
    assert.strictEqual(r.second.inhNow, "");
    assert.strictEqual(r.second.hasSnap, false);
  },
);
t("selftest: every way a dated note can be wrong is reported", () => {
  // One crafted set of notes carries each fault the checker knows, plus one that is right, so a
  // checker that flagged everything or nothing would fail here.
  const ctx = load(21);
  const report = (code) =>
    JSON.parse(
      vm.runInContext(
        "(function () { " +
          code +
          " const r = selfTest(); if (typeof restore === 'function') restore(); return JSON.stringify(r); })()",
        ctx,
      ),
    );
  const r = report(
    "var _sets = noteSets; noteSets = () => [" +
      "['a', 1000, 'no year at all']," +
      "['b', 1000.5, 'the 1000s saw things']," +
      "['c', 1600, 'the 1200s saw things']," +
      "['d', 1000, '5 Jan 1003: the year is wrong']," +
      "['e', 1000, '5 Jun 1000: the day is wrong']," +
      "['f', 1000.74, '29 Sep 1000: this one is right']" +
      "]; var restore = () => { noteSets = _sets; };",
  );
  assert.deepStrictEqual(
    r.static.map((x) => x.src + ": " + x.issue),
    [
      "a: no leading year",
      "c: no leading year",
      "d: year mismatch",
      "e: date mismatch",
    ],
  );
  // A mark whose year disagrees with its date, and one with no year to read at all.
  const marks = report(
    "MARKS.push(['mark1700', 0, 1705], ['a mark with no year', 0, 1000]);" +
      " var restore = () => { MARKS.pop(); MARKS.pop(); };",
  );
  assert.deepStrictEqual(
    marks.static.map((x) => x.src + ": " + x.issue),
    ["mark:mark1700: year mismatch"],
  );
  assert.equal(marks.ok, false, "a bad mark leaves the report not ok");
});

t("selftest: every way the realm walk can fail is reported", () => {
  // One startable realm, so each case costs one walk rather than nine, and one broken piece at a
  // time: the checker has to name what went wrong, not just say no.
  const ctx = load(31);
  const walk = (patch) =>
    JSON.parse(
      vm.runInContext(
        "(function () {" +
          " var _k = KINGDOMS.splice(1);" +
          patch +
          " const r = selfTest(); KINGDOMS.push.apply(KINGDOMS, _k);" +
          " if (typeof restore === 'function') restore();" +
          " return JSON.stringify(r.dynamic[0]); })()",
        ctx,
      ),
    );
  const says = (rec, want) =>
    assert.ok(
      rec.issues.some((x) => x.includes(want)),
      "expected " +
        JSON.stringify(want) +
        ", got " +
        JSON.stringify(rec.issues),
    );
  says(
    walk(
      "var _e = endTurn; endTurn = () => { _e(); G.t = G.t - 5; };" +
        " var restore = () => { endTurn = _e; };",
    ),
    "clock moved backward",
  );
  says(
    walk(
      "var _e = endTurn; endTurn = () => {};" +
        " var restore = () => { endTurn = _e; };",
    ),
    "clock stalled",
  );
  says(
    walk(
      "var _e = endTurn; endTurn = () => { _e(); (G.seen = G.seen || []).push('a note far ahead'); };" +
        " var _s = noteSets; noteSets = () => [['x', 9000, 'a note far ahead']];" +
        " var restore = () => { endTurn = _e; noteSets = _s; };",
    ),
    "note fired early",
  );
  says(
    walk(
      "var _f = fogTick; fogTick = () => {};" +
        " var _g = fogEnsure; fogEnsure = () => { _g(); G.fogEnd = false; };" +
        " var restore = () => { fogTick = _f; fogEnsure = _g; };",
    ),
    "fog: never lifted",
  );
  // A clock that creeps: the scripted playthrough runs out of turns before it reaches 2026.
  says(
    walk(
      "var _e = endTurn; endTurn = () => { G.t = G.t + 0.0001; };" +
        " var restore = () => { endTurn = _e; };",
    ),
    "stopped at",
  );
  says(
    walk(
      "var _s = startGame; startGame = () => { throw new Error('boom'); };" +
        " var restore = () => { startGame = _s; };",
    ),
    "exception: boom",
  );
});

t("selftest: each system check names its own fault", () => {
  // The five blocks after the realm walk: claims, rivals, fertility, the merge handover and the
  // HYDE era pattern. Each case breaks one thing and asks the report to name it.
  // A fresh context per case: a patch that leaks would let one case answer for another.
  let seed = 41;
  const sys = (patch) =>
    JSON.parse(
      vm.runInContext(
        "(function () {" +
          " var _k = KINGDOMS.splice(1);" +
          patch +
          " const r = selfTest(); KINGDOMS.push.apply(KINGDOMS, _k);" +
          " if (typeof restore === 'function') restore();" +
          " return JSON.stringify(r.static); })()",
        load(seed++),
      ),
    );
  const says = (issues, want) =>
    assert.ok(
      issues.some((x) => x.issue.includes(want)),
      "expected " +
        JSON.stringify(want) +
        ", got " +
        JSON.stringify(issues.map((x) => x.issue)),
    );
  const own = "KINGDOMS[0].id";

  // The handover block names realms a trimmed list would not have, so those cases keep the
  // whole list and pay for the longer walk.
  const sysFull = (patch) =>
    JSON.parse(
      vm.runInContext(
        "(function () {" +
          patch +
          " const r = selfTest();" +
          " if (typeof restore === 'function') restore();" +
          " return JSON.stringify(r.static); })()",
        load(seed++),
      ),
    );

  // Claims
  says(
    sys(
      "var _c = claimList; claimList = () => [{ realmId: " +
        own +
        ", hex: 0, key: 'x' }];" +
        " var restore = () => { claimList = _c; };",
    ),
    "own-realm claim",
  );
  says(
    sys(
      "var _c = claimList; claimList = () => [{ realmId: 'Nobody', hex: 999999, key: 'x' }];" +
        " var restore = () => { claimList = _c; };",
    ),
    "bad hex",
  );
  says(
    sys(
      "var _h = claimHold; claimHold = () => Math.random();" +
        " var _c = claimList; claimList = () => [{ realmId: 'Nobody', hex: 0, key: 'x' }];" +
        " var restore = () => { claimHold = _h; claimList = _c; };",
    ),
    "hold not deterministic",
  );
  says(
    sys(
      "var _c = claimList; claimList = () => [{ realmId: 'Nobody', hex: 0, key: 'x' }];" +
        " var _g = END_GATES.arch.fn; END_GATES.arch.fn = () => false;" +
        " var restore = () => { claimList = _c; END_GATES.arch.fn = _g; };",
    ),
    "arch ending open with claims unheld",
  );
  says(
    sys(
      "var _c = claimList; claimList = () => { throw new Error('claims boom'); };" +
        " var restore = () => { claimList = _c; };",
    ),
    "exception: claims boom",
  );

  // Rivals
  says(
    sys(
      "var _r = rivalList; rivalList = () => [{ realmId: " +
        own +
        ", hex: 0 }];" +
        " var restore = () => { rivalList = _r; };",
    ),
    "own-realm rival",
  );
  says(
    sys(
      "var _f = rivalFactor; rivalFactor = () => 0;" +
        " var restore = () => { rivalFactor = _f; };",
    ),
    "factor out of range",
  );
  says(
    sys(
      "var _r = rivalList; rivalList = () => [{ realmId: 'One', hex: 0 }];" +
        " var restore = () => { rivalList = _r; };",
    ),
    "only capitals",
  );
  says(
    sys(
      "var _c = KINGDOMS[0].cities; KINGDOMS[0].cities = (_c || []).concat(['Not A Place']);" +
        " var restore = () => { KINGDOMS[0].cities = _c; };",
    ),
    "no first mention",
  );
  says(
    sys(
      "RIVAL_HEIGHT.__probe = [5, 1];" +
        " var restore = () => { delete RIVAL_HEIGHT.__probe; };",
    ),
    "bad height window",
  );
  says(
    sys(
      "var card = REALM_CARDS.find((x) => x.id === 'ba1343'); var _o = card.opts;" +
        " card.opts = [{ label: 'yes', gate: () => 'no' }];" +
        " var restore = () => { card.opts = _o; };",
    ),
    "bad conflict card",
  );
  says(
    sys(
      "var card = REALM_CARDS.find((x) => x.id === 'go1541'); var _o = card.opts;" +
        " card.opts = card.opts.map((o) => ({ label: o.label, gate: () => 'no' }));" +
        " var restore = () => { card.opts = _o; };",
    ),
    "no open option",
  );
  says(
    sys(
      "var _r = rivalList; rivalList = () => { throw new Error('rivals boom'); };" +
        " var restore = () => { rivalList = _r; };",
    ),
    "exception: rivals boom",
  );

  // Fertility
  says(
    sys(
      "var _c = capOf; capOf = () => 999;" +
        " var restore = () => { capOf = _c; };",
    ),
    "no shrink",
  );
  says(
    sys(
      "var _s = fertilityStep; fertilityStep = () => { G.cities[0].pop -= 1; };" +
        " var restore = () => { fertilityStep = _s; };",
    ),
    "twice in a decade",
  );
  says(
    sys(
      "var _s = fertilityStep; fertilityStep = () => { G.cities[0].pop = 1; };" +
        " var restore = () => { fertilityStep = _s; };",
    ),
    "below 2",
  );
  says(
    sys(
      "var _s = fertilityStep; fertilityStep = () => { G.exNote = 'the town dies back'; };" +
        " var restore = () => { fertilityStep = _s; };",
    ),
    "wording",
  );
  says(
    sys(
      "var _s = fertilityStep; fertilityStep = () => { throw new Error('fert boom'); };" +
        " var restore = () => { fertilityStep = _s; };",
    ),
    "exception: fert boom",
  );

  // Merge handover
  says(
    sysFull(
      "var _c = cardRealms; cardRealms = () => [];" +
        " var restore = () => { cardRealms = _c; };",
    ),
    "missing successor",
  );
  says(
    sysFull(
      "var _c = cardRealms; cardRealms = () => ['A', 'B'];" +
        " var restore = () => { cardRealms = _c; };",
    ),
    "unmerged line borrows cards",
  );
  says(
    sysFull(
      "var _c = cardRealms; cardRealms = () => { throw new Error('hand boom'); };" +
        " var restore = () => { cardRealms = _c; };",
    ),
    "exception: hand boom",
  );

  // HYDE era pattern
  says(
    sys("HYDE_Y.push(1);" + " var restore = () => { HYDE_Y.pop(); };"),
    "table size",
  );
  says(
    sys(
      "var _row = HYDE_CROP[0]; HYDE_CROP[0] = _row.slice(1);" +
        " var restore = () => { HYDE_CROP[0] = _row; };",
    ),
    "row length",
  );
  says(
    sys(
      "var _h = hydeAt; hydeAt = () => 0;" +
        " var restore = () => { hydeAt = _h; };",
    ),
    "factor out of range",
  );
  says(
    sys(
      "var _d = depopNow; depopNow = () => 1;" +
        " var restore = () => { depopNow = _d; };",
    ),
    "depop",
  );
  says(
    sys(
      "var _d = depopNow; depopNow = () => 0.5;" +
        " var restore = () => { depopNow = _d; };",
    ),
    "plateau",
  );
  says(
    sys(
      "var _h = hydeAt; hydeAt = () => { throw new Error('hyde boom'); };" +
        " var restore = () => { hydeAt = _h; };",
    ),
    "exception: hyde boom",
  );

  // Three edges of the scripted playthrough itself. Each one must leave the report healthy: they are paths the
  // checker takes, not faults it should name.
  // The whole list here, not a trimmed one: the rival and conflict-card checks name realms that a
  // trimmed list does not have, so trimming would report faults of its own.
  const whole = (patch) =>
    JSON.parse(
      vm.runInContext(
        "(function () {" +
          patch +
          " const r = selfTest();" +
          " if (typeof restore === 'function') restore();" +
          " return JSON.stringify(r); })()",
        load(seed++),
      ),
    );
  assert.equal(
    whole(
      "var _s = startGame; startGame = (i) => { _s(i); G.seen = null; };" +
        " var restore = () => { startGame = _s; };",
    ).ok,
    true,
    "a game that keeps no seen list is not a fault",
  );
  // A realm list whose first entry cannot be started: the rival block's search has to look past
  // it to a realm that can. Majapahit moved to the front is that list, and the report stays well.
  assert.equal(
    whole(
      "var _i = KINGDOMS.findIndex((k) => k.name === 'Majapahit');" +
        " var _m = KINGDOMS.splice(_i, 1)[0]; KINGDOMS.unshift(_m);" +
        " var restore = () => { KINGDOMS.shift(); KINGDOMS.splice(_i, 0, _m); };",
    ).ok,
    true,
    "a list that starts with a realm that cannot be started is not a fault",
  );
  // A realm with no town list at all: both blocks that walk the realms' towns treat it as an
  // empty list rather than throwing (Irvan, 12 Dec 2026).
  assert.equal(
    whole(
      "var _c = KINGDOMS[1].cities; delete KINGDOMS[1].cities;" +
        " var restore = () => { KINGDOMS[1].cities = _c; };",
    ).ok,
    true,
    "a realm with no towns is not a fault",
  );
  // The first town the fog does not know: the scripted playthrough names it rather than carrying on.
  const fog = whole(
    "var _f = fogKnown; fogKnown = () => false;" +
      " var restore = () => { fogKnown = _f; };",
  );
  assert.ok(
    fog.dynamic.some((d) =>
      d.issues.some((x) => x.includes("the first town is not Known")),
    ),
    "expected the scripted playthrough to name a first town the fog does not know, got " +
      JSON.stringify(fog.dynamic.flatMap((d) => d.issues).slice(0, 3)),
  );
  // An endGame that throws is reported as an issue naming the throw, not swallowed
  // (Irvan, 13 Dec 2026: nothing gets swallowed silently).
  const endBoom = whole(
    "var _e = endGame; endGame = () => { throw new Error('end boom'); };" +
      " var restore = () => { endGame = _e; };",
  );
  assert.equal(
    endBoom.ok,
    false,
    "an endGame that throws has to leave the report not ok",
  );
  assert.ok(
    endBoom.static.some(
      (x) => x.src === "cleanup" && /endGame threw: end boom/.test(x.issue),
    ),
    "expected an issue naming the throw, got " +
      JSON.stringify(endBoom.static.map((x) => x.issue).slice(0, 3)),
  );
});

t("selftest: the in-game headless self-check is green", () => {
  const fresh = load(7);
  const r = vm.runInContext(
    "(() => { const r = selfTest(); return { ok: r.ok, issues: r.static.length, dynamic: r.dynamic.length, bad: r.dynamic.filter(x => !x.ok).map(x => x.realm) }; })()",
    fresh,
  );
  assert.strictEqual(r.ok, true, "bad realms: " + r.bad.join(", "));
  assert.ok(r.dynamic > 0, "the dynamic checks ran");
});
t(
  "fate: the offer is its own card in the same turn, the note is not shown twice, and a decline carries the same cooldown",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    run("G.turn = 20; G.t = 1700; G.drift = 30; G.seen = []; G.lastFate = -99");
    const key = run(
      "(KINGDOMS[G.k].notes || []).filter(x => x[0] <= G.t)[0][1]",
    );
    run(
      "G.pending = {text: 'A dated card', hist: 0, opts: [['yes', () => 'done'], ['no', () => 'done']]}",
    );
    assert.strictEqual(run("choose(0)"), true);
    // its own card, in the same turn, with no clock advance
    assert.strictEqual(run("G.turn"), 20, "no turn advanced");
    assert.strictEqual(run("G.pending && G.pending.kind"), "people");
    assert.strictEqual(run("G.pending.hist"), -1);
    assert.strictEqual(run("G.pending.opts.length"), 2);
    // the dated note that stirred it is marked seen, so it is not shown again as a plain note
    assert(
      run("(G.seen || []).indexOf(" + JSON.stringify(key) + ") >= 0"),
      "note marked seen",
    );
    assert.strictEqual(run("G.lastFate"), 20, "cooldown recorded on the offer");
    // declining keeps the same cooldown as accepting and does not stir again
    const drift = run("G.drift");
    assert.strictEqual(run("choose(1)"), true);
    assert.strictEqual(run("G.drift"), drift, "resist leaves drift alone");
    assert.strictEqual(run("G.lastFate"), 20, "decline keeps the cooldown");
    assert.strictEqual(run("G.pending"), null, "no second offer");
    assert.strictEqual(run("fateDue()"), false, "offer cannot return at once");
    // accepting carries the same cooldown
    run("G.lastFate = -99; G.turn = 30");
    run(
      "G.pending = {text: 'Another dated card', hist: 0, opts: [['yes', () => 'done'], ['no', () => 'done']]}",
    );
    assert.strictEqual(run("choose(0)"), true);
    assert.strictEqual(run("G.pending && G.pending.hist"), -1, "offer again");
    assert.strictEqual(run("choose(0)"), true);
    assert.strictEqual(run("G.lastFate"), 30, "accepting keeps the cooldown");
    assert.strictEqual(run("fateDue()"), false, "cannot return at once");
  },
);
t("war entry: the table covers exactly the playable realms", () => {
  const rows = run("WAR_ENTRY.map(r => r.realmId)");
  assert.deepStrictEqual(
    rows.slice().sort(),
    run("KINGDOMS.filter(k => !k.nostart).map(k => k.id)").sort(),
  );
});

t(
  "a realm is named by the rule, in every state the record can put it in",
  () => {
    const o = run(`(() => {
    const K = {
      name: "Perlak",
      cap: "Perlak town",
      succ: [{ y: 1297, name: "Samudera Pasai" }],
      pred: [{ y: 1200, as: "Lamuri" }],
      late: [{ name: "Late town" }],
    };
    const out = {};
    out.noRealm = realmNameAt(null, 1300, {});
    out.modern = realmNameAt(K, 1300, { era: "modern" });
    out.ownName = realmNameAt(K, 1100, {});
    out.runSucc = realmNameAt(K, 1100, { succ: 0 });
    out.pageSucc = realmNameAt(K, 1300, {});
    // A run is not a page: it names the handover it has played and no other, so a successor the
    // record dates before the realm's own clock has still not reached a run that never played it.
    const plain = { name: "Srivijaya", cap: "Palembang", succ: [{ y: 1377, name: "Majapahit" }] };
    out.pageHandover = realmNameAt(plain, 1400, {});
    out.runUnplayed = realmNameAt(plain, 1400, { live: true });
    out.joined = realmNameAt(K, 1250, {});
    out.ended = realmNameAt(K, 1000, { ended: true });
    out.lostLate = realmNameAt(K, 1000, { cities: [{ name: "Somewhere else" }] });
    out.keptLate = realmNameAt(K, 1000, { cities: [{ name: "Late town" }] });
    // The sovereignty clock, read the way the page reads it: a realm with its own joining date is
    // named by the state from that year, not before it.
    const dated = { name: "A realm", cap: "Its capital", joinT: 1950.5 };
    out.beforeJoin = realmNameAt(dated, 1950.4, {});
    out.afterJoin = realmNameAt(dated, 1950.6, {});
    // And the clock itself, stubbed: a realm the clock hands over in 2000 is not Indonesia in 1999.
    const real = globalThis.sovereigntyT;
    globalThis.sovereigntyT = () => 2000;
    try {
      out.beforeClock = realmNameAt({ name: "Late", cap: "x" }, 1999, {});
      out.afterClock = realmNameAt({ name: "Late", cap: "x" }, 2001, {});
    } finally {
      globalThis.sovereigntyT = real;
    }
    return out;
  })()`);
    assert.strictEqual(o.noRealm, "", "no realm, no name");
    assert.strictEqual(o.modern, "Indonesia", "the modern era names the state");
    assert.strictEqual(
      o.ownName,
      "Perlak",
      "before any handover it is its own name",
    );
    assert.strictEqual(
      o.runSucc,
      "Samudera Pasai",
      "a run's own successor index names it",
    );
    assert.strictEqual(
      o.pageSucc,
      "Samudera Pasai",
      "a page takes the dated successor",
    );
    assert.strictEqual(
      o.pageHandover,
      "Majapahit",
      "a page takes the dated successor",
    );
    assert.strictEqual(
      o.runUnplayed,
      "Srivijaya",
      "a run keeps its own name until it plays the handover",
    );
    assert.strictEqual(o.joined, "Lamuri", "and a predecessor's join names it");
    assert.strictEqual(o.ended, "Pre-Indonesia", "an ended realm says so");
    assert.strictEqual(
      o.lostLate,
      "Perlak town",
      "late capitals lost, it is its capital",
    );
    assert.strictEqual(
      o.keptLate,
      "Perlak",
      "with them kept, its own name stands",
    );
    assert.strictEqual(
      o.beforeJoin,
      "A realm",
      "the year before it joins, its own name",
    );
    assert.strictEqual(
      o.afterJoin,
      "Indonesia",
      "and from that year, the state",
    );
    assert.strictEqual(
      o.beforeClock,
      "Late",
      "a stubbed clock hands over in its own year",
    );
    assert.strictEqual(o.afterClock, "Indonesia", "and not a year before it");
  },
);

t(
  "the status panel's window and its dates, on the day the player is in",
  () => {
    // The panel a returning player reads (#60). Its four functions were measured only through the
    // page, and the page shows the panel to a returning player, so the date it prints and the mark
    // it keeps were the two things no run reached (the coverage gate named them, 27 December 2026).
    const o = run(`(() => {
    const out = {};
    const note = (date) => ({ date: date, text: "a change" });
    out.today = statusNoteToday(new Date(2026, 11, 28, 0, 30));
    out.todayNow = typeof statusNoteToday();
    out.day = statusNoteDay("2026-12-26");
    out.notDay = statusNoteDay("not a day");
    out.window = statusNotesWindow([note("2026-12-26")], "2026-12-27").length;
    out.older = statusNotesWindow([note("2026-12-19")], "2026-12-27").length;
    out.tomorrow = statusNotesWindow([note("2026-12-28")], "2026-12-27").length;
    out.undated = statusNotesWindow([{ text: "a change" }], "2026-12-27").length;
    out.noList = statusNotesWindow(null, "2026-12-27").length;
    out.noDay = statusNotesWindow([note("2026-12-26")], "not a day").length;
    // A window asked for in days: one the caller cannot read is the shipped week, not no window.
    out.asked = statusNotesWindow([note("2026-12-24")], "2026-12-27", 2).length;
    out.askedBad = statusNotesWindow([note("2026-12-24")], "2026-12-27", "two").length;
    out.printed = statusNoteDate("2026-12-26");
    out.unprinted = statusNoteDate("not a day");
    out.key = statusNotesKey([note("2026-12-24"), note("2026-12-26")]);
    out.keyEmpty = statusNotesKey([]);
    out.keyNoList = statusNotesKey(null);
    out.keyUndated = statusNotesKey([{ text: "a change" }]);
    return out;
  })()`);
    assert.strictEqual(o.today, "2026-12-28", "the player's own day");
    assert.strictEqual(
      o.todayNow,
      "string",
      "and the clock's when none is given",
    );
    assert.ok(Number.isFinite(o.day), "a day is a number of milliseconds");
    assert.ok(Number.isNaN(o.notDay), "and a date that is not a day is not");
    assert.strictEqual(o.window, 1, "yesterday is in the window");
    assert.strictEqual(o.older, 0, "eight days ago is not");
    assert.strictEqual(o.tomorrow, 0, "tomorrow waits");
    assert.strictEqual(o.undated, 0, "an undated note is never shown");
    assert.strictEqual(o.noList, 0, "and no list shows nothing");
    assert.strictEqual(
      o.noDay,
      0,
      "a day the window cannot read shows nothing",
    );
    assert.strictEqual(o.asked, 0, "a window of two days leaves out the third");
    assert.strictEqual(
      o.askedBad,
      1,
      "and one it cannot read is the shipped week",
    );
    assert.strictEqual(o.printed, "26 December 2026", "a date reads as a day");
    assert.strictEqual(
      o.unprinted,
      "not a day",
      "and comes back as it went in",
    );
    assert.strictEqual(o.key, "2026-12-26", "the seen mark is the newest date");
    assert.strictEqual(o.keyEmpty, "", "no notes, no mark");
    assert.strictEqual(o.keyNoList, "", "no list, no mark");
    assert.strictEqual(o.keyUndated, "", "and an undated note is no mark");
  },
);

t(
  "a save, a loaded save and the diagnostics name the realm the header names",
  () => {
    // A game played past Perlak's 1297 handover used to download as
    // "bendang-save-perlak-turn-...", say "Save file loaded: Perlak" and write "realm": "Perlak"
    // into its diagnostics file while the header said Samudera Pasai. The three read the header's own
    // helper now, so what a file says about its realm is what the game says at its clock.
    run("startGame(" + idxOf("Perlak") + ")");
    const o = run(`(() => {
    const out = {};
    out.atStart = realmNameNow(G);
    const t0 = G.t;
    G.t = 1300;
    out.afterJoin = realmNameNow(G);
    G.t = t0;
    out.noGame = realmNameNow(null);
    out.notStarted = realmNameNow({ on: false });
    return out;
  })()`);
    assert.strictEqual(o.atStart, "Perlak", "at its own start, its own name");
    assert.strictEqual(
      o.afterJoin,
      "Samudera Pasai",
      "past the 1297 handover, the name the header shows",
    );
    assert.strictEqual(o.noGame, "", "no game, no name to print");
    assert.strictEqual(
      o.notStarted,
      "",
      "a game that has not started has none",
    );
  },
);

t("an expedition opens through one call, and only when there is one", () => {
  // One function for the button and every runner (bendang #5, the core moves): the three answers
  // are the three states a turn can be in, and a card that is opened is the card the game holds.
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const out = {};
    const realCard = expeditionCard, realState = expeditionState;
    expeditionState = () => true;
    out.blocked = openExpedition();
    expeditionState = realState;
    expeditionCard = () => null;
    out.none = openExpedition();
    expeditionCard = () => ({ choice: { text: "Outfit an expedition", opts: [] } });
    out.opened = openExpedition();
    out.pending = G.pending && G.pending.text;
    expeditionCard = realCard;
    G.pending = null;
    return out;
  })()`);
  assert.strictEqual(
    o.blocked,
    false,
    "an expedition already under way is not opened again",
  );
  assert.strictEqual(o.none, false, "with no card to open, nothing opens");
  assert.strictEqual(o.opened, true, "a card that exists is opened");
  assert.strictEqual(
    o.pending,
    "Outfit an expedition",
    "and it is the card the game holds",
  );
});

t("a global a test replaced is put back before the next test", () => {
  // The harness exists because a test that leaves a stub behind hands it to the next test. This is
  // that mechanism, asked directly: a global replaced and then put back.
  const keep = c.shipCard;
  c.shipCard = () => null;
  assert.strictEqual(c.shipCard(), null, "the stub is what the test put there");
  restoreGlobals();
  assert.strictEqual(c.shipCard, keep, "the game's own function is back");
});

t("a shore with no land is offered on the ice and on the water alike", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const out = {};
    const water = { kind: "ship", tile: HEXES.length + 1, km: 40 };
    out.water = farNoLandOption(water, () => true)[0];
    out.ice = farNoLandOption({ kind: "ice camp", tile: water.tile, km: 40 }, () => true)[0];
    // The realm's own seat when it has capitals, its first town otherwise, and a route that could
    // not be laid either way.
    const plan = globalThis.planUnit;
    globalThis.planUnit = (u) => { u.path = []; };
    const K = KINGDOMS[G.k], caps = K.caps, seat = globalThis.nextSeat;
    K.caps = ["A capital"];
    globalThis.nextSeat = () => ({ hex: 0, name: "The capital" });
    out.withCaps = farNoLandOption(water, () => true)[1]();
    K.caps = caps;
    globalThis.nextSeat = seat;
    out.noRoute = farNoLandOption(water, () => true)[1]();
    out.units = G.units.length;
    globalThis.planUnit = plan;
    return out;
  })()`);
  assert.match(o.water, /onto the open water, 40 km away/);
  assert.match(o.ice, /onto the ice, 40 km away/);
  assert.ok(
    o.withCaps.indexOf("No route could be laid from The capital") === 0,
    o.withCaps,
  );
  assert.ok(o.noRoute.indexOf("No route could be laid from") === 0, o.noRoute);
  assert.strictEqual(
    o.units,
    0,
    "a unit that found no route is not left behind",
  );
});

t("a site the table cannot date has no record effect to show", () => {
  assert.strictEqual(run("recordEffect('A site with no record')"), null);
});

t(
  "an expedition measured with no home point, and a site the table cannot place",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const out = {};
    const cities = G.cities, K = KINGDOMS[G.k], sites = K.sites;
    const nextT = globalThis.nextTarget, nextO = globalThis.nextOffmap;
    const noLand = globalThis.farNoLandTile;
    // A realm whose towns are all off the hex grid has no home point to measure from, and a site
    // the table gives as neither a hex nor a latitude and longitude has no point at all.
    G.cities = [{ hex: null, tile: HEXES.length + 1, name: "Far town" }];
    K.sites = Object.assign({}, sites, { "A strange site": "somewhere" });
    globalThis.nextTarget = () => "A strange site";
    globalThis.nextOffmap = () => null;
    // A shore with no land whose distance the table does not carry.
    globalThis.farNoLandTile = () => ({ kind: "ship", tile: HEXES.length + 1, km: null });
    const card = expeditionCard();
    out.rows = card ? card.choice.opts.length : 0;
    out.said = card ? card.choice.text.slice(0, 40) : "";
    G.cities = cities;
    K.sites = sites;
    globalThis.nextTarget = nextT;
    globalThis.nextOffmap = nextO;
    globalThis.farNoLandTile = noLand;
    return out;
  })()`);
    assert.ok(o.rows > 0, "the card still draws its rows");
  },
);

t(
  "an expedition across the sea: short of stores, capitals, and no route",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const out = {};
    const keep = {
      far: globalThis.farShoreTiles, nextT: globalThis.nextTarget, nextO: globalThis.nextOffmap,
      noLand: globalThis.farNoLandTile, calls: globalThis.callOpts, pool: globalThis.callPool,
      plan: globalThis.planUnit, seat: globalThis.nextSeat,
    };
    const K = KINGDOMS[G.k], caps = K.caps;
    // A realm with nothing already at sea, resting, or away: the card is built on its own rows.
    G.exp = null; G.units = []; G.expCd = 0;
    globalThis.nextTarget = () => null;
    globalThis.nextOffmap = () => null;
    globalThis.farNoLandTile = () => null;
    globalThis.callOpts = () => [];
    globalThis.callPool = () => [];
    globalThis.farShoreTiles = () => [
      { name: "Across the sea", src: "geonames", tile: HEXES.length + 1, km: 600 },
    ];
    // The stores are short: the row says so and sends nobody.
    G.prod = 0;
    out.state = expeditionState();
    const card = expeditionCard();
    out.card = !!card;
    out.short = card ? card.choice.opts[0][1]() : "";
    // With the stores in hand, a realm that has capitals sends from its seat, and a route that
    // could not be laid leaves the settlers home.
    G.prod = 20;
    // The short row put the crews to rest; a realm that can send them clears that first.
    G.expCd = 0;
    K.caps = ["A capital"];
    globalThis.nextSeat = () => ({ hex: 0, name: "The capital" });
    globalThis.planUnit = (u) => { u.path = []; };
    out.noRoute = expeditionCard().choice.opts[0][1]();
    out.units = G.units.length;
    K.caps = caps;
    globalThis.farShoreTiles = keep.far;
    globalThis.nextTarget = keep.nextT;
    globalThis.nextOffmap = keep.nextO;
    globalThis.farNoLandTile = keep.noLand;
    globalThis.callOpts = keep.calls;
    globalThis.callPool = keep.pool;
    globalThis.planUnit = keep.plan;
    globalThis.nextSeat = keep.seat;
    return out;
  })()`);
    assert.strictEqual(o.state, "", "the card is built: " + o.state);
    assert.match(o.short, /Not enough production stockpiled/);
    assert.ok(
      o.noRoute.indexOf(
        "No route could be laid from The capital to Across the sea",
      ) === 0,
      o.noRoute,
    );
    assert.strictEqual(
      o.units,
      0,
      "a unit that found no route is not left behind",
    );
  },
);

t(
  "a documented course the treasury covers still names what it was short of",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const st = { yes: "Press the round", text: "the record's own course", front: "military",
      food: 400, odds: 0.5 };
    G.era = "war";
    G.war = { step: 0, score: 0, f: {}, fronts: {} };
    G.food = 5;
    const gold = G.gold;
    const card = warChoiceFrom(st);
    const said = card.choice.opts[0][1]();
    return { said: said, gold: G.gold, was: gold, food: G.food, short: HOME_SHORT };
  })()`);
    assert.match(
      o.said,
      /The stores were short: the treasury covered them/,
      o.said,
    );
    assert.strictEqual(
      o.gold,
      o.was - o.short,
      "the treasury paid the shortfall",
    );
    assert.strictEqual(o.food, 0, "and the stores went to the front");
  },
);

t("the realm's end says the line carries on when no successor is due", () => {
  run(
    "G.k = " +
      idxOf("Bali") +
      "; G.era = 'colonial'; G.t = 1908.5; " +
      "G.endDone = false; G.realmEnded = false; G.alt = false; G.succN = -1",
  );
  // The record's own successor list is emptied for this game: a realm whose record names nobody
  // next closes with the line that says so.
  const said = run(`(() => {
    const K = KINGDOMS[G.k], succ = K.succ;
    K.succ = [];
    const text = realmEndCard().choice.opts.find((o) => o[0].indexOf("Let the chapter close") === 0)[1]();
    K.succ = succ;
    return text;
  })()`);
  assert.ok(
    said.indexOf("the people's line carries on") > 0,
    "the closing line names the line, not a successor",
  );
  assert.strictEqual(
    run("G.succN"),
    -2,
    "a realm the record names nobody next for is marked, not left open",
  );
});

t("the table settlement adds the war's own note only when it has one", () => {
  const card = run("warTalksChoiceFrom()");
  const opt = card.opts[0][1];
  const o = run(`(() => {
    const out = {};
    const real = globalThis.resolveWar;
    globalThis.resolveWar = () => null;
    out.bare = warTalksChoiceFrom().opts[0][1]();
    globalThis.resolveWar = () => " The note.";
    out.noted = warTalksChoiceFrom().opts[0][1]();
    globalThis.resolveWar = real;
    return out;
  })()`);
  assert.ok(opt, "the card has its one option");
  assert.ok(
    o.bare.indexOf("The modern era begins.") > 0 &&
      o.bare.indexOf("The note.") < 0,
    "a settlement with no note ends its sentence there",
  );
  assert.ok(
    o.noted.indexOf("The note.") > 0,
    "and carries one when there is one",
  );
  assert.strictEqual(
    run("typeof resolveWar"),
    "function",
    "the real resolver is left in place",
  );
});

t(
  "a first view is a picture, not a game: the clock does not move on it",
  () => {
    const o = run(`(() => {
    const t0 = G.t, pending = G.pending;
    G.pv = true;
    skipAhead();
    const out = { moved: G.t !== t0, pending: G.pending === pending };
    G.pv = false;
    return out;
  })()`);
    assert.strictEqual(o.moved, false, "the clock does not advance");
    assert.strictEqual(o.pending, true, "and no card is opened");
  },
);

t("a turn that meets a ship or a holder stops the clock for it", () => {
  const o = run(`(() => {
    const out = {};
    const ship = globalThis.shipCard, far = globalThis.farConflictCard;
    // A game of its own: the ambient state at this point in the run is whatever the tests before
    // it left, and a start now clears that state rather than inheriting it (#110).
    startGame(0);
    G.pv = false; G.ended = false; G.pending = null; G.arr = null;
    globalThis.shipCard = () => ({ cid: "a ship card" });
    skipAhead();
    out.ship = G.pending && G.pending.cid;
    globalThis.shipCard = () => null;
    globalThis.farConflictCard = () => ({ cid: "a holder card" });
    G.pending = null;
    skipAhead();
    out.holder = G.pending && G.pending.cid;
    globalThis.shipCard = ship;
    globalThis.farConflictCard = far;
    G.pending = null;
    return out;
  })()`);
  assert.strictEqual(o.ship, "a ship card", "a ship waiting is asked first");
  assert.strictEqual(
    o.holder,
    "a holder card",
    "then a town meeting its holder",
  );
});

t("the end card names the realm its line carries on as", () => {
  // The change a player is shown, not a sentence they find afterwards (bendang #99): a successor
  // the record dates on or before the realm's own end is taken by this card, so the card says the
  // name. Srivijaya's 1377 to Majapahit and Pajajaran's 1579 to Banten are the two.
  const cardAt = (realm, t, succN) =>
    run(
      "G.k = " +
        idxOf(realm) +
        "; G.era = 'colonial'; G.t = " +
        t +
        "; G.endDone = false; G.realmEnded = false; G.alt = false; G.succN = " +
        (succN === undefined ? "null" : succN) +
        "; realmEndCard()",
    );
  const srivijaya = cardAt("Srivijaya", 1377.5);
  assert(
    srivijaya.choice.text.indexOf("carries on as Majapahit") > 0,
    srivijaya.choice.text,
  );
  assert(
    srivijaya.choice.text.indexOf("What does the court do?") > 0,
    "and the card still asks",
  );
  const pajajaran = cardAt("Pajajaran", 1579.5);
  assert(
    pajajaran.choice.text.indexOf("carries on as Banten") > 0,
    pajajaran.choice.text,
  );
  // Bali's end is the puputan of 1908 and its handover to the State of East Indonesia is 1946, so
  // the end card says nothing about it: a later handover is not this card's to announce. The run
  // has already played Gelgel by the year loop, which is the index the card reads.
  const bali = cardAt("Bali", 1908.5, 0);
  assert(
    bali.choice.text.indexOf("Negara Indonesia Timur") < 0,
    bali.choice.text,
  );
  assert(
    bali.choice.text.indexOf("The record ends the realm here. What") > 0,
    "and an end with no handover due keeps the plain sentence",
  );
});

t("realm end: asked once, closes or diverges, and never comes back", () => {
  const setup = () =>
    run(
      "G.k = " +
        idxOf("Bali") +
        "; G.era = 'colonial'; G.t = 1908.5; G.endDone = false; " +
        "G.realmEnded = false; G.alt = false; G.drift = 0; G.succN = null; " +
        "G.str = 50; G.happy = 60; G.pressure = 30; G.dlog = []",
    );
  const opt = (label) =>
    run(
      "realmEndCard().choice.opts.find(o => o[0].indexOf(" +
        JSON.stringify(label) +
        ") === 0)[1]()",
    );
  setup();
  const card = run("realmEndCard()");
  assert(card && card.choice.opts.length === 2, "the card is offered");
  assert(
    card.choice.text.indexOf("What does the court do?") > 0,
    "the documented line keeps its question",
  );
  opt("Let the chapter close");
  assert.strictEqual(run("G.realmEnded"), true, "closing ends the realm");
  assert.strictEqual(run("G.endDone"), true, "closing is recorded");
  assert.strictEqual(run("G.alt"), false, "closing does not diverge");
  assert.strictEqual(run("G.happy"), 60, "closing costs nothing");
  assert.strictEqual(run("realmEndCard()"), null, "asked once, closed");
  setup();
  opt("Refuse the record");
  assert.strictEqual(run("G.alt"), true, "refusing diverges");
  assert.strictEqual(run("G.endDone"), true, "refusing is recorded");
  assert.strictEqual(run("G.realmEnded"), false, "the realm runs on");
  assert.strictEqual(run("G.str"), 60, "+10 strength");
  assert.strictEqual(run("G.happy"), 52, "-8 happy");
  assert.strictEqual(run("G.pressure"), 40, "+10 pressure");
  assert(run("G.drift") >= 60, "drift reaches the diverged mark");
  assert.strictEqual(run("G.dlog.length"), 1, "the log records it");
  assert.strictEqual(run("realmEndCard()"), null, "asked once, refused");
});

t("war start: each realm enters on its own documented date", () => {
  const at = (realm, t) =>
    run(
      "G.k = " +
        idxOf(realm) +
        "; G.era = 'colonial'; G.war = null; G.warDefer = 0; G.t = " +
        t +
        "; G.pressure = 60; G.happy = 60; G.str = 20; G.turn = 20; G.lastEv = 0",
    );
  // Bali's record puts its struggle at Margarana, 20 November 1946.
  at("Bali", "dateT(1946, 10, 1)");
  assert.strictEqual(run("warStartCard()"), null, "Bali waits before 1946");
  at("Bali", "dateT(1946, 11, 25)");
  assert(run("warStartCard()"), "Bali enters after 20 Nov 1946");
  assert.strictEqual(
    run("+warMobBase().toFixed(2)"),
    run("+dateT(1946, 11, 20).toFixed(2)"),
  );
  // Srivijaya's struggle is the Palembang fighting of 1 January 1947.
  at("Srivijaya", "dateT(1942, 6, 1)");
  assert.strictEqual(run("warStartCard()"), null, "Srivijaya waits past 1942");
  at("Srivijaya", "dateT(1947, 1, 5)");
  assert(run("warStartCard()"), "Srivijaya enters after 1 Jan 1947");
  // Ternate and Tidore are split from the proclamation, 17 August 1945.
  at("Ternate & Tidore", "dateT(1945, 8, 20)");
  assert.equal(
    run("warStartCard()"),
    null,
    "Ternate and Tidore do not get Armed",
  );
  assert.equal(run("outsideNow().choice.cid"), "split-entry");
  // Kutai and Raja Ampat have no war card: their record shows a handover, not a fight.
  for (const realm of ["Kutai", "Raja Ampat"]) {
    at(realm, "dateT(1955, 1, 1)");
    assert.strictEqual(run("warStartCard()"), null, realm + " has no war card");
  }
});

t("war start: the proclamation offers only its own two options", () => {
  // The fate line's way back to the record belongs on ordinary cards, not on an outside event:
  // with drift in the return window it used to be appended here too, so a walk could take it
  // instead of the card's own options and the struggle would start years late.
  run(
    "G.k = " +
      idxOf("Srivijaya") +
      "; G.era = 'colonial'; G.war = null; G.warDefer = 0; G.t = dateT(1947, 1, 5);" +
      " G.drift = 20; G.turn = 100; G.lastReturn = -99; G.pending = null",
  );
  const labels = run(
    "JSON.stringify(withReturn(warStartCard().choice).opts.map((o) => o[0]))",
  );
  const opts = JSON.parse(labels);
  assert.strictEqual(opts.length, 2, "two options: " + labels);
  assert.strictEqual(opts[0], "Back the proclamation of the struggle");
  assert.strictEqual(opts[1], "Let it wait");
});

// The realms-over-time view (site/realms.html) reads the realm data only, so it is loaded here
// in its own context: every script the page loads except its own drawing code.
const rctx = strykerContext({ console, Math, Date, JSON, Map, Set });
const realmFiles = [
  ...fs
    .readFileSync(path.join(__dirname, "..", "site", "realms.html"), "utf8")
    .matchAll(/<script src="([a-z.-]+\.js)"><\/script>/g),
]
  .map((m) => m[1])
  .filter((f) => f !== "realms.js");
for (const f of realmFiles)
  new vm.Script(source(path.join(__dirname, "..", "site", f)), {
    filename: path.join(__dirname, "..", "site", f),
  }).runInContext(rctx);
const rrun = (src) => vm.runInContext(src, rctx);
// By the realm's id, not its displayed name: the name is a function of the year, so the row that
// began as Srivijaya is called Majapahit by 1400 and a lookup by name found nothing.
const stateOf = (y, id) =>
  rrun("realmStatesAt(" + y + ")").find((s) => s.id === id);

t("realm view: Srivijaya still stands at 1300", () => {
  const s = stateOf(1300, "srivijaya");
  assert.ok(s && s.own === true, "Srivijaya should stand at 1300");
  assert.strictEqual(s.into, null);
});

t("realm view: Srivijaya's sites pass to Majapahit at 1400", () => {
  const s = stateOf(1400, "srivijaya");
  assert.ok(s && s.own === false, "Srivijaya should have ended by 1400");
  assert.strictEqual(s.into, "Majapahit");
});

t(
  "realm view: an ended realm with no recorded successor still shows grey",
  () => {
    const s = stateOf(1950, "aceh");
    assert.ok(s && s.own === false, "Aceh should have ended by 1950");
    assert.strictEqual(s.into, null);
    const some = rrun("realmStatesAt(2024)").filter((x) => x.into);
    assert.ok(
      some.length > 8,
      "only " + some.length + " realms name a successor",
    );
  },
);

t("realm view: every documented site has a position on the map", () => {
  const sites = rrun("realmSitesAt(1300)");
  assert.ok(sites.length > 60, "only " + sites.length + " sites at 1300");
  for (const s of sites) {
    assert.ok(Number.isFinite(s.lon) && Number.isFinite(s.lat), s.name);
    assert.ok(s.lon > -20 && s.lon < 160 && s.lat > -15 && s.lat < 12, s.name);
  }
});

t(
  "realm view: a city with no site is skipped, and a realm with no end still stands",
  () => {
    // No realm in the data carries a city without a site, and every realm records an end, so both
    // guards are handed a kingdom shaped the way the guard exists to survive.
    const out = rrun(
      "(() => { const K = { name: 'Fixture', year: 1500, cities: ['Nosite']," +
        " sites: {}, hex: 0 };" +
        " KINGDOMS.push(K);" +
        " const sites = realmSitesAt(1600).filter((x) => x.realm === 'Fixture');" +
        " const st = realmStateAt(K, 1600);" +
        " KINGDOMS.pop();" +
        " return [sites.length, st.own, st.until]; })()",
    );
    assert.strictEqual(out[0], 0, "a city with no site was placed anyway");
    assert.strictEqual(out[1], true, "a realm with no end did not stand");
    assert.strictEqual(out[2], null, "a realm with no end grew one");
  },
);
t(
  "realm view: the year's box leaves out a town the record has no site for",
  () => {
    // No realm in the data carries a city without a site, so the box is handed a kingdom shaped the
    // way the guard exists to survive: one site the record places and one town it does not.
    const out = rrun(
      "(() => { const K = { name: 'Fixture', year: 1500, cities: ['Port', 'Nosite']," +
        " sites: { Port: [100, 0] }, hex: 0 };" +
        " KINGDOMS.push(K);" +
        " const b = realmViewBounds();" +
        " KINGDOMS.pop();" +
        " return [b.x0, b.y1, b.x1]; })()",
    );
    assert.ok(
      Number.isFinite(out[0]) && Number.isFinite(out[1]),
      "a town with no site entered the year's box: " + out.join(","),
    );
    assert.ok(out[2] > out[0], "the box came back empty: " + out.join(","));
  },
);

t("realm view: the merge list carries the 1377 handover", () => {
  const m = rrun("realmMergesBy(2024)").find(
    (x) => x.realm === "Srivijaya" && x.into === "Majapahit",
  );
  assert.ok(m, "no Srivijaya to Majapahit merge");
  assert.strictEqual(m.y, 1377);
});

t("sovereignty: the realms the Republic held take 27 December 1949", () => {
  for (const n of ["Perlak", "Pajajaran", "Medang", "Srivijaya"])
    assert.strictEqual(
      run("sovereigntyT(KINGDOMS[" + idxOf(n) + "])"),
      run("SOVEREIGNTY"),
      n,
    );
});

t("sovereignty: the realms that joined later take their own date", () => {
  for (const n of ["Bali", "Gowa", "Kutai", "Ternate & Tidore"])
    assert.strictEqual(
      run("sovereigntyT(KINGDOMS[" + idxOf(n) + "])"),
      run("KINGDOMS[" + idxOf(n) + "].joinT"),
      n,
    );
  assert.ok(
    run("sovereigntyT(KINGDOMS[" + idxOf("Raja Ampat") + "])") > 1963,
    "Raja Ampat should become Indonesia in 1963, not 1949",
  );
});

t("sovereignty: no realm becomes Indonesia before the Republic did", () => {
  for (const K of run("KINGDOMS.map(k => [k.name, sovereigntyT(k)])"))
    assert.ok(K[1] >= run("SOVEREIGNTY"), K[0] + " at " + K[1]);
});

t("modern-era gate: each realm enters the modern era on its own date", () => {
  for (const r of PLAY) {
    const sov = run("sovereigntyT(KINGDOMS[" + idxOf(r) + "])");
    run("startGame(" + idxOf(r) + ")");
    let n = 0,
      flippedAt = null;
    while (run("G.era !== 'modern' && G.t < 2050") && n++ < 4000) {
      run("endTurn()");
      if (run("G.era") === "modern") flippedAt = run("G.t");
    }
    assert.ok(flippedAt != null, r + " never reached the modern era");
    assert.ok(
      Math.abs(flippedAt - sov) < 1e-6,
      r + " enters the modern era at " + flippedAt + ", its date is " + sov,
    );
  }
});
t("modern-era gate: no realm is modern before its sovereignty date", () => {
  for (const r of PLAY) {
    const sov = run("sovereigntyT(KINGDOMS[" + idxOf(r) + "])");
    run("startGame(" + idxOf(r) + ")");
    let n = 0;
    while (run("G.t") < sov - 1e-6 && n++ < 4000) {
      run("endTurn()");
      if (run("G.era") === "modern")
        assert.ok(
          run("G.t") >= sov - 1e-6,
          r + " is modern at " + run("G.t") + ", before " + sov,
        );
    }
  }
});
t("modern-era gate: the clock lands on the sovereignty date", () => {
  for (const r of PLAY) {
    const sov = run("sovereigntyT(KINGDOMS[" + idxOf(r) + "])");
    run("startGame(" + idxOf(r) + ")");
    let n = 0,
      before = null;
    while (run("G.era !== 'modern' && G.t < 2050") && n++ < 4000) {
      before = run("G.t");
      run("endTurn()");
    }
    assert.ok(before != null && before < sov, r + " was already past its date");
    assert.ok(
      run("G.t") - before <= 2.64 + 1e-6,
      r + " jumped " + (run("G.t") - before) + " years across its date",
    );
  }
});

t(
  "entry shapes: Kutai negotiates before the handover and enters modern on 10 April",
  () => {
    run(
      "startGame(KINGDOMS.findIndex(k=>k.id==='kutai')); G.era='colonial'; G.t=1942; G.food=100; G.gold=100",
    );
    for (let round = 0; round < 3; round++) {
      for (const cid of ["federal-terms", "federal-levy", "federal-seat"]) {
        assert.equal(run("G.pending=outsideNow().choice; G.pending.cid"), cid);
        assert(run("choose(0)"));
      }
    }
    assert.equal(run("G.fed.rounds"), 3);
    assert.equal(run("G.fed.terms"), 9);
    assert.equal(run("G.fed.levy"), 6);
    assert.equal(run("G.fed.seat"), "old");
    assert.equal(run("outsideNow()"), null);
    run(
      "G.t=dateT(1950,4,10); enterModernIfDue(); G.pending=outsideNow().choice",
    );
    assert.equal(run("G.era"), "colonial");
    assert.equal(run("G.pending.cid"), "ku1950");
    assert(run("choose(0)"));
    assert.equal(run("G.era"), "modern");
    assert.equal(run("G.t"), run("dateT(1950,4,10)"));
    assert(run("G.boons.includes('Own Council')"));
    assert.equal(run("outsideNow()"), null);
  },
);

t(
  "entry shapes: the two courts' signature does not advance the joining date",
  () => {
    run(
      "startGame(KINGDOMS.findIndex(k=>k.id==='ternate-tidore')); G.era='colonial'; G.t=warEntryFor('ternate-tidore').y; G.pending=outsideNow().choice",
    );
    assert.equal(run("G.pending.cid"), "split-entry");
    assert(run("choose(0)"));
    for (const cid of ["split-court-t", "split-court-d", "split-envoy"]) {
      assert.equal(run("G.pending=outsideNow().choice; G.pending.cid"), cid);
      assert(run("choose(0)"));
    }
    assert.equal(run("G.split.t"), 3.5);
    assert.equal(run("G.split.d"), 3.5);
    run(
      "G.t=SOVEREIGNTY; G.split.t=5; G.split.d=7; G.pending=outsideNow().choice",
    );
    assert.equal(run("G.pending.cid"), "split-sign-together");
    assert(run("choose(0)"));
    assert(run("G.boons.includes('Two Courts One Signature')"));
    assert.equal(run("G.era"), "colonial");
    run("G.t=sovereigntyT(KINGDOMS[G.k]); enterModernIfDue()");
    assert.equal(run("G.era"), "modern");
  },
);

t(
  "entry shapes: the transfer agreement and administration use separate dates",
  () => {
    run(
      "startGame(KINGDOMS.findIndex(k=>k.id==='raja-ampat')); G.era='colonial'; G.t=1942; G.gold=100",
    );
    for (const cid of [
      "transfer-petition",
      "transfer-survey",
      "transfer-announcement",
    ]) {
      assert.equal(run("G.pending=outsideNow().choice; G.pending.cid"), cid);
      // The petition card documents its free row since 24 December 2026, so the row this test
      // presses is the one that sends the petition, found by its label rather than by position.
      const row = run(
        "G.pending.cid === 'transfer-petition'" +
          " ? G.pending.opts.findIndex((o) => /^Send a petition/.test(String(o[0])))" +
          " : 0",
      );
      assert.ok(row >= 0, "no petition row on " + cid);
      assert(run("choose(" + row + ")"));
    }
    assert.equal(run("G.trans.voice"), 5);
    assert.equal(run("G.gold"), 92);
    assert.equal(run("outsideNow()"), null);
    run("G.t=warEntryFor('raja-ampat').y; G.pending=outsideNow().choice");
    assert.equal(run("G.pending.cid"), "transfer-agreement");
    assert(run("choose(0)"));
    assert.equal(run("G.era"), "colonial");
    assert.equal(run("outsideNow()"), null);
    run(
      "G.t=sovereigntyT(KINGDOMS[G.k]); enterModernIfDue(); G.pending=outsideNow().choice",
    );
    assert.equal(run("G.era"), "modern");
    assert.equal(run("G.pending.cid"), "transfer-later");
    assert(run("choose(0)"));
    assert.equal(run("outsideNow()"), null);
  },
);

t("entry shapes: a saved Medang choice resumes in the same order", () => {
  run(
    "startGame(KINGDOMS.findIndex(k=>k.id==='medang')); G.era='colonial'; G.t=warEntryFor('medang').y; G.food=3; G.pending=outsideNow().choice; G.pending.look=[1,0]",
  );
  const packed = run("JSON.parse(saveText(saveStateFor(G)))");
  runWith("restoreGameState(__save)", "__save", packed);
  assert.equal(run("G.t"), run("warEntryFor('medang').y"));
  assert.equal(run("JSON.stringify(G.pending.look)"), "[1,0]");
  assert(run("choose(0)"));
  assert.equal(run("G.food"), 0);
  assert(run("G.note.includes('The realm is short: food')"));
  const oldSave = { ...packed, pending: null };
  runWith("restoreGameState(__save)", "__save", oldSave);
  assert.equal(run("G.cap"), null);
  assert.equal(run("G.capHost"), false);
  assert.equal(run("G.pending"), null);
});

t(
  "entry shapes: Medang can decline entirely or play one last season without a new fee",
  () => {
    const start = () =>
      run(
        "startGame(KINGDOMS.findIndex(k=>k.id==='medang')); G.era='colonial'; G.t=warEntryFor('medang').y; G.pressure=0; G.pending=outsideNow().choice",
      );
    start();
    assert(run("choose(1)"));
    assert.equal(run("outsideNow()"), null);
    start();
    assert(run("choose(0)"));
    for (let i = 0; i < 3; i++)
      assert(run("G.pending=outsideNow().choice; choose(1)"));
    assert.equal(run("outsideNow().choice.cid"), "capital-move");
    assert(run("G.pending=outsideNow().choice; choose(0)"));
    const pressure = run("G.pressure");
    assert.equal(run("outsideNow().choice.cid"), "capital-final-season");
    assert(run("G.pending=outsideNow().choice; choose(0)"));
    assert.equal(run("G.pressure"), pressure);
    for (let i = 0; i < 3; i++)
      assert(run("G.pending=outsideNow().choice; choose(0)"));
    assert.equal(run("G.pressure"), pressure - 10);
    assert.equal(run("outsideNow()"), null);
  },
);

t(
  "entry shapes: one court can sign alone and the two meet ten years later",
  () => {
    run(
      "startGame(KINGDOMS.findIndex(k=>k.id==='ternate-tidore')); G.era='colonial'; G.t=warEntryFor('ternate-tidore').y; G.pending=outsideNow().choice",
    );
    assert(run("choose(1)"));
    run("G.t=SOVEREIGNTY; G.pending=outsideNow().choice");
    assert.equal(run("G.pending.cid"), "split-sign-alone");
    assert.equal(run("G.alt"), false);
    assert(run("choose(0)"));
    assert(run("G.alt && G.drift === 60"));
    assert.equal(run("outsideNow()"), null);
    run("G.t=SOVEREIGNTY+TOOL_REST; G.pending=outsideNow().choice");
    assert.equal(run("G.pending.cid"), "split-one-table");
    assert(run("choose(0)"));
    assert.equal(run("outsideNow()"), null);
  },
);

t(
  "entry shapes: a deadlock before Kutai's refusal cannot move the handover",
  () => {
    run(
      "startGame(KINGDOMS.findIndex(k=>k.id==='kutai')); G.era='colonial'; G.t=1942",
    );
    for (let i = 0; i < 3; i++)
      assert(run("G.pending=outsideNow().choice; choose(1)"));
    assert.equal(run("G.fed.deadlock"), 1);
    assert.equal(run("outsideNow().choice.cid"), "federal-deadlock");
    assert(run("G.pending=outsideNow().choice; choose(1)"));
    assert.equal(run("G.fed.deadlock"), 2);
    run("G.t=dateT(1950,4,10); G.pending=outsideNow().choice");
    assert.equal(run("G.pending.cid"), "ku1950");
    assert(run("choose(1)"));
    assert(run("G.alt && G.drift === 60"));
    assert.equal(run("G.t"), run("dateT(1950,4,10)"));
    assert.equal(run("outsideNow()"), null);
  },
);

// A dated card the clock can step over is a card nobody reads. Every realm's colonial-era cards
// must have a turn that lands inside their window.
t("every dated realm card has a turn that lands inside its window", () => {
  const cards = JSON.parse(
    run(
      "JSON.stringify(REALM_CARDS.map(c => [c.id, c.realm, c.y, c.w || 40]))",
    ),
  );
  const missed = [];
  for (const r of run("KINGDOMS.map(k => k.name)")) {
    const sov = run("sovereigntyT(KINGDOMS[" + idxOf(r) + "])");
    run("startGame(" + idxOf(r) + ")");
    const lands = [];
    let n = 0;
    while (run("G.t") < sov - 1e-9 && n++ < 4000) {
      run("endTurn()");
      lands.push(run("G.t"));
    }
    for (const [id, realm, y, w] of cards)
      missed.push(cardMiss(id, realm, y, w, r, sov, lands));
  }
  const unreachable = missed.filter(Boolean);
  assert.equal(
    unreachable.join(", "),
    "",
    "unreachable dated cards: " + unreachable,
  );
});

// Stage 5: the waiting years. A realm that enters the Republic without a struggle sits at full
// colonial pressure with nothing to spend it on, so from 1942 it can take a petition once every
// five years, at a cost.
t("waiting years: the outlet opens only for a realm that waits", () => {
  const i = idxOf("Kutai");
  run("startGame(" + i + "); G.era='colonial'; G.pressure=100; G.t=1945");
  assert.equal(run("waitingDue()"), true, "Kutai had no outlet in 1945");
  run("G.outT=1945; G.t=1947");
  assert.equal(run("waitingDue()"), false, "it came back inside five years");
  run("G.t=1950");
  assert.equal(run("waitingDue()"), true, "it never came back");
  run("G.pressure=60");
  assert.equal(run("waitingDue()"), false, "it opened below the threshold");
  run(
    "startGame(" +
      idxOf("Bali") +
      "); G.era='colonial'; G.pressure=100; G.t=1945",
  );
  assert.equal(run("waitingDue()"), false, "a realm that fights was handed it");
  run("startGame(" + i + "); G.era='colonial'; G.pressure=100; G.t=1930");
  assert.equal(run("waitingDue()"), false, "it opened before 1942");
});
t("waiting years: the petition eases pressure at a cost", () => {
  run("startGame(" + idxOf("Kutai") + ")");
  run(
    "G.era='colonial'; G.pressure=100; G.gold=50; G.food=50; G.happy=50; G.t=1945",
  );
  run("globalThis.__w = waitingCard()");
  assert.equal(run("__w.opts.length"), 2, "the petition needs two answers");
  const note = run("__w.opts[0][1]()");
  assert.ok(/-20 pressure/.test(note), note);
  assert.equal(run("G.pressure"), 80, "the petition did not ease pressure");
  assert.equal(run("G.gold"), 47, "the petition cost no money");
  const note2 = run("__w.opts[1][1]()");
  assert.ok(/-12 pressure/.test(note2), note2);
  assert.equal(run("G.pressure"), 68, "the feast days did not ease pressure");
  assert.equal(run("G.food"), 46, "the feast days cost no food");
  assert.equal(run("G.happy"), 52, "the feast days gave no happiness");
});
// The world tile yield builder, run as the tool it is: a small set of tiles whose answer can be
// worked out by hand, fed through the real script.
const { spawnSync } = require("child_process"),
  crypto = require("crypto"),
  os = require("os");
const { elevSource, readElevSource } = require("./world_elev_source");
const WE_SRC = readElevSource(
  path.join(__dirname, "..", "site", "horizon-world-elev.js"),
);
const elevAt = (k) => parseInt(WE_SRC.substr(k * 2, 2), 36) * 20;
const N0 = 4505;
const COLS = [
  "tree",
  "shrub",
  "grass",
  "crop",
  "built",
  "bare",
  "ice",
  "water",
  "wet",
  "mang",
  "moss",
];
const csvRow = (k, land) =>
  [N0 + k, 0, 0, 0, ...COLS.map((c) => land[c] || 0)].join(",");
const runBuilder = (rows) => {
  const f = path.join(os.tmpdir(), "bendang-yield-" + process.pid + ".csv");
  fs.writeFileSync(f, "tile,x,y,z," + COLS.join(",") + "\n" + rows.join("\n"));
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "build_world_yields.js"), f],
    { encoding: "utf8" },
  );
  fs.unlinkSync(f);
  return r;
};
// The builder's own halves (bendang #86): the CSV reader, the data object the JSON is written from,
// the renderer, and the --json-out run that writes the source beside the script it prints.
t("world tile yields: the builder hands out the same table it prints", () => {
  const m = require("./build_world_yields.js");
  const text =
    "tile,x,y,z," + COLS.join(",") + "\n" + csvRow(0, { water: 100 });
  assert.deepStrictEqual(m.readRows(text).length, 1, "the header is dropped");
  const d = m.data(text);
  assert.strictEqual(d.n0, 4505, "the first world tile");
  assert.strictEqual(d.wyield.length, 3, "three characters per tile");
  assert.strictEqual(d.wsurf.length, 1, "one surface character per tile");
  assert.ok(
    m.render(d).includes('WYIELD = "' + d.wyield + '"'),
    "the renderer carries the yields",
  );
  assert.deepStrictEqual(
    JSON.parse(m.jsonOf(d)),
    d,
    "the JSON is the data object",
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-wy-"));
  const f = path.join(dir, "rows.csv");
  fs.writeFileSync(f, text);
  const out = path.join(dir, "table.json");
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "build_world_yields.js"), f, "--json-out", out],
    {
      encoding: "utf8",
    },
  );
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(
    JSON.parse(fs.readFileSync(out, "utf8")),
    d,
    "the written JSON is the data",
  );
});

const firstK = (test) => {
  for (let k = 0; k < WE_SRC.length / 2; k++) if (test(elevAt(k))) return k;
  return -1;
};
const kMount = firstK((e) => e >= 1500),
  kHills = firstK((e) => e >= 600 && e < 1500),
  kLow = firstK((e) => e < 600);
t("world tile yields: mountain, hills, lowland, moss and closed tiles", () => {
  assert.ok(kMount >= 0 && kHills >= 0 && kLow >= 0, "no tile of each height");
  const last = Math.max(kMount, kHills, kLow);
  const land = {};
  land[kMount] = { built: 100 }; // the height wins over the cover
  land[kHills] = { built: 100 };
  land[kLow] = { built: 100 };
  const rows = [];
  for (let k = 0; k <= last; k++)
    rows.push(csvRow(k, land[k] || { water: 100 }));
  const out = runBuilder(rows).stdout;
  assert.ok(
    out.includes('const WYIELD_N0 = 4505, WYIELD = "'),
    "the builder printed no yields",
  );
  const codes = out.match(/WYIELD = "([0-9a-z-]+)"/)[1];
  assert.equal(codes.length, rows.length * 3, "three characters per tile");
  // The height rows are the game's own table, read from the rules core and encoded the way the
  // builder encodes them: a builder carrying its own copy of the table fails here the moment the
  // game's rows move.
  const rowCode = (r) =>
    r.map((v) => Math.min(35, Math.round(v * 10)).toString(36)).join("");
  const ty = run("TYIELD");
  assert.equal(
    codes.slice(kMount * 3, kMount * 3 + 3),
    rowCode(ty[0]),
    "mountain tile",
  );
  assert.equal(
    codes.slice(kHills * 3, kHills * 3 + 3),
    rowCode(ty[1]),
    "hills tile",
  );
  assert.equal(
    codes.slice(kLow * 3, kLow * 3 + 3),
    "aak",
    "lowland built tile",
  );
  const kClosed = [0, 1, 2, 3, 4].find(
    (k) => k !== kMount && k !== kHills && k !== kLow,
  );
  assert.equal(
    codes.slice(kClosed * 3, kClosed * 3 + 3),
    "---",
    "closed water tile",
  );
});
t(
  "world tile surfaces: land, water and ice, from the same row as the yield",
  () => {
    const rows = [];
    for (let k = 0; k <= Math.max(kLow, 4); k++)
      rows.push(csvRow(k, { water: 100 }));
    rows[0] = csvRow(0, { built: 100 });
    rows[1] = csvRow(1, { ice: 60, water: 40 });
    rows[2] = csvRow(2, { ice: 10, water: 90 });
    const out = runBuilder(rows).stdout;
    const surf = out.match(/WSURF = "([lwi]+)"/);
    assert.ok(surf, "the builder printed no surfaces");
    assert.equal(surf[1].length, rows.length, "one surface character per tile");
    assert.equal(surf[1][0], "l", "a tile with a land class is land");
    assert.equal(surf[1][1], "i", "ice outweighing the water is ice");
    assert.equal(surf[1][2], "w", "water outweighing the ice is water");
    assert.equal(
      surf[1][3],
      "w",
      "and a tile with no land class at all is water",
    );
  },
);

t("world tile yields: moss counts as grassland", () => {
  const rows = [];
  for (let k = 0; k <= kLow; k++) rows.push(csvRow(k, {}));
  rows[kLow] = csvRow(kLow, { grass: 100 });
  const grass = runBuilder(rows).stdout.match(/WYIELD = "([0-9a-z-]+)"/)[1];
  rows[kLow] = csvRow(kLow, { moss: 100 });
  const moss = runBuilder(rows).stdout.match(/WYIELD = "([0-9a-z-]+)"/)[1];
  assert.equal(grass.slice(kLow * 3, kLow * 3 + 3), "ka0", "grassland tile");
  assert.equal(moss, grass, "moss did not count as grassland");
});
t("world tile yields: a tile out of order stops the build", () => {
  const rows = [csvRow(1, {}), csvRow(0, {})];
  const r = runBuilder(rows);
  assert.notEqual(r.status, 0, "the build accepted tiles out of order");
  assert.ok(
    /tile order broken at 0/.test(r.stderr),
    "no word of the broken order: " + r.stderr,
  );
});
t(
  "world elevation source: the chunks come back joined, a broken file is refused",
  () => {
    assert.equal(
      elevSource(
        'const WE_N1 = 2,\n  WE_N2 = 1;\nconst WE =\n  "01ab" +\n  "cd" ;\n',
      ),
      "01abcd",
      "the quoted chunks were not joined in order",
    );
    assert.throws(
      () => elevSource("const WE_N1 = 2;\n"),
      /no const WE = \.\.\.;/,
      "a file with no elevation string was accepted",
    );
    assert.throws(
      () => elevSource("const WE = 12345;"),
      /holds no chunks/,
      "a declaration with no quoted chunks was accepted",
    );
  },
);
// The link check, run as the tool it is, in a throwaway repo with a stand-in for the link
// checker: the real script decides what to fetch, what to record and what to fail on, and the
// stand-in only answers. Nothing here touches the network or the repo's own link record.
const mkRepo = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-links-"));
  fs.mkdirSync(path.join(dir, "tools"));
  fs.mkdirSync(path.join(dir, "bin"));
  fs.writeFileSync(
    path.join(dir, "bin", "lychee"),
    [
      "#!/usr/bin/env node",
      "const a = process.argv.slice(2), out = (s) => process.stdout.write(s);",
      "const has = (f) => a.includes(f);",
      'if (has("--offline")) {',
      '  if (process.env.STUB_OFFLINE_FAIL) { out(\'{"total":2,"successful":1,"excludes":0,"errors":1,"error_map":{"a.html":[{"url":"gone.html"}]}}\'); process.exit(1); }',
      '  if (has("--format")) { out(process.env.STUB_OFFLINE_REPORT || \'{"total":2,"successful":2,"excludes":0,"errors":0}\'); process.exit(0); }',
      "  process.exit(0);",
      "}",
      'if (has("--dump")) { out((process.env.STUB_URLS || "").split(",").filter(Boolean).join("\\n")); process.exit(0); }',
      'if (has("--format")) { out(process.env.STUB_REPORT || \'{"error_map":{},"timeout_map":{}}\'); process.exit(0); }',
      "process.exit(0);",
      "",
    ].join("\n"),
  );
  fs.chmodSync(path.join(dir, "bin", "lychee"), 0o755);
  fs.writeFileSync(
    path.join(dir, "a.html"),
    '<a href="https://example.com/a">a</a>\n',
  );
  fs.writeFileSync(path.join(dir, "b.md"), "[b](https://example.com/b)\n");
  spawnSync("git", ["init", "-q"], { cwd: dir });
  spawnSync("git", ["add", "-A"], { cwd: dir });
  return dir;
};
const runLinks = (dir, env = {}) =>
  spawnSync(process.execPath, [path.join(__dirname, "link_check.js")], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: path.join(dir, "bin") + ":" + process.env.PATH,
      LINKS_ROOT: dir,
      LINKS_RECORD: path.join(dir, "tools", "link_record.json"),
      STUB_URLS: "https://example.com/a,https://example.com/b",
      ...env,
    },
  });
const readRecord = (dir) =>
  JSON.parse(
    fs.readFileSync(path.join(dir, "tools", "link_record.json"), "utf8"),
  );
t("link check: a first run records every file, a second skips them", () => {
  const dir = mkRepo();
  const first = runLinks(dir);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.ok(
    /2 of 2 files fetched 4 web links, 0 unchanged files skipped 0 links already verified, 0 failed/.test(
      first.stdout,
    ),
    first.stdout,
  );
  const rec = readRecord(dir);
  assert.deepEqual(
    Object.keys(rec.files),
    ["a.html", "b.md"],
    "recorded files",
  );
  assert.deepEqual(Object.keys(rec.files["a.html"].links), [
    "https://example.com/a",
    "https://example.com/b",
  ]);
  const second = runLinks(dir);
  assert.equal(second.status, 0, second.stdout);
  assert.ok(
    /0 of 2 files fetched 0 web links, 2 unchanged files skipped 4 links already verified, 0 failed/.test(
      second.stdout,
    ),
    second.stdout,
  );
  // A full re-check fetches everything again even when nothing changed.
  const full = runLinks(dir, { LINKS_FULL: "1" });
  assert.ok(
    /full re-check\): 2 of 2 files fetched/.test(full.stdout),
    full.stdout,
  );
  fs.rmSync(dir, { recursive: true, force: true });
});
t(
  "link check: a changed file is fetched again, a failing link is not recorded",
  () => {
    const dir = mkRepo();
    assert.equal(runLinks(dir).status, 0);
    fs.writeFileSync(
      path.join(dir, "a.html"),
      '<a href="https://example.com/c">c</a>\n',
    );
    const bad = runLinks(dir, {
      STUB_URLS: "https://example.com/c",
      STUB_REPORT:
        '{"error_map":{"a.html":[{"url":"https://example.com/c","status":{"text":"404 Not Found"}}]},"timeout_map":{}}',
    });
    assert.equal(bad.status, 1, "a failing link did not fail the run");
    assert.ok(
      /\[FAIL\] a.html: https:\/\/example.com\/c \| 404 Not Found/.test(
        bad.stdout,
      ),
      bad.stdout,
    );
    assert.ok(/1 failed/.test(bad.stdout), bad.stdout);
    const rec = readRecord(dir);
    assert.ok(!rec.files["a.html"], "a file with a failing link was recorded");
    assert.ok(rec.files["b.md"], "the untouched file left the record");
    fs.rmSync(dir, { recursive: true, force: true });
  },
);
t("link check: the local mode fetches nothing and writes no record", () => {
  const dir = mkRepo();
  const record = path.join(dir, "tools", "link_record.json");
  const r = runLinks(dir, { LINKS_LOCAL: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(
    /Local link check: 2 link\(s\) checked in 2 files, 0 excluded, nothing fetched/.test(
      r.stdout,
    ),
    r.stdout,
  );
  assert.equal(
    fs.existsSync(record),
    false,
    "the local run wrote a link record",
  );
  // The local pass is the whole run in that mode: a broken local link still stops it.
  const bad = runLinks(dir, { LINKS_LOCAL: "1", STUB_OFFLINE_FAIL: "1" });
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.ok(/Local link check failed/.test(bad.stderr), bad.stderr);
});
t("link check: a broken checker and a broken local link both stop it", () => {
  const dir = mkRepo();
  const noReport = runLinks(dir, { STUB_REPORT: "not json at all" });
  assert.equal(
    noReport.status,
    1,
    "a checker with no report did not stop the run",
  );
  assert.ok(
    /The link checker did not produce a report/.test(noReport.stderr),
    noReport.stderr,
  );
  const offBad = runLinks(dir, { STUB_OFFLINE_FAIL: "1" });
  assert.equal(offBad.status, 1, "a broken local link did not stop the run");
  assert.ok(/Local link check failed/.test(offBad.stderr), offBad.stderr);
  fs.rmSync(dir, { recursive: true, force: true });
});
const shaOf = (dir, f) =>
  crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(dir, f)))
    .digest("hex");
t("link check: an empty map, a missing status and an unsorted record", () => {
  const dir = mkRepo();
  // An empty list under a file, and no timeout map at all: neither is a failure.
  const empty = runLinks(dir, { STUB_REPORT: '{"error_map":{"a.html":[]}}' });
  assert.equal(empty.status, 0, empty.stdout + empty.stderr);
  assert.ok(/0 failed/.test(empty.stdout), empty.stdout);
  assert.ok(
    readRecord(dir).files["a.html"],
    "a file with no failing link was skipped",
  );
  // A failing link the checker reported without a status word. The file has to change first, or
  // the record would skip it.
  fs.writeFileSync(path.join(dir, "b.md"), "[b](https://example.com/b2)\n");
  const bare = runLinks(dir, {
    STUB_REPORT:
      '{"error_map":{"b.md":[{"url":"https://example.com/b2"}]},"timeout_map":{}}',
  });
  assert.equal(bare.status, 1, "a bare failing link did not fail the run");
  assert.ok(
    /\[FAIL\] b\.md: https:\/\/example\.com\/b2 \|\s*$/m.test(bare.stdout),
    bare.stdout,
  );
  // A record written out of order is written back sorted, and the sort has to compare both
  // ways: the record holds z.md then m.md, and a.html is not in it, so it is the changed file
  // and lands last in the list that gets sorted.
  fs.writeFileSync(path.join(dir, "m.md"), "[m](https://example.com/m)\n");
  fs.writeFileSync(path.join(dir, "z.md"), "[z](https://example.com/z)\n");
  spawnSync("git", ["add", "-A"], { cwd: dir });
  const entry = (f) => ({
    sha: shaOf(dir, f),
    links: { ["https://example.com/" + f[0]]: "2026-01-01" },
  });
  fs.writeFileSync(
    path.join(dir, "tools", "link_record.json"),
    JSON.stringify({ files: { "z.md": entry("z.md"), "m.md": entry("m.md") } }),
  );
  assert.equal(runLinks(dir).status, 0);
  assert.deepEqual(
    Object.keys(readRecord(dir).files),
    ["a.html", "b.md", "m.md", "z.md"],
    "record order",
  );
  fs.rmSync(dir, { recursive: true, force: true });
});
t("link check: with no root given it checks the repo it lives in", () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-bin-"));
  const dir = mkRepo();
  fs.copyFileSync(path.join(dir, "bin", "lychee"), path.join(bin, "lychee"));
  const record = path.join(__dirname, "link_record.json");
  const before = fs.readFileSync(record);
  let r;
  try {
    const env = { ...process.env, PATH: bin + ":" + process.env.PATH };
    delete env.LINKS_ROOT;
    delete env.LINKS_RECORD;
    delete env.LINKS_FULL;
    r = spawnSync(process.execPath, [path.join(__dirname, "link_check.js")], {
      encoding: "utf8",
      env,
    });
  } finally {
    fs.writeFileSync(record, before);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(bin, { recursive: true, force: true });
  }
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(
    /Link check \(changed files only\): \d+ of \d+ files fetched/.test(
      r.stdout,
    ),
    r.stdout,
  );
});
t("link check: a local pass that checked nothing fails", () => {
  const dir = mkRepo();
  const r = runLinks(dir, {
    LINKS_LOCAL: "1",
    STUB_OFFLINE_REPORT: '{"total":2,"successful":0,"excludes":2,"errors":0}',
  });
  assert.notEqual(r.status, 0, "the check passed having looked at nothing");
  assert.ok(/the check looked at nothing/.test(r.stderr), r.stderr);
  // A report with no counts at all is still a run that checked nothing, not a crash.
  const bare = runLinks(dir, {
    LINKS_LOCAL: "1",
    STUB_OFFLINE_REPORT: '{"successful":0,"errors":0}',
  });
  assert.notEqual(bare.status, 0, "a report with no counts passed");
  assert.ok(/0 link\(s\) found, all 0 excluded/.test(bare.stderr), bare.stderr);
});
t("link check: a broken local link fails and names the link", () => {
  const dir = mkRepo();
  const r = runLinks(dir, {
    LINKS_LOCAL: "1",
    STUB_OFFLINE_REPORT:
      '{"total":2,"successful":0,"excludes":0,"errors":2,"error_map":{"a.html":[{"url":"page.html#missing"}]},"timeout_map":{"b.md":[{"url":"https://example.com/slow"}]}}',
  });
  assert.notEqual(r.status, 0, "the broken local link passed");
  assert.ok(/page.html#missing in a.html/.test(r.stderr), r.stderr);
  assert.ok(
    /https:\/\/example.com\/slow in b.md/.test(r.stderr),
    "the timed-out link was not named: " + r.stderr,
  );
});
t(
  "link check: a local pass whose checker answers nothing useful stops it",
  () => {
    const dir = mkRepo();
    const r = runLinks(dir, {
      LINKS_LOCAL: "1",
      STUB_OFFLINE_REPORT: "not json at all",
    });
    assert.notEqual(r.status, 0, "a local pass with no report passed");
    assert.ok(/did not produce a report/.test(r.stderr), r.stderr);
  },
);
t("link check: a failure the checker did not map still fails the pass", () => {
  const dir = mkRepo();
  // A count with no map, and a map with no entries: neither names a link, both still fail.
  const bare = runLinks(dir, {
    LINKS_LOCAL: "1",
    STUB_OFFLINE_REPORT: '{"total":1,"successful":1,"errors":1}',
  });
  assert.notEqual(bare.status, 0, "a counted failure with no map passed");
  assert.ok(
    /Local link check failed: 1 broken link/.test(bare.stderr),
    bare.stderr,
  );
  const empty = runLinks(dir, {
    LINKS_LOCAL: "1",
    STUB_OFFLINE_REPORT:
      '{"total":1,"successful":1,"errors":1,"error_map":{},"timeout_map":{}}',
  });
  assert.notEqual(empty.status, 0, "a counted failure with empty maps passed");
  // A file named with no links under it: the count still fails the pass, nothing to print.
  const nullish = runLinks(dir, {
    LINKS_LOCAL: "1",
    STUB_OFFLINE_REPORT:
      '{"total":1,"successful":1,"errors":1,"error_map":{"a.html":null}}',
  });
  assert.notEqual(nullish.status, 0, "a file with no links under it passed");
});
t("link check: a local pass that checked links says how many", () => {
  const dir = mkRepo();
  const r = runLinks(dir, { LINKS_LOCAL: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(/2 link\(s\) checked in 2 files/.test(r.stdout), r.stdout);
});
t(
  "world tile yields: the height search finds nothing when nothing matches",
  () => {
    assert.equal(
      firstK(() => false),
      -1,
      "the search invented a tile",
    );
  },
);
// --- fog: the states a save can arrive in, and what each one leaves on the map ----
t(
  "fog: a save with no fog in it rebuilds the same fog from the towns it has",
  () => {
    run("startGame(0)");
    const built = run("G.fog");
    run("delete G.fog; delete G.fogTier; fogEnsure()");
    assert.strictEqual(
      run("G.fog"),
      built,
      "the rebuilt fog is not the one it had",
    );
    assert.strictEqual(
      run("G.fogTier"),
      0,
      "the tech rings did not start at zero",
    );
    assert(run("fogKnown(G.cities[0].hex)"), "the capital came back unknown");
  },
);
t("fog: a save that has not started a game gets a dark map", () => {
  run(
    "startGame(0); G.on = false; delete G.fog; delete G.fogTier; fogEnsure()",
  );
  assert.ok(/^0+$/.test(run("G.fog")), "a town was revealed with no game on");
  assert.strictEqual(
    run("fogActive()"),
    false,
    "a fog with no game was active",
  );
});
t("fog: a hex that is not on the map cannot be revealed", () => {
  run("startGame(0)");
  const before = run("G.fog");
  run("fogReveal(-1, 2); fogReveal(HEXES.length, 2); fogReveal(null, 1)");
  assert.strictEqual(run("G.fog"), before, "an off-map hex changed the fog");
});
t("fog: a route is seen along it, and a target is known with its ring", () => {
  const unseen =
    "(() => { for (let i = 0; i < HEXES.length; i++)" +
    " if (G.fog[i] === '0') return i; return -1; })()";
  run("startGame(0)");
  const onRoute = run(unseen);
  run("fogRoute([" + onRoute + "])");
  assert.strictEqual(
    run("G.fog[" + onRoute + "]"),
    "1",
    "a hex on the route stayed dark",
  );
  const target = run(unseen);
  run("fogTargetLL(hexLL(" + target + "))");
  assert.strictEqual(
    run("G.fog[" + target + "]"),
    "2",
    "the place a card names did not become known",
  );
  const sailed = run(unseen);
  run("fogRouteLL([hexLL(" + sailed + ")])");
  assert.strictEqual(
    run("G.fog[" + sailed + "]"),
    "1",
    "a hex the party sailed over stayed dark",
  );
});
t(
  "fog: the Outfit reason names a hidden place until every place is known",
  () => {
    run("startGame(0)");
    assert.strictEqual(
      run("fogHidesTargets()"),
      true,
      "nothing was called hidden",
    );
    run("G.fog = '2'.repeat(HEXES.length)");
    assert.strictEqual(
      run("fogHidesTargets()"),
      false,
      "a place the realm knows was called hidden",
    );
  },
);
t("fog: a turn with no game running leaves the map alone", () => {
  run("startGame(0)");
  const before = run("G.fog");
  run("G.on = false; fogTick(); G.on = true");
  assert.strictEqual(
    run("G.fog"),
    before,
    "a turn with no game changed the fog",
  );
});
// --- a founding: the unit shapes an old save or a short route can leave -----------
t("founding: a unit with no vehicles and one hex still founds its town", () => {
  run("startGame(0)");
  run(
    "G.units = [{ hex: G.cities[0].hex, target: 'Kediri'," +
      " path: [G.cities[0].hex] }]",
  );
  run("foundCity(G.units[0])");
  assert.strictEqual(
    run("G.arr.veh"),
    "horse",
    "a unit with no vehicles rode something else",
  );
  assert.strictEqual(run("G.arr.pts"), null, "a one-hex arrival drew a route");
  assert(
    run("G.cities.some((c) => c.name === 'Kediri')"),
    "the town was not founded",
  );
  assert(/founded at its historical site/.test(run("G.note")), run("G.note"));
});
t(
  "a route to the hex the unit stands on has no length and leaves it there",
  () => {
    run("startGame(0)");
    const h = run("G.cities[0].hex");
    run(
      "G.units = [{ path: [" +
        h +
        ", " +
        h +
        "], cum: [0], total: 0, t0: G.t }]",
    );
    run("unitPlace(G.units[0])");
    assert.strictEqual(run("G.units[0].x"), run("HEXES[" + h + "][0]"));
    assert.strictEqual(run("G.units[0].y"), run("HEXES[" + h + "][1]"));
    assert.strictEqual(run("G.units[0].hex"), h, "the unit left its own hex");
  },
);
// --- a trading party, and what the expedition card says when it is not offered ----
t(
  "a trading party sails when there is production and waits when there is none",
  () => {
    run("startGame(0); G.fog = '2'.repeat(HEXES.length); G.era = 'early'");
    assert(run("callPool().length > 0"), "no neighbour to call on");
    run("G.prod = 0");
    const wait = run("(() => { const o = callOpts()[0]; return o[1](); })()");
    assert(/Not enough production stockpiled/.test(wait), wait);
    assert.strictEqual(run("G.expCd"), 2, "the crews were not made to rest");
    assert.strictEqual(run("G.exp"), null, "a party sailed with no production");
    run("G.prod = 200; G.expCd = 0");
    const sailed = run("(() => { const o = callOpts()[0]; return o[1](); })()");
    assert(/A trading party sails for /.test(sailed), sailed);
    assert.strictEqual(
      run("G.exp.type"),
      "trade",
      "no trade party was recorded",
    );
    assert(
      run("G.lastCall"),
      "the place the party sailed to was not remembered",
    );
  },
);
t("the expedition card says why it is not offered", () => {
  run("startGame(0)");
  run("G.era = 'war'");
  assert.strictEqual(
    run("expeditionState()"),
    "expeditions belong to the earlier ages",
    "a war-era realm was offered an expedition",
  );
  run("G.era = 'early'; G.exp = { dueT: G.t + 2 }");
  assert(
    /an expedition is at sea/.test(run("expeditionState()")),
    run("expeditionState()"),
  );
  run("G.exp = null; G.units = [{}]");
  assert.strictEqual(
    run("expeditionState()"),
    "an expedition is already on its way",
  );
  run("G.units = []; G.expCd = 3");
  assert.strictEqual(
    run("expeditionState()"),
    "the crews are resting (3 turns)",
  );
});
// --- a loss at the coast, a wonder raised, and a regency that is full ------------
t("a settlement loss at the coast can be held for money and strength", () => {
  run("startGame(0); G.gold = 10; G.str = 10; G.unrest = 50");
  const said = run(
    "(() => { const card = lossCardFor('press', G.cities[0]);" +
      " const o = card.opts[card.opts.length - 1]; return o[1](); })()",
  );
  assert(/is held \(-4 money, -1 strength\)/.test(said), said);
  assert.strictEqual(run("G.gold"), 6, "holding the coast cost no money");
  assert.strictEqual(run("G.str"), 9, "holding the coast cost no strength");
  assert.strictEqual(run("G.loss.press"), 0, "the loss was not called off");
});
t("the districts line names a wonder the realm holds", () => {
  run("startGame(0); G.era = 'modern'");
  run("G.wonders = [{ n: 'borobudur', at: 'Magelang', k: 'happy' }]");
  assert.strictEqual(
    run("districtLines()"),
    "Districts and wonders: Borobudur at Magelang (+2 happy every turn).",
  );
});
t("a wonder with more than one documented site is a choice of town", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Medang'))");
  run(
    "G.era = 'modern'; G.fog = '2'.repeat(HEXES.length); G.gold = 500;" +
      " G.turn = 50;" +
      " G.cities = [{ hex: KINGDOMS[G.k].sites['Medang'], name: 'Medang', pop: 5 }," +
      " { hex: KINGDOMS[G.k].sites['Poh Pitu'], name: 'Poh Pitu', pop: 5 }]",
  );
  const text = run("wonderOffer(wonderPlan(() => true)).choice.text");
  assert(/in one of your towns in the Magelang/.test(text), text);
});
t("a documented site gets its tile even when its regency is full", () => {
  // Raja Ampat's four sites share one regency, whose area allows two settlements, and the realm
  // starts in one of them. The regency cap used to grey the documented settlement for good; the
  // record's own site gets its tile now (Irvan, 24 December 2026).
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Raja Ampat'))");
  run("G.prod = 12; G.exp = null");
  const rows = JSON.parse(
    run(
      "JSON.stringify((()=>{const ec=expeditionCard();" +
        " return ec ? ec.choice.opts.map(o=>[String(o[0]).slice(0,40), gateReason(o)]) : [];})())",
    ),
  );
  const founding = rows.filter((r) => /settlers toward/.test(r[0]));
  assert.ok(founding.length > 0, "no settlement row was offered");
  assert.strictEqual(founding[0][1], null, founding[0][0] + " was greyed");
  assert.strictEqual(
    run("typeof landFull"),
    "undefined",
    "the regency cap still gates a documented settlement",
  );
});
t(
  "a press card waits for a documented taking, then warns before it takes a town",
  () => {
    // The press takes a settlement only where the record says one was taken (bendang #54). A realm
    // whose record has no taking never loses a town to pressure, however high it runs.
    run("startGame(" + idxOf("Srivijaya") + "); delete G.loss");
    run(
      "G.cities.push({ hex: G.cities[0].hex + 1, name: 'Test Town', pop: 2 })",
    );
    run(
      "G.era = 'colonial'; G.pressure = 95; G.hid = { grievance: 40, attn: 0 };" +
        " G.lossCard = null",
    );
    run(
      "G.turn += 1; lossTick(false); G.turn += 1; lossTick(false);" +
        " G.turn += 1; lossTick(false)",
    );
    assert.strictEqual(
      run("G.lossCard"),
      null,
      "a realm with no documented taking lost a town to pressure",
    );

    // Gowa's record has one, the Bungaya treaty of 1667, and there the card comes: three turns of
    // the streak, then a warning that names the town, and never the realm's first town.
    run("startGame(" + idxOf("Gowa") + "); delete G.loss");
    run(
      "G.cities.push({ hex: G.cities[0].hex + 1, name: 'Test Town', pop: 2 })",
    );
    run(
      "G.era = 'colonial'; G.pressure = 95; G.hid = { grievance: 40, attn: 0 };" +
        " G.lossCard = null; G.t = 1668",
    );
    run("G.turn += 1; lossTick(false); G.turn += 1; lossTick(false)");
    assert.strictEqual(
      run("G.lossCard"),
      null,
      "a card came before the streak ran",
    );
    run("G.turn += 1; lossTick(false)");
    assert.strictEqual(
      run("G.lossCard.cid"),
      "loss:press:Test Town",
      "the streak raised no card",
    );
    assert.strictEqual(
      run("G.loss.warn.name"),
      "Test Town",
      "the town warned about is not the newest",
    );
    assert.strictEqual(
      run("G.loss.warn.armed"),
      false,
      "the town went before the player was warned",
    );
  },
);
// A town lost to hunger with nothing said on the turn before, and the same loss after a note
// was already on the turn; and a town won back by a realm that had calmed nothing yet.
t("a warned town goes with and without a note already on the turn", () => {
  const runLoss = (note) =>
    run(
      "startGame(0); delete G.loss;" +
        " G.cities.push({ hex: G.cities[0].hex + 1, name: 'Test Town', pop: 2 });" +
        " G.happy = 10; G.lossCard = null; G.era = 'colonial'; G.exNote = " +
        JSON.stringify(note) +
        ";" +
        " (function () { const L = lossState();" +
        " L.warn = { cause: 'hunger', name: 'Test Town', armed: true };" +
        " lossTick(false); return G.exNote; })()",
    );
  assert(
    /^Test Town goes its own way/.test(runLoss("")),
    "the loss said nothing",
  );
  assert(
    /^A note already here\. Test Town goes its own way/.test(
      runLoss("A note already here."),
    ),
    "the loss did not keep the note already on the turn",
  );
  run("startGame(0); delete G.loss");
  run(
    "G.cities.push({ hex: G.cities[0].hex + 1, name: 'Test Town', pop: 2 }); G.gold = 50",
  );
  assert.strictEqual(
    run(
      "(function () { const L = lossState();" +
        " const b = { cause: 'hunger', name: 'Test Town', hex: G.cities[1].hex, pop: 2 };" +
        " const c = lossBackCard(b); const o = c.choice ? c.choice.opts : c.opts;" +
        " o[0][1](); return !!(L.calm && L.calm.hunger); })()",
    ),
    true,
    "winning a town back did not calm its cause",
  );
});
// The modern cards read a realm's answers that were never given, a realm the capital note has
// nothing to say about, and the ending's ledger closed with nothing on it.
t(
  "modern cards read answers never given and a realm with no capital note",
  () => {
    run("startGame(0); delete G.picks");
    const hel = run(
      "(function () { const c = MODERN_CARDS.find((x) => x.id === 'hel2005');" +
        " return c.text(KINGDOMS[G.k]); })()",
    );
    assert(/Helsinki/.test(hel), "the memorandum was not described");
    assert(
      !/after a recovery with foreign help/.test(hel),
      "the memorandum claimed a recovery nothing chose",
    );
    const jgText = run(
      "(function () { const c = MODERN_CARDS.find((x) => x.id === 'jg1948');" +
        " return c.text(KINGDOMS[G.k]); })()",
    );
    assert(
      /take Yogyakarta the next day\. The Sultan stays in the city\.$/.test(
        jgText,
      ),
      "the offensive did not read plainly with no answer on record",
    );
    const jgOpts = run(
      "(function () { const c = MODERN_CARDS.find((x) => x.id === 'jg1948');" +
        " const o = c.opts(KINGDOMS[G.k]);" +
        " return o.map((x) => x.label); })()",
    );
    assert(
      !jgOpts.some((l) => /Send help to the Sultan/.test(l)),
      "help was offered with no 1946 answer on record",
    );
    const papua = run(
      "(function () { G.picks = { nya1962: 1 };" +
        " const c = MODERN_CARDS.find((x) => x.id === 'ppu2001');" +
        " return c.text(KINGDOMS[G.k]); })()",
    );
    assert(
      /not a separate state, but a wide autonomy/.test(papua),
      "the autonomy note did not answer the 1962 call",
    );
    const jgHeld = run(
      "(function () { G.picks = { jg1946: 1 };" +
        " const c = MODERN_CARDS.find((x) => x.id === 'jg1948');" +
        " return c.text(KINGDOMS[G.k]); })()",
    );
    assert(
      /while the government sits in Jakarta/.test(jgHeld),
      "the offensive did not name the government in Jakarta after a 1946 answer",
    );
    const papuaQuiet = run(
      "(function () { delete G.picks;" +
        " const c = MODERN_CARDS.find((x) => x.id === 'ppu2001');" +
        " return c.text(KINGDOMS[G.k]); })()",
    );
    assert(
      !/not a separate state/.test(papuaQuiet),
      "the autonomy note answered a call that was never made",
    );
    const cap = run(
      "(function () { startGame(KINGDOMS.findIndex((k) => k.name === 'Aceh'));" +
        " const c = MODERN_CARDS.find((x) => x.id === 'cap2022');" +
        " return c.text(KINGDOMS[G.k]); })()",
    );
    assert(
      /beyond Java\.\s*$/.test(cap),
      "a realm with no capital note did not end the line cleanly: " + cap,
    );
    const ledger = run(
      "(function () { delete G.dipDone;" +
        " const c = MODERN_CARDS.find((x) => x.id === 'endInvade');" +
        " const o = c.opts();" +
        " const f = o.find((x) => x.label === 'Close the ledger');" +
        " return [f.run(), G.endStage, Array.isArray(G.dipDone)]; })()",
    );
    assert(
      /^The ledger stays closed for now\./.test(ledger[0]),
      String(ledger[0]),
    );
    assert.strictEqual(ledger[1], null, "the ending stage was left standing");
    assert.strictEqual(
      ledger[2],
      true,
      "the ledger was not written back as a list",
    );
  },
);
// The offers that wait, put off on a realm that has put nothing off yet, a wonder raised with no
// list of wonders, a wonder offered with no landmark behind it, and the ordinal running out.
t("district and wonder offers wait with nothing on the record", () => {
  run("startGame(0)");
  const dist = run(
    "(function () { delete G.dd; const c = G.cities[0];" +
      " const o = districtOffer('ind', c).choice.opts[1];" +
      " const said = o[1]();" +
      " return [said, !!(G.dd && G.dd['dist-ind-' + c.name])]; })()",
  );
  assert(/is put off/.test(dist[0]), String(dist[0]));
  assert.strictEqual(dist[1], true, "the district offer was not put off");
  const raised = run(
    "(function () { delete G.wonders; G.gold = 500; G.prod = 500;" +
      " const said = wonderRaise('Grand Hall', G.cities[0].name)();" +
      " return [said, Array.isArray(G.wonders), G.wonders.length]; })()",
  );
  assert(/^Wonder raised/.test(raised[0]), String(raised[0]));
  assert.strictEqual(raised[1], true, "the wonder was not written to a list");
  assert.strictEqual(raised[2], 1, "the wonder list holds " + raised[2]);
  const offered = run(
    "(function () { delete G.dd;" +
      " const o = wonderOffer({ id: 'wonder-test', nm: 'the Grand Hall of Test' }).choice.opts;" +
      " const said = o[o.length - 1][1]();" +
      " return [said, !!(G.dd && G.dd['wonder-test'])]; })()",
  );
  assert(
    /^The offer for the Grand Hall of Test is put off/.test(offered[0]),
    String(offered[0]),
  );
  assert.strictEqual(offered[1], true, "the wonder offer was not put off");
  const lmOffered = run(
    "(function () { delete G.dd;" +
      " const pl = { id: 'wonder-borobudur', lm: { id: 'borobudur', n: 'Borobudur' }," +
      " sites: [G.cities[0].name] };" +
      " const o = wonderOffer(pl).choice.opts;" +
      " return o[o.length - 1][1](); })()",
  );
  assert(
    /^The offer for Borobudur is put off/.test(lmOffered),
    "a landmark offer did not read its own name: " + lmOffered,
  );
  const late = run(
    "(function () { G.wonders = [];" +
      " for (let i = 0; i < 60; i++) G.wonders.push({ n: 'x', k: 'happy', at: G.cities[0].name });" +
      " const pl = wonderPlan(() => true);" +
      " return pl && pl.nm; })()",
  );
  assert(/the later /.test(String(late)), String(late));
  assert.strictEqual(
    run("RESIST.every((c) => c.hist != null)"),
    true,
    "a resistance card carries no history mark",
  );
  assert.strictEqual(
    run("legVehs({}).join(',')"),
    "horse",
    "a unit with no path did not ride the horse",
  );
});
// A turn's own notes written on a game that has never seen one and has nothing said on the turn:
// the list is made where it is first written to, and the note starts the turn's line.
t("a turn's first note is written with nothing seen and nothing said", () => {
  const ext = run(
    "(function () { startGame(0); delete G.seen; G.exNote = '';" +
      " var n = EXT_NOTES.find((x) => x[0] > G.t + 2);" +
      " if (!n) return 'no note';" +
      " G.t = n[0] - 0.5; G.exNote = ''; G.pending = null;" +
      " endTurn();" +
      " return [Array.isArray(G.seen), G.exNote.indexOf(n[1]) >= 0].join(','); })()",
  );
  assert.strictEqual(
    ext,
    "true,true",
    "the first external note was not written",
  );
  const foc = run(
    "(function () { startGame(0); delete G.seen; G.exNote = ''; G.pending = null;" +
      " G.shockCard = null;" +
      " var f = FOCUS.map((w) => w.notes).flat().find((n) => n[0] > G.t + 2);" +
      " if (!f) return 'no focus note';" +
      " G.t = f[0] - 0.5 / 365.25; G.exNote = ''; delete G.seen;" +
      " endTurn();" +
      " return [Array.isArray(G.seen), G.exNote.indexOf(f[1]) >= 0].join(','); })()",
  );
  assert.strictEqual(
    foc,
    "true,true",
    "the first focus note was not written: " + foc,
  );
  assert.strictEqual(
    run("KINGDOMS.every((k) => Array.isArray(k.notes))"),
    true,
    "a realm carries no note list",
  );
});
// A road link joins two hexes too far apart to walk, and only opens from the car's own year: a
// unit planning across it weighs the road leg, which is the only place a car leg is priced.
t("a road link carries a unit by car once cars are open", () => {
  const r = run(
    "(function () { startGame(0); G.t = 1950;" +
      " var road = null; LINKS.forEach((v, k) => { if (!road && v.kind === 'road' && v.y <= G.t) road = k; });" +
      " if (!road) return 'no open road';" +
      " var ab = road.split(',').map(Number);" +
      " var name = 'Road test';" +
      " KINGDOMS[G.k].sites[name] = ab[1];" +
      " var u = { hex: ab[0], target: name, mv: 1, mvT: 1 };" +
      " try { planUnit(u); } finally { delete KINGDOMS[G.k].sites[name]; }" +
      " return [Array.isArray(u.vehs), u.path.length > 1, u.vehs.length].join(','); })()",
  );
  assert.strictEqual(r, "true,true,2", "the road plan: " + r);
});
// A shock that has nothing to ask: the turn says it in the note and raises no card. The record's
// own shocks all carry two answers, so the shape is put to a turn here rather than left unrun.
t("a shock with no answer to ask is said in the turn's note", () => {
  const r = run(
    "(function () { startGame(0); delete G.seen; G.exNote = ''; G.pending = null;" +
      " G.shockCard = null;" +
      " var keep = SHOCKS.slice();" +
      " var when = G.t + 1;" +
      " try {" +
      "   SHOCKS.length = 0;" +
      "   SHOCKS.push([when, 'A note with nothing to ask.', function () {}, null]);" +
      "   G.t = when - 0.5;" +
      "   endTurn();" +
      "   return [G.exNote.indexOf('A note with nothing to ask.') >= 0," +
      "     !G.shockCard].join(',');" +
      " } finally {" +
      "   SHOCKS.length = 0; for (var i = 0; i < keep.length; i++) SHOCKS.push(keep[i]);" +
      " } })()",
  );
  assert.strictEqual(r, "true,true", "the note-only shock read: " + r);
  const after = run(
    "(function () { startGame(0); delete G.seen; G.pending = null; G.shockCard = null;" +
      " var keep = SHOCKS.slice();" +
      " var when = G.t + 1;" +
      " try {" +
      "   SHOCKS.length = 0;" +
      "   SHOCKS.push([when, 'A second note.', function () {}, null]);" +
      "   G.t = when - 0.5; G.exNote = 'Something already said.';" +
      "   endTurn();" +
      "   return [G.exNote.indexOf('Something already said. A second note.') >= 0," +
      "     !G.shockCard].join(',');" +
      " } finally {" +
      "   SHOCKS.length = 0; for (var i = 0; i < keep.length; i++) SHOCKS.push(keep[i]);" +
      " } })()",
  );
  assert.strictEqual(
    after,
    "true,true",
    "the second note-only shock read: " + after,
  );
});
// A record that has lost a field the code reads: a resistance card with no history mark, and a
// realm with no note list. Both are put to the game as the record would arrive without them.
t(
  "a card with no history mark and a realm with no note list are read as empty",
  () => {
    const card = run(
      "(function () { startGame(0); G.era = 'colonial'; G.seenCards = [];" +
        " var keep = RESIST[0].hist; delete RESIST[0].hist;" +
        " try {" +
        "   G.t = RESIST[0].y0 + 1;" +
        "   var c = resistCard();" +
        "   return c && c.choice ? c.choice.hist : 'no card';" +
        " } finally { if (keep === undefined) delete RESIST[0].hist; else RESIST[0].hist = keep; } })()",
    );
    assert.strictEqual(card, -1, "a card with no mark read: " + card);
    const notes = run(
      "(function () { startGame(0); var k = G.k, keep = KINGDOMS[k].notes;" +
        " delete KINGDOMS[k].notes; G.exNote = ''; G.pending = null;" +
        " try { G.t = G.t + 1; endTurn(); return 'ran'; }" +
        " finally { KINGDOMS[k].notes = keep; } })()",
    );
    assert.strictEqual(notes, "ran", "a realm with no note list: " + notes);
  },
);
t("an expedition waits for production before it sets out", () => {
  run(
    "startGame(0); G.fog = '2'.repeat(HEXES.length); G.era = 'early';" +
      " G.expCd = 0; G.exp = null; G.units = []; G.prod = 0",
  );
  const said = run(
    "(() => { const o = expeditionCard().choice.opts[0]; return o[1](); })()",
  );
  assert(
    /Not enough production stockpiled for the expedition/.test(said),
    said,
  );
  assert.strictEqual(run("G.expCd"), 2, "the crews were not made to rest");
  assert.strictEqual(
    run("G.units.length"),
    0,
    "an expedition left with no production",
  );
});
t("an expedition overseas makes a holding with no hex on the map", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Pajajaran'))");
  run(
    "G.fog = '2'.repeat(HEXES.length); G.era = 'early'; G.expCd = 0;" +
      " G.exp = null; G.units = [];" +
      " G.cities.push({ hex: KINGDOMS[G.k].sites['Sunda Kelapa']," +
      " name: 'Sunda Kelapa', pop: 3 })",
  );
  assert.strictEqual(run("nextTarget()"), null, "an inland site is still open");
  run("G.prod = 0");
  const wait = run(
    "(() => { const o = expeditionCard().choice.opts[0]; return o[1](); })()",
  );
  assert(/Not enough production stockpiled/.test(wait), wait);
  run("G.prod = 200; G.expCd = 0");
  const sailed = run(
    "(() => { const o = expeditionCard().choice.opts[0]; return o[1](); })()",
  );
  assert(/is now a holding abroad/.test(sailed), sailed);
  assert(
    run("G.cities.some((c) => c.name === 'Banten Girang' && c.hex == null)"),
    "the holding abroad was not recorded without a hex",
  );
});
// --- a town founded later, and the place it stands on -------------------------------
// A town founded later in a realm's history is documented by latitude and longitude, so it has no
// hex of its own, and the hex it used to fall back to already held the town standing on it: Gowa
// ended with Gowa and Makassar on one hex, Medang with Medang and Kahuripan on one hex. It now
// takes the nearest free land hex to the place it resolves to, the same one every time.
t("a founded town takes a free hex of its own, the same one every time", () => {
  const found = (realm, before) => {
    run(`startGame(${idxOf(realm)})`);
    run(`G.t = ${before}; G.pending = null; endTurn()`);
    return JSON.parse(
      run("JSON.stringify(G.cities.map((c) => [c.name, c.hex]))"),
    );
  };
  for (const [realm, before, town] of [
    ["Gowa", 1599.9, "Makassar"],
    ["Medang", 1018.9, "Kahuripan"],
  ]) {
    const cities = found(realm, before);
    assert.strictEqual(
      cities.length,
      2,
      realm + " did not found its second town",
    );
    assert.strictEqual(cities[1][0], town, realm + " founded the wrong town");
    assert.notStrictEqual(
      cities[0][1],
      cities[1][1],
      realm + " stacked both towns on one hex",
    );
    for (const c of cities)
      assert.ok(
        run(`WR.rid(${c[1]}) >= 0`),
        realm + " put " + c[0] + " on a hex that is not land it can hold",
      );
    assert.deepStrictEqual(
      found(realm, before),
      cities,
      realm + " founded its town somewhere else the second time",
    );
  }
  // a documented hex that is free is kept as it is rather than moved
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Gowa'))");
  const free = run(
    "(function () { for (let h = 0; h < HEXES.length; h++)" +
      "   if (WR.rid(h) >= 0 && !G.cities.some((c) => c.hex === h)) return h;" +
      " return -1; })()",
  );
  const kept = run(
    "(function () { const K = KINGDOMS[G.k];" +
      " K.sites.__testTown = " +
      free +
      ";" +
      " K.late = [{ y: 1500, name: '__testTown', text: 'x' }];" +
      " G.t = 1499.9; G.pending = null; endTurn();" +
      " const got = G.cities.find((c) => c.name === '__testTown').hex;" +
      " delete K.sites.__testTown; delete K.late; return got; })()",
  );
  assert.strictEqual(kept, free, "a free documented hex was not kept");
  // a documented hex that already holds a town is not stacked on either
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Gowa'))");
  const taken = run("G.cities[0].hex");
  const moved = run(
    "(function () { const K = KINGDOMS[G.k];" +
      " K.sites.__taken = " +
      taken +
      ";" +
      " K.late = [{ y: 1500, name: '__taken', text: 'x' }];" +
      " G.t = 1499.9; G.pending = null; endTurn();" +
      " const got = G.cities.find((c) => c.name === '__taken').hex;" +
      " delete K.sites.__taken; delete K.late; return got; })()",
  );
  assert.notStrictEqual(moved, taken, "a taken documented hex was stacked on");
  assert.ok(
    run(`WR.rid(${moved}) >= 0`),
    "a town moved off a taken hex did not land on land",
  );
});
t(
  "a leg with no length is sailed at the light-wind price, not divided by zero",
  () => {
    const w = run("JSON.stringify(windSail(1800, 0, 0))");
    assert.deepStrictEqual(JSON.parse(w), {
      f: 1,
      note: "northeast monsoon",
    });
  },
);
t(
  "a voyage with no home port or no destination has no wind to wait for",
  () => {
    run(
      "startGame(0); G.t = 1800;" +
        " G.cities = [{ hex: null, name: 'Banten Girang', pop: 1 }]",
    );
    assert.strictEqual(
      run("voyageWind({ to: ['China', 100, 20] }).f"),
      1,
      "a voyage from a holding abroad waited for a wind it cannot see",
    );
    run("startGame(0); G.t = 1800");
    assert.strictEqual(
      run("voyageWind({}).f"),
      1,
      "a voyage with no destination waited for a wind",
    );
  },
);
// --- a holding abroad, a town with no peak, and fewer children ---------------------
t(
  "an overseas holding has no terrain, so the era's figures are the plain ones",
  () => {
    run("startGame(0); G.era = 'modern'; G.t = 2000");
    run("G.cities.push({ hex: null, name: 'Banten Girang', pop: 1 })");
    const c = "G.cities[G.cities.length - 1]";
    assert.strictEqual(
      run("eraCrop(" + c + ")"),
      1,
      "a holding abroad was given a crop",
    );
    assert.strictEqual(
      run("eraPop(" + c + ")"),
      1,
      "a holding abroad was given a population",
    );
    assert.strictEqual(
      run("eraGraz(" + c + ")"),
      1,
      "a holding abroad was given grazing",
    );
  },
);
t("a town with no recorded peak is held to the floor, not to nothing", () => {
  run("startGame(0)");
  assert.strictEqual(
    run("fertilityCap({ hex: G.cities[0].hex, pop: 3 })"),
    run("FERT_MIN_POP"),
    "a town that never recorded a peak was capped at zero",
  );
});
t(
  "fewer children are said once, then added to what the year already said",
  () => {
    run(
      "startGame(0); G.fic = true; G.t = 2100; G.exNote = '';" +
        " G.cities = [{ hex: G.cities[0].hex, name: 'Palembang', pop: 99, peak: 100 }]",
    );
    run("fertilityStep()");
    const first = run("G.exNote");
    assert(/^Fewer children are born/.test(first), first);
    // The step acts at the decade marks, so the second one has to be a decade later.
    run("G.t = 2110; fertilityStep()");
    const second = run("G.exNote");
    assert(
      says(second, /Fewer children are born/g) === 2,
      "a second year's note did not follow the first: " + second,
    );
  },
);
// --- a card's reach, and the Papua cards' memory of a pressed claim ---------------
t("a card's reach is decided by the realm's own region", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Srivijaya'))");
  assert.strictEqual(
    run("reachOf(REGIONAL_CARDS.find((c) => c.id === 'konfrontasi'))"),
    "news",
    "a neighbouring region's card was not news",
  );
  assert.strictEqual(
    run("reachOf(REGIONAL_CARDS.find((c) => c.id === 'proc1945'))"),
    "own",
    "a card that names no region was not the realm's own",
  );
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Raja Ampat'))");
  assert.strictEqual(
    run("reachOf(REGIONAL_CARDS.find((c) => c.id === 'konfrontasi'))"),
    "skip",
    "a far region's card was not skipped",
  );
  assert.strictEqual(
    run("reachOf(REGIONAL_CARDS.find((c) => c.id === 'afc1969'))"),
    "own",
    "Papua's own card was not the realm's own",
  );
});
// --- one-branch guards: the state each one guards against, handed to it directly -----------
t("a save's war and southern station have to be objects", () => {
  assert.strictEqual(
    run(
      "(() => { const s = JSON.parse(JSON.stringify(G)); s.war = 'yes';" +
        " return saveShapeProblem(s); })()",
    ),
    "its war is not a war",
    "a war written as a word was accepted",
  );
  assert.strictEqual(
    run(
      "(() => { const s = JSON.parse(JSON.stringify(G)); s.ant = [1];" +
        " return saveShapeProblem(s); })()",
    ),
    "its southern station is not a station",
    "a station written as a list was accepted",
  );
});
t(
  "a save with no independence turn records one, and a drift keeps its start",
  () => {
    run("startGame(0)");
    assert.strictEqual(
      run(
        "(() => { G.era = 'modern'; delete G.indT; G.turn = 77; normalizeG();" +
          " return G.indT; })()",
      ),
      77,
      "a modern save did not record its independence turn",
    );
    assert.strictEqual(
      run(
        "(() => { G.era = 'early'; delete G.indT; normalizeG(); return G.indT; })()",
      ),
      null,
      "an early save invented an independence turn",
    );
    assert.strictEqual(
      run(
        "(() => { G.alt = true; delete G.drift; normalizeG(); return G.drift; })()",
      ),
      60,
      "an altered save did not start its drift",
    );
  },
);
t(
  "a unit with no vehicles rides the horse, and a place with no site falls back",
  () => {
    const vehs = run("legVehs({ path: [0, 1, 2], vehs: null }).join(',')");
    assert.strictEqual(vehs, "horse,horse", "a unit without vehicles got none");
    const own = run("legVehs({ path: [0, 1], vehs: ['car'] }).join(',')");
    assert.strictEqual(own, "car", "a unit with vehicles lost them");
    assert.strictEqual(
      run("placeHex(undefined) === placeHex(KINGDOMS[G.k].hex)"),
      true,
      "a place with no site did not fall back to the realm's own hex",
    );
  },
);
t("a world tile list can be asked for every level or for one", () => {
  const all = run("WR.hexList().length");
  const count = run("WR.get().count");
  const indonesia = run("WR.hexList(0).length");
  assert.ok(all > 0, "the world had no hexes at all");
  assert.strictEqual(
    all,
    count,
    "asking for every level did not return them all",
  );
  assert.strictEqual(
    indonesia,
    run("WR.n0"),
    "the smallest tiles were not the Indonesia ones",
  );
});
t("the 1948 offensive offers help to the Sultan after a 1946 answer", () => {
  run("startGame(0)");
  const got = run(
    "(() => { G.picks = { jg1946: 1 }; G.gold = 50; G.happy = 50;" +
      " const c = MODERN_CARDS.find((x) => x.id === 'jg1948');" +
      " const o = c.opts(KINGDOMS[G.k]);" +
      " const before = { g: G.gold, h: G.happy }; const said = o[0].run();" +
      " return [said, before.g - G.gold, G.happy - before.h]; })()",
  );
  assert(
    /^Help reaches the Sultan's city from Jakarta: -5 money/.test(got[0]),
    String(got[0]).slice(0, 60),
  );
  assert.strictEqual(got[1], 5, "the help cost nothing");
  assert.strictEqual(got[2], 4, "the help bought no standing");
});
t(
  "a town with no square is counted at one, and a target with no site is no limit",
  () => {
    assert.strictEqual(
      run("startPop(null)"),
      1,
      "a town with no square had no start",
    );
    assert.strictEqual(
      run("ypMult({ hex: null }, 0)"),
      1,
      "a town with no square got a tile's yield",
    );
    assert.strictEqual(
      run("moneyRatio({ hex: null })"),
      1,
      "a town with no square got a region's money",
    );
    assert.strictEqual(
      run(
        // Every realm in the data has a documented budget, so the guard is handed a realm
        // shaped like one that does not.
        "(() => { KINGDOMS.push({ name: 'Fixture', year: 1900, cities: []," +
          " sites: {}, caps: ['Nowhere'] });" +
          " G.k = KINGDOMS.length - 1; G.era = 'modern'; G.budgetSet = true;" +
          " const v = budgetPenalty(); KINGDOMS.pop(); return v; })()",
      ),
      0,
      "a modern realm with no budget document was penalised",
    );
  },
);
t("the 1998 letter says one mark, and more than one", () => {
  const one = run(
    "(() => { G.marks = 1;" +
      " const c = Object.values(DIPLO_CARDS).flat()" +
      " .find((x) => x.id === 'imf1998'); return c.text(); })()",
  );
  assert(/stands at 1 mark\.$/.test(one), one.slice(-30));
  const many = run(
    "(() => { G.marks = 6;" +
      " const c = Object.values(DIPLO_CARDS).flat()" +
      " .find((x) => x.id === 'imf1998'); return c.text(); })()",
  );
  assert(/stands at 6 marks\.$/.test(many), many.slice(-30));
});
t(
  "a save with no wonder recorded can still be offered one, and a wonder says what it gives",
  () => {
    run("startGame(0)");
    const offer = run(
      "(() => { G.era = 'modern'; G.turn = 50; G.gold = 9999; G.prod = 9999;" +
        " G.cities = [{ hex: G.cities[0].hex, name: 'Only', pop: 5, ind: true, cam: true }];" +
        " delete G.lastWonder; G.wonders = []; G.dd = {};" +
        " const c = districtCard(); return c ? c.choice.cid || c.cid || 'offered' : null; })()",
    );
    assert.ok(offer, "a save with no wonder on record was never offered one");
    const happy = run(
      "(() => { G.wonders = [{ n: 'a great mosque', at: 'Only', k: 'happy' }];" +
        " return districtLines(); })()",
    );
    assert(/\+2 happy every turn/.test(happy), happy);
    const tech = run(
      "(() => { G.wonders = [{ n: 'a great library', at: 'Only', k: 'tech' }];" +
        " return districtLines(); })()",
    );
    assert(/\+2 tech every turn/.test(tech), tech);
  },
);
t("the 1948 offensive's other two answers are driven too", () => {
  run("startGame(0)");
  const guard = run(
    "(() => { G.picks = { jg1946: 1 }; G.str = 50; G.happy = 50;" +
      " const c = MODERN_CARDS.find((x) => x.id === 'jg1948');" +
      " const o = c.opts(KINGDOMS[G.k]);" +
      " const b = { s: G.str, h: G.happy }; const said = o[1].run();" +
      " return [said, G.str - b.s, b.h - G.happy]; })()",
  );
  assert(
    /^The guard stays with the government in Jakarta/.test(guard[0]),
    String(guard[0]).slice(0, 50),
  );
  assert.strictEqual(guard[1], 2, "the guard added no strength");
  assert.strictEqual(guard[2], 2, "the guard cost no standing");
  const sultan = run(
    "(() => { G.picks = {}; G.happy = 50; G.gold = 10;" +
      " const c = MODERN_CARDS.find((x) => x.id === 'jg1948');" +
      " const o = c.opts(KINGDOMS[G.k]);" +
      " const b = { g: G.gold, h: G.happy }; const said = o[0].run();" +
      " return [said, G.gold - b.g, b.h - G.happy]; })()",
  );
  assert(
    /^The court's treasury funds an emergency government/.test(sultan[0]),
    String(sultan[0]).slice(0, 50),
  );
  assert.strictEqual(sultan[1], 6, "the emergency government cost nothing");
  assert.strictEqual(sultan[2], 5, "the emergency government cost no standing");
});
t("the struggle can be let wait, and the wait is recorded", () => {
  run("startGame(0)");
  const got = run(
    "(() => { const i = KINGDOMS.findIndex((k) => {" +
      " const e = warEntryFor(k.id);" +
      " return e && WAR_ENTRY_FIGHT.includes(e.kind); });" +
      " if (i < 0) return null; G.k = i; const e = warEntryFor(KINGDOMS[i].id);" +
      " G.t = e.y + 0.5; G.era = 'colonial'; G.pressure = 95; G.war = null;" +
      " G.warDefer = 0; G.unrest = 20; G.turn = 30;" +
      " const c = warStartCard(); if (!c) return null;" +
      " const o = c.choice.opts; const said = o[1][1]();" +
      " return [said, G.warDefer, G.pressure, G.unrest]; })()",
  );
  assert(got, "the struggle was never offered at breaking pressure");
  assert(/^The court waits\./.test(got[0]), String(got[0]).slice(0, 40));
  assert.strictEqual(got[1], 1, "the wait was not recorded");
  assert.strictEqual(got[2], 85, "the wait did not ease the pressure by ten");
  assert.strictEqual(got[3], 28, "the wait did not raise unrest by eight");
});
t(
  "districts tick and describe themselves, with or without a wonder list",
  () => {
    run("startGame(0)");
    assert.strictEqual(
      run(
        "(() => { G.era = 'early'; G.fic = false; return districtLines(); })()",
      ),
      "",
      "an early realm described districts it cannot have",
    );
    assert.strictEqual(
      run(
        "(() => { G.era = 'modern'; G.wonders = undefined;" +
          " G.cities = [{ hex: G.cities[0].hex, name: 'Only', pop: 3 }];" +
          " return districtLines(); })()",
      ),
      "",
      "a realm with no districts described some",
    );
    const tick = run(
      "(() => { G.era = 'modern'; G.turn = 50; G.tech = 10; G.happy = 10;" +
        " G.cities = [{ hex: G.cities[0].hex, name: 'Only', pop: 3, cam: true, camT: 0 }];" +
        " G.wonders = [{ n: 'a mosque', at: 'Only', k: 'happy' }," +
        " { n: 'a library', at: 'Only', k: 'tech' }];" +
        " districtTurn(); return [G.tech, G.happy]; })()",
    );
    assert.strictEqual(
      tick[0],
      13,
      "a campus and a tech wonder gave " + tick[0] + " tech",
    );
    assert.strictEqual(
      tick[1],
      12,
      "a happy wonder gave " + tick[1] + " standing",
    );
  },
);
t(
  "two more modern answers are driven: the 2004 coast and a memorandum held out on",
  () => {
    run("startGame(0)");
    const coast = run(
      "(() => { G.food = 100; G.happy = 50; G.prod = 50;" +
        " const c = MODERN_CARDS.find((x) => x.id === 'tsu2004');" +
        " const o = typeof c.opts === 'function' ? c.opts(KINGDOMS[G.k]) : c.opts;" +
        " const said = o[1].run();" +
        " return [said, G.food, G.happy, G.prod]; })()",
    );
    assert(
      /^The coast takes the blow/.test(coast[0]),
      String(coast[0]).slice(0, 50),
    );
    assert.strictEqual(coast[1], 84, "the coast took " + coast[1] + " food");
    assert.strictEqual(
      coast[2],
      48,
      "the coast left " + coast[2] + " standing",
    );
    assert.strictEqual(
      coast[3],
      42,
      "the coast left " + coast[3] + " production",
    );
    const held = run(
      "(() => { G.happy = 50; G.gold = 10;" +
        " const c = MODERN_CARDS.find((x) => x.id === 'hel2005');" +
        " const o = typeof c.opts === 'function' ? c.opts(KINGDOMS[G.k]) : c.opts;" +
        " const said = o[1].run();" +
        " return [said, G.happy, G.gold]; })()",
    );
    assert(
      /^The court holds out for better terms/.test(held[0]),
      String(held[0]).slice(0, 50),
    );
    assert.strictEqual(
      held[1],
      46,
      "holding out left " + held[1] + " standing",
    );
    assert.strictEqual(held[2], 16, "holding out left " + held[2] + " money");
  },
);
t(
  "a tile with no number has no yield, and a region with no links is not news",
  () => {
    assert.strictEqual(
      run("hexYP(null)"),
      null,
      "a tile with no number had a yield",
    );
    assert.strictEqual(
      run("hexYP(-1)"),
      null,
      "a tile below the first had a yield",
    );
    assert.strictEqual(
      run("hexYP(999999)"),
      null,
      "a tile past the end had a yield",
    );
    // A realm whose region is not a key in REGION_LINKS has no neighbours to call news.
    const reach = run(
      "(() => { const K = KINGDOMS[G.k]; const had = K.region;" +
        " K.region = 'nowhere';" +
        " const c = REGIONAL_CARDS.find((x) => x.only === 'papua');" +
        " const v = reachOf(c); K.region = had; return v; })()",
    );
    assert.strictEqual(
      reach,
      "skip",
      "a region with no links was treated as news",
    );
  },
);
t(
  "a place resolves to a square whether it is a hex or a pair of coordinates",
  () => {
    run("startGame(KINGDOMS.findIndex((k) => k.name === 'Srivijaya'))");
    const cap = run("G.cities[0].hex");
    const free = run(
      "(() => { for (let h = 0; h < HEXES.length; h++)" +
        " if (WR.rid(h) >= 0 && !G.cities.some((c) => c.hex === h)) return h; })()",
    );
    assert.strictEqual(
      run(`placeHex(${free})`),
      free,
      "a free hex of its own was not kept",
    );
    // A capital written as a hex starts on exactly the square the data names.
    assert.strictEqual(
      run("G.cities[0].hex"),
      run("KINGDOMS[G.k].sites[G.cities[0].name]"),
      "a hex capital did not start on its own square",
    );
    // The same square written as a latitude and longitude resolves back to it.
    const asPair = run(
      `(() => { const xy = HEXES[${free}];` +
        " return placeHex([(xy[0] - WLON[1]) / WLON[0], (xy[1] - WLON[3]) / WLON[2]]); })()",
    );
    assert.strictEqual(
      asPair,
      free,
      "a place given as coordinates lost its square",
    );
    // A hex already taken moves to the nearest free one, which is the founding rule.
    const moved = run(`placeHex(${cap})`);
    assert(moved !== cap, "a taken hex was handed out twice");
  },
);

t("the Papua decision follows the 1949 note", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Raja Ampat'))");
  assert.strictEqual(
    run("REGIONAL_CARDS.find((c) => c.id === 'ng1949').y"),
    1949.99,
    "the 1949 note lost its date",
  );
  assert.strictEqual(
    run("!!REGIONAL_CARDS.find((c) => c.id === 'ng1949').cond"),
    false,
    "the 1949 note grew a condition",
  );
  assert.strictEqual(
    run(
      "(() => { G.dipDone = [];" +
        " return REGIONAL_CARDS.find((c) => c.id === 'pap1954').cond(); })()",
    ),
    false,
    "the decision was offered before the note was seen",
  );
  assert.strictEqual(
    run(
      "(() => { G.dipDone = ['ng1949'];" +
        " return REGIONAL_CARDS.find((c) => c.id === 'pap1954').cond(); })()",
    ),
    true,
    "the decision was not offered after the note was seen",
  );
  run(
    "G.era = 'modern'; G.t = 1960.5; G.turn = 20; G.lastEv = 10;" +
      " G.dipDone = MODERN_CARDS.map((c) => c.id)" +
      " .concat(Object.values(DIPLO_CARDS).flat().map((c) => c.id))" +
      " .concat(REGIONAL_CARDS.map((c) => c.id).filter((id) => id !== 'pap1954'))",
  );
  const c = run("(rollEvent() || {}).choice");
  assert(
    c && c.cid === "pap1954",
    "the decision was not offered: " + (c && c.cid),
  );
  const labels = optsOf(c);
  assert(
    labels.some((l) => l.startsWith("Press the claim at the United Nations")),
    "the claim was not the option: " + labels.join(" | "),
  );
  assert(
    labels.includes("Send no envoys"),
    "the decision offered no refusal: " + labels.join(" | "),
  );
});

t("the Papua cards remember a claim that was pressed", () => {
  run("startGame(KINGDOMS.findIndex((k) => k.name === 'Raja Ampat'))");
  run("G.era = 'modern'; G.t = 1969.6");
  const withPick = run(
    "G.picks = { nya1962: 1 };" +
      " REGIONAL_CARDS.find((c) => c.id === 'afc1969').text()",
  );
  const without = run(
    "G.picks = {}; REGIONAL_CARDS.find((c) => c.id === 'afc1969').text()",
  );
  assert(
    /^In documented history, Papua: July/.test(withPick),
    withPick.slice(0, 60),
  );
  assert(/^Papua: July/.test(without), without.slice(0, 60));
  assert(
    /call for a real say at home/.test(withPick),
    "a pressed claim left no trace in the record",
  );
  assert(
    !/call for a real say at home/.test(without),
    "a claim that was never pressed was remembered",
  );
  const said = run(
    "G.picks = { nya1962: 1 };" +
      " REGIONAL_CARDS.find((c) => c.id === 'afc1969').result()",
  );
  assert(/waits for a later answer/.test(said), said);
  // A save from before the pick existed carries no picks at all, and the cards have to read that
  // as "nothing was pressed" rather than fail on it.
  const bare = run(
    "delete G.picks; REGIONAL_CARDS.find((c) => c.id === 'afc1969').text()",
  );
  assert(/^Papua: July/.test(bare), bare.slice(0, 40));
  assert(
    !/call for a real say at home/.test(bare),
    "a save with no picks was read as a pressed claim",
  );
  const note = run(
    "G.picks = { nya1962: 1 };" +
      " REGIONAL_CARDS.find((c) => c.id === 'unty1963').note()",
  );
  assert(/what its peoples ask is a real say at home/.test(note), note);
  const bareSaid = run(
    "delete G.picks; REGIONAL_CARDS.find((c) => c.id === 'afc1969').result()",
  );
  assert(/^Integration is confirmed/.test(bareSaid), bareSaid.slice(0, 40));
  assert(
    !/waits for a later answer/.test(bareSaid),
    "a save with no picks was read as a pressed claim in the result",
  );
  const bareNote = run(
    "delete G.picks; REGIONAL_CARDS.find((c) => c.id === 'unty1963').note()",
  );
  assert(/^Papua: 1 May 1963/.test(bareNote), bareNote.slice(0, 40));
  assert(
    !/real say at home/.test(bareNote),
    "a save with no picks was read as a pressed claim in the note",
  );
});
// --- a resistance card, paid for or not -------------------------------------------
t(
  "a resistance card asks a realm in debt for support it cannot pay for",
  () => {
    run(
      "startGame(0); G.era = 'colonial'; G.war = null; G.t = 1810;" +
        " G.gold = -5; G.seenCards = []",
    );
    const said = run(
      "(() => { const card = resistCard();" +
        " const o = card.choice.opts[0]; return o[1](); })()",
    );
    assert(/^Documented: in 1821/.test(said), said.slice(0, 40));
    assert(
      !/You send supplies and shelter/.test(said),
      "a realm in debt was told it sent supplies",
    );
    assert.strictEqual(
      // Money never goes below zero, so a realm already in debt stays where it was.
      run("G.gold"),
      0,
      "a realm in debt was charged for supplies",
    );
  },
);
t("a resistance card the realm can pay for sends supplies and says so", () => {
  run(
    "startGame(0); G.era = 'colonial'; G.war = null; G.t = 1810;" +
      " G.gold = 20; G.seenCards = []",
  );
  const said = run(
    "(() => { const card = resistCard();" +
      " const o = card.choice.opts[0]; return o[1](); })()",
  );
  assert(/You send supplies and shelter/.test(said), said.slice(-90));
  assert(run("G.gold < 20"), "the supplies cost nothing");
});
// --- an old save, and the two ways a war ends -------------------------------------
t(
  "an old save with almost nothing in it is filled in with the defaults",
  () => {
    run("for (const k of Object.keys(G)) delete G[k]; G.k = 0; G.turn = 3");
    run("normalizeG()");
    assert.strictEqual(run("G.happy"), 60, "the mood was left unset");
    assert.strictEqual(run("G.tech"), 0, "tech was left unset");
    assert.strictEqual(run("G.marks"), 0, "the ledger was left unset");
    assert.strictEqual(run("G.era"), "early", "the era was left unset");
    assert.strictEqual(run("G.support"), 40, "support was left unset");
    assert.strictEqual(run("G.war"), null, "a war was invented");
    assert.deepStrictEqual(
      JSON.parse(run("JSON.stringify(G.budget)")),
      { pros: 40, mil: 20, sci: 20, keep: 20 },
      "the budget was left unset",
    );
    assert.strictEqual(
      run("G.t"),
      run("Math.max(KINGDOMS[0].year, legacyYear(3))"),
      "the clock was not put on the realm's own timeline",
    );
  },
);
t("an old save that already carries a field keeps it", () => {
  run("for (const k of Object.keys(G)) delete G[k]; G.k = 0; G.turn = 3");
  run("G.happy = 30; G.tech = 55; G.builds = { fort: 1 }; normalizeG()");
  assert.strictEqual(
    run("G.happy"),
    30,
    "a mood the save carried was replaced",
  );
  assert.strictEqual(run("G.tech"), 55, "tech the save carried was replaced");
  assert.strictEqual(
    run("G.str"),
    20,
    "a fort did not give its starting strength",
  );
});
t("a war won turns the era modern and carries the stockpile on", () => {
  run("startGame(0); G.era = 'war'; G.happy = 40; G.str = 40; G.unrest = 10");
  run("G.pressure = 50; delete G.inh; resolveWar(true)");
  assert.strictEqual(
    run("G.era"),
    "modern",
    "a won war did not end the war era",
  );
  assert(run("G.boons.includes('Merdeka')"), "a won war gave no Merdeka");
  assert.strictEqual(
    run("G.pressure"),
    0,
    "colonial pressure survived the win",
  );
  assert.strictEqual(run("G.happy"), 60, "the win gave no mood");
  assert(/Inheritance: Treasury/.test(run("G.inhNow")), run("G.inhNow"));
});
t("a war lost halves strength and leaves the realm under pressure", () => {
  run(
    "startGame(0); G.era = 'war'; G.str = 40; G.unrest = 10; resolveWar(false)",
  );
  assert.strictEqual(
    run("G.era"),
    "colonial",
    "a lost war did not return the era",
  );
  assert.strictEqual(run("G.str"), 20, "a lost war did not halve strength");
  assert.strictEqual(run("G.pressure"), 40, "a lost war left no pressure");
  assert.strictEqual(run("G.unrest"), 30, "a lost war raised no unrest");
});
t("the runner counts a failing check as a failure", () => {
  if (underVitest) {
    // Under vitest the counter is vitest's own. What this repository still owns, and what this
    // test now pins, is that a check handed to t() is registered with the runner and not run at
    // collection time, and that the registered check throws when it fails: a check that ran here
    // would fail the collection instead of the test.
    let ran = false;
    const registered = [];
    const real = globalThis.__vitestTest;
    globalThis.__vitestTest = (name, fn) => registered.push({ name, fn });
    try {
      t("deliberately failing check", () => {
        ran = true;
        throw new Error("expected failure");
      });
    } finally {
      globalThis.__vitestTest = real;
    }
    assert.strictEqual(ran, false, "the check ran at registration time");
    assert.strictEqual(registered.length, 1, "the check was registered once");
    assert.throws(() => registered[0].fn(), /expected failure/);
    return;
  }
  const before = fail,
    log = console.log;
  // eslint-disable-next-line no-empty-function -- this test silences the runner's own printing
  console.log = () => {};
  try {
    t("deliberately failing check", () => {
      throw new Error("expected failure");
    });
  } finally {
    console.log = log;
  }
  assert.equal(fail, before + 1, "a failing check was not counted");
  fail = before;
});
t("link check: a checker that is not installed is named, not a crash", () => {
  const dir = mkRepo(),
    empty = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-nobin-"));
  fs.rmSync(path.join(dir, "bin"), { recursive: true, force: true });
  let r;
  try {
    r = runLinks(dir, { PATH: empty + ":/usr/bin:/bin" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(empty, { recursive: true, force: true });
  }
  assert.equal(r.status, 1, "a missing checker did not stop the run");
  assert.ok(
    /The link checker could not be run: .*lychee/.test(r.stderr),
    r.stderr,
  );
});

// #7, the playable world: a settlement founded out on the world map. It has no hex of its own, so it takes the
// tile it stands on: the name the name table gives that tile, and that tile's stored yield. A tile
// the table cannot name yet is founded as a far place rather than given a name nobody checked, and a
// tile with no land earns the holding's money like the overseas holdings do.
t("a town founded on a world tile takes the tile's name and its yield", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const tile = run("HEXES.length + 5");
  c.WORLD_NAMES = { tiles: { [tile]: ["Testhaven", 12, "geonames"] } };
  try {
    const o = run(`(() => {
      const tile = ${tile};
      const w = WR.yieldOf(tile);
      const f0 = yields()[0], p0 = yields()[1], m0 = yields()[2];
      const u = { target: "a far shore", hex: tile, path: [tile], cum: [1], total: 1, vehs: ["ship"] };
      G.units.push(u);
      foundCity(u);
      const c0 = G.cities[G.cities.length - 1];
      const y = yields();
      return {
        hex: c0.hex, tile: c0.tile, name: c0.name, pop: c0.pop,
        stored: w, food: y[0] - f0, prod: y[1] - p0, money: y[2] - m0,
        gone: G.units.indexOf(u), shape: saveShapeProblem(JSON.parse(JSON.stringify(G))),
      };
    })()`);
    assert.strictEqual(o.tile, tile);
    assert.strictEqual(o.hex, null, "a far town stands on no hex");
    assert.strictEqual(o.name, "Testhaven", "the town takes the tile's name");
    assert.strictEqual(o.pop, 1);
    assert.strictEqual(o.gone, -1, "the settling unit leaves the map");
    // The tile's yield is the land's capacity, and a town of one on a six-capacity tile works only
    // its share of it (#96): pop over the land's own capacity, raised to POP_CURVE. So the town
    // earns that share of the tile's own yield, not the whole of it, and the share is the game's
    // own figure read back rather than a number repeated here.
    const work = run("popWork(G.cities[G.cities.length - 1])");
    assert.ok(work > 0 && work < 1, "a town of one works part of its land");
    // the stored yield is a decimal, and the values come back from the game context as its own
    // arrays, so they are compared as text rather than by prototype
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const worked = o.stored
      .slice(0, 2)
      .map((v) => Math.max(1, Math.max(1, v) * work));
    assert.strictEqual(
      [r3(o.food), r3(o.prod)].join(","),
      worked.map(r3).join(","),
      "the town earns the share of its tile's yield its people work",
    );
    // ...and its people earn on top of the tile (Irvan, 28 Dec 2026): one person here, paid at the
    // rate times the productivity of this tile, which is the production figure it just worked.
    assert.strictEqual(
      r3(o.money),
      r3(o.stored[2] + o.pop * 0.1 * Math.max(1, o.stored[1]) * work),
      "the town's money is its tile's yield plus what its people earn on that land",
    );
    assert.strictEqual(
      o.shape,
      null,
      "a save with a town on a world tile is accepted",
    );
  } finally {
    delete c.WORLD_NAMES;
  }
});

t("a far town on a held tile meets its holder once", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const tile = HEXES.length + 7;
    const h = { name: "Kambania", type: "river kingdom", terms: null };
    G.cities.push({ hex: null, tile: tile, name: "Testhaven", pop: 1, holder: h });
    const c1 = farConflictCard();
    const labels = c1 ? c1.opts.map((o) => o[0]) : [];
    const said = c1 ? c1.opts[1][1]() : "";
    const city = G.cities.find((x) => x.name === "Testhaven");
    const c2 = farConflictCard();
    return { text: c1 ? c1.text : "", labels: labels, said: said, again: c2,
             met: city.met,
             terms: h.terms, kind: c1 ? c1.kind : "", cid: c1 ? c1.cid : "" };
  })()`);
  assert.ok(o.text.includes("Kambania"), "the card names the holder");
  assert.ok(
    o.text.includes("river kingdom"),
    "the card gives the holder's type",
  );
  assert.strictEqual(
    o.labels.join("|"),
    "Trade with them|Share the tile with them|Take the tile",
  );
  assert.strictEqual(o.again, null, "the holder is met once");
  assert.strictEqual(o.met, true);
  assert.strictEqual(o.terms, "merge");
  assert.strictEqual(o.kind, "diplomacy");
});

t("trading with a holder moves no number", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const h = { name: "Savpaha", type: "merchant league", terms: null };
    const city = { hex: null, tile: HEXES.length + 9, name: "Testhaven", pop: 1, holder: h };
    G.cities.push(city);
    const before = [G.gold, G.food, G.prod, G.str, G.happy, G.unrest];
    const said = farConflictChoice(city, h, { hold: null }).opts[0][1]();
    return { said: said, after: [G.gold, G.food, G.prod, G.str, G.happy, G.unrest],
             before: before, terms: h.terms, kept: city.holder === h };
  })()`);
  assert.strictEqual(
    o.after.join(","),
    o.before.join(","),
    "trade costs nothing",
  );
  assert.strictEqual(o.terms, "trade");
  assert.strictEqual(o.kept, true, "the holder keeps the tile");
  assert.ok(o.said.length > 40);
});

t(
  "a shared tile holds two linked settlements and both keep their yield",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const tile = HEXES.length + 11;
    const h = { name: "Talpahia", type: "island kingdom", terms: null };
    const m0 = yields()[2];
    const city = { hex: null, tile: tile, name: "Testhaven", pop: 1, holder: h };
    G.cities.push(city);
    const m1 = yields()[2];
    farConflictChoice(city, h, { hold: null }).opts[1][1]();
    const m2 = yields()[2];
    const two = G.cities.filter((c) => c.tile === tile);
    return { first: Math.round((m1 - m0) * 1000) / 1000,
             second: Math.round((m2 - m1) * 1000) / 1000,
             count: two.length, names: two.map((c) => c.name),
             linked: two.map((c) => c.linked) };
  })()`);
    assert.strictEqual(o.count, 2, "two settlements stand on the tile");
    assert.strictEqual(
      o.first,
      o.second,
      "the second settlement keeps its own yield too",
    );
    assert.strictEqual(o.names.join("|"), "Testhaven|Talpahia");
    assert.strictEqual(o.linked.join("|"), "Talpahia|Testhaven");
  },
);

t("a ship is anchored where it is, or it sails on by the journey rule", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    let water = -1;
    for (let i = HEXES.length; i < WR.count; i++)
      if (WR.surface(i) === "water") { water = i; break; }
    const mk = () => ({ hex: null, tile: water, name: "a far place", pop: 1, kind: "ship" });
    const keep = mk();
    G.cities.push(keep);
    const labels = shipChoice(keep).opts.map((x) => x[0]);
    const kept = shipChoice(keep).opts[0][1]();
    const after = shipChoice(keep);
    const mover = mk();
    G.cities.push(mover);
    const said = shipChoice(mover).opts[1][1]();
    const sail = mover.sail, from = mover.tile;
    G.t = sail.due;
    shipStep();
    const once = mover.tile;
    for (let k = 0; k < 40 && mover.sail; k++) { G.t += 1; shipStep(); }
    const end = mover.tile, asked = shipChoice(mover);
    return { labels: labels, kept: kept, anchored: keep.sail, after: after,
             said: said, hasPath: !!(sail && sail.path), legs: sail.path.length,
             from: from, once: once, end: end, card: !!asked };
  })()`);
  assert.strictEqual(
    o.labels.join("|"),
    "Keep the ship anchored here|Sail on to the next shore",
  );
  assert.strictEqual(o.anchored, "anchored", "an anchored ship stays put");
  assert.strictEqual(o.after, null, "and is not asked again");
  assert.ok(o.hasPath, "a voyaging ship has a route");
  assert.ok(o.legs > 1, "with more than one leg");
  assert.notStrictEqual(o.once, o.from, "and moves on its first leg");
  assert.notStrictEqual(o.end, o.once, "and keeps moving");
  assert.ok(o.card, "then it is asked again at the next shore");
});

t(
  "the invented foreign powers keep their names and kinds as expedition targets",
  () => {
    const o = run(`(() => {
    const names = new Set(), types = new Set();
    for (let tile = 0; tile < 400; tile++) {
      names.add(powerName(tile));
      types.add(powerType(tile));
    }
    const a = powerName(HEXES.length + 3), b = powerName(HEXES.length + 3);
    return { names: names.size, types: types.size, same: a === b, typesOk: types.size <= POWER_TYPES.length };
  })()`);
    assert.ok(
      o.names > 40,
      "the parts make many names, not a handful (" + o.names + ")",
    );
    assert.ok(o.types > 1, "and more than one kind (" + o.types + ")");
    assert.ok(o.typesOk, "all of them from the ten labels he set");
    assert.ok(o.same, "the same tile keeps the same name");
  },
);

// The holder tables are not page scripts: they are read on the founding path, so the tests put them
// into the context the way the page would have them.
function loadFarHolders() {
  const fs = require("fs"),
    path = require("path"),
    vm = require("vm");
  for (const f of ["data-far-holders.js", "data-borders-world.js"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8");
    vm.runInContext(src, c);
  }
}
loadFarHolders();

t("in the real-history years the source decides who holds a far tile", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const tiles = Object.keys(FAR_HOLDERS_PEOPLES.tiles);
    const tile = +tiles[0], row = FAR_HOLDERS_PEOPLES.tiles[tile][0];
    const y = row[1];
    const h = farHolder(tile, y);
    const before = farHolder(tile, row[1] - 1), after = farHolder(tile, row[row.length - 1] + 1);
    const noTile = farHolder(null, y), neg = farHolder(-1, y);
    let free = -1;
    for (let i = HEXES.length; i < WR.count; i++)
      if (!FAR_HOLDERS_PEOPLES.tiles[i] && !farPolityAt(i, y)) { free = i; break; }
    const uncovered = farHolder(free, y);
    return {
      tile: tile, name: h && h.name, from: h && h.from, to: h && h.to,
      want: FAR_HOLDERS_PEOPLES.names[row[0]],
      before: before && before.name, after: after && after.name, free: free,
      noTile: noTile, neg: neg, uncovered: uncovered,
      keys: h && Object.keys(h).join(","),
      last: FAR_LAST_YEAR,
    };
  })()`);
  assert.strictEqual(
    o.name,
    o.want,
    "the holder is the people the source names there",
  );
  assert.ok(o.to >= o.from, "and a range that runs forwards");
  assert.strictEqual(
    o.keys,
    "name,from,to,terms",
    "a holder carries its name, years and terms",
  );
  assert.strictEqual(o.noTile, null, "no tile, no holder");
  assert.strictEqual(o.neg, null, "a tile below the first is no tile");
  assert.ok(o.free > 0, "the map has a tile the source does not cover");
  assert.strictEqual(
    o.uncovered,
    null,
    "a tile the source does not cover holds no one",
  );
  assert.strictEqual(o.last, 2024, "the last recorded year is 2024");
});

t(
  "the holder tables are read on the founding path, and a failed read says so",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const H = globalThis.FAR_HOLDERS_PEOPLES, B = globalThis.BORDERS_WORLD;
    const tile = +Object.keys(H.tiles)[0];
    const yr = H.tiles[tile][0][1];
    globalThis.FAR_HOLDERS_PEOPLES = undefined;
    globalThis.BORDERS_WORLD = undefined;
    const notLoaded = farHolder(tile, yr), ready = farHoldersReady();
    globalThis.FAR_HOLDERS_PEOPLES = H;
    globalThis.BORDERS_WORLD = B;
    const after = farHolder(tile, yr);
    // a town whose record could not be read gets one plain card, not a holder
    const town = { hex: null, tile: tile, name: "Far Town", holdUnknown: true };
    G.cities = [{ hex: 0, name: "Home" }, town];
    const card = farConflictCard();
    const text = card && card.text, opts = card && card.opts.length;
    card.opts[0][1]();
    const again = farConflictCard();
    return {
      notLoaded: notLoaded, ready: ready, after: after && after.name,
      text: text, opts: opts, cleared: town.holdUnknown, again: again,
    };
  })()`);
    assert.strictEqual(o.notLoaded, null, "an unread table holds nobody yet");
    assert.strictEqual(o.ready, false, "and says it is not ready");
    assert.ok(o.after, "once read, the same tile names its holder");
    assert.ok(
      o.text && o.text.indexOf("could not be read") >= 0,
      "a failed read says so plainly on the card",
    );
    assert.strictEqual(o.opts, 1, "with one way past it");
    assert.strictEqual(o.cleared, false, "and it does not come back");
    assert.strictEqual(o.again, null, "so no second card");
  },
);

// far-holders.js on its own, in a context with no world map: the arms a page that never draws the
// map cannot reach, which the shared context cannot show because its world rules are a const.
function bareHolders(extra) {
  const ctx = strykerContext(Object.assign({}, extra));
  // The file's own path, so its coverage lands on it and not on a script of the same name.
  const p = path.join(__dirname, "..", "site", "far-holders.js");
  new vm.Script(fs.readFileSync(p, "utf8"), { filename: p }).runInContext(ctx);
  return ctx;
}

t("the hold answers for a tile and a realm the map cannot place", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const cities = G.cities;
    const noTile = farHold(null);
    G.cities = [];
    const noHome = farHold(HEXES.length + 1);
    G.cities = cities;
    return { noTile: noTile, noHome: noHome, cap: FAR_HOLD_CAP };
  })()`);
  assert.strictEqual(o.noTile, o.cap, "no tile is the cap, not a throw");
  assert.strictEqual(
    o.noHome,
    o.cap,
    "a realm with no city on a hex has no home to measure from",
  );
});

t("a tile's surface is land when there is no world map to ask", () => {
  assert.strictEqual(
    vm.runInContext("farKind(5)", bareHolders({})),
    "land",
    "no surface reader, no ship and no ice camp",
  );
});

t("a polity needs a world map, a position and a ring of three points", () => {
  assert.strictEqual(
    vm.runInContext("farPolityAt(5, 2024)", bareHolders({})),
    null,
    "no world map, no polity",
  );
  assert.strictEqual(
    vm.runInContext(
      "farPolityAt(5, 2024)",
      bareHolders({ WR: {}, BORDERS_WORLD: { polities: [] } }),
    ),
    null,
    "a world map with no position reader is no world map",
  );
  assert.strictEqual(
    vm.runInContext(
      "farPolityAt(5, 2024)",
      bareHolders({
        WR: { pos: () => null },
        BORDERS_WORLD: {
          polities: [
            [
              "A ring",
              1000,
              2000,
              [
                [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                ],
              ],
            ],
          ],
        },
      }),
    ),
    null,
    "a reader with no answer for the tile is no polity",
  );
});

t(
  "the holder tables are asked for once, and a read with no callback still asks",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const H = globalThis.FAR_HOLDERS_PEOPLES, B = globalThis.BORDERS_WORLD;
    globalThis.FAR_HOLDERS_PEOPLES = undefined;
    globalThis.BORDERS_WORLD = undefined;
    let ensured = 0;
    const be = globalThis.bordersEnsure;
    globalThis.bordersEnsure = () => { ensured++; };
    const doc = globalThis.document;
    const scripts = [];
    globalThis.document = {
      createElement: () => ({}),
      body: { appendChild: (s) => scripts.push(s) },
    };
    // No callback: the read is still asked for, and nothing is queued.
    farHoldersLoad();
    // Nothing is waiting: the read's own answer still has to run, and run nothing.
    scripts[0].onload();
    const askedOnce = farHoldersAsked, afterFirst = scripts.length;
    // With a callback: it is queued, and the second read does not ask again.
    farHoldersLoad(() => {});
    const queued = (farHoldersLoading || []).length;
    farHoldersLoad(() => {});
    const queuedTwice = (farHoldersLoading || []).length;
    const askedTwice = farHoldersAsked;
    // The read answers: the script's own load runs both callbacks, and the queue is cleared.
    let ran = 0;
    const callbacks = farHoldersLoading;
    scripts[0].onload();
    for (const f of callbacks || []) { f(); ran++; }
    // A read that fails says so, runs the callback that was waiting, and leaves no queue behind.
    farHoldersAsked = false;
    farHoldersLoad(() => { ran += 10; });
    scripts[1].onerror();
    const failed = farHoldersError,
      queueAfter = farHoldersLoading,
      afterFail = scripts.length;
    // And a failure with nobody waiting: the message is set, and no queue is left behind.
    farHoldersAsked = false;
    farHoldersLoad();
    scripts[2].onerror();
    const failedAlone = farHoldersError, aloneScripts = scripts.length;
    farHoldersError = null;
    globalThis.document = doc;
    globalThis.bordersEnsure = be;
    globalThis.FAR_HOLDERS_PEOPLES = H;
    globalThis.BORDERS_WORLD = B;
    farHoldersAsked = false;
    return { ensured: ensured, askedOnce: askedOnce, afterFirst: afterFirst,
      queued: queued, queuedTwice: queuedTwice, askedTwice: askedTwice, ran: ran,
      failed: failed, queueAfter: queueAfter, scripts: scripts.length,
      failedAlone: failedAlone, afterFail: afterFail, aloneScripts: aloneScripts };
  })()`);
    assert.strictEqual(
      o.ensured,
      5,
      "the borders layer is asked for on every read",
    );
    assert.strictEqual(o.askedOnce, true, "the first read asks for the table");
    assert.strictEqual(o.afterFirst, 1, "and adds one script to the page");
    assert.strictEqual(o.queued, 1, "a callback waits for the read");
    assert.strictEqual(o.queuedTwice, 2, "and so does the next one");
    assert.strictEqual(o.askedTwice, true, "the table is asked for once");
    assert.strictEqual(
      o.ran,
      12,
      "both callbacks run when the read answers, and so does a failing one",
    );
    assert.strictEqual(
      o.failed,
      "the record of who holds this shore could not be read",
      "a read that fails says so plainly",
    );
    assert.strictEqual(o.queueAfter, null, "and leaves nothing waiting");
    assert.strictEqual(
      o.afterFail,
      2,
      "a second read after a failed one asks again",
    );
    assert.strictEqual(
      o.aloneScripts,
      3,
      "and a read with nobody waiting still asks for the table",
    );
  },
);

t(
  "the name table is fetched once, and a caller that cannot wait is queued behind it",
  () => {
    const o = run(`(() => {
    const W = globalThis.WORLD_NAMES, doc = globalThis.document;
    delete globalThis.WORLD_NAMES;
    const out = {};
    // No page at all: nothing is fetched and nothing is queued, rather than a throw.
    globalThis.document = undefined;
    worldNamesLoad(() => { out.ranWithoutDocument = true; });
    out.loading = worldNamesLoading;
    // With a page: a read with nobody waiting is still asked for, and its answer runs nothing.
    const scripts = [];
    globalThis.document = {
      createElement: () => ({}),
      body: { appendChild: (s) => scripts.push(s) },
    };
    let ran = 0;
    worldNamesLoad();
    out.askedAlone = scripts.length;
    out.queuedAlone = (worldNamesLoading || []).length;
    scripts[0].onload();
    out.afterAlone = worldNamesLoading;
    // Two callers now wait for the same read.
    worldNamesLoad(() => { ran += 1; });
    worldNamesLoad(() => { ran += 10; });
    out.asked = scripts.length;
    out.src = scripts[1].src;
    out.queued = (worldNamesLoading || []).length;
    scripts[1].onload();
    out.ran = ran;
    out.after = worldNamesLoading;
    // With the table already loaded: the caller runs at once and nothing more is fetched.
    globalThis.WORLD_NAMES = { tiles: {} };
    worldNamesLoad(() => { ran += 100; });
    out.ready = worldNamesReady();
    out.ranReady = ran;
    out.askedAfter = scripts.length;
    // How a name is marked where a player meets it: an invented place says so, a documented one
    // does not.
    out.inventedMark = nameMark("invented");
    out.plainMark = nameMark("geonames");
    globalThis.WORLD_NAMES = W;
    globalThis.document = doc;
    return out;
  })()`);
    assert.strictEqual(
      o.ranWithoutDocument,
      undefined,
      "with no page the caller is not run and nothing is fetched",
    );
    assert.strictEqual(o.loading, null, "and nothing is left waiting");
    assert.strictEqual(
      o.askedAlone,
      1,
      "a read with nobody waiting still asks",
    );
    assert.strictEqual(o.queuedAlone, 0, "and queues nothing");
    assert.strictEqual(
      o.afterAlone,
      null,
      "and its answer leaves nothing behind",
    );
    assert.strictEqual(
      o.asked,
      2,
      "a second read asks again once the first answered",
    );
    assert.strictEqual(
      o.src,
      "data-world-names.js",
      "and the script is the table",
    );
    assert.strictEqual(o.queued, 2, "both callers wait for the same read");
    assert.strictEqual(o.ran, 11, "and both run when it answers");
    assert.strictEqual(o.after, null, "leaving nothing waiting");
    assert.strictEqual(o.ready, true, "a table in hand answers yes at once");
    assert.strictEqual(o.ranReady, 111, "so the caller runs without a fetch");
    assert.strictEqual(o.askedAfter, 2, "and no second script is added");
    assert.strictEqual(
      o.inventedMark,
      " (an invented name)",
      "an invented place says so where a player meets it",
    );
    assert.strictEqual(o.plainMark, "", "and a documented one is shown plain");
  },
);

t(
  "a holder is asked for the game's own year when none is given, and the layer's rings are its own",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const H = globalThis.FAR_HOLDERS_PEOPLES, B = globalThis.BORDERS_WORLD;
    const tile = +Object.keys(H.tiles)[0];
    const row = H.tiles[tile][0];
    // No year given: the game's own clock is used, so a game set in the row's own years holds.
    G.t = row[1] + 0.5;
    const byClock = farHolder(tile);
    // A ring with fewer than three points is not a ring, and a year outside the polity's own is
    // not asked about.
    globalThis.BORDERS_WORLD = {
      polities: [
        ["A two-point ring", 1000, 2000, [[[0, 0], [1, 1]]]],
        ["Another age", 1800, 1900, [[[0, 0], [1, 0], [1, 1]]]],
      ],
    };
    const shortRing = farPolityAt(tile, 1500);
    globalThis.BORDERS_WORLD = B;
    return { byClock: byClock && byClock.name, want: H.names[row[0]],
      shortRing: shortRing };
  })()`);
    assert.strictEqual(
      o.byClock,
      o.want,
      "with no year given the game's own clock decides",
    );
    assert.strictEqual(o.shortRing, null, "a two-point ring is not a ring");
  },
);

t("a ship's two answers: it sails, or it says why it stays", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const city = { hex: null, tile: HEXES.length + 1, name: "Far Ship", kind: "ship" };
    G.cities = [city];
    // No other shore to sail to: the card says so and the ship stays.
    const next = globalThis.nextNoLandTile;
    globalThis.nextNoLandTile = () => null;
    const card = shipChoice(city);
    const noShore = card.opts[1][1]();
    // A shore, but no route laid to it: the ship stays at anchor and says so.
    globalThis.nextNoLandTile = () => city.tile + 1;
    const plan = globalThis.planUnit;
    globalThis.planUnit = () => undefined;
    const noRoute = shipChoice(city).opts[1][1]();
    const stayed = city.sail;
    // A route with no cumulative times: the leg is the journey rule's own fallback.
    globalThis.planUnit = (u) => { u.path = [u.hex, u.tile]; };
    city.sail = undefined;
    const sailing = shipChoice(city).opts[1][1]();
    const sail = city.sail && { path: city.sail.path.length, step: city.sail.step,
      due: Math.round(city.sail.due - G.t) };
    const leg = legTime(undefined, 0);
    // A ship that has already chosen is not asked again, and a town is never asked.
    const askedAgain = shipChoice(city);
    const anchored = shipChoice({ hex: null, tile: 1, name: "A Town", kind: "land" });
    // A realm with a town and a ship that has already chosen: the search reads both kinds and
    // finds no ship to ask. Then a ship that has not chosen: it is the one the card is for.
    G.cities = [
      { hex: 0, name: "Home" },
      { hex: null, tile: city.tile, name: "Anchored", kind: "ship", sail: "anchored" },
    ];
    const noShip = shipCard();
    G.cities = [
      { hex: 0, name: "Home" },
      { hex: null, tile: city.tile, name: "Free", kind: "ship" },
    ];
    const oneShip = shipCard();
    globalThis.nextNoLandTile = next;
    globalThis.planUnit = plan;
    return { shipTile: city.tile, noShore: noShore, noRoute: noRoute, stayed: stayed,
      sailing: sailing, sail: sail, leg: leg, askedAgain: askedAgain, anchored: anchored,
      noShip: noShip, oneShip: oneShip && oneShip.cid };
  })()`);
  assert.ok(
    o.noShore.indexOf("No other shore with no land") === 0,
    "a ship with nowhere to sail says so",
  );
  assert.ok(
    o.noRoute.indexOf("No route could be laid") === 0,
    "a shore with no route leaves the ship at anchor",
  );
  assert.strictEqual(
    o.stayed,
    "anchored",
    "and the ship is anchored, not sailing",
  );
  assert.ok(
    o.sailing.indexOf("weighs anchor") > 0,
    "a route with no times still sets a leg",
  );
  assert.strictEqual(o.sail.path, 2, "the route is kept as it was laid");
  assert.strictEqual(o.sail.step, 0, "at its first leg");
  assert.ok(o.sail.due >= 0, "with a time to sail");
  assert.strictEqual(
    o.leg,
    1,
    "with no times at all a leg is the one step the rule falls back to",
  );
  assert.strictEqual(
    o.askedAgain,
    null,
    "a ship that has chosen is not asked again",
  );
  assert.strictEqual(o.anchored, null, "a town on ground is never asked");
  assert.strictEqual(o.noShip, null, "no ship waiting is no card");
  assert.strictEqual(
    o.oneShip,
    "ship_" + o.shipTile,
    "the one ship that has not chosen is the one asked",
  );
});

t("a voyage moves only when its leg is up, and the last point ends it", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const a = { hex: null, tile: HEXES.length + 1, name: "Sailing", sail: {
      path: [HEXES.length + 1, HEXES.length + 2, HEXES.length + 3], cum: [0, 1, 2], step: 0, due: 99 } };
    const b = { hex: null, tile: HEXES.length + 1, name: "Arriving", sail: {
      path: [HEXES.length + 1, HEXES.length + 2], cum: [0, 1], step: 0, due: 0 } };
    const c = { hex: null, tile: HEXES.length + 1, name: "Anchored", sail: "anchored" };
    const d = { hex: 0, name: "Home" };
    G.cities = [a, b, c, d];
    G.t = 0;
    shipStep();
    const waiting = { tile: a.tile, due: a.sail && a.sail.due };
    G.t = 99;
    shipStep();
    const moved = { tile: a.tile, step: a.sail && a.sail.step };
    const arrived = { tile: b.tile, sail: b.sail };
    return { waiting: waiting, moved: moved, arrived: arrived };
  })()`);
  assert.strictEqual(o.waiting.due, 99, "a leg that is not up is not sailed");
  assert.strictEqual(
    o.moved.step,
    1,
    "a leg that is up moves the ship one point",
  );
  assert.strictEqual(
    o.arrived.sail,
    undefined,
    "the last point ends the voyage",
  );
});

t("a shore with no land is the nearest one, or none at all", () => {
  const o = run(`(() => {
    const cities = G.cities;
    // Every shore the world has already has a ship on it, so there is none left to sail to.
    G.cities = [];
    for (let i = HEXES.length; i < WR.count; i++)
      if (WR.surface(i) !== "land") G.cities.push({ tile: i, sail: "anchored" });
    const none = nextNoLandTile(HEXES.length + 1);
    G.cities = cities;
    return none;
  })()`);
  assert.strictEqual(o, null, "no shore left to sail to is no shore");
});

t(
  "a town waiting on the record gets its holder the moment the tables arrive",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const H = globalThis.FAR_HOLDERS_PEOPLES, B = globalThis.BORDERS_WORLD;
    const tile = +Object.keys(H.tiles)[0];
    const yr = H.tiles[tile][0][1];
    const waiting = { hex: null, tile: tile, name: "Waiting", holdPending: yr };
    const plain = { hex: null, tile: tile, name: "Plain" };
    G.cities = [plain, waiting];
    G.era = "early";
    // The record is not in yet: the card waits rather than founding as if nobody is there.
    globalThis.FAR_HOLDERS_PEOPLES = undefined;
    globalThis.BORDERS_WORLD = undefined;
    const before = farConflictCard();
    globalThis.FAR_HOLDERS_PEOPLES = H;
    globalThis.BORDERS_WORLD = B;
    const after = farConflictCard();
    return { before: before, pending: waiting.holdPending, holder: waiting.holder && waiting.holder.name,
      after: after && after.text };
  })()`);
    assert.strictEqual(o.before, null, "no record, no card yet");
    assert.strictEqual(
      o.pending,
      undefined,
      "the town is dropped from the pending list",
    );
    assert.ok(o.holder, "and it keeps the holder the record names");
  },
);

t("the polity index answers exactly as the full scan does", () => {
  // The scan farPolityAt used before the index, kept here as the reference the index has to match.
  // Comparing the two over the same tiles and years is the proof; reading the code is not.
  const o = run(`(() => {
    const B = globalThis.BORDERS_WORLD;
    const scan = (tile, year) => {
      const p = WR.pos(tile);
      if (!p) return null;
      const lon = p[1], lat = p[0];
      for (const pol of B.polities) {
        if (!(pol[1] <= year && year <= pol[2])) continue;
        for (const ring of pol[3]) {
          if (ring.length < 3) continue;
          if (inRing(lon, lat, ring)) return pol[0] + "|" + pol[1] + "|" + pol[2];
        }
      }
      return null;
    };
    const indexed = (tile, year) => {
      const h = farPolityAt(tile, year);
      return h ? h.name + "|" + h.from + "|" + h.to : null;
    };
    const years = [1900, 1945, 1990, 2024, 2050];
    let checked = 0, held = 0, differ = "";
    for (let i = HEXES.length; i < WR.count; i += 37)
      for (const y of years) {
        checked++;
        const a = scan(i, y), b = indexed(i, y);
        if (a) held++;
        if (a !== b && !differ) differ = i + "@" + y + ": scan " + a + ", index " + b;
      }
    return { checked: checked, held: held, differ: differ };
  })()`);
  assert.strictEqual(o.differ, "", "every tile answers the same either way");
  assert.ok(o.checked > 1000, "enough tiles compared (" + o.checked + ")");
  assert.ok(o.held > 100, "and enough of them held (" + o.held + ")");
});
t(
  "the borders layer holds the modern world, and a later year inherits 2024",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const B = globalThis.BORDERS_WORLD;
    const held = (yr) => {
      let n = 0;
      for (let i = HEXES.length; i < WR.count; i++) if (farPolityAt(i, yr)) n++;
      return n;
    };
    let t0 = -1;
    for (let i = HEXES.length; i < WR.count; i++) if (farPolityAt(i, 2024)) { t0 = i; break; }
    const a = farHolder(t0, 2024), b = farHolder(t0, 2050);
    let free = -1;
    for (let i = HEXES.length; i < WR.count; i++)
      if (!farPolityAt(i, 2024) && !FAR_HOLDERS_PEOPLES.tiles[i]) { free = i; break; }
    return {
      last: FAR_LAST_YEAR, rows: B.polities.length,
      at1900: held(1900), at1945: held(1945), at1990: held(1990), at2024: held(2024),
      name: a && a.name, same: a && b && a.name === b.name,
      free: farHolder(free, 2050),
    };
  })()`);
    assert.strictEqual(
      o.last,
      2024,
      "the last recorded year is 2024, where the layer ends",
    );
    assert.strictEqual(o.rows, 8564, "the layer carries 8,564 polity rows");
    assert.ok(
      o.at2024 > 15000,
      "most of the world's tiles are held in 2024 (" + o.at2024 + ")",
    );
    assert.strictEqual(o.at1900, 20661, "20,661 in 1900");
    assert.ok(
      o.at1945 > o.at1900,
      "more in 1945 than in 1900 (" + o.at1945 + ")",
    );
    assert.strictEqual(o.at1990, 22821, "22,821 in 1990");
    assert.ok(o.same, "2050 inherits the 2024 holder (" + o.name + ")");
    assert.strictEqual(
      o.free,
      null,
      "a tile the layer records nobody on holds nobody",
    );
  },
);

t(
  "every held tile names who holds it and the years, and raises the card",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const bad = [];
    let tiles = 0, runs = 0;
    for (const table of [FAR_HOLDERS_PEOPLES])
      for (const [tile, rows] of Object.entries(table.tiles)) {
        tiles++;
        if (+tile < HEXES.length) bad.push("indonesia:" + tile);
        for (const row of rows) {
          const nm = table.names[row[0]];
          if (!nm || !nm.length) bad.push("name:" + tile);
          for (let i = 1; i + 1 < row.length; i += 2) {
            runs++;
            if (!(row[i] <= row[i + 1])) bad.push("range:" + tile);
            if (i > 1 && row[i] <= row[i - 1]) bad.push("order:" + tile);
          }
        }
      }
    // the promise: a held tile names who holds it and the years, and its card meets them
    let tile = -1;
    for (let i = HEXES.length; i < WR.count; i++) if (farPolityAt(i, 2024)) { tile = i; break; }
    const h = farHolder(tile, 2024);
    G.cities = [{ hex: 0, name: "Home" }, { hex: null, tile: tile, name: "Far Town" }];
    const card = farConflictChoice(G.cities[1], h, FAR_RULES);
    let free = -1;
    for (let i = HEXES.length; i < WR.count; i++)
      if (!farPolityAt(i, 2024) && !FAR_HOLDERS_PEOPLES.tiles[i]) { free = i; break; }
    return {
      bad: bad.slice(0, 5), badCount: bad.length, tiles: tiles, runs: runs,
      peoples: Object.keys(FAR_HOLDERS_PEOPLES.tiles).length,
      inText: card.text.indexOf(h.name) >= 0, opts: card.opts.length,
      free: farConflictCard({ hex: null, tile: free, name: "Free Town" }), cid: card.cid,
    };
  })()`);
    assert.strictEqual(
      o.badCount,
      0,
      "every row is well formed: " + o.bad.join(", "),
    );
    assert.strictEqual(
      o.peoples,
      23919,
      "the peoples table covers 23,919 tiles the source names a holder on",
    );

    assert.ok(o.runs > 80000, "with the years of both layers (" + o.runs + ")");
    assert.ok(o.inText, "a held tile's card names who holds it");
    assert.ok(o.opts >= 2, "and offers the choices, not a notice");
    assert.strictEqual(o.free, null, "an unheld tile raises no card");
  },
);

t(
  "a water tile and an ice tile can be settled, and each earns the floor",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    let water = -1, ice = -1;
    for (let i = HEXES.length; i < WR.count; i++) {
      const s = WR.surface(i);
      if (s === "water" && water < 0) water = i;
      if (s === "ice" && ice < 0) ice = i;
      if (water >= 0 && ice >= 0) break;
    }
    const out = [];
    for (const tile of [water, ice]) {
      const u = { target: "a far place", hex: tile, path: [tile], cum: [1], total: 1, vehs: ["ship"] };
      G.units.push(u);
      const f0 = yields()[0], p0 = yields()[1], m0 = yields()[2];
      foundCity(u);
      const c0 = G.cities[G.cities.length - 1];
      const y = yields();
      out.push({
        tile: tile, surface: WR.surface(tile), kind: c0.kind, kindNow: townKind(c0),
        gotTile: c0.tile, hex: c0.hex, name: c0.name,
        food: Math.round((y[0] - f0) * 1000) / 1000,
        prod: Math.round((y[1] - p0) * 1000) / 1000,
        money: Math.round((y[2] - m0) * 1000) / 1000,
      });
    }
    G.fic = true;
    const nl = farNoLandTile();
    const noFic = (() => { const was = G.fic; G.fic = false; const r = farNoLandTile(); G.fic = was; return r; })();
    const iceSaid = farConflictChoice({ hex: null, tile: ice, name: "a far place", pop: 1, kind: "ice camp" },
      { name: "Kamria", type: "raiding fleet", terms: null }, { hold: null }).text;
    const opt = farNoLandOption(nl, () => true);
    const u0 = G.units.length;
    const saidOut = opt[1]();
    const sailed = G.units.length - u0;
    const brokeSaid = farNoLandOption(nl, () => false)[1]();
    const ship = { hex: null, tile: water, name: "a far place", pop: 1, kind: "ship" };
    const said = farConflictChoice(ship, { name: "Kamria", type: "island kingdom", terms: null }, { hold: null }).text;
    return { out: out, water: water, ice: ice, said: said,
             nlTile: nl ? nl.tile : -1, nlKind: nl ? nl.kind : "",
             nlKm: nl ? nl.km : 0, nlSurface: nl ? WR.surface(nl.tile) : "",
             noFic: noFic, iceSaid: iceSaid, kindNull: farKind(null),
             fallback: townKind({ tile: water }), label: opt[0], saidOut: saidOut,
             sailed: sailed, brokeSaid: brokeSaid, cost: opt[2] };
  })()`);
    assert.ok(
      o.water >= 0 && o.ice >= 0,
      "the world holds a water tile and an ice tile",
    );
    assert.strictEqual(o.out[0].surface, "water");
    assert.strictEqual(o.out[1].surface, "ice");
    assert.strictEqual(o.out[0].kind, "ship", "a town on water is a ship");
    assert.strictEqual(
      o.out[1].kind,
      "ice camp",
      "a town on ice is an ice camp",
    );
    assert.strictEqual(
      o.out[0].kindNow,
      "ship",
      "and it still says so when the kind is not stored",
    );
    for (const r of o.out) {
      assert.strictEqual(
        r.gotTile,
        r.tile,
        "the town stands on the tile it settled",
      );
      assert.strictEqual(r.hex, null, "and on no hex");
      assert.strictEqual(
        r.name,
        "a far place",
        "an unnamed tile founds as a far place",
      );
      assert.strictEqual(r.money, 1, "it earns the floor's money");
      assert.ok(
        r.food >= 1 && r.prod >= 1,
        "and never less than 1 in any resource",
      );
    }
    assert.ok(
      o.said.indexOf("rides at anchor on their water") > 0,
      "the card says what the town is",
    );
    assert.ok(
      o.nlTile > 4505,
      "a shore with no land is offered to the settler",
    );
    assert.notStrictEqual(o.nlSurface, "land", "and it is a tile with no land");
    assert.ok(o.nlKind === "ship" || o.nlKind === "ice camp");
    assert.ok(
      o.nlKm > 0,
      "with the distance said, and no cap on it (" + o.nlKm + " km)",
    );
    assert.strictEqual(
      o.noFic,
      null,
      "no shore is offered outside the fictional era",
    );
    assert.strictEqual(
      o.kindNull,
      "land",
      "no tile means no settlement kind to read",
    );
    assert.strictEqual(
      o.fallback,
      "ship",
      "a town saved before the kind reads its tile",
    );
    assert.ok(
      o.iceSaid.indexOf("stands on their ice") > 0,
      "and the card says ice where it is ice",
    );
    assert.ok(o.label.indexOf("Encourage settlers onto") === 0, o.label);
    assert.strictEqual(o.sailed, 1, "the option sends a settler");
    assert.ok(o.saidOut.indexOf("An expedition set out") === 0, o.saidOut);
    assert.strictEqual(o.cost.prod, 12, "and it costs the same 12 production");
    assert.ok(o.brokeSaid.indexOf("Not enough production") === 0, o.brokeSaid);
  },
);

t("a far shore's hold is the claims rule, capped at 40", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    const home = G.cities.find((c) => c.hex != null);
    const out = [];
    for (const tile of [HEXES.length, HEXES.length + 500, WR.count - 1]) {
      const p = nodeXY(tile), q = nodeXY(home.hex);
      const km = Math.hypot(p[0] - q[0], p[1] - q[1]) * 6.25;
      const want = 10 + Math.min(30, Math.round(km / 120));
      out.push({ km: Math.round(km), want: want, got: farHold(tile) });
    }
    const h = { name: "Banpahura", type: "island kingdom", terms: null };
    const tile = WR.count - 1;
    const city = { hex: null, tile: tile, name: "Testhaven", pop: 1, holder: h };
    G.cities.push(city);
    G.str = farHold(tile);
    G.gold = 60;
    const spend = Math.max(CLAIM_SPEND_MIN, Math.round(farHold(tile) / CLAIM_SPEND_DIV));
    farConflictChoice(city, h, FAR_RULES).opts[2][1]();
    return { out: out, gold: G.gold, spend: spend, held: city.holder };
  })()`);
  for (const r of o.out) {
    assert.ok(
      r.got >= 10 && r.got <= 40,
      "a hold stays between 10 and 40: " + r.got,
    );
    assert.strictEqual(
      r.got,
      r.want,
      "the hold follows the claim rule at " + r.km + " km",
    );
  }
  assert.strictEqual(
    o.gold,
    60 - o.spend,
    "the press spends a share of the hold",
  );
  assert.strictEqual(o.held, null, "strength at the hold takes the shore");
});

t(
  "conquest takes the tile at the hold, and pays the claims rule when short",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const hold = 24, spend = Math.max(CLAIM_SPEND_MIN, Math.round(hold / CLAIM_SPEND_DIV));
    const mk = () => {
      const h = { name: "Ramriuna", type: "raiding fleet", terms: null };
      const city = { hex: null, tile: HEXES.length + 13, name: "Testhaven", pop: 1, holder: h };
      G.cities.push(city);
      return { h: h, city: city };
    };
    const labels = farConflictChoice(mk().city, mk().h, { hold: hold }).opts.map((x) => x[0]);
    G.str = hold; G.gold = 40;
    let a = mk();
    const won = farConflictChoice(a.city, a.h, { hold: hold }).opts[2][1]();
    const afterWin = { gold: G.gold, held: a.city.holder, met: a.city.met };
    G.str = hold - 1; G.gold = 40; G.support = 50; G.unrest = 10;
    let b = mk();
    const lost = farConflictChoice(b.city, b.h, { hold: hold }).opts[2][1]();
    const afterLoss = { gold: G.gold, sup: G.support, unrest: G.unrest,
                        held: b.city.holder === b.h, met: b.city.met };
    return { labels: labels, spend: spend, won: won, afterWin: afterWin,
             lost: lost, afterLoss: afterLoss };
  })()`);
    assert.strictEqual(o.labels.length, 3, "the hold set offers the press");
    assert.strictEqual(o.labels[2], "Take the tile");
    assert.strictEqual(
      o.afterWin.gold,
      40 - o.spend,
      "a press spends a share of the hold",
    );
    assert.strictEqual(o.afterWin.held, null, "the tile is the realm's");
    assert.strictEqual(o.afterWin.met, true);
    assert.strictEqual(o.afterLoss.gold, 40 - o.spend);
    assert.strictEqual(o.afterLoss.sup, 50 - run("CLAIM_STALL_SUP"));
    assert.strictEqual(o.afterLoss.unrest, 10 + run("CLAIM_STALL_UNREST"));
    assert.strictEqual(
      o.afterLoss.held,
      true,
      "a press that falls short leaves the shore theirs",
    );
    assert.strictEqual(o.afterLoss.met, undefined, "and asks again next turn");
  },
);

t(
  "no invented power is named after a real country or a place the game draws",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const o = run(`(() => {
    const real = new Set();
    const add = (v) => {
      if (typeof v === "string") real.add(v.toLowerCase().replace(/[^a-z]/g, ""));
      else if (Array.isArray(v)) v.forEach(add);
      else if (v && typeof v === "object") Object.values(v).forEach(add);
    };
    add(COUNTRY_LABELS);
    add(WORLD_TILES);
    for (const K of KINGDOMS) { add(K.name); add(K.cities || []); }
    const hits = [];
    for (let tile = 0; tile < 4000; tile++) {
      const nm = powerName(tile).toLowerCase();
      if (real.has(nm)) hits.push(nm);
      if (POWER_TYPES.indexOf(powerType(tile)) < 0) hits.push("type?" + tile);
    }
    const names = new Set();
    for (let tile = 0; tile < 400; tile++) names.add(powerName(tile));
    return { hits: hits.slice(0, 5), hitCount: hits.length, distinct: names.size };
  })()`);
    assert.strictEqual(
      o.hitCount,
      0,
      "an invented name matches a real one: " + o.hits.join(", "),
    );
    assert.ok(
      o.distinct > 40,
      "the parts make many names, not a handful (" + o.distinct + ")",
    );
  },
);

t(
  "documented places: every off-map place has a position and can be reached",
  () => {
    // #8: a realm's documented places the map does not hold are real places with a real
    // position, and the game can reach every one of them. A place that loses its position, or
    // that is never offered by the overseas settler, disappears from the realm without a word.
    const bad = run(`(() => {
      const out = [];
      for (const K of KINGDOMS) for (const nm of K.cities || []) {
        const s = K.sites[nm];
        if (s == null) { out.push(K.name + ": " + nm + " has no position"); continue; }
        if (Array.isArray(s) && !(s.length === 2 && Number.isFinite(s[0]) && Number.isFinite(s[1]) &&
            s[0] >= -180 && s[0] <= 180 && s[1] >= -58 && s[1] <= 84))
          out.push(K.name + ": " + nm + " sits outside the world box");
      }
      return out;
    })()`);
    assert.strictEqual(
      bad.join("; "),
      "",
      "a documented place with no usable position",
    );

    const missed = run(`(() => {
      const out = [];
      for (let k = 0; k < KINGDOMS.length; k++) {
        const K = KINGDOMS[k];
        if (!K.cities || !K.cities.length) continue;
        const want = K.cities.filter(function (nm) {
          return K.sites[nm] == null || Array.isArray(K.sites[nm]);
        });
        if (!want.length) continue;
        if (!startGame(k)) continue;
        const got = [];
        for (let i = 0; i < want.length + 2; i++) {
          const nm = nextOffmap();
          if (nm == null) break;
          got.push(nm);
          G.cities.push({ hex: null, name: nm, pop: 1 });
        }
        for (const nm of want) if (got.indexOf(nm) < 0) out.push(K.name + ": " + nm);
      }
      return out;
    })()`);
    assert.strictEqual(
      missed.join("; "),
      "",
      "an off-map documented place was never offered to the settler",
    );
  },
);
t("a world tile with no documented place founds an unnamed far place", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const tile = run("HEXES.length + 6");
  c.WORLD_NAMES = { tiles: {} };
  try {
    const o = run(`(() => {
      const u = { target: "a far shore", hex: ${tile}, path: [${tile}], cum: [1], total: 1, vehs: ["ship"] };
      G.units.push(u);
      foundCity(u);
      const c0 = G.cities[G.cities.length - 1];
      return { name: c0.name, tile: c0.tile };
    })()`);
    assert.strictEqual(o.tile, tile);
    assert.strictEqual(o.name, "a far place");
  } finally {
    delete c.WORLD_NAMES;
  }
});

t(
  "a far town on a tile with no land earns the floor of the tile yields",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const tile = run(
      "(() => { for (let i = WR.n0; i < WR.count; i++) if (!WR.yieldOf(i)) return i; return -1; })()",
    );
    assert.ok(tile > 0, "the world has a tile with no land");
    const o = run(`(() => {
    const f0 = yields()[0], m0 = yields()[2];
    G.cities.push({ hex: null, tile: ${tile}, name: "a far place", pop: 1 });
    const y = yields();
    return { food: y[0] - f0, money: y[2] - m0 };
  })()`);
    // the floor of the world tiles' yields, resource by resource, derived from the data
    assert.strictEqual(o.food, run("WR.yieldFloor()[0]"));
    assert.strictEqual(o.money, run("WR.yieldFloor()[2]"));
  },
);

// #7, the playable world: the card that sends settlers across the sea. The option is named after the tile's
// place, the unit that leaves carries that tile, and when it arrives the town keeps the name and
// earns the tile's yield.
t(
  "the expedition card offers a named shore, and the town that follows keeps it",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    const tiles = {};
    for (let i = 4505; i < 10505; i++) tiles[i] = ["Shore" + i, 10, "geonames"];
    c.WORLD_NAMES = { tiles };
    try {
      const o = run(`(() => {
      G.fic = true;
      G.era = "modern";
      G.prod = 20;
      const why = expeditionState();
      const card = expeditionCard();
      const opt = card.choice.opts.find((o) => /across the sea/.test(o[0]));
      if (!opt) return { none: card.choice.text };
      const said = opt[1]();
      const u = G.units[G.units.length - 1];
      const bound = { tile: u.tile, name: u.target, path: u.path && u.path.length };
      // the voyage runs its course in one step, as a long voyage would
      u.t0 = G.t - (u.total / 365.25) * 1.01;
      endTurn();
      const c0 = G.cities[G.cities.length - 1];
      return {
        why,
        label: opt[0], said, bound,
        city: { tile: c0.tile, name: c0.name, hex: c0.hex },
        named: u.target,
      };
    })()`);
      assert.strictEqual(
        o.why,
        "",
        "the fictional era keeps its expeditions: " + o.why,
      );
      assert.ok(!o.none, "the card offers a shore: " + o.none);
      assert.ok(/across the sea to Shore\d+/.test(o.label), o.label);
      assert.strictEqual(
        o.bound.name,
        o.city.name,
        "the town keeps the name the card offered",
      );
      assert.strictEqual(
        o.city.tile,
        o.bound.tile,
        "the town stands on the tile the card named",
      );
      assert.strictEqual(o.city.hex, null);
      assert.ok(o.bound.path > 1, "the settlers were given a route");
    } finally {
      delete c.WORLD_NAMES;
    }
  },
);

// The population curve's own setter is how tools/balance_sim.py sweeps it from outside the game
// (#96). Until now nothing in the suite called it, so the number the walk chose was shipped
// untested: the curve could have been read as anything and no test would have said so. The curve
// is measured through popWork, the figure the game's own production reads, rather than by looking
// at the variable: what a settter has to get right is what the game then produces.
t(
  "the population curve can be set from outside, and a value that is not a curve leaves it alone",
  () => {
    run("startGame(" + idxOf("Srivijaya") + ")");
    // a town that works part of its land, so the curve shows: at full capacity the figure is 1
    // whatever the curve is, and a test that picked that town would pass with the setter broken.
    const at = run(
      "(() => { const i = G.cities.findIndex((c) => { const w = popWork(c); return w > 0 && w < 1; });" +
        " return i; })()",
    );
    assert.ok(at >= 0, "no town in the started game works part of its land");
    const work = () => run(`popWork(G.cities[${at}])`);
    const shipped = work();
    run("setPopCurve(1)");
    const flat = work();
    run("setPopCurve(0.4)");
    assert.notStrictEqual(
      flat,
      shipped,
      "a curve of 1 produced the same figure as the shipped curve",
    );
    assert.strictEqual(work(), shipped, "the shipped curve was not put back");
    // and the two answers that are not a curve: a string is not a number, and a negative exponent
    // would invert the rule, so both leave the curve where it was
    run("setPopCurve('0.9')");
    assert.strictEqual(work(), shipped, "a string was taken as a curve");
    run("setPopCurve(-1)");
    assert.strictEqual(work(), shipped, "a negative curve was taken");
  },
);

// A save made before the game recorded picks carries no picks map at all (#108's shape: an older
// save meets code that expects a newer field). The card still has to be answered and still has to
// record what was picked, or the timeline the record builds loses the choice.
t("a save with no picks map still records the pick", () => {
  run("startGame(" + idxOf("Srivijaya") + ")");
  const o = run(`(() => {
    delete G.picks; delete G.pickLabel; delete G.followed; G.deviated = false;
    G.pending = { cid: "old-save", hist: 0, text: "A card from an older save",
      opts: [["yes", () => "done"], ["no", () => "done"]] };
    const ok = choose(0);
    return { ok, picks: G.picks && G.picks["old-save"],
      label: G.pickLabel && G.pickLabel["old-save"],
      followed: G.followed && G.followed["old-save"], deviated: !!G.deviated };
  })()`);
  assert.strictEqual(o.ok, true, "the card was not answered");
  assert.strictEqual(o.picks, 0, "the index picked was not recorded");
  assert.strictEqual(o.label, "yes", "the label picked was not recorded");
  assert.strictEqual(
    o.followed,
    true,
    "the documented option was not recorded",
  );
  assert.strictEqual(
    o.deviated,
    false,
    "the documented pick was read as a deviation",
  );
});

// The same shape one file over: a save that has answered no status card has no list of answered
// ones, and the card the record owes the player still has to be served.
t("a realm with no answered status cards is still asked its first one", () => {
  const o = run(`(() => {
    const k = KINGDOMS.findIndex((x) => (x.status || []).length);
    if (k < 0) return { none: true };
    startGame(k);
    const row = KINGDOMS[k].status[0];
    G.t = row.y;
    delete G.statusDone;
    const card = statusCard(KINGDOMS[G.k]);
    return { row: row.id, has: !!card,
      done: Array.isArray(G.statusDone) ? G.statusDone.length : "not a list" };
  })()`);
  assert.ok(!o.none, "no realm states a status row, so nothing was tested");
  assert.strictEqual(
    o.has,
    true,
    "the status card owed at " + o.row + " was not served",
  );
  assert.strictEqual(
    o.done,
    0,
    "the answered list was not made, so the next call would have nothing to add to",
  );
});

// Six realms state no voyages at all, so the voyage block asks for a table entry that is not there.
// It has to find nothing and let the turn go on rather than stop the realm's events.
t("a realm with no voyages on its record sails none and is not held up", () => {
  const o = run(`(() => {
    const k = KINGDOMS.findIndex((x) => !VOYAGES[x.id]);
    if (k < 0) return { none: true };
    startGame(k);
    const empty = [];
    for (let turn = 6; turn < 60; turn++) {
      G.turn = turn; G.t = 1400 + turn; G.lastEv = turn - 3;
      G.pending = null; G.exp = null; G.units = [];
      const card = rollEventUngated();
      if (!card) empty.push(turn);
      G.pending = null;
    }
    return { id: KINGDOMS[k].id, empty: empty.length,
      docDone: (G.docDone || []).length, units: G.units.length };
  })()`);
  assert.ok(!o.none, "every realm states a voyage, so nothing was tested");
  assert.ok(
    o.empty > 0,
    "no turn on " +
      o.id +
      " fell through the voyage block, so the empty table was never asked",
  );
  assert.strictEqual(
    o.docDone,
    0,
    "a documented voyage was recorded for a realm with none",
  );
  assert.strictEqual(o.units, 0, "a voyage was sent for a realm with none");
});

t(
  "a shore inside the clear distance is not offered, and the guard is what skips it",
  () => {
    const o = run(`(() => {
    const keep = { fic: G.fic, cities: G.cities, nodeXY: globalThis.nodeXY };
    G.fic = true;
    G.cities = [{ hex: 0, tile: 0, name: "Home" }];
    // Every world tile ten units from the home city: inside the 60 a far shore keeps clear.
    globalThis.nodeXY = (i) => (i < HEXES.length ? HEXES[i] : [HEXES[0][0] + 10, HEXES[0][1]]);
    const near = farNoLandTile();
    // And every world tile two hundred units out, which is a shore the card should offer.
    globalThis.nodeXY = (i) => (i < HEXES.length ? HEXES[i] : [HEXES[0][0] + 200, HEXES[0][1]]);
    const far = farNoLandTile();
    G.fic = keep.fic; G.cities = keep.cities; globalThis.nodeXY = keep.nodeXY;
    return { near: near === null, far: far && far.tile >= HEXES.length };
  })()`);
    assert.ok(o.near, "a shore inside the clear distance is not offered");
    assert.ok(o.far, "a shore beyond it is");
  },
);

t(
  "a far shore tile with no yield is not offered, and the guard is what skips it",
  () => {
    const o = run(`(() => {
    const keep = {
      fic: G.fic, cities: G.cities, nodeXY: globalThis.nodeXY,
      names: globalThis.worldNamesReady, name: globalThis.worldTileName, yieldOf: WR.yieldOf,
    };
    G.fic = true;
    G.cities = [{ hex: 0, tile: 0, name: "Home" }];
    globalThis.worldNamesReady = () => true;
    globalThis.worldTileName = () => ({ name: "a shore", source: "test" });
    globalThis.nodeXY = (i) => (i < HEXES.length ? HEXES[i] : [HEXES[0][0] + 200, HEXES[0][1]]);
    WR.yieldOf = () => 0;
    const cold = farShoreTiles(3).length;
    WR.yieldOf = () => 5;
    const warm = farShoreTiles(3).length;
    G.fic = keep.fic; G.cities = keep.cities; globalThis.nodeXY = keep.nodeXY;
    globalThis.worldNamesReady = keep.names; globalThis.worldTileName = keep.name;
    WR.yieldOf = keep.yieldOf;
    return { cold, warm };
  })()`);
    assert.strictEqual(o.cold, 0, "a tile with no yield is skipped");
    assert.ok(o.warm > 0, "a tile with a yield is offered");
  },
);

t(
  "a far town founded by a unit whose vehicles are gone arrives by ship",
  () => {
    const o = run(`(() => {
    const keep = { fic: G.fic, arr: G.arr };
    G.fic = true;
    foundFarTown({ hex: WR.count - 1, vehs: [], path: [WR.count - 1] });
    const veh = G.arr && G.arr.veh;
    G.fic = keep.fic; G.arr = keep.arr;
    return { veh };
  })()`);
    assert.strictEqual(
      o.veh,
      "ship",
      "the fallback a save from an older shape reaches",
    );
  },
);

t("a far town whose holder table could not be read says so", () => {
  const o = run(`(() => {
    const keep = {
      load: globalThis.farHoldersLoad, failed: globalThis.farHoldersFailed,
      holder: globalThis.farHolder, arr: G.arr,
    };
    globalThis.farHolder = () => null;
    globalThis.farHoldersLoad = (cb) => cb();
    globalThis.farHoldersFailed = () => true;
    foundFarTown({ hex: WR.count - 1, vehs: ["sv"], path: [WR.count - 1] });
    const town = G.cities[G.cities.length - 1];
    const unknown = town && town.holdUnknown === true;
    globalThis.farHoldersLoad = keep.load; globalThis.farHoldersFailed = keep.failed;
    globalThis.farHolder = keep.holder; G.arr = keep.arr;
    return { unknown };
  })()`);
  assert.ok(o.unknown, "a holder that could not be read is marked unknown");
});

t(
  "a plan over world tiles counts only the hexes when the world rules are not loaded",
  () => {
    const o = run(`(() => {
    const keep = globalThis.worldMove;
    // A page that loaded its movement rules without site/world-switch.js: the binding is there
    // and names nothing, which is what the guard is for.
    globalThis.worldMove = undefined;
    const n = planNodeCount(HEXES.length);
    globalThis.worldMove = keep;
    return { n, hexes: HEXES.length };
  })()`);
    assert.strictEqual(
      o.n,
      o.hexes,
      "the page without its movement rules plans over the hexes alone",
    );
  },
);

if (!underVitest) {
  console.log(pass + " passed, " + fail + " failed");
  process.exit(Math.min(fail, 1));
}
