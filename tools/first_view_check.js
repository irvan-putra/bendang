#!/usr/bin/env node
// The first view's guard (bendang #39). Each realm's first view replays a recorded peak state,
// and that state is only honest while normal play can still reach it: this replays the same
// seeded, documented-option walk the builder used and fails when the state at the peak year is no
// longer the state the file records, or when the peak year is never reached at all.
//
// It fails rather than regenerating, because a silent regeneration is exactly what would let the
// view show a state the game had stopped being able to produce.
// Run: node tools/first_view_check.js
const fs = require("fs"),
  path = require("path"),
  vm = require("vm");
const { peakState, PEAKS, HELD } = require("./build_peak_state.js");

const ROOT = path.resolve(__dirname, "..");

// A first view is a promise of the mid game, not a picture of turn one (Irvan, 23 December
// 2026: "i want to show the players that their mid game will look with a lot of settlements
// and riches"). The floors were derived once, when this check was written, as half of the
// richest recorded mid game rather than numbers picked by hand: Srivijaya's recorded peak was
// the reference because it is the only state that is both wide and grown, and half of it gave 5
// settlements and 53 treasury. They are literals since, so a peak that drops under one is a
// decision rather than an automatic fail, and they are deliberately not re-derived from today's
// record: the peaks have been regenerated more than once since, and half of Srivijaya's state as
// it stands now would move a floor Irvan has already chosen (bendang #5 says the same). Bali's
// treasury is not the reference, at any of its recorded values: it comes with six settlements
// after a long accumulation, not a wide mid game.
//
// One number in the pair is Irvan's own, and the words are his: on 24 December 2026, at 00:59, he
// said "okay, let's lower it to 50" when Kutai's starting food stock moved its own recorded peak
// under the old treasury floor of 53. The settlements floor stayed at 5. So the treasury floor is
// 50 by his decision rather than by derivation, and a change to it is his to make.
const FLOOR = { settlements: 5, treasury: 50 };

// A peak has to look like a peak, not only be reachable: everything on view clear and settled
// (Irvan, 27 December 2026, on Pajajaran's drawn state at 1513, where happiness sat at 3 with the
// hunger card open on Cimanuk). Two things are refused outright, because both are states a peak
// cannot be in and neither is a matter of taste:
//   - an open loss card or an ARMED loss warning: a town is about to leave, which is not a
//     height. An unarmed warning is a risk on the map that the player can still answer, so it is
//     allowed at a peak; the armed one is the three-turn streak that takes the town;
//   - happiness under this floor. Every recorded peak but that one sits at 100, so 50 is well
//     under the real spread and still catches a realm sliding to the bottom of its own happiness.
const PEAK = { happiness: 50 };

// The card is read at a glance on a phone, and a card that grew back into a page of history was
// the fault Irvan named on 24 December 2026: Gowa's and Ternate and Tidore's ran half again as
// long as Srivijaya's, with two or three forward dates stacked where one belongs. Srivijaya's card
// is the shape: the realm and its year, what it is, what it holds, one concrete fact, one thing
// coming, and "You are the unknown factor." The band is a word count around that card, wide
// enough for a shorter realm and narrow enough that a stack of dates cannot come back.
const CARD_WORDS = { min: 60, max: 90 };

/** The realms a player can start a game as, read from the game's own rules core. */
function playableRealms() {
  const ctx = require("./core_sim.js").load(7);
  return vm.runInContext(
    "KINGDOMS.filter((k) => !k.nostart).map((k) => k.id)",
    ctx,
  );
}

/** The recorded first views, read out of the file the site loads. */
function recorded(root) {
  const src = fs.readFileSync(
    path.join(root, "site", "data-first-view.js"),
    "utf8",
  );
  return vm.runInNewContext(src + "\nFIRST_VIEW", {});
}

/**
 * The check itself. The peaks, the recorded states and the walk that replays a peak are all
 * parameters, so a test can hand in a realm whose card is too long or whose peak moved without
 * moving the site's own data.
 * @param {{peaks?: object[], views?: object, replay?: Function}} [o]
 */
