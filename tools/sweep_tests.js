#!/usr/bin/env node
// The sweep's own tests: every policy's pick, every invariant it watches, the play loop driven by a
// game that answers for itself, and the jobs a command line makes. Run:
// node tools/sweep_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { failureArms } = require("./test_common.js");
const sweep = require("./sweep.js");

const counts = { pass: 0, fail: 0 };
// One test's outcome: nothing when it held, or the reason it did not. A value rather than a branch
// inside the runner, so the runner's own failure line can be driven by a test that throws.
const why = async (fn) => {
  try {
    await fn();
    return "";
  } catch (e) {
    return (e instanceof Error && e.message) || "it threw";
  }
};
const t = async (name, fn) => {
  const reason = await why(fn);
  if (reason) {
    counts.fail++;
    console.log("FAIL " + name + ": " + reason);
  } else {
    counts.pass++;
    console.log("ok   " + name);
  }
};

// What a run printed, one recorder for the whole file.
const said = [];
const log = (...a) => said.push(a.join(" "));

/** The options a card offers, each with the cost its label carries. */
const opts = (...labels) => labels.map((l) => [l]);

/**
 * A game that answers the sweep's own questions, so the loop can be driven without playing one.
 * `steps` says what happens as the clock moves: the object is the state the loop reads as `G`.
 */
const game = (state) => {
  const s = Object.assign(
    {
      t: 1500,
      era: "early",
      fic: false,
      ended: null,
      pending: null,
      bOpen: false,
      gold: 100,
      food: 100,
      prod: 100,
      tech: 0,
      str: 50,
      happy: 50,
      cities: [{ pop: 3 }],
      picked: [],
      skipped: 0,
      asked: [],
      unexpected: [],
      onSkip: null,
      onChoose: null,
    },
    state,
  );
  const run = (src) => {
    s.asked.push(src);
    if (src.startsWith("KINGDOMS.findIndex")) return 0;
    if (src.startsWith("startGame(")) return undefined;
    if (src === "G") return s;
    if (src.startsWith("gateReason(G.pending.opts[")) {
      const at = Number(src.match(/opts\[(\d+)\]/)[1]);
      return s.gated && s.gated.includes(at) ? "no" : null;
    }
    if (src.startsWith("choose(")) {
      const i = Number(src.slice("choose(".length, -1));
      s.picked.push(i);
      if (s.onChoose) s.onChoose(i);
      return undefined;
    }
    if (src === "skipAhead()") {
      s.skipped++;
      if (s.onSkip) s.onSkip();
      return undefined;
    }
    if (src.startsWith("(()=>{ if (expeditionState()")) {
      if (!s.expedition) return false;
      s.expedition = false;
      s.pending = { opts: opts("Sail on"), hist: -1, text: "an expedition" };
      return true;
    }
    if (src.startsWith("if (G.bOpen && budgetDoc())")) {
      s.budget = true;
      return undefined;
    }
    s.unexpected.push(src);
    return undefined;
  };
  return { run, s, random: () => (s.rand === undefined ? 0 : s.rand) };
};

