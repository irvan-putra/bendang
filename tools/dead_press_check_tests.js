#!/usr/bin/env node
// The dead press check's own tests: a press that changes nothing, one that changes something, one
// the game will not let a player take, a card the record does not name and a pick the card does not
// offer, all against a rules core whose runner answers from a script. Run:
// node tools/dead_press_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, runner } = require("./test_common.js");
const dead = require("./dead_press_check.js");

const { counts, t, finish } = runner();

/** A card as the game serves it, and as the record names it. */
const CARD = (over) =>
  Object.assign(
    {
      text: "A card",
      cid: "c1",
      year: 1600.04,
      opts: [{ label: "Press it" }, { label: "Leave it" }],
    },
    over,
  );

/**
 * A rules core whose runner answers from a script: the cards in order, and whether a press moves
 * anything. A card marked `dead` leaves the digest where it was, which is the fault the check is
 * for; an option with a `gate` cannot be pressed.
 */
const fakeCore = (cards) => {
  let at = -1;
  let pending = false;
  let digest = "d0";
  const run = (expr) => {
    if (expr.startsWith("JSON.stringify([")) {
      fakeCore.asked = expr;
      return digest;
    }
    if (expr === "G.sv = SAVE_FORMAT") return undefined;
    if (expr === "G.pending") return pending ? { at } : null;
    if (expr === "skipAhead()") {
      at++;
      pending = at < cards.length;
      return undefined;
    }
    if (expr === "G.pending.text") return cards[at].text;
    if (expr.includes("return choose(j)")) {
      const j = cards[at].opts.findIndex((o) => !o.gate);
      return j < 0 ? null : run("choose(" + j + ")");
    }
    if (expr.includes("const want = ")) {
      const want = JSON.parse(
        expr.match(/const want = ("(?:[^"\\]|\\.)*");/)[1],
      );
      return cards[at].opts.findIndex(
        (o) => o.label.split(" (")[0].replace(/\s+/g, " ").trim() === want,
      );
    }
    if (expr.startsWith("String(G.pending.opts["))
      return cards[at].opts[+expr.match(/opts\[(\d+)\]/)[1]].label;
    if (expr.startsWith("G.pending.cid")) return cards[at].cid;
    if (expr === "G.t") return cards[at].year;
    if (expr.startsWith("gateReason(G.pending.opts["))
      return cards[at].opts[+expr.match(/opts\[(\d+)\]/)[1]].gate || "";
    if (expr.startsWith("choose(")) {
      if (!cards[at].dead) digest = "after-" + at;
      pending = false;
      return true;
    }
    throw new Error("unexpected script: " + expr.slice(0, 60));
  };
  return { runner: () => ({ run }), startAt: () => undefined };
};

const STEP = (over) =>
  Object.assign({ card: "A card", pick: "Press it" }, over);