function check(o) {
  const peaks = (o && o.peaks) || PEAKS;
  const views = (o && o.views) || recorded(ROOT);
  const replay = (o && o.replay) || peakState;
  const problems = [];
  for (const p of peaks) {
    const rec = views[p.id];
    if (!rec) {
      problems.push(p.id + ": no recorded peak state");
      continue;
    }
    if (!(rec.year >= rec.peak))
      problems.push(
        p.id +
          ": the recorded state is at " +
          rec.year +
          ", before the peak " +
          rec.peak,
      );
    const words = String(rec.card || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    if (words < CARD_WORDS.min || words > CARD_WORDS.max)
      problems.push(
        p.id +
          ": the card is " +
          words +
          " words, outside the " +
          CARD_WORDS.min +
          " to " +
          CARD_WORDS.max +
          " band the first view's card is held to",
      );
    if (!/You are the unknown factor\.$/.test(String(rec.card || "").trim()))
      problems.push(
        p.id + ": the card does not end with the line the shape ends with",
      );
    const st = JSON.parse(rec.state);
    // The state is what a game is started from, so a peak that carries the opening arc's progress
    // starts every game with the arc already answered and the ten cards never appear. That is what
    // happened on 28 December 2026, the arc's first day on main, and it is invisible to a state
    // comparison because the peak itself was reached with the arc played. A peak is a picture of
    // the realm, not of the arc, so this fails rather than warns.
    if (st.arc)
      problems.push(
        p.id +
          ": the peak state carries the opening arc (" +
          JSON.stringify(st.arc) +
          "), so a game started from it begins with the arc already answered",
      );
    const settlements = st.cities.length;
    const treasury = Math.round(st.gold);
    if (settlements < FLOOR.settlements)
      problems.push(
        p.id +
          ": " +
          settlements +
          " settlements at the peak, under the mid-game floor of " +
          FLOOR.settlements +
          "; the first view has to promise the mid game, not turn one",
      );
    if (treasury < FLOOR.treasury)
      problems.push(
        p.id +
          ": " +
          treasury +
          " treasury at the peak, under the mid-game floor of " +
          FLOOR.treasury,
      );
    // A peak is a height, not a slide: an open loss card or a loss warning means a town is about
    // to go its own way, and happiness near the floor means the realm is not thriving at all.
    // A warning is a risk the player can see and answer; an armed warning is the streak that
    // takes the town, and an open loss card is the town already leaving. A peak may carry the
    // first and may not carry the other two. Set on 27 December 2026, where Kutai's 1806 peak
    // carries the press warning unarmed and the realm is otherwise thriving, so the rule refuses
    // an open loss card, an armed loss warning, and happiness under 50.
    const loss = st.loss || {};
    const warn = loss.warn && loss.warn.armed ? loss.warn : null;
    const openLoss = warn || st.lossCard || null;
    if (openLoss)
      problems.push(
        p.id +
          ": the recorded peak carries an open loss card" +
          (openLoss.cause
            ? " (" + openLoss.cause + " on " + openLoss.name + ")"
            : openLoss.cid
              ? " (" + openLoss.cid + ")"
              : "") +
          "; a peak is a state everything on view is clear and settled in, so this state is " +
          "not a peak and the first view should be held rather than drawn from it",
      );
    if (st.happy < PEAK.happiness)
      problems.push(
        p.id +
          ": happiness " +
          Math.round(st.happy * 10) / 10 +
          " at the peak, under the floor of " +
          PEAK.happiness +
          "; the realm is not thriving at the year the view calls its height",
      );
    let got;
    try {
      got = replay(p.realm, p.year);
    } catch (err) {
      problems.push(
        p.id + ": normal play no longer reaches the peak: " + err.message,
      );
      continue;
    }
    if (got.state !== rec.state)
      problems.push(
        p.id +
          ": the state at " +
          p.year +
          " is no longer the recorded one; normal play moved, so regenerate with tools/build_peak_state.js and check the card still describes it",
      );
  }
  for (const id of Object.keys(views))
    if (!peaks.some((p) => p.id === id))
      problems.push(id + ": a recorded peak state with no peak entry");
  // The holds: a realm whose view is held has no entry in the file, and the hold has to say which
  // issue ends it, or the debt is a hole instead of a record. A realm that is played again while
  // still on the held list fails, so lifting a hold is a visible edit.
  // A test hands in its own peaks and views, so the two arms that describe this repository's own
  // realms (the holds and the every-realm-is-accounted-for sweep) are skipped unless the test asks
  // for them: a fixture is not the site.
  const fixture = Boolean(o && o.peaks);
  const held = (o && o.held) || (fixture ? [] : HELD);
  const realms = (o && o.realms) || (fixture ? [] : playableRealms());
  for (const h of held) {
    if (!h.issue || !Number.isInteger(h.issue))
      problems.push(
        h.id + ": a held first view with no issue number to end it",
      );
    if (!h.reason || !String(h.reason).trim())
      problems.push(h.id + ": a held first view with no reason");
    if (peaks.some((p) => p.id === h.id))
      problems.push(
        h.id +
          ": held out of the first view and played as a peak at the same time; lift the hold " +
          "or take the entry out",
      );
    if (views[h.id])
      problems.push(
        h.id +
          ": held out of the first view, but the file still carries a recorded state",
      );
  }
  for (const id of realms)
    if (!peaks.some((p) => p.id === id) && !held.some((h) => h.id === id))
      problems.push(
        id +
          ": a realm a player can start with neither a recorded peak nor a named hold; add a " +
          "peak entry or a HELD entry saying which issue holds it",
      );
  return problems;
}

/** What the run prints, and the exit code it ends with. */
function report(problems, peaks) {
  if (problems.length) {
    for (const line of problems) console.error("first view: " + line);
    return 1;
  }
  console.log(
    "first view: " +
      peaks.length +
      " peak state(s) still reachable by normal play",
  );
  return 0;
}

module.exports = { FLOOR, CARD_WORDS, recorded, check, report, PEAKS };
if (require.main === module) process.exitCode = report(check(), PEAKS);
