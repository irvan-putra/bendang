#!/usr/bin/env node
// The realm and card data's invariants (bendang #106). The two files that carry this site's
// facts are site/data-realm-*.js (pushed into KINGDOMS) and site/game-cards.js (RESIST,
// REGIONAL_CARDS, REALM_CARDS), and these are what is claimed of them:
//
// Realm:
//   1. no two realms share an id - a save and a card dependency point at that id;
//   2. every realm has an id, a name and a region;
//   3. year and end.y are numbers, and the realm ends after it starts;
//   4. when early is there, early.y falls inside year..end.y and early.name is not empty: the
//      name change happens inside the run, not before it or after it;
//   5. lab, where a realm carries one, is two numbers, and color is a six-digit hex.
//
// Card:
//   1. no two cards share an id, across all three decks;
//   2. when a card carries y0 and y1, it ends in or after the year it starts;
//   3. a card's regions name a region a realm holds - asked of the realms rather than listed
//      here, so a realm that moves region takes the answer with it.
//
// The realm files do not load on their own: they call dateT from site/data-map.js, so they are
// loaded the way the page loads them rather than required one at a time.
// Run: node tools/data_invariants_check.js
// Exit 1 when an invariant is broken, naming the realm or card and the rule.
const fs = require("fs"),
  path = require("path"),
  vm = require("vm");
const { strykerContext } = require("./stryker_context.js");
const { loadFiles } = require("./core_sim.js");

const SITE = path.join(__dirname, "..", "site");
const DECKS = ["RESIST", "REGIONAL_CARDS", "REALM_CARDS"];

/** The realm files, by the name the page gives them, in the order the page lists them. */
function realmFiles() {
  return fs
    .readdirSync(SITE)
    .filter((f) => /^data-realm-.*\.js$/.test(f))
    .sort();
}

/**
 * The files that push a card into a deck after game-cards.js declares them. Found by what they
 * do rather than listed here, so a deck that grows in a new file is loaded without this changing.
 */