(async () => {
  await t(
    "a cost is read from the label that carries it, and a label without one costs nothing",
    () => {
      assert.strictEqual(sweep.costOf("Set out (-40 money, 12 months)"), 40);
      assert.strictEqual(sweep.costOf("Wait"), 0);
    },
  );

  await t("every policy picks the option its name says", () => {
    const o = opts("a (-1 money)", "b (-9 money)", "c (-5 money)");
    const open = [0, 1, 2];
    assert.strictEqual(
      sweep.pick("strict", open, o, () => 0, 1),
      1,
    );
    assert.strictEqual(
      sweep.pick("strict", open, o, () => 0, 7),
      0,
    );
    assert.strictEqual(
      sweep.pick("strict", open, o, () => 0, null),
      0,
    );
    assert.strictEqual(
      sweep.pick("first", open, o, () => 0, null),
      0,
    );
    assert.strictEqual(
      sweep.pick("doc", open, o, () => 0, null),
      0,
    );
    assert.strictEqual(
      sweep.pick("last", open, o, () => 0, null),
      2,
    );
    assert.strictEqual(
      sweep.pick("random", open, o, () => 0.99, null),
      2,
    );
    assert.strictEqual(
      sweep.pick("mix70f", open, o, () => 0.1, null),
      0,
    );
    assert.strictEqual(
      sweep.pick("mix70f", open, o, () => 0.9, null),
      2,
    );
    assert.strictEqual(
      sweep.pick("mix70l", open, o, () => 0.1, null),
      2,
    );
    assert.strictEqual(
      sweep.pick("mix70l", open, o, () => 0.9, null),
      2,
    );
    // The cheapest of the three costs 1 and the dearest 9, so the picks are the first and the
    // second option, not the last two.
    assert.strictEqual(
      sweep.pick("cheap", open, o, () => 0, null),
      0,
    );
    assert.strictEqual(
      sweep.pick("rich", open, o, () => 0, null),
      1,
    );
  });

  await t("a meter that stops being a number is a broken invariant", () => {
    assert.match(sweep.inv({ gold: NaN }), /gold not finite/);
    assert.strictEqual(
      sweep.inv({
        gold: 1,
        food: 1,
        prod: 1,
        tech: 1,
        str: 1,
        happy: 1,
        cities: [],
      }),
      null,
    );
  });

  await t("each meter out of its range is named", () => {
    const ok = {
      gold: 1,
      food: 1,
      prod: 1,
      tech: 1,
      str: 50,
      happy: 50,
      cities: [],
    };
    assert.strictEqual(sweep.inv(ok), null);
    assert.match(
      sweep.inv(Object.assign({}, ok, { happy: -5 })),
      /happy out of range/,
    );
    assert.match(
      sweep.inv(Object.assign({}, ok, { happy: 105 })),
      /happy out of range/,
    );
    assert.match(
      sweep.inv(Object.assign({}, ok, { str: -5 })),
      /str out of range/,
    );
    assert.match(
      sweep.inv(Object.assign({}, ok, { str: 105 })),
      /str out of range/,
    );
    assert.match(
      sweep.inv(Object.assign({}, ok, { food: -1 })),
      /food negative/,
    );
    assert.match(
      sweep.inv(Object.assign({}, ok, { cities: [{ pop: -1 }] })),
      /city pop bad/,
    );
    assert.match(
      sweep.inv(Object.assign({}, ok, { cities: [{ pop: NaN }] })),
      /city pop bad/,
    );
    assert.strictEqual(
      sweep.inv(Object.assign({}, ok, { cities: undefined })),
      null,
    );
  });

  await t("a game that ends records how it ended", () => {
    const g = game({ ended: "conquest" });
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.strictEqual(out.ended, "conquest");
    assert.strictEqual(out.realm, "Srivijaya");
    assert.strictEqual(out.seed, 5000);
    assert.strictEqual(out.policy, "first");
  });

  await t("a game that reaches the year it was given stops there", () => {
    const g = game({ t: 2200 });
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.strictEqual(out.t, 2200);
    assert.strictEqual(out.era, "early");
    assert.strictEqual(out.fic, false);
    assert.strictEqual(out.cities, 1);
  });

  await t(
    "a card with nothing the player may pick is recorded as stuck",
    () => {
      const g = game({
        t: 1500,
        pending: { opts: opts("Only"), hist: -1, text: "A card" },
      });
      g.s.gated = [0];
      const out = sweep.play("Srivijaya", 5000, "first", g);
      assert.deepStrictEqual(out.stuck, { t: 1500, gold: 100, text: "A card" });
      assert.deepStrictEqual(g.s.picked, []);
    },
  );

  await t("a broken invariant is recorded with the year it broke", () => {
    const g = game({ t: 1510, gold: NaN });
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.match(out.inv, /gold not finite/);
    assert.strictEqual(out.invT, 1510);
  });

  await t(
    "a pick that leaves the clock where it was is answered with the game's own Advance",
    () => {
      const g = game({
        t: 1500,
        pending: { opts: opts("Go"), hist: -1, text: "A card" },
        onChoose: () => {
          g.s.pending = null;
          g.s.t = 1500;
          g.s.onSkip = () => {
            // One advance, then the game ends of its own accord.
            g.s.t = 1600;
            g.s.onSkip = null;
            g.s.ended = "the run moved on";
          };
        },
      });
      const out = sweep.play("Srivijaya", 5000, "first", g);
      assert.strictEqual(out.noMove, 1);
      assert.strictEqual(g.s.skipped, 1);
      assert.strictEqual(out.t, 1600);
    },
  );

  await t("an expedition card is served and answered", () => {
    const g = game({
      t: 1500,
      expedition: true,
      onChoose: () => {
        g.s.pending = null;
        g.s.t = 1600;
      },
    });
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.strictEqual(out.cards, 1);
    assert.deepStrictEqual(g.s.picked, [0]);
  });

  await t("the documented policy fills the budget when the bar is open", () => {
    const g = game({
      t: 1500,
      bOpen: true,
      onSkip: () => {
        g.s.t = 1600;
      },
    });
    sweep.play("Srivijaya", 5000, "doc", g);
    assert.strictEqual(g.s.budget, true);
    assert.strictEqual(g.s.unexpected.length, 0);
  });

  await t("a game that will not move runs to its guard and says so", () => {
    // A clock that never moves and no card to answer: the loop stops at its own guard rather than
    // running for ever, and the run says the guard is why it stopped.
    const g = game({ t: 1500 });
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.strictEqual(out.guardOut, true);
  });

  await t("a run that throws is recorded rather than ending the sweep", () => {
    const g = game();
    let thrown = false;
    const boom = (src) => {
      if (src === "G" && !thrown) {
        thrown = true;
        throw new Error("the rules core gave up");
      }
      return g.run(src);
    };
    const out = sweep.play("Srivijaya", 5000, "first", {
      run: boom,
      random: g.random,
    });
    assert.match(out.err, /the rules core gave up/);
  });

  await t(
    "the sweep builds its jobs from the realms, the policies and the seeds",
    () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-"));
      const out = path.join(dir, "sweep.json");
      said.length = 0;
      try {
        const played = [];
        const res = sweep.cli(
          [
            "--games",
            "2",
            "--policy",
            "first,last",
            "--seed0",
            "10",
            "--out",
            out,
          ],
          {
            load: () => vm.createContext({ KINGDOMS: [{ name: "A" }] }),
            play: (realm, seed, policy, o) => {
              played.push([realm, seed, policy, o.until]);
              return { realm, seed, policy };
            },
            log,
          },
        );
        // Two seeds of one realm under two policies, all of them this shard's.
        assert.deepStrictEqual(played, [
          ["A", 10, "first", 2200],
          ["A", 11, "first", 2200],
          ["A", 10, "last", 2200],
          ["A", 11, "last", 2200],
        ]);
        assert.strictEqual(res.length, 4);
        assert.strictEqual(JSON.parse(fs.readFileSync(out, "utf8")).length, 4);
        assert.match(said[0], /^0: 4 runs in \d+ s$/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t("a shard plays its own share of the jobs and no one else's", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-"));
    const out = path.join(dir, "sweep.json");
    said.length = 0;
    try {
      const played = [];
      sweep.cli(
        [
          "--shard",
          "1",
          "--of",
          "2",
          "--games",
          "2",
          "--policy",
          "first",
          "--until",
          "1800",
          "--out",
          out,
        ],
        {
          // The realms a real load would answer with, asked through the core's own filter.
          load: () =>
            vm.createContext({
              KINGDOMS: [{ name: "A" }, { name: "B" }, { name: "C" }],
            }),
          play: (realm, seed, policy, o) => {
            played.push([realm, seed, policy, o.until]);
            return { realm };
          },
          log,
        },
      );
      // Three realms, two seeds each: the odd jobs are this shard's, which is the second seed of
      // every realm and none of the first.
      assert.deepStrictEqual(played, [
        ["A", 5001, "first", 1800],
        ["B", 5001, "first", 1800],
        ["C", 5001, "first", 1800],
      ]);
      assert.match(said[0], /^1: 3 runs in \d+ s$/);
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(out, "utf8")), [
        { realm: "A" },
        { realm: "B" },
        { realm: "C" },
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t("the sweep reads its realms from the rules core it is given", () => {
    // The filter is the core's own expression, so the fake context has to answer it the way a
    // loaded core would: the realms that can be started, in the order the core lists them.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-"));
    const out = path.join(dir, "sweep.json");
    said.length = 0;
    const played = [];
    try {
      sweep.cli(["--games", "1", "--policy", "first", "--out", out], {
        load: () =>
          vm.createContext({
            KINGDOMS: [
              { name: "A", nostart: false },
              { name: "B", nostart: true },
            ],
          }),
        play: (realm, seed, policy) => {
          played.push(realm);
          return { realm };
        },
        log,
      });
      assert.deepStrictEqual(played, ["A"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t("a run with no year given stops at the sweep's own year", () => {
    const g = game({ t: 2200 });
    const out = sweep.play("Srivijaya", 5000, "first", {
      run: g.run,
      random: g.random,
    });
    assert.strictEqual(out.t, 2200);
  });

  await t(
    "a year given on the command line is the year the run stops at",
    () => {
      const g = game({ t: 1600 });
      const out = sweep.play("Srivijaya", 5000, "first", {
        run: g.run,
        random: g.random,
        until: 1600,
      });
      assert.strictEqual(out.t, 1600);
    },
  );

  await t("a realm the rules core does not know is refused by name", () => {
    const g = game();
    // A core that lists no realm of that name: the walk is refused before it starts one.
    const nowhere = () => -1;
    assert.throws(
      () =>
        sweep.play("Nowhere", 5000, "first", {
          run: nowhere,
          random: g.random,
        }),
      /no realm Nowhere/,
    );
  });

  await t("a stuck card with no words of its own is still recorded", () => {
    const g = game({ t: 1500, pending: { opts: opts("Only"), hist: -1 } });
    g.s.gated = [0];
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.deepStrictEqual(out.stuck, { t: 1500, gold: 100, text: "" });
  });

  await t("an expedition card in the colonial era is served too", () => {
    const g = game({
      t: 1500,
      era: "colonial",
      expedition: true,
      onChoose: () => {
        g.s.pending = null;
        g.s.t = 1600;
        g.s.ended = "the run moved on";
      },
    });
    const out = sweep.play("Srivijaya", 5000, "first", g);
    assert.strictEqual(out.era, "colonial");
    assert.strictEqual(out.ended, "the run moved on");
  });

  await t("the random policy draws its pick from the game's own random", () => {
    const g = game({
      t: 1500,
      pending: { opts: opts("a", "b"), hist: -1, text: "A card" },
      rand: 0.99,
      onChoose: () => {
        g.s.pending = null;
        g.s.ended = "the run moved on";
      },
    });
    sweep.play("Srivijaya", 5000, "random", g);
    assert.deepStrictEqual(g.s.picked, [1]);
  });

  await t(
    "the random policy with no random of its own takes the first option",
    () => {
      const g = game({
        t: 1500,
        pending: { opts: opts("a", "b"), hist: -1, text: "A card" },
        onChoose: () => {
          g.s.pending = null;
          g.s.ended = "the run moved on";
        },
      });
      sweep.play("Srivijaya", 5000, "random", g);
      assert.deepStrictEqual(g.s.picked, [0]);
    },
  );

  await t("a game played through the real rules core reaches its year", () => {
    // The path no double can take: the core loaded at a seed, the realm started, the cards answered
    // and the clock run to the sweep's own year.
    const out = sweep.play("Srivijaya", 5000, "first");
    assert.strictEqual(out.realm, "Srivijaya");
    assert.ok(out.t > 2000, "the game stopped at " + out.t);
    assert.strictEqual(typeof out.era, "string");
    assert.ok(out.cards > 0, "no card was ever served");
  });

  await t(
    "a question this game does not answer is kept rather than answered",
    () => {
      const g = game();
      assert.strictEqual(g.run("G.somethingNew()"), undefined);
      assert.deepStrictEqual(g.s.unexpected, ["G.somethingNew()"]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
