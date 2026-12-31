#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// Drives page_harness's own checks with inputs that break them, and asserts that each one says
// so. A harness whose failure paths never run is a harness nobody can trust to fail: the
// coverage run measures those lines, and this is what proves they mean something. Every check
// here names the message it expects, so a check that stops reporting its failure fails this
// run instead of passing quietly.
// Run: node tools/page_harness_selftest.js
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  vm = require("vm"),
  { spawnSync } = require("child_process");
const H = require("./page_harness.js");
const H_PATH = path.join(__dirname, "page_harness.js");

let checks = 0;
const failed = [];
// A mode of its own, so the summary at the bottom can be run for real: the self test's own
// failure path is the one thing this file cannot reach by checking itself.
const PROVE = process.argv.includes("--prove-failure");

function ok(name, cond) {
  checks++;
  if (!cond) failed.push(name);
}

// The summary and its exit code, in one place: the end of the run and the proof mode both call
// it, so the lines a failing run prints are the lines the proof mode exercises.
function finish() {
  if (failed.length) {
    console.log(
      "page harness self test: " + failed.length + " of " + checks + " failed",
    );
    for (const f of failed) console.log("  " + f);
    process.exit(1);
  }
  console.log("page harness self test: " + checks + " checks, all pass");
}
// The proof mode does one thing and stops: a failing check, named, with the exit code a failure
// gives. Running the whole suite again to prove that would make the proof depend on every check
// still passing, which is the one thing it must not depend on.
if (PROVE) {
  ok("this failure is deliberate", false);
  finish();
}
function messages(list) {
  return list.join(" | ");
}
// The first match, or what to say when there was none: a message built from a match the check
// then fails on has to say something either way, and the fallback is asked for by name below.
function firstOr(m, fallback) {
  return m ? m[0] : fallback;
}

/**
 * Whether a list holds exactly the one sentence given. The checks below ask this of the errors a
 * run recorded, and each of them is proven able to answer false by the one case under it: a
 * comparison that only ever runs its true side is a check nobody has shown can fail.
 */
function saidExactly(list, sentence) {
  return list.length === 1 && list[0] === sentence;
}

// The checks print what they compare; the self test only needs to know it was said.
const quiet = () => {
  const log = console.log;
  console.log = (...args) => void args;
  return () => {
    console.log = log;
  };
};

// A played run that passes every check, and the end state it is compared against.
const snap = {
  era: "modern",
  t: 2024.7,
  cities: 1,
  gold: 15,
  food: 106,
  prod: 29,
  tech: 60,
  str: 22,
  happy: 99,
};
const run = {
  realm: "Srivijaya",
  clicks: 10,
  eras: "early>colonial>war>modern",
  ended: false,
  warEntry: 1947,
  warCards: 3,
  ending: "",
  steps: [],
  save: "save",
  snap: snap,
};
const withRun = (over) => Object.assign({}, run, over);

// --- the checks a played game has to pass ---------------------------------------
let errors = [];
H.checkPlayedRun("Srivijaya", run, snap, errors);
ok("a good run passes", errors.length === 0);
errors = [];
H.checkPlayedRun(
  "Medang",
  withRun({ entryCards: ["capital-seat"] }),
  snap,
  errors,
);
ok(
  "a run that misses its entry cards fails",
  messages(errors).includes("entry chapter did not reach its cards in order"),
);

errors = [];
H.checkPlayedRun("Srivijaya", withRun({ eras: "early>war" }), snap, errors);
ok(
  "a run that skips an era fails: " + messages(errors),
  saidExactly(errors, "playthrough Srivijaya: eras ran early>war"),
);

errors = [];
H.checkPlayedRun(
  "Srivijaya",
  withRun({ snap: Object.assign({}, snap, { t: 1990 }) }),
  snap,
  errors,
);
ok(
  "a run that stops short fails: " + messages(errors),
  errors.some((m) => m === "playthrough Srivijaya: stopped at 1990"),
);

errors = [];
H.checkPlayedRun(
  "Srivijaya",
  withRun({ snap: Object.assign({}, snap, { gold: NaN }) }),
  snap,
  errors,
);
ok(
  "a run with a missing number fails: " + messages(errors),
  errors.some((m) => m === "playthrough Srivijaya: gold is NaN"),
);

errors = [];
H.checkPlayedRun(
  "Srivijaya",
  withRun({ snap: Object.assign({}, snap, { happy: 140 }) }),
  snap,
  errors,
);
ok(
  "a run with a number out of range fails: " + messages(errors),
  errors.some((m) => m === "playthrough Srivijaya: happy out of range 140"),
);

// Tech's ceiling moves by era, so the bound is the game's own: a realm the ceiling lifted past 100
// passes where the old flat bound failed it, and a number above the ceiling still fails. Both
// answers, because a bound that only ever passes is not a bound.
errors = [];
const lifted = Object.assign({}, snap, { tech: 115 });
H.checkPlayedRun("Srivijaya", withRun({ snap: lifted }), lifted, errors);
ok(
  "a run above 100 but under the era's ceiling passes: " + messages(errors),
  errors.length === 0,
);

errors = [];
const over = Object.assign({}, snap, { tech: 250 });
H.checkPlayedRun("Srivijaya", withRun({ snap: over }), over, errors);
ok(
  "a run above the era's ceiling fails: " + messages(errors),
  errors.some(
    (m) =>
      m === "playthrough Srivijaya: tech 250 is above the modern ceiling 200",
  ),
);

errors = [];
const early = Object.assign({}, snap, { era: "early", tech: 115 });
H.checkPlayedRun("Srivijaya", withRun({ snap: early }), early, errors);
ok(
  "the same number fails in an era whose ceiling is lower: " + messages(errors),
  errors.some(
    (m) =>
      m === "playthrough Srivijaya: tech 115 is above the early ceiling 100",
  ),
);

errors = [];
const negative = Object.assign({}, snap, { tech: -1 });
H.checkPlayedRun("Srivijaya", withRun({ snap: negative }), negative, errors);
ok(
  "a tech below zero fails on the range and not on the ceiling: " +
    messages(errors),
  errors.some((m) => m === "playthrough Srivijaya: tech out of range -1"),
);

errors = [];
H.checkPlayedRun(
  "Srivijaya",
  withRun({ snap: Object.assign({}, snap, { cities: 0 }) }),
  snap,
  errors,
);
ok(
  "a run with no city left fails: " + messages(errors),
  errors.some((m) => m === "playthrough Srivijaya: no cities left"),
);

errors = [];
H.checkPlayedRun(
  "Srivijaya",
  withRun({ snap: Object.assign({}, snap, { food: 1 }) }),
  snap,
  errors,
);
ok(
  "a run that ends somewhere else fails: " + messages(errors),
  errors.some((m) => m.startsWith("playthrough Srivijaya: end state {")),
);

// --- a state that throws, and one that answers something else -------------------
const page0 = H.boot("");
H.setStateName("state under test");
// The ceiling the harness holds tech to is the game's own, asked of the running game rather than
// of the same text the harness reads: two readings of one file that agree are still one file, and
// a game that stopped honouring its own table would not show up in a comparison with itself.
const gameCeil = (era) =>
  page0.run(
    "(() => { const was = G.era; G.era = " +
      JSON.stringify(era) +
      "; const c = techCeil(); G.era = was; return c; })()",
  );
ok(
  "the harness takes tech's ceiling from the game, era by era: " +
    ["early", "colonial", "war", "modern", "fic"]
      .map((e) => e + " " + gameCeil(e) + "/" + H.techCeiling(e))
      .join(" "),
  ["early", "colonial", "war", "modern", "fic"].every(
    (e) => H.techCeiling(e) === gameCeil(e),
  ),
);
ok(
  "an era the ceiling table does not name falls back to 100, in the game and in the harness",
  H.techCeiling("none-such") === 100 && gameCeil("none-such") === 100,
);
const missedBefore = H.missed.length,
  unmetBefore = H.unmet.length;
/** The three counts the cases below ask about, each a predicate so both answers can be asked. */
const recordedMiss = (from) =>
  H.missed.length === from + 1 &&
  H.missed[H.missed.length - 1].startsWith("state under test: ");
const recordedBareMiss = (from) =>
  H.missed.length === from + 2 &&
  /the page said no/.test(H.missed[H.missed.length - 1]);
const recordedUnmet = (from) =>
  H.unmet.length === from + 1 && H.unmet[H.unmet.length - 1] === "1 + 1: got 2";
H.tryRun(page0, "this is not javascript");
ok(
  "a state the page refuses is recorded as a miss: " +
    H.missed[H.missed.length - 1],
  recordedMiss(missedBefore),
);
ok(
  "and a count that did not move is not that miss, which is what lets the check fail",
  recordedMiss(missedBefore - 1) === false,
);
// A state that throws something which is not an Error: the message is the value itself.
H.tryRun(page0, 'throw "the page said no"');
ok(
  "a state that throws a bare value is recorded as a miss: " +
    H.missed[H.missed.length - 1],
  recordedBareMiss(missedBefore),
);
ok(
  "and a count that moved by one is not this miss either",
  recordedBareMiss(missedBefore + 1) === false,
);
H.tryRun(page0, "1 + 1");
ok("a state that runs is not a miss", H.missed.length === missedBefore + 2);
// An expect whose own state the page refuses has nothing to compare, so it is not reported a
// second time: the miss already says what went wrong.
H.expect(page0, "this is not javascript", 2);
ok(
  "an expect whose state is refused is not counted again",
  H.unmet.length === unmetBefore,
);
H.expect(page0, "1 + 1", 3);
ok(
  "a state that answers something else is recorded as unmet: " +
    H.unmet[H.unmet.length - 1],
  recordedUnmet(unmetBefore),
);
ok(
  "and a count that did not move is not that answer",
  recordedUnmet(unmetBefore - 1) === false,
);
H.expect(page0, "1 + 1", 2);
ok(
  "a state that answers what was asked passes",
  H.unmet.length === unmetBefore + 1,
);
H.expect(page0, "1 + 1", (v) => v > 1);
ok("a predicate that holds passes", H.unmet.length === unmetBefore + 1);
// The lists are the run's own; the cases above must not leave them dirty for a real run.
H.missed.length = missedBefore;
H.unmet.length = unmetBefore;
H.drop(page0);

