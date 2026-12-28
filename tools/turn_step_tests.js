#!/usr/bin/env node
// The one step function's own tests (bendang #5, the core moves). Each case hands in a stand-in for
// the game's own `run`, so the five answers the function gives are driven without a game: the
// Advance a card turn takes when it left the clock where it was, the card turn that moved it, the
// budget bar that stops that Advance, an expedition that opens a card, and the plain Advance.
// Run: node tools/turn_step_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { stepTurn } = require("./turn_step.js");
const { t, code } = require("./test_harness.js").makeHarness(console.log);

/**
 * A stand-in for the game's context: a few facts and the scripts that move them. What the function
 * asked for is kept in `said`, so a test can prove the order as well as the answer.
 */
function standIn(over) {
  const s = Object.assign(
    { pending: false, bOpen: false, t: 100, canOpen: false },
    over,
  );
  s.said = [];
  s.advanced = 0;
  s.split = 0;
  s.noMove = 0;
  const run = (src) => {
    s.said.push(src);
    if (src === "G.pending") return s.pending;
    if (src === "G.bOpen") return s.bOpen;
    if (src === "G.t") return s.t;
    if (src === "skipAhead()") {
      s.advanced++;
      s.t += 1;
      return undefined;
    }
    if (src === "openExpedition()") {
      if (!s.canOpen) return false;
      s.pending = true;
      return true;
    }
    if (src.startsWith("if (G.bOpen && budgetDoc())")) {
      s.split++;
      return undefined;
    }
    throw new Error("the step asked the game something no test knows: " + src);
  };
  return { s, run };
}

t("a card turn that left the clock where it was presses Advance", () => {
  const { s, run } = standIn({ t: 100 });
  const did = stepTurn({
    run,
    answered: 100,
    barBlocksAdvance: true,
    onNoMove: () => {
      s.noMove++;
    },
  });
  assert.strictEqual(did, "noMove");
  assert.strictEqual(s.advanced, 1, "the clock was pressed once");
  assert.strictEqual(s.noMove, 1, "and the runner was told");
});

t("a card turn that moved the clock does nothing more", () => {
  const { s, run } = standIn({ t: 101 });
  const did = stepTurn({ run, answered: 100, barBlocksAdvance: true });
  assert.strictEqual(did, "card");
  assert.strictEqual(s.advanced, 0, "no Advance: the clock moved by itself");
});

t("an open budget bar stops that Advance, when the runner says it does", () => {
  const held = standIn({ t: 100, bOpen: true });
  assert.strictEqual(
    stepTurn({ run: held.run, answered: 100, barBlocksAdvance: true }),
    "card",
  );
  assert.strictEqual(
    held.s.advanced,
    0,
    "a split being set is not stepped over",
  );
  // The one runner that never looked at the bar still does not, which is the difference the hook
  // exists to keep rather than to unify.
  const free = standIn({ t: 100, bOpen: true });
  assert.strictEqual(
    stepTurn({ run: free.run, answered: 100, barBlocksAdvance: false }),
    "noMove",
  );
  assert.strictEqual(
    free.s.advanced,
    1,
    "it presses with the bar open, as it always did",
  );
});

t("a turn with no card opens the expedition, and the caller answers it", () => {
  const { s, run } = standIn({ canOpen: true });
  const did = stepTurn({ run, expeditionEra: () => true });
  assert.strictEqual(did, "card");
  assert.strictEqual(s.advanced, 0, "no Advance while a card is open");
  assert.ok(
    s.said.includes("openExpedition()"),
    "the one call, not a copy of the sequence",
  );
});

t(
  "a turn with nothing to open sets the documented split, then advances",
  () => {
    const { s, run } = standIn({ canOpen: false });
    const did = stepTurn({
      run,
      expeditionEra: () => false,
      doc: true,
    });
    assert.strictEqual(did, "advance");
    assert.strictEqual(s.split, 1, "the documented split is set");
    assert.strictEqual(s.advanced, 1, "and then the clock is pressed");
    assert.ok(
      s.said.indexOf("skipAhead()") >
        s.said.findIndex((x) => x.startsWith("if (G.bOpen")),
      "the split comes before the press",
    );
  },
);

t("a card already open is not stepped over", () => {
  const { s, run } = standIn({ pending: true, canOpen: true });
  assert.strictEqual(stepTurn({ run }), "card");
  assert.strictEqual(s.advanced, 0, "a card nobody answered is never skipped");
});

t("a policy that does not follow the record leaves the split alone", () => {
  const { s, run } = standIn({ bOpen: true });
  stepTurn({ run, expeditionEra: () => false });
  assert.strictEqual(
    s.split,
    0,
    "no split is set by a policy that does not ask for one",
  );
  assert.strictEqual(s.advanced, 1, "and the clock still moves");
});

t("a question no stand-in knows is refused by name", () => {
  const { run } = standIn({});
  assert.throws(
    () => run("G.somethingNew"),
    /the step asked the game something no test knows: G.somethingNew/,
  );
});

t("a stand-in that may not open an expedition refuses to", () => {
  const { run } = standIn({ canOpen: false });
  assert.strictEqual(run("openExpedition()"), false);
});

process.exit(code());
