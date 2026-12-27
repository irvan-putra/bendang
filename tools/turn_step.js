#!/usr/bin/env node
// One turn of a played game: the part every runner does the same way (bendang #5, the core moves).
//
// The turn loop existed three times, in tools/core_sim.js, tools/sweep.js and
// tools/golden_gate_check.js, and each learned the Advance rule separately, each costing a CI run to
// teach. What the three share is the tail of a turn, not the answer to a card: each runner picks its
// own option and records its own numbers, so the pick and the recording stay in the runner and reach
// this function as hooks.
//
// The row order below is a decision rather than a tidy-up, because it decides which documented
// option a measured game takes. It is the order all three loops already ran, read off them on
// 27 December 2026:
//   1. a card was just answered and left the clock where it was: press Advance, so a card the realm
//      can reopen at the same year (the expedition card's first open row refuses for want of
//      stores) does not spin. `barBlocksAdvance` holds the one difference the runners had: core_sim
//      and sweep press only when the budget bar is shut, golden_gate_check does not look at the bar;
//   2. no card open, and the page would show the expedition button in this era: open the card, and
//      the caller answers it on its next turn. `expeditionEra` holds the other difference: core_sim
//      also opens it in the fictional era, where the world map is drawn;
//   3. the documented policy sets the split from budgetDoc() while the bar is open;
//   4. press Advance, which is the page's own button handler.

/**
 * Take one turn's step that does not answer a card.
 * @param {object} o
 * @param {Function} o.run Runs a script in the game's own context.
 * @param {number|null} [o.answered] The clock before the card this turn answered, or null when this
 *   turn answered none.
 * @param {Function} o.expeditionEra Whether the page shows the expedition button in this era.
 * @param {boolean} [o.barBlocksAdvance] Whether an open budget bar stops the no-move Advance.
 * @param {boolean} [o.doc] Whether the policy follows the documented budget split.
 * @param {Function} [o.onNoMove] Called when the no-move Advance is pressed, so a runner can count it.
 * @returns {"noMove"|"card"|"advance"} What the step did.
 */
function stepTurn(o) {
  const run = o.run;
  if (o.answered != null) {
    // The turn answered a card, so only the Advance rule applies here: the runner goes round again
    // and the clock this left is what the next turn's own check sees.
    if (
      !run("G.pending") &&
      !(o.barBlocksAdvance && run("G.bOpen")) &&
      run("G.t") === o.answered
    ) {
      if (o.onNoMove) o.onNoMove();
      run("skipAhead()");
      return "noMove";
    }
    return "card";
  }
  if (run("G.pending")) return "card";
  if (o.expeditionEra() && run("openExpedition()")) return "card";
  if (o.doc)
    run(
      "if (G.bOpen && budgetDoc()) G.budget = Object.assign({}, budgetDoc())",
    );
  run("skipAhead()");
  return "advance";
}

module.exports = { stepTurn };