// --- the same clicks at two clocks ---------------------------------------------
const quietDet = quiet();
errors = [];
H.checkDeterminism([run, withRun({ save: "other" })], errors);
ok(
  "two different saves at two clocks fail: " + messages(errors),
  saidExactly(
    errors,
    "playthrough: the same clicks at two clocks ended differently",
  ),
);

errors = [];
H.checkDeterminism([run, withRun({})], errors);
quietDet();
ok("the same save at two clocks passes", errors.length === 0);

errors = [];
H.checkDeterminism([run], errors);
ok("one run is not compared", errors.length === 0);

errors = [];
H.checkDeterminism([run, withRun({ error: "no start link" })], errors);
ok("a run that failed is not compared", errors.length === 0);

// --- the card order ------------------------------------------------------------
errors = [];
H.checkCardOrder("[]", "[]", errors);
ok(
  "a card with no options fails: " + messages(errors),
  errors[0] === "order: the card drew no options",
);

errors = [];
H.checkCardOrder('["a","b"]', '["b","a"]', errors);
ok(
  "a card that draws a different order in a second page fails: " +
    messages(errors),
  saidExactly(
    errors,
    "order: the same card drew a different order in a second page",
  ),
);

errors = [];
H.checkCardOrder('["a","b"]', '["a","b"]', errors);
ok("the same card in the same order passes", errors.length === 0);

errors = [];
H.checkCardReload('["a","b"]', '["b","a"]', errors);
ok(
  "a reload that reshuffles the card fails: " + messages(errors),
  errors[0] === "reload: the saved card order was not kept",
);

errors = [];
H.checkCardReload('["a","b"]', '["a","b"]', errors);
ok("a reload that keeps the order passes", errors.length === 0);

// --- which groups to run ------------------------------------------------------
ok("no --only means every group", H.onlyFrom([]).length === 0);
ok(
  "--only names its groups",
  JSON.stringify(H.onlyFrom(["--only=main,page"])) === '["main","page"]',
);
ok(
  "--only with nothing after it means every group",
  H.onlyFrom(["--only="]).length === 0,
);

// --- what a run ends with -----------------------------------------------------
let restore = quiet();
ok(
  "a miss nothing excuses fails the run",
  H.finish({ missed: ["state x"], unmet: [], errors: [], allowedMiss: [] }) ===
    1,
);
ok(
  "an unmet check fails the run",
  H.finish({ missed: [], unmet: ["state y"], errors: [], allowedMiss: [] }) ===
    1,
);
ok(
  "a miss its excuse covers passes",
  H.finish({
    missed: ["state z"],
    unmet: [],
    errors: [],
    allowedMiss: [{ match: "state z" }],
  }) === 0,
);
ok(
  "an excuse that no longer happens still passes",
  H.finish({
    missed: [],
    unmet: [],
    errors: [],
    allowedMiss: [{ match: "gone" }],
  }) === 0,
);
ok(
  "a collected error fails the run",
  H.finish({ missed: [], unmet: [], errors: ["boom"], allowedMiss: [] }) === 1,
);
ok(
  "a clean run exits 0",
  H.finish({ missed: [], unmet: [], errors: [], allowedMiss: [] }) === 0,
);
restore();

// --- a page whose script throws ------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "page-harness-selftest-"));
const boom = path.join(tmp, "boom.js");
fs.writeFileSync(boom, 'throw new Error("boom from the page");\n');

const page = H.boot("");
errors = [];
H.runScripts(page.ctx, [boom], errors, "selftest");
ok(
  "a page script that throws is recorded against the page: " + messages(errors),
  saidExactly(errors, "selftest " + boom + ": boom from the page"),
);

errors = [];
const tag = page.doc.createElement("script");
tag.setAttribute("src", boom);
page.doc.body.appendChild(tag);
H.runAddedScripts(page.win, page.ctx, new Set(), errors, "selftest");
ok(
  "a script the page adds that throws is recorded against the page: " +
    messages(errors),
  saidExactly(errors, "selftest " + boom + ": boom from the page"),
);
ok("the page's own script tags are left marked as run", tag.__ran === true);
// The same question asked of a run that said nothing, and of one that said something else: both
// false, which is what lets the two checks above fail when the words change.
ok(
  "a run that said nothing is not one sentence, and neither is one that said another",
  saidExactly([], "selftest: boom from the page") === false &&
    saidExactly(["something else"], "selftest: boom from the page") === false,
);

// --- the fake clock -----------------------------------------------------------
let ticks = 0;
const every = page.win.setInterval(() => ticks++, 5);
page.win.__clock.advance(16);
ok("an interval runs again on its own: " + ticks, ticks >= 2);
page.win.clearInterval(every);
const before = ticks;
page.win.__clock.advance(100);
ok("a cleared interval stops", ticks === before);
page.win.setTimeout(() => ticks++, 5);
page.win.__clock.advance(6);
ok("a timer with no arguments runs", ticks === before + 1);
// A browser takes a timer with no delay at all, and an interval with none: both are due at once
// and the interval keeps a step of its own.
page.win.setTimeout(() => ticks++);
page.win.__clock.advance(1);
ok("a timer with no delay runs", ticks === before + 2);
const noDelay = page.win.setInterval(() => ticks++);
page.win.__clock.advance(3);
page.win.clearInterval(noDelay);
ok("an interval with no delay runs", ticks >= before + 4);
// The clock refuses to run more than 20000 timers in one step, so a page that queues a loop of
// them cannot hang the run.
let ran = 0;
const tooMany = (() => {
  try {
    for (let i = 0; i < 20001; i++) page.win.setTimeout(() => ran++, 0);
    page.win.__clock.advance(1);
    return null;
  } catch (err) {
    return err;
  }
})();
const clockRefused = (e) => !!e && /more than 20000 timers/.test(e.message);
ok(
  "the clock refuses to hold more than 20000 timers: " + tooMany,
  clockRefused(tooMany),
);
ok(
  "and a clock that refused nothing is not that refusal, which is what lets the check fail",
  clockRefused(null) === false,
);

// --- the fake canvas ----------------------------------------------------------
const ctx2d = page.doc.createElement("canvas").getContext("2d");
ctx2d.fillStyle = "#fff";
ok("the fake canvas keeps a property it was given", ctx2d.fillStyle === "#fff");
ok(
  "the fake canvas has a pattern",
  typeof ctx2d.createPattern("a", "b") === "object",
);
ok(
  "the fake canvas has image data of the size asked for",
  ctx2d.getImageData(0, 0, 2, 3).data.length === 24,
);
// The measurement the star box reads: the height is the font size the context was given, and a
// context with no size, or one it cannot read, answers the eleven the fallback has always given.
ctx2d.font = "12px serif";
const measured = ctx2d.measureText("x");
ctx2d.font = "";
const unsized = ctx2d.measureText("x");
delete ctx2d.font;
const fontless = ctx2d.measureText("x");
ok(
  "the fake canvas measures the font size it was given, and falls back without one: " +
    measured.actualBoundingBoxAscent +
    " " +
    unsized.actualBoundingBoxAscent +
    " " +
    fontless.actualBoundingBoxAscent,
  measured.actualBoundingBoxAscent === 12 &&
    unsized.actualBoundingBoxAscent === 11 &&
    fontless.actualBoundingBoxAscent === 11 &&
    measured.width === 10,
);

// A page that names a module has that module's graph run before its classic scripts, in the order
// its imports give. No page in this tree names one yet (issue #92), so the entry and the provider it
// imports are written to a directory of their own and the page is booted against that: the provider
// is loaded first because the import says so, and the entry then reads what it provided.
const moduleDir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-module-"));
fs.writeFileSync(
  path.join(moduleDir, "provider.js"),
  "let providedThing = 7;\nexport { providedThing };\n",
);
fs.writeFileSync(
  path.join(moduleDir, "entry.js"),
  'import { providedThing } from "./provider.js";\nlet entrySaw = providedThing;\nexport { entrySaw };\n',
);
const modulePage = H.boot("", undefined, undefined, undefined, undefined, {
  modules: ["entry.js"],
  site: moduleDir,
});
ok(
  "a page that names a module has its graph run first: " +
    modulePage.loadedModules.join(", "),
  modulePage.loadedModules.join(",") === "provider.js,entry.js" &&
    modulePage.run("entrySaw") === 7 &&
    H.errors.length === 0,
);
H.drop(modulePage);
fs.rmSync(moduleDir, { recursive: true, force: true });

// A walk the child answered nothing for is dropped rather than compared, and one it answered is
// compared. Both answers, so the guard is not a line only a dead child can reach.
{
  const taken = [];
  H.keepWalk(null, (w) => taken.push(w));
  H.keepWalk({ realm: "Kutai" }, (w) => taken.push(w));
  ok(
    "a walk with no record is dropped and one with a record is kept: " +
      taken.length,
    taken.length === 1 && taken[0].realm === "Kutai",
  );
}