function cardFiles() {
  return fs
    .readdirSync(SITE)
    .filter(
      (f) =>
        f.endsWith(".js") &&
        f !== "game-cards.js" &&
        /\b(?:RESIST|REGIONAL_CARDS|REALM_CARDS)\.push\(/.test(
          fs.readFileSync(path.join(SITE, f), "utf8"),
        ),
    )
    .sort();
}

/** The data the site ships, loaded the way the page loads it. */
function load() {
  const ctx = strykerContext({});
  loadFiles(
    ctx,
    ["data-map.js", "data-realms.js"].concat(
      realmFiles(),
      // RESIST lives in its own file since #86, and these files are concatenated into one
      // script, so the file that declares it has to be in the list before the one that reads
      // it. Without this the check dies on "ReferenceError: RESIST is not defined" and reports
      // nothing about the data it exists to hold.
      ["game-cards-resist.js", "game-cards.js"],
      cardFiles(),
      // The region data the archaeological multiplier reads: its own rules are below, and they
      // are what lets site/world-rules.js answer without a guard for a hex that names no region.
      ["data-archaeoglobe.js"],
    ),
  );
  const realms = vm.runInContext("KINGDOMS", ctx);
  const decks = DECKS.map((d) => vm.runInContext(d, ctx));
  return {
    realms: realms,
    decks: decks,
    cards: decks.reduce((all, deck) => all.concat(deck), []),
    hexRegion: vm.runInContext("AG_HEXREGION", ctx),
    regions: vm.runInContext("AG_REGIONS", ctx),
    slices: vm.runInContext("AG_SLICES", ctx),
    mult: vm.runInContext("AG_MULT", ctx),
  };
}

/** Whether a value is a number, which is what "year is a number" means here. */
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The regions the realms hold: the answer to the card rule about regions. */
const heldRegions = (realms) =>
  new Set(
    realms.map((r) => r && r.region).filter((r) => typeof r === "string"),
  );

/**
 * Everything the data breaks, in the order the rules are written above.
 * @param {{realms: object[], decks: object[][]}} data the realms and the three decks
 * @returns {string[]} one line per broken invariant, empty when the data holds
 */
function check(data) {
  const problems = [];
  const realms = data.realms || [];
  const decks = data.decks || [];
  const seen = new Map();
  for (const r of realms) {
    const who = (r && (r.id || r.name)) || "a realm with no id or name";
    if (!r || typeof r !== "object") {
      problems.push("a realm is not an object");
      continue;
    }
    if (typeof r.id !== "string" || !r.id)
      problems.push(
        who + ": no id, and a save and a card dependency point at that id",
      );
    else if (seen.has(r.id))
      problems.push(who + ": two realms share the id " + JSON.stringify(r.id));
    else seen.set(r.id, true);
    if (typeof r.name !== "string" || !r.name) problems.push(who + ": no name");
    if (typeof r.region !== "string" || !r.region)
      problems.push(who + ": no region");
    if (!isNum(r.year)) problems.push(who + ": year is not a number");
    if (!r.end || !isNum(r.end.y))
      problems.push(who + ": end.y is not a number");
    else if (isNum(r.year) && r.end.y <= r.year)
      problems.push(
        who + ": ends at " + r.end.y + ", before it starts at " + r.year,
      );
    if (r.early) {
      if (!isNum(r.early.y)) problems.push(who + ": early.y is not a number");
      else if (
        isNum(r.year) &&
        isNum(r.end && r.end.y) &&
        (r.early.y < r.year || r.early.y > r.end.y)
      )
        problems.push(
          who +
            ": early.y " +
            r.early.y +
            " falls outside " +
            r.year +
            ".." +
            r.end.y,
        );
      if (typeof r.early.name !== "string" || !r.early.name)
        problems.push(who + ": early.name is empty");
    }
    // lab is optional: page.js draws the label at k.lab when a realm carries one and at its
    // own offset when it does not, so what is claimed is that a label, where there is one, is
    // two numbers. Eight of the fifteen realms carry none.
    if (
      r.lab !== undefined &&
      (!Array.isArray(r.lab) || r.lab.length !== 2 || !r.lab.every(isNum))
    )
      problems.push(who + ": lab is not two numbers");
    if (typeof r.color !== "string" || !/^#[0-9a-f]{6}$/i.test(r.color))
      problems.push(who + ": color is not a six-digit hex");
  }
  const regions = heldRegions(realms);
  const ids = new Map();
  for (const deck of decks)
    for (const c of deck || []) {
      if (!c || typeof c !== "object") {
        problems.push("a card is not an object");
        continue;
      }
      const who = "card " + JSON.stringify(c.id || c.name || "?");
      if (typeof c.id !== "string" || !c.id)
        problems.push(who + ": no id, and a dependency names a card by id");
      else if (ids.has(c.id))
        problems.push(who + ": two cards share the id " + JSON.stringify(c.id));
      else ids.set(c.id, true);
      if (c.y0 !== undefined && c.y1 !== undefined) {
        if (!isNum(c.y0) || !isNum(c.y1))
          problems.push(who + ": y0 or y1 is not a number");
        else if (c.y1 < c.y0)
          problems.push(
            who + ": ends at " + c.y1 + ", before it starts at " + c.y0,
          );
      }
      // The window a realm card is offered in, read by realmCard without a default: a card
      // added without one is a card that would be offered for ever, so the data states it and
      // this refuses a card that does not.
      if (
        deck === decks[DECKS.indexOf("REALM_CARDS")] &&
        typeof c.w !== "number"
      )
        problems.push(
          who + ": no window w, and realmCard reads it without a default",
        );
      for (const r of c.regions || [])
        if (!regions.has(r))
          problems.push(
            who +
              ": names the region " +
              JSON.stringify(r) +
              ", which no realm holds",
          );
    }
  // The archaeological data is held to its own rules only when the caller handed it over. A board
  // built in a test to break one rule of the realms or the cards carries no slices, no hexes and no
  // multipliers, and asking it about them says nothing about the data the site ships; the test that
  // the shipped data holds every rule is what keeps this check running on the real thing.
  if (data.slices !== undefined) problems.push(...checkArchaeoglobe(data));
  return problems;
}

/**
 * The archaeological region data, which site/world-rules.js reads without a guard: every hex
 * names a region that exists and is not "none", every region has a number in every slice, and
 * there is at least one slice. Each of those was a branch nothing could take until the data was
 * held to them here (bendang #143).
 * @param {{hexRegion?: string, regions?: string[], slices?: unknown[], mult?: object}} data
 * @returns {string[]} one line per broken rule, empty when the data holds
 */
function checkArchaeoglobe(data) {
  const problems = [];
  const hexRegion = data.hexRegion || "";
  const regions = data.regions || [];
  const slices = data.slices || [];
  const mult = data.mult || {};
  if (!slices.length) problems.push("archaeoglobe: AG_SLICES is empty");
  for (const [name] of slices) {
    if (!mult[name] || typeof mult[name] !== "object")
      problems.push("archaeoglobe: slice " + name + " has no multipliers");
  }
  for (let i = 0; i < hexRegion.length; i++) {
    const r = regions[parseInt(hexRegion.charAt(i), 36)];
    if (!r || r === "none")
      problems.push(
        "archaeoglobe: hex " +
          i +
          " names the region " +
          JSON.stringify(r) +
          ", which is not one the data has",
      );
    for (const [name] of slices) {
      const m = (mult[name] || {})[r];
      if (typeof m !== "number")
        problems.push(
          "archaeoglobe: " +
            JSON.stringify(r) +
            " has no multiplier for slice " +
            name,
        );
    }
  }
  return problems;
}

/**
 * What the run says about one set of data, and the code it exits on: the refusal names every broken
 * rule, and the pass counts what held. A function rather than the body of the `require.main` block
 * so the refusal can be measured - a tree whose data is broken is the only thing that reaches it,
 * and the tests are the only place such a tree exists.
 * @param {{realms: object[], decks: object[][], cards: object[]}} data the realms and the decks
 * @returns {number} 1 when a rule is broken, 0 when they all hold
 */
function report(data) {
  const problems = check(data);
  if (problems.length) {
    for (const p of problems) console.error("data invariants: " + p);
    return 1;
  }
  console.log(
    "data invariants: " +
      data.realms.length +
      " realms and " +
      data.cards.length +
      " cards hold every rule",
  );
  return 0;
}

if (require.main === module) {
  process.exit(report(load()));
}

// checkArchaeoglobe is exported so its own defaults can be measured: `check` only calls it when
// the caller handed slices over, so `data.regions || []`, `data.slices || []` and `data.mult || {}`
// were branches nothing could take and the coverage gate refused the file for them (1 January
// 2027, on b058a889). A test that calls it with an empty object takes all three.
module.exports = {
  check,
  checkArchaeoglobe,
  load,
  report,
  realmFiles,
  cardFiles,
  heldRegions,
};
