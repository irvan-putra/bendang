#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The rules core's own tests: the two ways it loads the scripts, the realm it was asked for, the
// knobs a measurement turns, and the picks its policies make - each driven against a game that
// answers for itself, so a policy's choice can be seen without waiting for a card to turn up.
// Run: node tools/core_sim_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const { failureArms, quiet, runner, tempFile } = require("./test_common.js");
const core = require("./core_sim.js");

const { counts, t, finish } = runner();

/** Set an environment variable for one call, and put it back however the call ends. */
const withEnv = (name, value, fn) => {
  const had = Object.prototype.hasOwnProperty.call(process.env, name);
  const was = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    return fn();
  } finally {
    if (had) process.env[name] = was;
    else delete process.env[name];
  }
};

/** A game that answers the sim's own questions, and records the picks it was made to take. */
const standIn = (over = {}) => {
  const picks = [];
  const G = {
    t: 2,
    era: "early",
    fic: false,
    bOpen: false,
    gold: 1,
    food: 1,
    prod: 1,
    tech: 1,
    str: 1,
    happy: 1,
    cities: [],
    pending: null,
    ...over,
  };
  const run = (s) => {
    if (s === "G") return G;
    // The turn step asks the game's own fields through the same `run` the game's scripts go through
    // (bendang #5, the core moves), so the stand-in answers them the way the context would.
    if (s === "G.pending") return G.pending;
    if (s === "G.bOpen") return G.bOpen;
    if (s === "G.t") return G.t;
    if (s.startsWith("KINGDOMS.findIndex")) return 0;
    if (s.includes("expeditionState()")) return false;
    if (s.startsWith("choose(")) {
      picks.push(+s.slice(7, -1));
      G.t += 1;
      return undefined;
    }
    return undefined;
  };
  return { G, picks, opts: { run, random: () => 0.5 } };
};

/** The two options a card in these tests offers. */
const pair = [
  ["a", 1],
  ["b", 1],
];