// The button that offers a card's option: found by the label the page kept on the element, by its
// own words when it kept none, never a disabled one, and nothing when no button offers it.
{
  const bs = [
    { disabled: true, dataset: { label: "Keep it" }, textContent: "Keep it" },
    {
      disabled: false,
      dataset: { label: "Keep it" },
      textContent: "Keep it now",
    },
    { disabled: false, dataset: {}, textContent: "Let it go" },
  ];
  ok(
    "a card's option is found by its kept label, by its own words, and not when disabled",
    H.buttonFor(bs, "Keep it") === bs[1] &&
      H.buttonFor(bs, "Let it go") === bs[2] &&
      H.buttonFor(bs, "Neither of them") === undefined,
  );
}

// A recording run writes the end-state record and a plain run does not: the mode is a function with
// both answers, asked here with a writer of its own rather than the real one.
{
  const wrote = [];
  const write = (runs, dir) => wrote.push(dir);
  const off = H.maybeRecord([], "/tmp/end", {}, write);
  const on = H.maybeRecord([], "/tmp/end", { PLAYTHROUGH_RECORD: "1" }, write);
  ok(
    "a recording run writes the end record and a plain run does not: " +
      off +
      " " +
      on,
    off === false &&
      on === true &&
      wrote.length === 1 &&
      wrote[0] === "/tmp/end",
  );
}

// --- closing a page -----------------------------------------------------------
let collected = 0;
global.gc = () => collected++;
H.drop(page);
ok("a closed page is collected when the run can collect", collected === 1);
delete global.gc;

// --- a run that could not go on ------------------------------------------------
// The playthrough's error returns are checked by a sentence rather than by a value, so the check
// that holds it has an arm of its own: one run that says the right thing, one that says nothing.
const errs = [];
H.checkErrorReturn(
  "a broken bar",
  { error: "no start link for X" },
  /no start link/,
  errs,
);
ok("a run that says why it stopped passes", errs.length === 0);
H.checkErrorReturn("a broken bar", {}, /no start link/, errs);
const reportedOne = (list, re) => list.length === 1 && re.test(list[0]);
ok(
  "a run that stopped without saying why is reported: " + errs[0],
  reportedOne(errs, /a broken bar was not reported: no error/),
);
ok(
  "and a list that is not one sentence is not that report",
  reportedOne([], /a broken bar was not reported: no error/) === false,
);

// --- a browser that will not take the buzz, and page errors ---------------------
// Safari will not let a script define navigator.vibrate, so a page it loads cannot buzz: the
// buzz is never recorded, and nothing on the way in fails.
const noVib = { navigator: Object.freeze({}), __buzzes: [] };
H.installBuzz(noVib);
ok(
  "a navigator that refuses the buzz leaves the page alone",
  noVib.__buzzes.length === 0,
);
const buzzes = { navigator: {}, __buzzes: [] };
H.installBuzz(buzzes);
buzzes.navigator.vibrate(7);
ok("a navigator that takes the buzz records it", buzzes.__buzzes[0] === 7);
// A page error the window hears: one with the file and line the browser sends, one without.
const errPage = H.boot("");
const errBefore = H.errors.length;
errPage.win.dispatchEvent(
  new errPage.win.ErrorEvent("error", {
    message: "boom",
    filename: "page.js",
    lineno: 7,
  }),
);
ok(
  "a page error keeps its file and line: " + H.errors[H.errors.length - 1],
  H.errors[H.errors.length - 1] === "boom @ page.js:7",
);
errPage.win.dispatchEvent(
  new errPage.win.ErrorEvent("error", { message: "quiet" }),
);
ok(
  "a page error with no file and no line says so: " +
    H.errors[H.errors.length - 1],
  H.errors[H.errors.length - 1] === "quiet @ :",
);
H.errors.length = errBefore;
H.drop(errPage);

// --- a page with no #map svg, and a page with nothing to click ----------------
const bare = H.boot("");
bare.doc.getElementById("map").id = "not-the-map";
H.gestures(bare);
ok("a page whose map has another id still gets its gestures", true);
// The pointer states drive the map's own svg, and a page whose #map carries none still has one.
const bareSvg = H.mapSvg(bare);
const isSvg = (el) => !!el && el.tagName.toLowerCase() === "svg";
ok(
  "the map's svg is found even when #map is not the page's own: " + !!bareSvg,
  isSvg(bareSvg),
);
ok(
  "and nothing found is not an svg, which is what lets the check fail",
  isSvg(null) === false,
);
H.drop(bare);

// A dialog that offers nothing to click the first time it is asked, and the Cancel button every
// time after: the loop breaks, and the click that follows it still has something to hit.
let asked = 0,
  clicked = 0,
  toggled = 0;
const stub = {
  win: { Event: class Event {} },
  doc: {
    getElementById: () => ({
      click() {
        clicked++;
      },
    }),
    querySelectorAll: (sel) => {
      if (sel !== "#savedlg button")
        return [
          {
            open: false,
            dispatchEvent() {
              toggled++;
            },
          },
        ];
      asked++;
      const hit = () => clicked++;
      if (asked === 1) return [{ disabled: true, click: hit }];
      return [
        { disabled: true, click: hit },
        { textContent: "Save file", disabled: false, click: hit },
        { textContent: "Load file", disabled: false, click: hit },
        { textContent: "Cancel", disabled: false, click: hit },
      ];
    },
  },
};
H.chrome(stub);
ok(
  "a save dialog with every button disabled stops the click loop",
  clicked > 0,
);
ok(
  "a collapsed details panel is toggled open and shut: " + toggled,
  toggled === 2,
);

// --- every ending's cue is drawn, not just the one the tests happened to reach -----
// The cues are a shape per ending and each one is drawn from the realm's own meters, so the
// meters are set here to lean toward each ending in turn and the map is asked for its cue.
{
  const f = H.boot("");
  const KINDS = {
    space: "G.mO=8;G.mD=0;G.greed=5;G.happy=40;G.food=3;",
    invade: "G.mD=7;G.fear=5;G.marks=5;G.happy=40;G.food=3;",
    terms: "G.mH=6;G.marks=3;G.happy=40;G.food=3;",
    sea: "G.mH=4;G.marks=0;G.happy=40;G.food=3;",
    garden: "G.mH=0;G.happy=60;G.food=3;",
    fade: "G.happy=0;G.food=0;",
  };
  const wrong = [];
  // A cue that is missing from the map, as the sentence that names it: empty when the ending drew
  // its own cue. A function, so the self test can hand it a cue that is wrong and read the
  // sentence back instead of waiting for a real page to break.
  const cueMiss = (kind, lean, shapes, words) =>
    !new RegExp('"k":"' + kind + '"').test(lean) || shapes < 1 || !words
      ? kind + " " + lean + " shapes " + shapes + " words " + words
      : "";
  for (const [kind, set] of Object.entries(KINDS)) {
    f.win.eval(
      "G.on=true;G.ended=false;G.fogEnd=true;G.cities=[{hex:100,pop:1}];" +
        "G.mH=0;G.mO=0;G.mD=0;G.fear=0;G.greed=0;G.marks=0;G.happy=50;G.food=3;" +
        set,
    );
    const lean = f.win.eval("JSON.stringify(hintLean())");
    f.win.eval("drawHints({ x: 0, y: 0 }, 1, gameLayer)");
    const shapes = f.win.eval(
      "(() => { const l = document.getElementById('hintlayer');" +
        " return l ? l.childNodes.length : -1; })()",
    );
    const words = f.win.eval("hintCaption()");
    wrong.push(cueMiss(kind, lean, shapes, words));
  }
  const missedCues = wrong.filter(Boolean);
  ok(
    "every ending's cue is drawn on the map: " + missedCues.join(" | "),
    !missedCues.length,
  );
  ok(
    "a cue that is missing is named: " + cueMiss("war", "{}", 0, ""),
    /^war \{\} shapes 0 words $/.test(cueMiss("war", "{}", 0, "")),
  );
  // The claims cue leans on every documented site of another realm being held, so the whole list
  // is taken from the game itself and a town put on each of its sites.
  f.win.eval(
    "G.era='modern';G.on=true;G.ended=false;G.fogEnd=true;" +
      "G.mH=4;G.mO=0;G.mD=0;G.fear=0;G.greed=0;G.marks=0;G.happy=20;G.food=3;" +
      "G.cities = claimList().map((cl) => ({ hex: cl.hex, pop: 1 }));",
  );
  const archLean = f.win.eval("JSON.stringify(hintLean())");
  f.win.eval("drawHints({ x: 0, y: 0 }, 1, gameLayer)");
  const archShapes = f.win.eval(
    "(() => { const l = document.getElementById('hintlayer');" +
      " return l ? l.childNodes.length : -1; })()",
  );
  ok(
    "the claims cue is drawn on every held site: " +
      archLean +
      " shapes " +
      archShapes,
    /"k":"arch"/.test(archLean) && archShapes >= 100,
  );
  H.drop(f);
}

