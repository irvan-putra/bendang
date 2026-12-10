#!/usr/bin/env node
// Focused unit tests on the rules core (no browser). Run: node tools/unit_tests.js
// Each test starts from a fresh game state. Exit code 1 if any test fails.
const vm = require("vm"),
  assert = require("assert"),
  fs = require("fs"),
  path = require("path");
const { load } = require("./core_sim.js");
const c = load(7),
  run = (s) => vm.runInContext(s, c);
const idxOf = (n) =>
  run("KINGDOMS.findIndex(k => k.name === " + JSON.stringify(n) + ")");
const PLAY = run("KINGDOMS.filter(k => !k.nostart).map(k => k.name)");
let pass = 0,
  fail = 0;
function t(name, fn) {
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
  assert(
    labels.some((l) => /fade/i.test(l)) ||
      run("endingOpts().some(o => !o.gate)"),
  );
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
      run("claimList().filter(cl => cl.realm === KINGDOMS[G.k].name).length"),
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
  "merge handover: merged lines draw successor cards, unmerged lines do not",
  () => {
    for (const [rn, tt, must] of [
      ["Srivijaya", 1600, "Mataram Sultanate"],
      ["Srivijaya", 1530, "Demak"],
      ["Pasai", 1530, "Aceh"],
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
      const c = run("(rollEvent() || {}).choice");
      if (c && c.opts.length === 1 && /table/.test(c.opts[0][0])) {
        hit++;
        c.opts[0][1]();
        assert.strictEqual(run("G.ended"), "talks", r);
      }
      run("modernCard = __mc");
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
    assert(run("G.happy") >= h - 0.01 || run("G.era") !== "war");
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
          idxOf("Pasai") +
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
    const ctx = require("vm").createContext({});
    require("./core_sim.js").loadFiles(ctx, [
      "data-map.js",
      "data-hexes.js",
      "data-world-tiles.js",
      "world-tiles.js",
      "sea-crossings.js",
    ]);
    require("vm").runInContext(
      ";this.r=seaCrossingsBuild(worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875),400);",
      ctx,
    );
    const r = ctx.r;
    assert.ok(r.size.length > 50 && r.pairs.length > 100);
    assert.ok(r.pairs.every((p) => p.gap >= 0 && p.gap <= 400 && p.a !== p.b));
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
const saveTextApi = () => {
  const vm = require("vm"),
    fs = require("fs"),
    file = require("path").join(__dirname, "..", "site", "save-text.js"),
    c = vm.createContext({});
  vm.runInContext(
    fs.readFileSync(file, "utf8") + ";this.api={saveText,loadText};",
    c,
    {
      filename: file,
    },
  );
  return c.api;
};
t(
  "saved text: saves are indented JSON with strings whole (site/save-text.js)",
  () => {
    const { saveText, loadText } = saveTextApi();
    const long = "word ".repeat(80);
    const state = {
      a: 1,
      short: "x".repeat(70),
      long,
      list: [long, "ok"],
      deep: { deep: { long } },
    };
    const text = saveText(state);
    assert.strictEqual(text, JSON.stringify(state, null, 2));
    assert.ok(!text.includes('"$s"'));
    assert.strictEqual(JSON.stringify(loadText(text)), JSON.stringify(state));
    const emoji = "a".repeat(59) + "\u{1F600}" + "b".repeat(40);
    assert.strictEqual(loadText(saveText({ s: emoji })).s, emoji);
    // a save written with strings in pieces (8 Dec 2026) reads back the same
    assert.strictEqual(loadText('{"$s":["ab","cd"]}'), "abcd");
    // an object with a $s key and other keys is data, not a string
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(loadText('{"$s":["a"],"b":1}'))),
      {
        $s: ["a"],
        b: 1,
      },
    );
    assert.strictEqual(loadText("null"), null);
  },
);
t("saved text: the stored test saves load at the current format number", () => {
  const fs = require("fs"),
    { loadText } = saveTextApi(),
    dir = __dirname + "/../site/antarctic-test/",
    fmt = +/const SAVE_FORMAT = (\d+);/.exec(
      fs.readFileSync(__dirname + "/../site/game-start.js", "utf8"),
    )[1];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const save = loadText(fs.readFileSync(dir + f, "utf8"));
    assert.ok(save, f + " does not load as a save");
    assert.strictEqual(save.sv, fmt, f + " is not the current save format");
  }
});
// Fails when a documented (golden-border) option is disabled or unusable that is not on the
// known list in tools/golden_gate_check.js, and when a listed one is fixed but not dropped. The
// Pages deploy runs the unit tests with SKIP_GOLDEN_WALK=1 and runs this walk as its own check
// (.github/workflows/golden-path.yml).
if (!process.env.SKIP_GOLDEN_WALK)
  t(
    "golden path: no documented option is disabled or unusable for the player",
    () => {
      const r = require("./golden_gate_check.js").check(2, 2100);
      console.log(
        "     walked " +
          r.stats.games +
          " games, " +
          r.stats.documented +
          " documented options, " +
          r.keys.length +
          " offenders (" +
          r.fresh.length +
          " not on the expected list)",
      );
      assert.strictEqual(
        r.fresh.length,
        0,
        r.fresh.length +
          " documented options are newly disabled or unusable: " +
          r.fresh
            .slice(0, 12)
            .map((k) => k + " [" + Object.keys(r.found[k].how) + "]")
            .join("; ") +
          (r.fresh.length > 12 ? "; ..." : "") +
          ". Full list: node tools/golden_gate_check.js",
      );
      assert.strictEqual(
        r.gone.length,
        0,
        r.gone.length +
          " known offenders are fixed and must come off the list: " +
          r.gone.slice(0, 12).join("; "),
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
  const rows = run("WAR_ENTRY.map(r => r.realm)");
  assert.deepStrictEqual(rows.slice().sort(), PLAY.slice().sort());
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
  assert(run("warStartCard()"), "Ternate and Tidore enter after 17 Aug 1945");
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
const rctx = vm.createContext({ console, Math, Date, JSON, Map, Set });
const realmFiles = [
  ...fs
    .readFileSync(path.join(__dirname, "..", "site", "realms.html"), "utf8")
    .matchAll(/<script src="([a-z.-]+\.js)"><\/script>/g),
]
  .map((m) => m[1])
  .filter((f) => f !== "realms.js");
for (const f of realmFiles)
  new vm.Script(
    fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8"),
    {
      filename: path.join(__dirname, "..", "site", f),
    },
  ).runInContext(rctx);
const rrun = (src) => vm.runInContext(src, rctx);
const stateOf = (y, name) =>
  rrun("realmStatesAt(" + y + ")").find((s) => s.realm === name);

t("realm view: Srivijaya still stands at 1300", () => {
  const s = stateOf(1300, "Srivijaya");
  assert.ok(s && s.own === true, "Srivijaya should stand at 1300");
  assert.strictEqual(s.into, null);
});

t("realm view: Srivijaya's sites pass to Majapahit at 1400", () => {
  const s = stateOf(1400, "Srivijaya");
  assert.ok(s && s.own === false, "Srivijaya should have ended by 1400");
  assert.strictEqual(s.into, "Majapahit");
});

t(
  "realm view: an ended realm with no recorded successor still shows grey",
  () => {
    const s = stateOf(1950, "Aceh");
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

t("realm view: the merge list carries the 1377 handover", () => {
  const m = rrun("realmMergesBy(2024)").find(
    (x) => x.realm === "Srivijaya" && x.into === "Majapahit",
  );
  assert.ok(m, "no Srivijaya to Majapahit merge");
  assert.strictEqual(m.y, 1377);
});

t("sovereignty: the realms the Republic held take 27 December 1949", () => {
  for (const n of ["Pasai", "Pajajaran", "Medang", "Srivijaya"])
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

// The roadmap check: the real roadmap is clean, and each class of error it exists for is caught.
const roadmap = require("./roadmap_check.js");
const RM_LINKS = { links: [], exempt: [] };
const rm = (items) => "## Roadmap\n\n" + items.join("\n") + "\n\n## Next\n";
const cleanRoadmap = () => {
  const fsx = require("fs"),
    px = require("path");
  return {
    readme: fsx.readFileSync(px.join(__dirname, "..", "README.md"), "utf8"),
    links: JSON.parse(
      fsx.readFileSync(px.join(__dirname, "roadmap_links.json"), "utf8"),
    ),
    status: fsx.readFileSync(
      px.join(__dirname, "..", "site", "status", "index.html"),
      "utf8",
    ),
  };
};

t("roadmap check: the real roadmap passes", () => {
  const r = cleanRoadmap();
  const out = roadmap.check(r.readme, r.links, r.status);
  assert.deepStrictEqual(out.errors, []);
  assert.ok(out.count > 10, "only " + out.count + " items");
});

t("roadmap check: numbers must run 1..N", () => {
  const out = roadmap.check(
    rm(["- **1. One.** x", "- **3. Three.** y"]),
    RM_LINKS,
    "",
  );
  assert.ok(
    out.errors.some((e) => /position/.test(e)),
    out.errors.join("; "),
  );
});

t("roadmap check: a pointer at an item that is not there fails", () => {
  const out = roadmap.check(
    rm(["- **1. One.** waits for item 4 to land", "- **2. Two.** y"]),
    RM_LINKS,
    "",
  );
  assert.ok(
    out.errors.some((e) => /points at item 4/.test(e)),
    out.errors.join("; "),
  );
});

t("roadmap check: a dependency on work with no item fails", () => {
  const out = roadmap.check(
    rm(["- **1. One.** The model waits until the rewrite lands."]),
    RM_LINKS,
    "",
  );
  assert.ok(
    out.errors.some((e) => /unresolved dependency/.test(e)),
    out.errors.join("; "),
  );
});

t("roadmap check: a link recorded for work that left the roadmap fails", () => {
  const out = roadmap.check(
    rm(["- **1. One.** plain text"]),
    { links: [{ phrase: "the rewrite", item: 1 }], exempt: [] },
    "",
  );
  assert.ok(
    out.errors.some((e) => /stale link/.test(e)),
    out.errors.join("; "),
  );
});

t(
  "roadmap check: a date in a marker the Status page never mentions fails",
  () => {
    const out = roadmap.check(
      rm(["- **1. Idea, review booked for 5 January 2027: a sphere.** x"]),
      RM_LINKS,
      "Status page without that date",
    );
    assert.ok(
      out.errors.some((e) => /carries the date/.test(e)),
      out.errors.join("; "),
    );
  },
);

t("roadmap check: a date in the body but not the marker fails", () => {
  const out = roadmap.check(
    rm([
      "- **1. Idea, no date: a sphere.**\n  A review of the 3D look is booked for 5 January 2027.",
    ]),
    RM_LINKS,
    "5 January 2027",
  );
  assert.ok(
    out.errors.some((e) => /its marker does not/.test(e)),
    out.errors.join("; "),
  );
});

t("roadmap check: an open item without an issue fails", () => {
  const out = roadmap.check(
    rm(["- **1. One.** plain text with no issue link"]),
    RM_LINKS,
    "",
  );
  assert.ok(
    out.errors.some((e) => /has no issue link/.test(e)),
    out.errors.join("; "),
  );
});

t("roadmap check: two items sharing one issue fails", () => {
  const url = "https://github.com/irvan-putra/bendang/issues/9";
  const out = roadmap.check(
    rm(["- **1. One.** " + url, "- **2. Two.** " + url]),
    RM_LINKS,
    "",
  );
  assert.ok(
    out.errors.some((e) => /share issue 9/.test(e)),
    out.errors.join("; "),
  );
});

// The modern-era gate (stage 3): every realm enters the modern era on its own documented date,
// and the clock stops there rather than stepping past it. The turn that crosses the date is the
// turn the era changes, so no modern card can reach a realm before it is Indonesia.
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

// Stage 4: Kutai's political route. The realm's chapter opens on the day the residency handed its
// authority to the Republic, as an outside event that a policy card cannot hold back.
t(
  "political-route card: Kutai's handover card fires once on its documented date",
  () => {
    const i = idxOf("Kutai");
    run("startGame(" + i + ")");
    let n = 0,
      hits = 0,
      at = null,
      era = null,
      cid = null;
    while (n++ < 4000 && run("G.t") < 1960) {
      run("endTurn()");
      const c = run("outsideNow()");
      if (c) {
        hits++;
        cid = c.choice.cid;
        at = run("G.t");
        era = run("G.era");
      }
    }
    assert.equal(hits, 1, "Kutai saw the handover card " + hits + " times");
    assert.equal(cid, "ku1950", "the handover card carries the wrong id");
    assert.equal(
      era,
      "colonial",
      "the card came after the realm was Indonesia",
    );
    assert.ok(
      at >= 1950.27 - 1e-6 && at < 1950.62,
      "the card fired at " + at + ", after the handover date",
    );
  },
);
t("political-route card: Kutai is the only realm with one", () => {
  assert.equal(
    run("JSON.stringify(REALM_CARDS.filter(c => c.outside).map(c => c.realm))"),
    '["Kutai"]',
    "a realm other than Kutai carries an outside card",
  );
  for (const r of PLAY) {
    if (r === "Kutai") continue;
    run("startGame(" + idxOf(r) + ")");
    assert.equal(run("outsideNow()"), null, r + " was handed one too");
  }
});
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
      if (
        realm === r &&
        y < sov &&
        !lands.some((t) => t >= y - 1e-9 && t < y + w)
      )
        missed.push(id + " in " + r);
  }
  assert.equal(missed.join(", "), "", "unreachable dated cards: " + missed);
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
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