(async () => {
  await t("a press that changes something is not reported", () => {
    const r = dead.replay("Kutai", [STEP()], fakeCore([CARD()]));
    assert.deepStrictEqual(r, { dead: [], misses: 0, blocked: [] });
  });

  await t(
    "a press that changes nothing is reported with its card and label",
    () => {
      const r = dead.replay(
        "Kutai",
        [STEP()],
        fakeCore([CARD({ dead: true })]),
      );
      assert.strictEqual(r.dead.length, 1);
      assert.deepStrictEqual(r.dead[0], {
        realm: "Kutai",
        year: 1600,
        cid: "c1",
        label: "Press it",
        why: "",
      });
    },
  );

  await t(
    "a press the game will not let a player take is blocked, not dead",
    () => {
      const r = dead.replay(
        "Kutai",
        [STEP()],
        fakeCore([
          CARD({
            dead: true,
            opts: [
              { label: "Press it", gate: "needs 5 tech" },
              { label: "Leave it" },
            ],
          }),
        ]),
      );
      assert.deepStrictEqual(r.dead, []);
      assert.deepStrictEqual(r.blocked, [
        {
          realm: "Kutai",
          year: 1600,
          cid: "c1",
          label: "Press it",
          why: "needs 5 tech",
        },
      ]);
    },
  );

  await t(
    "a card the record does not name is a miss, and is answered as drawn",
    () => {
      const r = dead.replay(
        "Kutai",
        [STEP({ card: "Another card" })],
        fakeCore([CARD()]),
      );
      assert.strictEqual(r.misses, 1);
      assert.deepStrictEqual(r.dead, []);
    },
  );

  await t(
    "a pick the card does not offer is a miss, and is answered as drawn",
    () => {
      const r = dead.replay(
        "Kutai",
        [STEP({ pick: "Something else" })],
        fakeCore([CARD()]),
      );
      assert.strictEqual(r.misses, 1);
    },
  );

  await t("the first step, the realm's own link, is not a press", () => {
    const r = dead.replay(
      "Kutai",
      [{ card: "", pick: "Kutai" }, STEP()],
      fakeCore([CARD()]),
    );
    assert.strictEqual(r.misses, 0);
    assert.deepStrictEqual(r.dead, []);
  });

  await t("a walk that never gets a card stops instead of spinning", () => {
    const r = dead.replay("Kutai", [STEP(), STEP()], fakeCore([]));
    assert.deepStrictEqual(r, { dead: [], misses: 0, blocked: [] });
  });

  await t("text is compared on what it says, not on its markup", () => {
    assert.strictEqual(dead.flat("<b>A  card</b>&nbsp;"), "A card");
    const r = dead.replay(
      "Kutai",
      [STEP({ card: "<i>A card</i>" })],
      fakeCore([CARD({ text: "A card" })]),
    );
    assert.strictEqual(r.misses, 0);
  });

  await t(
    "the run names each realm's presses and exits one on a dead one",
    () => {
      const walk = {
        runs: [
          { realm: "Kutai", steps: [STEP()] },
          { realm: "Gowa", steps: [STEP()] },
        ],
      };
      const said = [];
      const code = dead.main({
        walk,
        sim: fakeCore([CARD(), CARD({ dead: true, cid: "c2" })]),
        log: (m) => said.push(m),
      });
      assert.strictEqual(code, 1);
      assert.ok(
        said.includes(
          "Kutai: 1 recorded presses, 0 the replay could not line up, 0 that change nothing",
        ),
        said.join("|"),
      );
      assert.ok(
        said.includes(
          "Gowa: 1 recorded presses, 0 the replay could not line up, 1 that change nothing",
        ),
        said.join("|"),
      );
      assert.ok(said.includes("  1600 c2 | Press it"), said.join("|"));
      assert.strictEqual(
        said[said.length - 1],
        "1 press(es) that change nothing",
      );
      assert.ok(said[0].startsWith("comparing "), said[0]);
    },
  );

  await t(
    "the run can be held to one realm, and a clean walk exits zero",
    () => {
      const walk = {
        runs: [
          { realm: "Kutai", steps: [STEP()] },
          { realm: "Gowa", steps: [STEP()] },
        ],
      };
      const said = [];
      const code = dead.main({
        walk,
        only: "Kutai",
        sim: fakeCore([CARD()]),
        log: (m) => said.push(m),
      });
      assert.strictEqual(code, 0);
      assert.ok(
        said.some((l) => l.startsWith("Kutai: ")),
        said.join("|"),
      );
      assert.ok(!said.some((l) => l.startsWith("Gowa: ")), said.join("|"));
      assert.strictEqual(
        said[said.length - 1],
        "0 press(es) that change nothing",
      );
    },
  );

  await t("the run names a blocked press with the reason the game gave", () => {
    const walk = { runs: [{ realm: "Kutai", steps: [STEP()] }] };
    const said = [];
    const code = dead.main({
      walk,
      sim: fakeCore([
        CARD({
          opts: [
            { label: "Press it", gate: "needs 5 tech" },
            { label: "Leave it" },
          ],
        }),
      ]),
      log: (m) => said.push(m),
    });
    assert.strictEqual(code, 0);
    assert.ok(
      said.includes("  blocked, not dead: 1600 c1 | Press it | needs 5 tech"),
      said.join("|"),
    );
  });

  await t("a card with every option gated cannot be answered as drawn", () => {
    const r = dead.replay(
      "Kutai",
      [STEP({ card: "Another card" })],
      fakeCore([
        CARD({
          opts: [
            { label: "Press it", gate: "needs 5 tech" },
            { label: "Leave it", gate: "needs 5 tech" },
          ],
        }),
      ]),
    );
    assert.strictEqual(r.misses, 1);
  });

  await t("the run reads the recorded walk when it is given nothing", () => {
    const log = console.log;
    console.log = (l) => void l;
    try {
      // With nothing at all it reads the recorded walk and plays it on the real core.
      assert.strictEqual(typeof dead.main(), "number");
    } finally {
      console.log = log;
    }
  });

  await t("the digest does not read the opening arc's step", () => {
    dead.replay("Kutai", [STEP()], fakeCore([CARD()]));
    // An arc beat is compared on what it does to the realm, not on the arc having moved on. Reading
    // the arc here made the check blind to the one thing it is for: a beat whose option changes
    // nothing still read as a change because the arc had advanced (bendang #103).
    assert.ok(
      !String(fakeCore.asked).includes("G.arc"),
      "the compared digest still reads G.arc: " + fakeCore.asked,
    );
  });

  await t("an opening beat that moves nothing is a dead press", () => {
    // The same card, once moving the realm and once not: only the arc moves in the second, and the
    // arc is not compared, so the press is reported.
    const alive = dead.replay("Kutai", [STEP()], fakeCore([CARD()]));
    assert.deepStrictEqual(alive.dead, []);
    const deadOne = dead.replay(
      "Kutai",
      [STEP()],
      fakeCore([CARD({ dead: true })]),
    );
    assert.strictEqual(deadOne.dead.length, 1);
  });

  await t("the scripted core refuses a question it was not written for", () => {
    const { run } = fakeCore([CARD()]).runner();
    assert.throws(() => run("something else"), /unexpected script/);
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