// --- a founding whose controls cannot be built still reaches the player ----------
// The founding is recorded either way, and the controls failing is added to the note rather
// than written and then replaced by it.
{
  const f = H.boot("");
  f.win.eval("startGame(0)");
  f.win.eval(
    "G.units = [{ hex: G.cities[0].hex, target: 'Kediri'," +
      " path: [G.cities[0].hex] }];" +
      "UI.ensure = () => { throw new Error('no controls here'); };" +
      "foundCity(G.units[0]);",
  );
  const note = f.win.eval("G.note");
  ok(
    "a founding says the town was founded and that the controls failed: " +
      note,
    /founded at its historical site/.test(note) &&
      /controls could not be built: no controls here/.test(note),
  );
  H.drop(f);
}

// --- an option that needs money or production names both ------------------------
// The one gate in the game that takes either of two stats, on the return to the documented
// course, so the sentence under it has to name both in the era's own units.
{
  const f = H.boot("");
  const reason = f.win.eval(
    "startGame(0); G.drift = 20; G.turn = 10; G.gold = 0; G.prod = 0;" +
      "(() => { const ch = withReturn({ hist: 0, opts: [] });" +
      " const o = ch.opts[ch.opts.length - 1]; return gateReason(o); })()",
  );
  ok(
    "an option that needs money or production names both: " + reason,
    /treasury units/.test(reason) && /work-years/.test(reason),
  );
  H.drop(f);
}

// --- a holding abroad whose controls cannot be fitted still becomes a holding ----
// The overseas settle fits the view after it records the holding, and that fit is the page's own
// net: the holding has to stand even when the fit fails, and the player has to hear about it.
{
  /** The three answers that case asks of one run: the record, the note and the town. */
  const holdingAbroad = (o) =>
    /is now a holding abroad/.test(o[0]) &&
    /controls could not be fitted to the screen: no screen here/.test(o[1]) &&
    o[2] === true;
  const f = H.boot("");
  const out = f.win.eval(
    "(() => { startGame(KINGDOMS.findIndex((k) => k.name === 'Pajajaran'));" +
      " G.fog = '2'.repeat(HEXES.length); G.era = 'early'; G.expCd = 0;" +
      " G.exp = null; G.units = []; G.prod = 200;" +
      " G.cities.push({ hex: KINGDOMS[G.k].sites['Sunda Kelapa']," +
      " name: 'Sunda Kelapa', pop: 3 });" +
      " const fit = UI.fit; UI.fit = () => { throw new Error('no screen here'); };" +
      " let said = '';" +
      " try { const o = expeditionCard().choice.opts[0]; said = o[1](); }" +
      " finally { UI.fit = fit; }" +
      " return [said, G.note, G.cities.some((c) => c.name === 'Banten Girang')];" +
      " })()",
  );
  ok(
    "a holding abroad is recorded and the fit failure is said: " +
      out.join(" | "),
    holdingAbroad(out),
  );
  ok(
    "and a run that recorded nothing is not that holding",
    holdingAbroad(["", "", false]) === false,
  );
  H.drop(f);
}

// --- a map that cannot draw its start or fit its labels says so ------------------
// The page fits the map at load and on every resize, and the two things it calls there are the
// ones a broken view breaks, so each is made to throw and the note it leaves is read.
{
  const f = H.boot("");
  const drawn = f.win.eval(
    "(() => { const ds = drawStart;" +
      " drawStart = () => { throw new Error('no map here'); };" +
      " try { applyVB(); } finally { drawStart = ds; }" +
      " return G.note; })()",
  );
  ok(
    "a map that cannot draw its start says so: " + drawn,
    /could not draw its start: no map here/.test(drawn),
  );
  const fitted = f.win.eval(
    "(() => { const wf = worldLabelsFit;" +
      " worldLabelsFit = () => { throw new Error('no labels here'); };" +
      " try { applyVB(); } finally { worldLabelsFit = wf; }" +
      " return G.note; })()",
  );
  ok(
    "a map whose labels cannot be fitted says so: " + fitted,
    /world labels could not be fitted: no labels here/.test(fitted),
  );
  H.drop(f);
}

// --- a view swapped in without a refit still gets the flat map fitted -------------
// The morph repro pages swap a view in that has no refit of its own, so the fit has to happen
// here rather than throwing out of a turn.
{
  const f = H.boot("");
  const bare = f.win.eval(
    "(() => { const bv = window.bendangView, fc = fitCities;" +
      " let n = 0; fitCities = () => { n++; };" +
      " window.bendangView = { mode: () => '3d' };" +
      " G.era = 'modern'; G.fic = false;" +
      " try { refitView(); } finally { fitCities = fc; window.bendangView = bv; }" +
      " return n; })()",
  );
  ok(
    "a view with no refit still fits the flat map: fitted " + bare,
    bare === 1,
  );
  const handed = f.win.eval(
    "(() => { const bv = window.bendangView, fc = fitCities;" +
      " let n = 0; fitCities = () => { n++; };" +
      " window.bendangView = { mode: () => '3d', refit: (fn) => fn() };" +
      " G.era = 'modern'; G.fic = false;" +
      " try { refitView(); } finally { fitCities = fc; window.bendangView = bv; }" +
      " return n; })()",
  );
  ok("a view with a refit hands the fit over: fitted " + handed, handed === 1);
  H.drop(f);
}

// --- the sound's error paths, which no working browser reaches -----------------
// The page keeps its sound optional, so every one of these failures has to leave the player a
// sentence instead of an exception. Each is driven in a page of its own, because the page keeps
// the context it made and would not ask for another.
{
  // The read happens while the page is loading, so the refusal has to be in place before the
  // page's own scripts run: this is what the harness's pre callback is for.
  const f = H.boot("", null, null, undefined, (win) => {
    Object.defineProperty(win.Storage.prototype, "getItem", {
      configurable: true,
      value() {
        throw new Error("no storage");
      },
    });
  });
  const said = String(f.win.eval("G.note || ''"));
  // The save loader reads the same storage and says its own sentence, so what is asked here is
  // that the page survived a storage that refuses to answer, and said so.
  ok(
    "a storage that refuses to be read leaves the page running and says so: " +
      said,
    /no storage/.test(said) && f.win.eval("typeof feel") === "object",
  );
  H.drop(f);
}
{
  const f = H.boot("");
  const setItem = Object.getOwnPropertyDescriptor(
    f.win.Storage.prototype,
    "setItem",
  );
  Object.defineProperty(f.win.Storage.prototype, "setItem", {
    configurable: true,
    value() {
      throw new Error("no room");
    },
  });
  f.win.eval("feel.set(true)");
  const saved = String(f.win.eval("G.note || ''"));
  Object.defineProperty(f.win.Storage.prototype, "setItem", setItem);
  ok(
    "a sound setting that will not save is named for the player: " + saved,
    /could not be saved: no room/.test(saved),
  );
  H.drop(f);
}
{
  const f = H.boot("");
  f.win.AudioContext = class {
    constructor() {
      throw new Error("no audio");
    }
  };
  f.win.eval("G.note = ''; feel.set(true)");
  const said = String(f.win.eval("G.note || ''"));
  ok(
    "a browser that will not give a sound context leaves the page running: " +
      f.win.__notes.length +
      " " +
      said,
    f.win.__notes.length === 0 && said === "",
  );
  H.drop(f);
}
{
  // A browser from before the unprefixed name, whose context starts suspended: the page has to
  // find the prefixed one and ask it to resume before the first note.
  const f = H.boot("");
  const resumed = [];
  const Base = f.win.AudioContext;
  f.win.AudioContext = undefined;
  f.win.webkitAudioContext = class extends Base {
    constructor() {
      super();
      this.state = "suspended";
    }
    resume() {
      this.state = "running";
      resumed.push(1);
    }
  };
  f.win.eval("G.note = ''; feel.set(true)");
  ok(
    "a suspended sound context is resumed before the first note: " +
      resumed.length +
      " resumes, " +
      f.win.__notes.length +
      " notes",
    resumed.length === 1 && f.win.__notes.length === 1,
  );
  H.drop(f);
}
{
  const f = H.boot("");
  Object.defineProperty(f.win.navigator, "vibrate", {
    configurable: true,
    value() {
      throw new Error("no motor");
    },
  });
  f.win.eval("G.note = ''; feel.set(true)");
  const said = String(f.win.eval("G.note || ''"));
  ok(
    "a phone that will not buzz is named for the player: " + said,
    /would not buzz: no motor/.test(said),
  );
  H.drop(f);
}

