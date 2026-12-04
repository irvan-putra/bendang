#!/usr/bin/env node
// Focused unit tests on the rules core (no browser). Run: node tools/unit_tests.js
// Each test starts from a fresh game state. Exit code 1 if any test fails.
const vm = require("vm"), assert = require("assert");
const {load} = require("./core_sim.js");
const c = load(7), run = s => vm.runInContext(s, c);
const idxOf = n => run("KINGDOMS.findIndex(k => k.name === " + JSON.stringify(n) + ")");
const PLAY = run("KINGDOMS.filter(k => !k.nostart).map(k => k.name)");
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log("ok   " + name); }
  catch (e) { fail++; console.log("FAIL " + name + ": " + (e && e.message)); } }
const meters = () => run("({happy: G.happy, str: G.str, tech: G.tech, food: G.food, gold: G.gold})");
const inRange = m => m.happy >= 0 && m.happy <= 100 && m.str >= 0 && m.str <= 100 &&
  m.tech >= 0 && m.tech <= 100 && m.food >= 0 && m.gold >= -100;

t("realm cards: at least one option has no gate", () => {
  const bad = run("REALM_CARDS.filter(x => x.opts.every(o => o.gate)).map(x => x.id)");
  assert.strictEqual(bad.length, 0, bad.join(","));
});
t("realm cards: every option applies from extreme meters and keeps meters in range", () => {
  const ids = run("REALM_CARDS.map(x => x.id)");
  for (const id of ids) for (const [h, s, g] of [[0, 0, 0], [100, 100, 100], [0, 100, 0]]) {
    const n = run("REALM_CARDS.find(x => x.id === " + JSON.stringify(id) + ").opts.length");
    for (let o = 0; o < n; o++) {
      run("startGame(0); G.happy = " + h + "; G.str = " + s + "; G.gold = " + g);
      run("REALM_CARDS.find(x => x.id === " + JSON.stringify(id) + ").opts[" + o + "].run()");
      assert(inRange(meters()), id + " option " + o + " left a meter out of range");
    }
  }
});
t("endings: with every meter at zero or max, at least one ending is open", () => {
  for (const [v, label] of [[0, "zero"], [1, "max"]]) {
    run("startGame(0); G.fic = true; G.era = 'modern'; G.t = 2100; G.mH = " + (v ? 9 : 0) +
      "; G.mO = " + (v ? 9 : 0) + "; G.mD = " + (v ? 9 : 0) + "; G.fear = " + (v ? 9 : 0) +
      "; G.greed = " + (v ? 9 : 0) + "; G.marks = " + (v ? 9 : 0) + "; G.happy = " + (v ? 100 : 0) +
      "; G.food = " + (v ? 50 : 0));
    const open = run("endingOpts().filter(o => !(o.gate && o.gate.fn && o.gate.fn())).length");
    assert(open >= 1, "no open ending at " + label);
  }
});
t("endings: the fade ending exists when every other gate is shut", () => {
  run("startGame(0); G.fic = true; G.era = 'modern'; G.mH = 0; G.mO = 0; G.mD = 0; G.fear = 0; G.greed = 0; G.marks = 0");
  const labels = run("endingOpts().map(o => o.label)");
  assert(labels.some(l => /fade/i.test(l)) || run("endingOpts().some(o => !o.gate)"));
});
t("2024 card: the 'Return to the documented course' button is never offered", () => {
  run("startGame(0); G.fic = false; G.drift = 30; G.turn = 50; G.lastReturn = undefined");
  const n = run("withReturn({cid: 'fic2024', hist: 0, opts: [['Step into the story', () => 1]]}).opts.length");
  assert.strictEqual(n, 1);
  const n2 = run("withReturn({cid: 'other', hist: 0, opts: [['x', () => 1]]}).opts.length");
  assert.strictEqual(n2, 2, "ordinary cards still get the return option");
});
t("every playable realm reaches 2027 without stalling (headless turns)", () => {
  for (const r of PLAY) { run("startGame(" + idxOf(r) + ")");
    let n = 0; while (run("G.on && !G.realmEnded && G.t < 2027") && n++ < 3000) { run("endTurn()"); run("if (G.policyCard) { G.policyCard = null; G.pending = null; }"); }
    assert(n < 3000, r + " ran out of turns"); }
});
t("settlement loss: lossTick never removes the first town or breaks the list", () => {
  run("startGame(" + idxOf("Srivijaya") + "); G.era = 'colonial'; G.t = 1700; G.happy = 5; G.unrest = 90; G.pressure = 90");
  run("while (G.cities.length < 4) G.cities.push(Object.assign({}, G.cities[0], {name: 'T' + G.cities.length, hex: null, pop: 3}))");
  const first = run("G.cities[0].name");
  for (let i = 0; i < 60; i++) { run("lossTick(false); if (G.lossCard) { const lc = G.lossCard; G.lossCard = null; if (lc.opts && lc.opts[0]) lc.opts[0][1](); }");
    run("if (G.loss && G.loss.warn) G.loss.warn.armed = true"); }
  assert.strictEqual(run("G.cities[0].name"), first);
  assert(run("G.cities.length") >= 1);
});
t("fog: the first town is known at the start of every playable realm", () => {
  for (const r of PLAY) { run("startGame(" + idxOf(r) + "); fogEnsure()");
    assert(run("G.cities[0].hex == null || fogKnown(G.cities[0].hex)"), r); }
});
t("claims: no realm claims its own site; held claims are deterministic", () => {
  for (const r of PLAY) { run("startGame(" + idxOf(r) + "); G.era = 'modern'; G.t = 2000");
    assert.strictEqual(run("claimList().filter(cl => cl.realm === KINGDOMS[G.k].name).length"), 0, r);
    assert(run("claimList().every(cl => claimHold(cl) === claimHold(cl))"), r); }
});
t("fertility: towns shrink by at most one per decade and never below 2", () => {
  run("startGame(0); G.fic = true; G.era = 'modern'; G.cities[0].pop = 12; G.t = 2030; fertilityStep()");
  run("G.t = 2091; G.fertMark = null; G.exNote = ''; fertilityStep()");
  assert.strictEqual(run("G.cities[0].pop"), 11);
  run("fertilityStep()"); assert.strictEqual(run("G.cities[0].pop"), 11, "twice in a decade");
  run("G.cities[0].pop = 2; G.t = 2061; fertilityStep()"); assert(run("G.cities[0].pop") >= 2);
});
t("merge handover: merged lines draw successor cards, unmerged lines do not", () => {
  for (const [rn, tt, must] of [["Srivijaya", 1600, "Mataram Sultanate"], ["Srivijaya", 1530, "Demak"], ["Pasai", 1530, "Aceh"]]) {
    run("startGame(" + idxOf(rn) + "); G.succN = 0; G.t = " + tt);
    assert(run("cardRealms(KINGDOMS[G.k])").includes(must), rn + " -> " + must); }
  run("startGame(" + idxOf("Srivijaya") + "); G.t = 1600");
  assert.strictEqual(run("cardRealms(KINGDOMS[G.k]).length"), 1);
});
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
