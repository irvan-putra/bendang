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
const { peakState, PEAKS } = require("./build_peak_state.js");

const ROOT = path.resolve(__dirname, "..");
const SRC = fs.readFileSync(
  path.join(ROOT, "site", "data-first-view.js"),
  "utf8",
);
const FIRST_VIEW = vm.runInNewContext(SRC + "\nFIRST_VIEW", {});

// A first view is a promise of the mid game, not a picture of turn one (Irvan, 23 December
// 2026: "i want to show the players that their mid game will look with a lot of settlements
// and riches"). The floors are half of the richest recorded mid game rather than numbers
// picked here: Srivijaya holds 9 settlements and 105 treasury, so 5 and 53, and Irvan set the
// treasury floor to 50 on 24 Dec 2026 when Kutai's food stock moved its own peak. Bali's 229
// treasury is not the reference because it comes with four settlements: that is a long
// accumulation, not a wide mid game. The number is a literal here: it does not move when a
// realm's data moves, so a peak that drops under it is a decision, not an automatic fail.
const FLOOR = { settlements: 5, treasury: 50 };

// The card is read at a glance on a phone, and a card that grew back into a page of history was
// the fault Irvan named on 24 December 2026: Gowa's and Ternate and Tidore's ran half again as
// long as Srivijaya's, with two or three forward dates stacked where one belongs. Srivijaya's card
// is the shape: the realm and its year, what it is, what it holds, one concrete fact, one thing
// coming, and "You are the unknown factor." The band is a word count around that card, wide
// enough for a shorter realm and narrow enough that a stack of dates cannot come back.
const CARD_WORDS = { min: 60, max: 90 };

const problems = [];
for (const p of PEAKS) {
  const rec = FIRST_VIEW[p.id];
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
  let got;
  try {
    got = peakState(p.realm, p.year);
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
for (const id of Object.keys(FIRST_VIEW))
  if (!PEAKS.some((p) => p.id === id))
    problems.push(id + ": a recorded peak state with no peak entry");

if (problems.length) {
  for (const line of problems) console.error("first view: " + line);
  process.exitCode = 1;
} else
  console.log(
    "first view: " +
      PEAKS.length +
      " peak state(s) still reachable by normal play",
  );