// --- the browser APIs the harness fakes, called the way a page calls them -----
// No page in the site reaches these now, and a fake that has quietly lost a method would only
// show up as a page that stopped drawing. Each one is called here and asked for an answer.
{
  const f = H.boot("");
  const METHODS = [
    "addPath",
    "moveTo",
    "lineTo",
    "bezierCurveTo",
    "quadraticCurveTo",
    "arc",
    "arcTo",
    "ellipse",
    "rect",
    "roundRect",
    "closePath",
  ];
  const path = new f.win.Path2D();
  const lost = METHODS.filter((m) => typeof path[m] !== "function");
  for (const m of METHODS) path[m](1, 2, 3, 4, 5, 6);
  ok(
    "every Path2D method the 3D view draws with is there: " + lost,
    !lost.length,
  );
  const now = f.win.Date.now();
  ok(
    "the page's clock answers Date.now and performance.now the same: " +
      now +
      " " +
      f.win.performance.now(),
    now === f.win.performance.now() && now === f.win.__clock.now(),
  );
  const stamped = new f.win.Date(0);
  const born = new f.win.Date();
  /** Whether a page's two dates came from the harness clock: the epoch, and the clock's now. */
  const datesFromClock = (atZero, atNow, now) =>
    atZero.getTime() === 0 && atNow.getTime() === now;
  ok(
    "a page's dates come from the harness clock: " +
      stamped.toISOString() +
      " " +
      born.getTime(),
    datesFromClock(stamped, born, f.win.__clock.now()),
  );
  ok(
    "and a date a millisecond off the clock is not that date",
    datesFromClock(stamped, born, f.win.__clock.now() + 1) === false,
  );
  /** Whether the page's box is the map's alone: 411 by 300, and nothing else measured. */
  const mapBoxOnly = (m, body) =>
    m.clientWidth === 411 && m.clientHeight === 300 && body.clientWidth === 0;
  const mq = f.win.matchMedia("(max-width: 600px)");
  // The call is the thing being measured: a page that watches a media query must not fall over
  // on the fake, which has nowhere to put a listener and says so by doing nothing.
  mq.addEventListener("change");
  mq.addListener("change");
  ok(
    "a media query object takes a listener and says what it matched",
    mq.matches === false,
  );
  const r = f.win.Math.random();
  const inUnit = (x) => x >= 0 && x < 1;
  ok("the page's random numbers are seeded into [0, 1): " + r, inUnit(r));
  ok(
    "and one is not in the unit range, which is what lets the check fail",
    inUnit(1) === false,
  );
  ok(
    "an element can be scrolled into view without a layout: " +
      typeof f.doc.body.scrollIntoView,
    typeof f.doc.body.scrollIntoView === "function",
  );
  f.doc.body.scrollIntoView();
  f.win.scrollTo(0, 0);
  const ctx = f.doc.createElement("canvas").getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 10, 10);
  gradient.addColorStop(0, "#fff");
  ok(
    "a gradient the page makes can take its stops",
    typeof gradient.addColorStop === "function",
  );
  const pixels = ctx.getImageData(0, 0, 2, 2);
  ok(
    "a read of four pixels answers sixteen bytes: " + pixels.data.length,
    pixels.data.length === 16,
  );
  const map = f.doc.createElement("div");
  map.id = "map";
  f.doc.body.appendChild(map);
  ok(
    "the map is the only element with a measured box: " +
      map.clientWidth +
      " " +
      f.doc.body.clientWidth,
    mapBoxOnly(map, f.doc.body),
  );
  ok(
    "and a page that measures another element is not that box",
    mapBoxOnly({ clientWidth: 400, clientHeight: 300 }, { clientWidth: 0 }) ===
      false,
  );
  const url = f.win.URL.createObjectURL(new f.win.Blob(["saved"]));
  f.win.URL.revokeObjectURL(url);
  ok(
    "a saved file gets an object URL the run can let go of: " + url,
    /^blob:harness-/.test(url),
  );
  const anchor = f.doc.createElement("a");
  anchor.setAttribute("download", "save.txt");
  anchor.setAttribute("href", url);
  anchor.click();
  ok(
    "a download link is recorded rather than followed",
    anchor.getAttribute("download") === "save.txt",
  );
  /** Whether a dialog that opened has shut again. */
  const dialogShut = (wasOpen, d) => wasOpen && !d.hasAttribute("open");
  const dialog = f.doc.createElement("dialog");
  dialog.showModal();
  const opened = dialog.hasAttribute("open");
  dialog.close();
  ok(
    "a dialog opens and shuts on the fake: " +
      opened +
      " " +
      dialog.hasAttribute("open"),
    dialogShut(opened, dialog),
  );
  // One element that still says it is open, asked of both checks: an element answering for
  // itself is the second half of the predicate, and it has to be the same element that answers.
  const stillOpen = { hasAttribute: () => true };
  ok(
    "and a dialog that stayed open is not one that shut",
    dialogShut(true, stillOpen) === false,
  );
  ok(
    "and one that never opened is not one that shut either",
    dialogShut(false, stillOpen) === false,
  );
  /** Whether the page's error was recorded against it: one more, and the message asked for. */
  const recordedError = (list, from) =>
    list.length === from + 1 &&
    /boom from the fake/.test(list[list.length - 1]);
  const before = H.errors.length;
  f.win.dispatchEvent(
    new f.win.ErrorEvent("error", {
      message: "boom from the fake",
      filename: "x.js",
      lineno: 7,
    }),
  );
  ok(
    "an error the page raises is recorded against it: " +
      H.errors[H.errors.length - 1],
    recordedError(H.errors, before),
  );
  ok(
    "and a list that did not grow is not that record",
    recordedError(H.errors, before + 1) === false,
  );
  H.drop(f);
}

fs.rmSync(tmp, { recursive: true, force: true });

// The failure summary and its exit code, run for real in a child process that is told to fail.
// Without this the lines below only ever run when something has already gone wrong, so nobody
// would know whether they work.
if (!PROVE) {
  const child = spawnSync(process.execPath, [__filename, "--prove-failure"], {
    encoding: "utf8",
  });
  ok(
    "a failing check is named and the run exits non-zero: " +
      child.status +
      " " +
      String(child.stdout).trim(),
    child.status === 1 &&
      /1 of \d+ failed/.test(String(child.stdout)) &&
      /^ {2}this failure is deliberate$/m.test(String(child.stdout)),
  );
  console.log(
    "the failure path is proved in a child run with --prove-failure: " +
      String(child.stdout).trim().split("\n")[0],
  );
}