(async () => {
  await t("a variable that was already set is put back as it was", () => {
    process.env.MARKS = "1";
    try {
      withEnv("MARKS", "2", () => assert.strictEqual(process.env.MARKS, "2"));
      assert.strictEqual(process.env.MARKS, "1");
    } finally {
      delete process.env.MARKS;
    }
  });

  await t("without COVER the scripts are concatenated into one", () => {
    const ctx = strykerContext({});
    withEnv("COVER", undefined, () => core.loadFiles(ctx, ["data-map.js"]));
    assert.strictEqual(vm.runInContext("typeof ll2xy", ctx), "function");
  });

  await t("a realm name that is not one starts no game", () => {
    const c = core.load(1);
    const run = (s) => vm.runInContext(s, c);
    assert.strictEqual(core.startAt(run, "Nowhere at all"), false);
    assert.strictEqual(core.startAt(run, "Srivijaya"), true);
    assert.notStrictEqual(run("G.era"), undefined);
  });

  await t("a what-if run applies the patch file it is given", async () => {
    await tempFile(
      "core-sim-",
      "patch.js",
      "globalThis.PATCHED = true;",
      async (dir, file) => {
        const patched = withEnv("CORE_PATCH", file, () => core.load(1));
        assert.strictEqual(
          vm.runInContext("globalThis.PATCHED", patched),
          true,
        );
        const plain = core.load(1);
        assert.strictEqual(
          vm.runInContext("globalThis.PATCHED === undefined", plain),
          true,
        );
      },
    );
  });

  await t("a game is played to its own end and answers with its state", () => {
    const one = core.play("Nowhere at all", 1, "first", 40, false);
    assert.strictEqual(one.error, "no realm Nowhere at all");
    const played = core.play("Srivijaya", 7, "first", 40, true);
    assert.strictEqual(played.realm, "Srivijaya");
    // What only the real site files produce: the realm's own starting numbers, the year its first
    // card stops the clock at, and the settlement the game founds on the real map. A load that
    // took the wrong files, or missed one, cannot land on these.
    assert.deepStrictEqual(played.final, {
      t: 671,
      era: "early",
      gold: 20,
      food: 0,
      prod: 12,
      tech: 0,
      str: 0,
      happy: 60,
      cities: 1,
    });
    assert.ok(Array.isArray(played.steps), "a traced game says what it did");
    assert.ok(/^\{/.test(played.hash), "and keeps a hash of its own state");
  });

  await t(
    "a traced game to the end of the era says which cards it answered",
    () => {
      const played = core.play("Srivijaya", 7, "first", 1700, true);
      assert.ok(
        played.steps.some((s) => typeof s === "number"),
        "a card it answered is a step of its own",
      );
      assert.ok(
        played.steps.some((s) => /^a/.test(s)),
        "and an advance is named as one",
      );
    },
  );

  await t("the turns a measurement asks for are the turns it snapshots", () => {
    const played = withEnv("MARKS", "10,20", () =>
      core.play("Srivijaya", 7, "first", 40, false),
    );
    assert.deepStrictEqual(Object.keys(played.snaps), ["10", "20"]);
  });

  await t("a game with no option it can take stops there and says so", () => {
    const { G, opts } = standIn({
      pending: { cid: "x", opts: [["Do a thing", 1, true]] },
    });
    opts.run = ((inner) => (s) =>
      s.startsWith("gateReason") ? "no stores" : inner(s))(opts.run);
    const played = core.play("Anywhere", 1, "first", 50, false, opts);
    assert.strictEqual(played.cards, 1);
    assert.ok(played.stuck, "the game it could not answer is kept");
    assert.strictEqual(played.stuck.t, G.t);
  });

  await t(
    "the far policy takes the story card first and a far shore once a decade",
    () => {
      const story = ["Step into the story", 1, false];
      const far = ["Encourage settlers across the sea", 1, false];
      const town = ["Found a town", 1, false];
      const both = standIn({ pending: { cid: "x", opts: [story, far, town] } });
      const withStory = core.play("Anywhere", 1, "far", 6, false, both.opts);
      assert.ok(
        both.picks.length === 4 && both.picks.every((p) => p === 0),
        "the story card comes first and is the only pick: " +
          both.picks.join(","),
      );
      assert.strictEqual(withStory.farFounded, undefined);
      // Every open option is a far shore: the arm with no ordinary option to fall back on.
      const only = standIn({ pending: { cid: "x", opts: [far, far] } });
      core.play("Anywhere", 1, "far", 5, false, only.opts);
      assert.deepStrictEqual(only.picks, [0, 0, 0]);
      const shore = standIn({ pending: { cid: "x", opts: [far, town] } });
      const sailed = core.play("Anywhere", 1, "far", 6, false, shore.opts);
      assert.strictEqual(
        shore.picks[0],
        0,
        "the far shore is taken when offered",
      );
      assert.strictEqual(shore.picks[1], 1, "and not again in the same decade");
      assert.strictEqual(sailed.farFounded, 1);
      const never = standIn({ pending: { cid: "x", opts: [far, town] } });
      core.play("Anywhere", 1, "faroff", 5, false, never.opts);
      assert.deepStrictEqual(
        never.picks,
        [1, 1, 1],
        "the other arm never takes it",
      );
    },
  );

  await t(
    "the last and the random policies take the last option and one at random",
    () => {
      const last = standIn({ pending: { cid: "x", opts: pair } });
      core.play("Anywhere", 1, "last", 4, false, last.opts);
      assert.deepStrictEqual(last.picks, [1, 1]);
      // The stand-in's own random answers half way, which is the second of two options.
      const any = standIn({ pending: { cid: "x", opts: pair } });
      core.play("Anywhere", 1, "random", 4, false, any.opts);
      assert.deepStrictEqual(any.picks, [1, 1]);
      const first = standIn({ pending: { cid: "x", opts: pair } });
      first.opts.random = () => 0;
      core.play("Anywhere", 1, "random", 4, false, first.opts);
      assert.deepStrictEqual(first.picks, [0, 0]);
    },
  );

  await t(
    "a card whose options are all shut counts its gate rows, soft ones included",
    () => {
      const soft = ["Do a thing (costs 5 more money)", 1, false];
      const { opts } = standIn({ pending: { cid: "x", opts: [soft] } });
      const played = core.play("Anywhere", 1, "first", 3, false, opts);
      const gate = played.gates["Do a thing"];
      assert.deepStrictEqual(gate, { offered: 1, disabled: 0, soft: 1 });
    },
  );

  await t("an antarctic offer taken first is counted as sailed", () => {
    const { opts } = standIn({
      pending: { cid: "ant_offer_1", opts: [["Sail south", 1, false]] },
    });
    const played = core.play("Anywhere", 1, "first", 4, false, opts);
    assert.strictEqual(played.ant.offers, 2);
    assert.strictEqual(played.ant.sailed, 2);
    assert.strictEqual(played.ant.firstT, 2);
    // The other two antarctic cards are counted apart from the offers and from each other.
    const report = standIn({
      pending: { cid: "ant_rep_1", opts: [["Read the report", 1, false]] },
    });
    const reported = core.play("Anywhere", 1, "first", 4, false, report.opts);
    assert.strictEqual(reported.ant.reports, 2);
    assert.strictEqual(reported.ant.offers, 0);
    const lost = standIn({
      pending: { cid: "ant_lost_1", opts: [["Mourn the party", 1, false]] },
    });
    const mourned = core.play("Anywhere", 1, "first", 4, false, lost.opts);
    assert.strictEqual(mourned.ant.lost, 2);
    assert.strictEqual(mourned.ant.sailed, 0);
  });

  await t(
    "a documented arm sets the split it documents, and a pick that moves nothing is pressed",
    () => {
      const doc = standIn({ bOpen: true });
      const played = core.play("Anywhere", 1, "doc", 3, false, doc.opts);
      assert.ok(played.final, "the arm reaches its end");
      // A pick that leaves the clock where it was: the sim presses Advance, as a player would.
      const stuck = standIn({
        bOpen: false,
        pending: { cid: "x", opts: pair },
      });
      stuck.opts.run = ((inner) => (s) => {
        if (!s.startsWith("choose(")) return inner(s);
        // The card is answered and the clock does not move, which is the case the sim presses
        // Advance for.
        stuck.G.pending = null;
        return undefined;
      })(stuck.opts.run);
      const pressed = core.play("Anywhere", 1, "doc", 3, false, stuck.opts);
      assert.ok(
        pressed.noMove > 0,
        "a pick that moved nothing is answered with Advance",
      );
    },
  );

  await t("a card can be written out with the options it offered", () => {
    const { opts } = standIn({
      pending: {
        cid: "a_card",
        opts: [
          ["one", 1, false],
          ["two", 1, false],
        ],
      },
    });
    const played = withEnv("LABELS", "1", () =>
      core.play("Anywhere", 1, "first", 4, false, opts),
    );
    assert.deepStrictEqual(played.labels, [
      "a_card :: one | two",
      "a_card :: one | two",
    ]);
    // A card that carries no id of its own is written out with the id left blank.
    const nameless = standIn({ pending: { cid: "", opts: pair } });
    const wrote = withEnv("LABELS", "1", () =>
      core.play("Anywhere", 1, "first", 3, false, nameless.opts),
    );
    assert.deepStrictEqual(wrote.labels, [" :: a | b"]);
  });

  await t(
    "with COVER each script is loaded as its own file, and the clock is fixed",
    () => {
      const c = withEnv("COVER", "1", () => core.load(1));
      assert.strictEqual(vm.runInContext("typeof ll2xy", c), "function");
      assert.strictEqual(vm.runInContext("performance.now()", c), 0);
    },
  );

  await t(
    "a far founding is asked for at the turn it is given, and only on land that yields",
    () => {
      const over = standIn({ pending: { cid: "x", opts: pair } });
      over.opts.run = ((inner) => (s) => {
        if (s.startsWith("(()=>{ for (let i = WR.n0")) return 5;
        return inner(s);
      })(over.opts.run);
      const far = withEnv("FAR_AT", "3", () =>
        core.play("Anywhere", 1, "first", 5, false, over.opts),
      );
      assert.strictEqual(far.far, 5, "the tile it founded on is kept");
      const none = standIn({ pending: { cid: "x", opts: pair } });
      none.opts.run = ((inner) => (s) => {
        if (s.startsWith("(()=>{ for (let i = WR.n0")) return -1;
        return inner(s);
      })(none.opts.run);
      const dry = withEnv("FAR_AT", "3", () =>
        core.play("Anywhere", 1, "first", 5, false, none.opts),
      );
      assert.strictEqual(
        dry.far,
        -1,
        "and no settlement is founded when no tile will",
      );
    },
  );

  await t(
    "a colonial game, and a fictional one, look for the expedition card too",
    () => {
      for (const over of [
        { era: "colonial" },
        { era: "early", fic: true },
        { era: "modern" },
      ]) {
        const { opts } = standIn(over);
        const played = core.play("Anywhere", 1, "first", 3, false, opts);
        assert.ok(played.final, "the game runs in that era");
      }
      // And when the card is there, the sim answers it rather than the year's own advance.
      const { opts } = standIn({ era: "colonial" });
      let asked = 0;
      opts.run = ((inner) => (s) => {
        // The runner asks through the one function now (bendang #5, the core moves), so that is
        // what the hook watches for.
        if (!s.includes("openExpedition()")) return inner(s);
        asked += 1;
        return asked === 1;
      })(opts.run);
      core.play("Anywhere", 1, "first", 3, false, opts);
      assert.ok(asked > 1, "the card is asked for again on the next turn");
    },
  );

  await t("a stand-in runner is answered with, not loaded", () => {
    const r = core.runner(1, { run: () => 7, random: () => 0.25 });
    assert.strictEqual(r.run("anything"), 7);
    assert.strictEqual(r.random(), 0.25);
  });

  await t(
    "the command line plays one game, runs a sweep to a file, and does nothing without a command",
    async () => {
      const one = await quiet(() =>
        core.main(["one", "Srivijaya", "7", "first", "40"]),
      );
      assert.strictEqual(one.code, 0);
      assert.strictEqual(JSON.parse(one.said[0]).realm, "Srivijaya");
      await tempFile("core-sim-", "out.json", "", async (dir, file) => {
        const ran = await quiet(() =>
          withEnv("COVER", undefined, () =>
            core.main([
              "run",
              "--games",
              "1",
              "--until",
              "30",
              "--out",
              file,
              "--realm",
              "Srivijaya",
            ]),
          ),
        );
        assert.strictEqual(ran.code, 0);
        const games = JSON.parse(fs.readFileSync(file, "utf8"));
        assert.strictEqual(
          games.length,
          3,
          "one seed for each of three policies",
        );
        assert.ok(
          games.every((g) => g.realm === "Srivijaya"),
          "and only the realm it was asked for",
        );
        assert.match(ran.said[0], /^3 games in /);
      });
      const nothing = await quiet(() => core.main([]));
      assert.strictEqual(nothing.code, 0);
      assert.deepStrictEqual(nothing.said, []);
    },
  );

  await failureArms(t, counts);

  finish();
})();