(async () => {
  // A walk asked for in a child process of its own, with the clock and the cap left at their
  // defaults: the child branch is the only place those two defaults live, and every real walk
  // passes both in, so nothing else reaches them. The realm is one the bar does not offer, so the
  // child answers at once instead of walking a realm for the whole cap.
  {
    const env = Object.assign({}, process.env, {
      PLAYTHROUGH: "1",
      PLAYTHROUGH_REALM: "Nowhere",
    });
    delete env.PLAYTHROUGH_CLOCK;
    delete env.CAP;
    const res = spawnSync(process.execPath, [H_PATH], {
      env: env,
      encoding: "utf8",
      timeout: 60000,
    });
    const said = [res.stdout, res.stderr].filter(Boolean).join("");
    ok(
      "a child walk with no clock and no cap answers for the realm it was given: " +
        said.trim().split("\n").slice(-1)[0],
      /no start link for Nowhere/.test(said) && /"clock":0/.test(said),
    );
  }

  // The two reports the harness reads back from the page, driven with the four things a download
  // can be: absent, not JSON, the wrong shape, and the report. A file that never arrived and a file
  // that arrived and is not the report are different sentences, so both are asked for by name.
  const fakeMain = (files) => ({
    downloads: files.map((f) => ({ name: f.name, href: f.name })),
    blobs: new Map(files.map((f) => [f.name, { text: async () => f.text }])),
  });
  const reportCase = async (files, want, expected) => {
    const said = [];
    const got = await H.readReport(
      fakeMain(files),
      (d) => d.name === "report.json",
      want,
      "nothing arrived",
      (name) => name + " is not the report",
      said,
    );
    ok(
      expected.said ? said[0] === expected.said : said.length === 0,
      expected.what,
    );
    ok(got === null ? expected.null : got !== null, expected.what + " (value)");
  };
  // The two cases where the report never arrives or is not JSON never ask what a report is, so
  // they take the built-in answer rather than an arrow of their own that nothing would call.
  await reportCase([], Boolean, {
    said: "nothing arrived",
    null: true,
    what: "a report that never arrived says so",
  });
  await reportCase([{ name: "report.json", text: "{not json" }], Boolean, {
    said: "report.json is not the report",
    null: true,
    what: "a report that is not JSON says so",
  });
  await reportCase(
    [{ name: "report.json", text: '{"ok":false}' }],
    (o) => o.ok,
    {
      said: "report.json is not the report",
      null: true,
      what: "a report of the wrong shape says so",
    },
  );
  await reportCase(
    [{ name: "report.json", text: '{"ok":true}' }],
    (o) => o.ok,
    {
      null: false,
      what: "the report itself comes back",
    },
  );
  // A save slot the harness reads before it reloads: a real save gives its state back, and a slot
  // holding anything else is "nothing to load" rather than a stop.
  ok(
    "a real save gives its state back",
    H.savedState('{"state":{"year":1601}}') === '{"year":1601}',
  );
  ok(
    "a save that was never written is nothing to load",
    H.savedState("") === "",
  );
  ok(
    "a truncated save is nothing to load",
    H.savedState('{"state":{"year"') === "",
  );
  ok(
    "a save with no state in it is nothing to load",
    H.savedState('{"other":1}') === undefined,
  );
  // A script tag boot left alone: the regency data file is run in the page and its load event
  // fired, and a tag that already ran is left where it is.
  const tagCtx = strykerContext({});
  let tagLoaded = 0;
  // One load handler for both tags: the tag that already ran must not call it, so a handler of its
  // own there would be a function nothing calls.
  const bump = () => (tagLoaded += 1);
  const tagRan = H.runMissedTag({ __ran: false, onload: bump }, tagCtx);
  const tagData = vm.runInContext("typeof REGENCY", tagCtx);
  const tagSkipped = H.runMissedTag({ __ran: true, onload: bump }, tagCtx);
  ok(
    "a tag boot left alone is run and its load fired",
    tagRan === true && tagLoaded === 1,
  );
  ok("the regency data is in the page after it", tagData === "object");
  ok(
    "a tag that already ran is left alone",
    tagSkipped === false && tagLoaded === 1,
  );

  // --- the sound toggle's own checks ---------------------------------------------
  // A page that gets the toggle or the sound wrong is one the main run never opens, so the check
  // is a function and the self test hands it pages that are wrong in each way it reports.
  function soundPage(o) {
    const zf = {
      pressed: o.pressed,
      getAttribute: (n) =>
        n === "aria-pressed" ? zf.pressed : (o.label ?? "Sound"),
      click: () => {
        if (o.move) zf.pressed = zf.pressed === "true" ? "false" : "true";
      },
    };
    return {
      doc: { getElementById: () => zf },
      win: {
        eval: (code) => {
          if (!/feel\.isOn/.test(code)) return undefined;
          // The check asks two ways: the pressed state as a string, and the sound as a boolean.
          return code === "feel.isOn()" ? o.on : o.on ? "true" : "false";
        },
        // The check waits one tick for the toggle to move; a stub page has nothing to flush.
        __clock: { advance: () => void 0 },
        __notes: o.notes || [],
        __buzzes: o.buzzes || [],
      },
    };
  }
  const soundErrs = [];
  await H.checkSoundToggle(
    soundPage({
      pressed: "false",
      on: true,
      label: "Sound",
      move: false,
      notes: [],
      buzzes: [],
    }),
    soundErrs,
  );
  ok(
    "a toggle that is wrong in every way is reported five times: " +
      soundErrs.length,
    soundErrs.length === 5,
  );
  const soundOk = [];
  await H.checkSoundToggle(
    soundPage({
      pressed: "false",
      on: false,
      label: "Sound, the soft sounds and vibration",
      move: false,
      notes: [1],
      buzzes: [1],
    }),
    soundOk,
  );
  ok(
    "a toggle that agrees with the sound passes: " + soundOk[0],
    soundOk.length === 0,
  );
  // A page with no label of its own, no note and no buzz, and a toggle that moves when nothing
  // asked it to: the stub's three fallbacks and its moving arm, on the one page that reaches them.
  const soundBare = [];
  // Both directions of the moving toggle: one page whose pressed state starts true and one whose
  // starts false, so each side of the stub's own flip is run.
  await H.checkSoundToggle(
    soundPage({ pressed: "true", on: true, move: true }),
    soundBare,
  );
  await H.checkSoundToggle(
    soundPage({ pressed: "false", on: true, move: true }),
    soundBare,
  );
  ok(
    "a page with no label, no note and a toggle that moves on its own is reported: " +
      soundBare.join(" | "),
    soundBare.length > 0,
  );

  // A played page that left no save at all: the run has to say so rather than load nothing.
  const saveErrs = [];
  await H.checkSaveReload("", saveErrs);
  ok(
    "a page that played and left no save is reported: " + saveErrs[0],
    saveErrs.length === 1 && /left no autosave to load/.test(saveErrs[0]),
  );
  // A saved slot and an autosave, asked for on a page that has neither and one that has both.
  const storePage = H.boot("");
  ok(
    "a slot never written is empty: " +
      H.slotText(storePage.win, "bendang-slot-9"),
    H.slotText(storePage.win, "bendang-slot-9") === "",
  );
  storePage.win.localStorage.setItem("bendang-slot-9", "kept");
  ok(
    "a slot that was written is read back",
    H.slotText(storePage.win, "bendang-slot-9") === "kept",
  );
  ok(
    "a page with no autosave leaves nothing behind: " +
      H.autosaveText(storePage.win),
    H.autosaveText(storePage.win) === "",
  );
  H.drop(storePage);
  // A seeded play on a bar with no link and no button: it ends the game, finds nothing to press
  // and stops, rather than spinning on an empty bar.
  const emptyBar = { querySelectorAll: () => [] };
  const emptyPage = {
    doc: {
      getElementById: (id) =>
        id === "gamebar" ? emptyBar : { click: () => void 0 },
    },
  };
  ok(
    "a play on an empty bar stops at once: " + H.play(emptyPage, 3, 0),
    H.play(emptyPage, 3, 0) === 0,
  );

  // A playthrough run that could not finish: it is reported with the realm and the year, and
  // the playthrough carries on; a run that finished is not reported at all.
  const runErrs = [];
  ok(
    "a run that could not finish is reported",
    H.reportRun("Gowa", { error: "no start link", t: 1615.2 }, runErrs) ===
      true,
  );
  ok(
    "the report names the realm and the year: " + runErrs[0],
    /playthrough Gowa: no start link at 1615.2/.test(runErrs[0]),
  );
  ok(
    "a run that finished is not reported",
    H.reportRun("Gowa", { clicks: 12 }, runErrs) === false &&
      runErrs.length === 1,
  );
  // The playthrough's own summary: nothing reported ends zero, anything reported ends non-zero.
  const quiet = console.log;
  console.log = () => void 0;
  const codeClean = H.playthroughCode([]);
  const codeFailed = H.playthroughCode(["a run went wrong"]);
  console.log = quiet;
  ok(
    "a playthrough with nothing to report ends zero: " + codeClean,
    codeClean === 0,
  );
  ok(
    "a playthrough that reported something ends non-zero: " + codeFailed,
    codeFailed === 1,
  );
  // A check inside a whole game that reported to the harness's own list instead of the run's is
  // the fault that kept every whole-game assertion from failing anything: the playthrough has to
  // say so rather than count it into a list nobody prints.
  const strayQuiet = H.strayErrorsReport([]);
  const strayLoud = H.strayErrorsReport(["a check went to the wrong list"]);
  ok(
    "nothing in the unprinted list says nothing: " + strayQuiet,
    strayQuiet === null,
  );
  ok(
    "a check in the unprinted list is named: " + strayLoud,
    /which this run never prints/.test(String(strayLoud)) &&
      /a check went to the wrong list/.test(String(strayLoud)),
  );
  // The harness's own exit: a process that leaves cannot be asked from inside, so a child is
  // asked for it. It fails one check and has to leave with the code that check gave it.
  const exitChild = spawnSync(
    process.execPath,
    [
      "-e",
      'const H = require("./tools/page_harness.js");' +
        ' H.exitWith({ missed: [], unmet: ["1 + 1: got 2"], errors: [],' +
        " allowedMiss: [] }); process.exit(0);",
    ],
    { cwd: path.join(__dirname, ".."), encoding: "utf8" },
  );
  ok(
    "a run that failed leaves with its own code: " + exitChild.status,
    exitChild.status === 1,
  );

  // A browser's sound starts suspended until the player touches the page, so the page's sound
  // code may resume the context it made. The fake one answers that call, and the self test asks
  // it, because a page that never has to resume it leaves the line unrun.
  const audioPage = H.boot("");
  const resumed = audioPage.run(
    "(function () { var c = new AudioContext();" +
      " c.state = 'suspended'; c.resume(); return c.state; })()",
  );
  ok(
    "the fake sound context resumes when asked: " + resumed,
    resumed === "running",
  );
  H.drop(audioPage);

  // A page's own scripts come out of the HTML before jsdom parses it, and the tag is taken in any
  // case with any space before the closing bracket: a tag the strip did not recognise would be
  // one left in the page for jsdom to look at. The inline script stays, because the harness runs
  // those itself.
  const stripped = H.withoutExternalScripts(
    '<SCRIPT SRC="a.js"></SCRIPT><script src="b.js"></script >' +
      "<script>var keep = 1;</script>",
  );
  ok(
    "an external script tag is stripped in any case and the inline one stays: " +
      JSON.stringify(stripped),
    stripped === "<script>var keep = 1;</script>",
  );

  // A first view that says one thing while the state says another: fullGame's own checks are what
  // have to catch it, and each has to name the numbers that disagree. The page is a stand-in, so
  // the walk stops at its first advance and no game is played.
  const said = {
    textContent:
      "2 settlements  treasury 5 units  (food 10, production 4)  the realm's summary",
  };
  const clicked = [];
  const barEl = {
    querySelectorAll: () => [
      { textContent: "Srivijaya", click: () => clicked.push("realm") },
    ],
  };
  const startEl = { click: () => clicked.push("start") };
  const answers = {
    "G.cities.length": 3,
    "G.t": 500.4,
    G: { ended: true, t: 500.4, era: "early" },
    "G.era": "early",
  };
  const stub = {
    clicked: clicked,
    run: (script) => {
      if (script in answers) return answers[script];
      if (script.startsWith("fmtMoney(")) return "999 units";
      if (script.startsWith("(KINGDOMS.find(")) return 400;
      if (script.startsWith("JSON.stringify({ era:"))
        return JSON.stringify({
          era: "early",
          t: 500.4,
          cities: 3,
          gold: 5,
          food: 10,
          prod: 4,
          tech: 0,
          str: 0,
          happy: 50,
        });
      if (script === "JSON.stringify(G.statusDone || [])") return "[]";
      if (script === "!!(G.ended || G.realmEnded)") return true;
      if (script === "!!G.deviated") return false;
      if (script === "G.ended || ''") return "";
      if (script === "saveText(saveStateFor(G))") return "save";
      return undefined;
    },
    doc: {
      getElementById: (id) =>
        id === "realmpanel"
          ? said
          : id === "gamebar"
            ? barEl
            : id === "firstview-start"
              ? startEl
              : null,
    },
  };
  // An element the page has not got answers nothing, rather than the last one it handed back: the
  // stub is asked for one before the walk, so the answer is proven rather than assumed.
  ok(
    "an element the page has not got answers nothing: " +
      String(stub.doc.getElementById("not-on-this-page")),
    stub.doc.getElementById("not-on-this-page") === null,
  );
  H.errors.length = 0;
  H.fullGame(stub, "Srivijaya", 4);
  const told = messages(H.errors);
  ok(
    "a first view that miscounts its settlements is named: " + told,
    told.includes(
      "the first view says 2 settlements, the state it is showing has 3",
    ),
  );
  ok(
    "a first view whose treasury disagrees is named: " + told,
    told.includes(
      "the first view says a treasury of 5 units, the state it is showing prints 999 units",
    ),
  );
  ok(
    "a game that began at the wrong year is named: " + told,
    told.includes(
      "Start from the beginning began the game at 500, not the realm's start year 400",
    ),
  );
  ok(
    "the realm link and its one button were both pressed: " + clicked.join(","),
    clicked.join(",") === "realm,start",
  );
  H.errors.length = 0;

  // The report's own disagreements: a played run whose record, era sequence, snapshot or end state
  // says something the check does not expect. Each is fed to the check by hand, because a real
  // playthrough cannot produce them - a run that goes wrong is the one thing a real run does not do.
  {
    const good = () => ({
      eras: "early>colonial>war>modern",
      snap: {
        era: "modern",
        t: 2024,
        cities: 1,
        gold: 1,
        food: 1,
        prod: 1,
        tech: 50,
        str: 50,
        happy: 50,
      },
      entryCards: [],
      statusRows: "[]",
      clicks: 100,
    });
    // The record's keys in the order the check reads them: it compares the end state as JSON, so
    // the same numbers in a different order would read as a different run.
    const want = (r) => ({
      era: r.snap.era,
      t: r.snap.t,
      cities: r.snap.cities,
      gold: r.snap.gold,
      food: r.snap.food,
      prod: r.snap.prod,
      tech: r.snap.tech,
      str: r.snap.str,
      happy: r.snap.happy,
      eras: r.eras,
    });
    const said = (mutate) => {
      const errs = [];
      const r = good();
      mutate(r);
      H.checkPlayedRun("srivijaya", r, want(good()), errs);
      return errs.join(" | ");
    };
    const clean = said((r) => r);
    ok(
      "a run that agrees with its record is not complained about: " + clean,
      clean === "",
    );
    const wrongEras = said((r) => (r.eras = "early>modern"));
    ok(
      "a run that skipped an era is named: " + wrongEras,
      /eras ran early>modern/.test(wrongEras),
    );
    const stopped = said((r) => (r.snap.t = 1900));
    ok(
      "a run that stopped early is named: " + stopped,
      /stopped at 1900/.test(stopped),
    );
    const noGold = said((r) => (r.snap.gold = "plenty"));
    ok(
      "a snapshot that is not a number is named: " + noGold,
      /gold is plenty/.test(noGold),
    );
    const wild = said((r) => (r.snap.tech = 400));
    ok(
      "a value above the game's own ceiling is named: " + wild,
      /tech 400 is above the modern ceiling 200/.test(wild),
    );
    const empty = said((r) => (r.snap.cities = 0));
    ok(
      "a run with no cities left is named: " + empty,
      /no cities left/.test(empty),
    );
    const moved = said((r) => (r.snap.gold = 99));
    ok(
      "an end state that moved is named: " + moved,
      /end state|gold/.test(moved) && moved !== "",
    );
  }

  // The playthrough's own command line, run with a cap so small that every realm stops short: the
  // report has to name what each run got wrong and exit non-zero. This is the only way to reach
  // those arms, because a playthrough that finishes agrees with itself.
  {
    const child = spawnSync(process.execPath, [H_PATH], {
      encoding: "utf8",
      env: Object.assign({}, process.env, { PLAYTHROUGH: "1", CAP: "1" }),
    });
    const said = String(child.stdout) + String(child.stderr);
    ok(
      "a run that stops short is reported and exits non-zero: " + child.status,
      child.status !== 0 && /playthrough errors/.test(said),
    );
    ok(
      "the report names the run that stopped short: " +
        firstOr(said.match(/stopped at [0-9.]+/), "nothing"),
      /stopped at [0-9.]+/.test(said),
    );
    ok(
      "and the end state it disagrees with: " +
        firstOr(said.match(/end state \{/), "nothing"),
      /end state \{/.test(said),
    );
    ok(
      "a report with nothing to show says so: " + firstOr(null, "nothing"),
      firstOr(null, "nothing") === "nothing",
    );
  }

  // The walkthrough's two world lines, both ways: what it says when the plan was made and the step
  // priced, and what it says when neither was - the second is the one a real run never reaches,
  // because the world beyond the realm plans and prices in every run this harness plays.
  {
    const planNone = H.worldPlanLine({ ok: false });
    const planMade = H.worldPlanLine({ ok: true, len: 3, total: 2.5 });
    const moveNone = H.worldMoveLine({ step: null, route: null });
    const moved = H.worldMoveLine({
      step: 12.34,
      route: { len: 4, cost: 1.5 },
    });
    ok(
      "a plan that was not made says none: " + planNone,
      planNone === "world plan: none",
    );
    ok(
      "and one that was made says its points and turns: " + planMade,
      planMade === "world plan: 3 points, 2.50 turns",
    );
    ok(
      "a step that was not priced says none: " + moveNone,
      moveNone === "world movement: step none game km, route none",
    );
    ok(
      "and one that was says its kilometres and route: " + moved,
      moved === "world movement: step 12.34 game km, route 4 tiles at 1.50",
    );
  }

  // The record-row walks, driven with walks that went wrong: the documented one that could not
  // finish, one that recorded a deviation, one that served none of the record's rows; and the walk
  // that answered off the record, one that could not finish, one that recorded no deviation, and
  // one that still served a row its timeline no longer describes.
  {
    const pair = () => ({
      on: {
        r: { error: null, deviated: false, clicks: 100, t: 1300 },
        rows: ["1222"],
        served: ["1222"],
      },
      off: {
        r: { error: null, deviated: true, clicks: 100, t: 1300 },
        rows: ["1222"],
        served: [],
      },
    });
    const said = (mutate) => {
      const p = pair();
      mutate(p);
      const errs = [];
      H.recordRowComplaints(p.on, p.off, errs);
      return errs.join(" | ");
    };
    const clean = said((p) => p);
    ok(
      "the two walks that did what they should are not complained about: " +
        clean,
      clean === "",
    );
    const stuck = said((p) => (p.on.r.error = "stuck"));
    ok(
      "a documented walk that could not finish is named: " + stuck,
      /documented walk could not finish: stuck/.test(stuck),
    );
    const deviated = said((p) => (p.on.r.deviated = true));
    ok(
      "one that went off the record is named: " + deviated,
      /recorded a deviation off the record/.test(deviated),
    );
    const none = said((p) => (p.on.served = []));
    ok(
      "one that served none of the record's rows is named: " + none,
      /served none of Medang's record rows/.test(none),
    );
    const refusedStuck = said((p) => (p.off.r.error = "stuck"));
    ok(
      "a refusing walk that could not finish is named: " + refusedStuck,
      /refused a documented option could not finish: stuck/.test(refusedStuck),
    );
    const noDeviation = said((p) => (p.off.r.deviated = false));
    ok(
      "one that recorded no deviation is named: " + noDeviation,
      /recorded no deviation/.test(noDeviation),
    );
    const stillServed = said((p) => (p.off.served = ["1222"]));
    ok(
      "one that still served a record row is named: " + stillServed,
      /still served 1222/.test(stillServed),
    );
  }

  // A run that wrote no status rows says it served none, rather than failing to parse: the page's
  // own empty answer is a real state, and the walk that writes none is the one a save never carries.
  {
    const none = H.statusRowsOf({});
    const some = H.statusRowsOf({ statusRows: '["1222"]' });
    ok(
      "a run with no status rows served none: " + JSON.stringify(none),
      Array.isArray(none) && none.length === 0,
    );
    ok(
      "and one that wrote them keeps them: " + JSON.stringify(some),
      JSON.stringify(some) === '["1222"]',
    );
  }

  // A page that loaded a save is not showing the first view; a page that is, is caught. The second
  // is the arm the harness's own run never takes, because its load lands in a running game.
  {
    const clean = H.boot("");
    clean.run("startGame(0); drawGame()");
    const quiet = H.loadShowsFirstView(clean);
    clean.run("G.pv = { realm: 0 }");
    const showing = H.loadShowsFirstView(clean);
    H.drop(clean);
    ok(
      "a page in the running game is not showing the first view",
      quiet === false,
    );
    ok("a page showing it is caught", showing === true);
  }

  // The map's border layer, asked on a page broken on purpose: no map, no layer, a layer that drew
  // nothing, one that takes pointer events, one sitting under the land grid, and one that is right.
  // The harness's own run only ever asks the last, because a real page does not break.
  {
    const g = H.boot("");
    g.run("startGame(0); drawGame()");
    const doc = g.doc;
    const svg = doc.querySelector("#map svg");
    const layer = svg.querySelector('[data-layer="borders"]');
    const said = () => String(H.borderLayerComplaint(g));
    const drewNothing = said();
    layer.setAttribute("pointer-events", "auto");
    layer.appendChild(
      doc.createElementNS("http://www.w3.org/2000/svg", "path"),
    );
    const takesEvents = said();
    layer.setAttribute("pointer-events", "none");
    const right = said();
    // The run's own two sentences for that layer: one that is right says how many shapes it drew,
    // and one that is not is the run's error, in the run's words. The layer is put back exactly as
    // the checks below expect to find it.
    const drew = [];
    H.mapPolitiesNote(g, drew);
    const okSaid = drew.slice();
    layer.remove();
    H.mapPolitiesNote(g, drew);
    svg.appendChild(layer);
    ok(
      "a layer that is right draws no complaint and one that is gone is named: " +
        messages(drew),
      !okSaid.length &&
        /map: the polities of the year: no border layer/.test(drew[0]),
    );
    svg.insertBefore(layer, svg.firstChild);
    const underGrid = said();
    svg.appendChild(layer);
    layer.remove();
    const noLayer = said();
    svg.remove();
    const noMap = said();
    // The summary the first view prints, and a page that drew no panel to print it in: the walk
    // reads the panel rather than assuming the page gave it one. It runs on this page rather than
    // one of its own, because another jsdom page of this game is what runs this process out of
    // memory under the coverage run.
    doc.querySelectorAll("#realmpanel").forEach((n) => n.remove());
    const panel = doc.createElement("div");
    panel.id = "realmpanel";
    panel.textContent = "12 settlements, treasury 11,900";
    doc.body.appendChild(panel);
    const panelSaid = H.panelText(doc);
    panel.remove();
    const noPanel = H.panelText(doc);
    ok(
      "the first view's summary is what the page printed: " + panelSaid,
      panelSaid === "12 settlements, treasury 11,900",
    );
    ok(
      "a page with no panel says nothing rather than throwing",
      noPanel === "",
    );
    // A script the page adds a second time is not run twice: the page's own hook fires either
    // way, and the second add only gets its load event.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "added-"));
    const twice = path.join(dir, "twice.js");
    fs.writeFileSync(
      twice,
      "globalThis.__ranTwice = (globalThis.__ranTwice||0)+1;\n",
    );
    const add = (src) => {
      const el = doc.createElement("script");
      el.setAttribute("src", src);
      let loads = 0;
      el.addEventListener("load", () => loads++);
      doc.body.appendChild(el);
      return () => loads;
    };
    const ran = new Set([twice]);
    const addedErrs = [];
    const loads1 = add(twice);
    H.runAddedScripts(g.win, g.ctx, ran, addedErrs, "added");
    const skipped = g.run("typeof globalThis.__ranTwice");
    const loads2 = add(twice);
    H.runAddedScripts(g.win, g.ctx, new Set(), addedErrs, "added");
    const ranOnce = g.run("String(globalThis.__ranTwice)");
    ok(
      "a script the page already ran is not run again: " + messages(addedErrs),
      skipped === "undefined" && loads1() === 1 && !addedErrs.length,
    );
    ok(
      "the same script added later runs once: " + ranOnce,
      ranOnce === "1" && loads2() === 1 && !addedErrs.length,
    );
    H.drop(g);
    ok(
      "a layer that drew nothing is named: " + drewNothing,
      /drew nothing/.test(drewNothing),
    );
    ok(
      "one that takes pointer events is named: " + takesEvents,
      /takes pointer events/.test(takesEvents),
    );
    ok("one that is right answers ok: " + right, /^ok:\d+$/.test(right));
    ok(
      "one under the land grid is named: " + underGrid,
      /under the land grid/.test(underGrid),
    );
    ok("a missing layer is named: " + noLayer, /no border layer/.test(noLayer));
    ok("a missing map is named: " + noMap, /no map svg/.test(noMap));

    // A card whose documented option is the one that cannot be taken: the walk stops and says which
    // option it was, rather than choosing another and calling the run a success. The gate is the
    // page's own, closed on that one option, so the card is drawn by the page and the choice is the
    // page's too.
    {
      const g = H.boot("");
      g.run(
        "gateReason = (o) => (G.pending && o === G.pending.opts[G.pending.hist] ? 'closed' : false)",
      );
      const errs = [];
      const r = H.fullGame(g, "Srivijaya", 60, errs);
      H.drop(g);
      ok(
        "a closed documented option is named, not walked around: " +
          String(r.error),
        /card with no open option: the documented option is closed \(/.test(
          String(r.error),
        ),
      );
    }

    // The end-state record a recording run writes, written by the same function the recording run
    // calls: a real walk, a directory of its own, and the file read back to show what went into it.
    {
      const g = H.boot("");
      const r = Object.assign(
        { realm: "Kutai", clock: 0 },
        H.fullGame(g, "Kutai", 40, []),
      );
      H.drop(g);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "endrecord-"));
      H.writeEndRecord([r], dir);
      const wrote = JSON.parse(
        fs.readFileSync(path.join(dir, "playthrough_end_states.json"), "utf8"),
      );
      ok(
        "a recording run writes the end state it measured: " +
          JSON.stringify(wrote),
        !!wrote.Kutai &&
          wrote.Kutai.eras === r.eras &&
          JSON.stringify(wrote.Kutai) ===
            JSON.stringify(Object.assign({ eras: r.eras }, r.snap)),
      );
    }

    // A load goes into the running game, never to the first view: the page that shows one is what
    // the harness's own run never is, and it is the page this check has to be handed. It runs last
    // because starting a game redraws the map the checks above were reading.
    const beforeLoad = [];
    H.loadFirstViewNote(g, beforeLoad);
    g.run("openFirstView(0)");
    const atLoad = [];
    H.loadFirstViewNote(g, atLoad);
    g.doc.getElementById("firstview-start").click();
    const afterStart = [];
    H.loadFirstViewNote(g, afterStart);
    ok(
      "a first view is a load's complaint and a started game is not: " +
        messages(atLoad),
      !beforeLoad.length && atLoad.length === 1 && !afterStart.length,
    );
  }

  // The record a tree has never written: no file means no end states, and then the literals in
  // playthroughRun are the record. A file that is there is read exactly as it was written.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "endrec-"));
    const none = H.endRecordAt(path.join(dir, "never-written.json"));
    ok(
      "a tree with no end-state record has none: " + JSON.stringify(none),
      JSON.stringify(none) === "{}",
    );
    const one = path.join(dir, "record.json");
    fs.writeFileSync(one, JSON.stringify({ Kutai: { gold: 3 } }));
    ok(
      "an end-state record is read as it was written",
      H.endRecordAt(one).Kutai.gold === 3,
    );
  }

  // A whole game asked for with no list of its own, on a page whose first view prints a settlement
  // count it did not get from the state: the push inside that game runs for real, the disagreement
  // is manufactured through the page's own test hook, and the playthrough has to report it rather
  // than lose it. Nothing about a normal run sets that hook.
  {
    const g = H.boot("");
    g.run("globalThis.__bendangTestSettlementLie = 1");
    H.fullGame(g, "Srivijaya", 5);
    g.run("delete globalThis.__bendangTestSettlementLie");
    H.drop(g);
    const errs = [];
    H.strayNote(errs);
    H.errors.length = 0;
    ok(
      "a check that reported to the harness's own list is named: " +
        messages(errs),
      /were reported to the page harness's own list/.test(messages(errs)),
    );
  }

  // A walk in its own process that printed no result is named with the last thing it said, and
  // a walk that did print one comes back as the record it measured.
  {
    const errs = [];
    const said = H.walkResultOf(
      "Kutai",
      { stdout: "", stderr: "boom: out of memory\n", status: 1 },
      errs,
    );
    ok(
      "a child that printed no result is named: " + messages(errs),
      said === null &&
        /printed no result: boom: out of memory/.test(messages(errs)),
    );
    const quiet = [];
    const silent = H.walkResultOf("Kutai", { stdout: "", status: 137 }, quiet);
    ok(
      "a child killed without a word is named by its exit: " + messages(quiet),
      silent === null && /exit 137/.test(messages(quiet)),
    );
    const got = H.walkResultOf(
      "Kutai",
      { stdout: 'noise\nRESULT {"clicks":7}\n', status: 0 },
      quiet,
    );
    ok(
      "the record a child printed comes back: " + JSON.stringify(got),
      got && got.clicks === 7,
    );
  }

  // A walk's record once it is in the parent: kept for the walkthrough page, compared with the
  // end state it has to match, and a walk that reports a failure stops there. The walk here is a
  // made-up one, because the branch under test is which record the parent compares against; the
  // recording run compares a walk with itself, so a drifted end state passes there and fails on
  // the run after it.
  {
    const walk = {
      clicks: 9,
      eras: "early>colonial>war>modern",
      snap: {
        era: "modern",
        t: 2023.4,
        cities: 1,
        gold: 12,
        food: 30,
        prod: 90,
        tech: 40,
        str: 20,
        happy: 55,
      },
    };
    const kept = [];
    const recording = [];
    process.env.PLAYTHROUGH_RECORD = "1";
    H.tookWalk("Nowhere", 0, walk, H.expect, recording, kept);
    delete process.env.PLAYTHROUGH_RECORD;
    ok(
      "a recording run compares a walk with itself: " + messages(recording),
      !recording.length,
    );
    const after = [];
    H.tookWalk("Nowhere", 0, walk, H.expect, after, []);
    ok(
      "the run after it compares the walk with the record: " + messages(after),
      /end state/.test(messages(after)),
    );
    ok(
      "the walk is kept for the walkthrough page",
      kept.length === 1 && kept[0].realm === "Nowhere",
    );
    const failedRun = [];
    const failedKept = [];
    const went = H.tookWalk(
      "Kutai",
      0,
      { error: "the bar had nothing to press" },
      H.expect,
      failedRun,
      failedKept,
    );
    ok(
      "a walk that reports a failure stops there: " + messages(failedRun),
      went === false &&
        failedKept.length === 1 &&
        /nothing to press/.test(messages(failedRun)),
    );
  }

  finish();
})();
