#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The tests for site/save-text.js: a saved game as text, the older {"$s": [...]} form it still
// reads, and the shape check an uploaded save has to pass before it replaces the running game.
//
// They live here, and not inline in tools/unit_tests.js, because this is the module the weekly
// mutation run drives (.github/workflows/mutation.yml): Stryker starts the test command once per
// mutant, and the whole unit suite takes forty seconds a time. tools/unit_tests.js runs these
// same tests through tests(t), so they exist once and the normal check still runs them.
//
// Run on its own: node tools/save_text_tests.js
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const FILE = path.join(__dirname, "..", "site", "save-text.js");

// The context carries this process, so the module sees the environment its caller has. That is
// what the weekly mutation run switches a mutant on with: the instrumented source reads the one
// mutant to activate off the process environment, and a context without it runs every mutant as
// the unmutated file, which reports them all as survivors.
/** saveText and loadText, in a context of their own: they read nothing else. */
const textApi = () => {
  const c = strykerContext({ process });
  vm.runInContext(
    fs.readFileSync(FILE, "utf8") + ";this.api={saveText,loadText};",
    c,
    { filename: FILE },
  );
  return c.api;
};

/** The shape check, with the realm list and the hex table it reads as stubs. */
const shapeApi = (rebuild) => {
  const c = strykerContext({
    process,
    KINGDOMS: [{ name: "Gowa" }],
    HEXES: new Array(5000).fill([0, 0]),
    // The card rebuild the guard asks (site/card-rebuild.js), as a stand-in: a test hands in the
    // ids its own game can rebuild.
    cardRebuild: rebuild || ((cid) => (cid === "shock" ? { cid } : null)),
  });
  vm.runInContext(
    fs.readFileSync(FILE, "utf8") + ";this.api={saveShapeProblem};",
    c,
    { filename: FILE },
  );
  return c.api;
};

/**
 * A save the game itself would write, with the fields a case changes replaced. Every field here
 * is one the shape check reads, so a case names only what it is about.
 * @param {object} over
 */
const soundSave = (over) =>
  Object.assign(
    {
      on: true,
      k: 0,
      sv: 4,
      cities: [{ name: "Gowa", hex: 2822 }],
      hid: { grievance: 10, attn: 0 },
      builds: { granary: 0, market: 0, fort: 0 },
      boons: [],
      gold: 10,
      food: 10,
      prod: 10,
      turn: 20,
      era: "early",
      war: null,
      ant: null,
    },
    over,
  );

/**
 * Every test this module has. The caller brings the harness: tools/unit_tests.js counts them
 * with its own, and a run on its own uses tools/test_harness.js.
 * @param {(name: string, fn: () => void) => void} t
 */
function tests(t) {
  t(
    "saved text: saves are indented JSON with strings whole (site/save-text.js)",
    () => {
      const { saveText, loadText } = textApi();
      const long = "word ".repeat(80);
      const state = {
        a: 1,
        short: "x".repeat(70),
        long,
        list: [long, "ok"],
        deep: { deep: { long } },
      };
      const text = saveText(state);
      assert.strictEqual(text, JSON.stringify(state, null, 2));
      assert.ok(!text.includes('"$s"'));
      assert.strictEqual(JSON.stringify(loadText(text)), JSON.stringify(state));
      const emoji = "a".repeat(59) + "\u{1F600}" + "b".repeat(40);
      assert.strictEqual(loadText(saveText({ s: emoji })).s, emoji);
      // a save written with strings in pieces (8 Dec 2026) reads back the same
      assert.strictEqual(loadText('{"$s":["ab","cd"]}'), "abcd");
      // an object with a $s key and other keys is data, not a string
      assert.deepStrictEqual(
        JSON.parse(JSON.stringify(loadText('{"$s":["a"],"b":1}'))),
        {
          $s: ["a"],
          b: 1,
        },
      );
      assert.strictEqual(loadText("null"), null);
      // a value that is not an object has nothing to join, so it comes back as it went in
      assert.strictEqual(loadText("5"), 5);
      assert.strictEqual(loadText('"plain"'), "plain");
      assert.deepStrictEqual(
        JSON.parse(
          JSON.stringify(loadText('{"a":1,"b":"x","c":null,"d":true}')),
        ),
        {
          a: 1,
          b: "x",
          c: null,
          d: true,
        },
      );
    },
  );
  t(
    "saved text: the stored test saves load at the current format number",
    () => {
      const { loadText } = textApi(),
        dir = __dirname + "/../site/antarctic-test/",
        fmt = +/const SAVE_FORMAT = (\d+);/.exec(
          fs.readFileSync(__dirname + "/../site/game-start.js", "utf8"),
        )[1];
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
        const save = loadText(fs.readFileSync(dir + f, "utf8"));
        assert.ok(save, f + " does not load as a save");
        assert.strictEqual(save.sv, fmt, f + " is not the current save format");
      }
    },
  );
  // An uploaded save is an input nobody controls: a hand-edited or corrupted file can carry a
  // value of the wrong type, and a wrong type either spreads NaN through the economy or quietly
  // switches a rule off. So the shape is checked before any of the file reaches G.
  t("an uploaded save is refused when its values have the wrong shape", () => {
    const { saveShapeProblem } = shapeApi();
    const game = soundSave;
    assert.strictEqual(
      saveShapeProblem(game({})),
      null,
      "a sound save was refused",
    );
    assert.strictEqual(
      saveShapeProblem(game({ boons: undefined, hid: undefined })),
      null,
      "a save missing a field it fills was refused",
    );
    const cases = [
      [
        { cities: [{ name: "Gowa", hex: [112.45, -7.45] }] },
        "one of its towns stands on no hex",
      ],
      [
        { cities: [{ name: "Gowa", hex: "2822" }] },
        "one of its towns stands on no hex",
      ],
      [
        { cities: [{ name: "Gowa", hex: 99999 }] },
        "one of its towns stands on no hex",
      ],
      [{ cities: [5] }, "one of its towns is not a town"],
      [{ cities: [{ hex: 2822 }] }, "one of its towns has no name"],
      [{ cities: [] }, "it has no towns"],
      [{ k: 9 }, "it is not a game"],
      [{ hid: 5 }, "its hidden state is not a state"],
      [{ hid: [] }, "its hidden state is not a state"],
      [{ hid: "10" }, "its hidden state is not a state"],
      [{ hid: {} }, "its hidden state is not a state"],
      [{ hid: { grievance: "10" } }, "its hidden state is not a state"],
      [{ builds: 5 }, "its buildings are not buildings"],
      [{ builds: [] }, "its buildings are not buildings"],
      [{ builds: "granary" }, "its buildings are not buildings"],
      [{ builds: {} }, "its buildings are not buildings"],
      [{ boons: "Terraced fields" }, "its boons are not a list"],
      [{ gold: "100" }, "its gold is not a number"],
      [{ turn: "200" }, "its turn is not a number"],
      [{ era: 5 }, "its era is not an era"],
      [{ war: "yes" }, "its war is not a war"],
      [{ war: [] }, "its war is not a war"],
      [{ ant: 5 }, "its southern station is not a station"],
      [{ pending: 5 }, "its open card is not a card"],
      [{ pending: [] }, "its open card is not a card"],
      [{ pending: {} }, "its open card has no options"],
      [{ pending: { opts: [] } }, "its open card has no options"],
      [
        { pending: { opts: [5] } },
        "one of its open card's options is not an option",
      ],
      [
        { pending: { opts: [["Share the stored grain", null, { food: 5 }]] } },
        "its open card carries no id to rebuild it from",
      ],
      [
        {
          pending: {
            cid: "no-such-card",
            opts: [["Share the stored grain", null, { food: 5 }]],
          },
        },
        "it is waiting on a card this game cannot rebuild: no-such-card",
      ],
    ];
    for (const [over, want] of cases) {
      assert.strictEqual(
        saveShapeProblem(game(over)),
        want,
        JSON.stringify(over) + " was not refused with the right reason",
      );
    }
  });

  // A card's options carry the function that answers them, and JSON cannot hold a function, so a
  // file saved with a card open comes back with buttons that throw on the first click: on
  // 23 December 2026 a first-view state carried a shock card, and the scripted playthrough died
  // in choose() with "o[1] is not a function". This test is the one that fails while that crash
  // is still reachable: the guard refuses the file, so nothing that cannot be finished loads.
  t(
    "a save waiting on a card it cannot rebuild is refused, naming the id",
    () => {
      const { saveShapeProblem } = shapeApi();
      const shock = {
        text: "1257: the Samalas eruption on Lombok buries fields under ash.",
        kind: "people",
        hist: -1,
        opts: [
          ["Share the stored grain (-5 food)", null, { food: 5, soft: 1 }],
          ["Send foragers to the hills (-4 production)", null, { prod: 4 }],
        ],
      };
      // A card with an id the game can rebuild is a state it can continue: the load rebuilds the
      // card and its buttons answer again (bendang #5, the save format switch).
      assert.strictEqual(
        saveShapeProblem(
          soundSave({ pending: Object.assign({ cid: "shock" }, shock) }),
        ),
        null,
        "a save waiting on a card it can rebuild was refused",
      );
      assert.strictEqual(
        saveShapeProblem(soundSave({ pending: shock })),
        "its open card carries no id to rebuild it from",
        "a card with no id was accepted",
      );
      assert.strictEqual(
        saveShapeProblem(soundSave({ pending: null })),
        null,
        "a save between cards was refused",
      );
    },
  );

  // The survivors of the first weekly mutation run (19 Dec 2026) said what these are for: the
  // check is only half tested if a field that is absent and a field that is empty are not told
  // apart, if a town on the first hex is not a town, and if the money is checked and the food
  // is not.
  t("a save that is not a game is refused", () => {
    const { saveShapeProblem } = shapeApi();
    for (const [over, what] of [
      [{ on: false }, "a save with the game switched off"],
      [{ on: undefined }, "a save that does not say it is on"],
      [{ k: 9 }, "a save from a realm this game does not have"],
    ])
      assert.strictEqual(
        saveShapeProblem(soundSave(over)),
        "it is not a game",
        what + " was not refused as a game",
      );
    assert.strictEqual(
      saveShapeProblem(null),
      "it is not a game",
      "nothing at all was not refused as a game",
    );
  });
  t("a town on the first hex, the last hex or no hex is still a town", () => {
    const { saveShapeProblem } = shapeApi();
    const townOn = (hex) =>
      saveShapeProblem(
        soundSave({
          cities: [
            hex === undefined ? { name: "Gowa" } : { name: "Gowa", hex },
          ],
        }),
      );
    assert.strictEqual(townOn(0), null, "a town on the first hex was refused");
    assert.strictEqual(
      townOn(4999),
      null,
      "a town on the last hex was refused",
    );
    assert.strictEqual(
      townOn(undefined),
      null,
      "a town with no hex was refused",
    );
    assert.strictEqual(
      townOn(null),
      null,
      "a town with a null hex was refused",
    );
    for (const hex of [-1, 5000, 1.5, "2822"])
      assert.strictEqual(
        townOn(hex),
        "one of its towns stands on no hex",
        "a town on hex " + JSON.stringify(hex) + " was not refused",
      );
  });
  t("a far town's world tile is checked the way a hex is", () => {
    const { saveShapeProblem } = shapeApi();
    const townOn = (tile) =>
      saveShapeProblem(
        soundSave({
          cities: [
            tile === undefined ? { name: "Far" } : { name: "Far", tile },
          ],
        }),
      );
    assert.strictEqual(
      townOn(0),
      null,
      "a town on the first world tile was refused",
    );
    assert.strictEqual(
      townOn(undefined),
      null,
      "a town with no world tile was refused",
    );
    assert.strictEqual(
      townOn(null),
      null,
      "a town with a null world tile was refused",
    );
    for (const tile of [-1, 1.5, "12"])
      assert.strictEqual(
        townOn(tile),
        "one of its towns stands on no world tile",
        "a town on world tile " + JSON.stringify(tile) + " was not refused",
      );
  });
  t(
    "a field the game fills itself may be missing or empty, and is not refused",
    () => {
      const { saveShapeProblem } = shapeApi();
      for (const k of [
        "gold",
        "food",
        "prod",
        "turn",
        "era",
        "hid",
        "builds",
        "boons",
        "war",
        "ant",
      ]) {
        const missing = soundSave({});
        delete missing[k];
        assert.strictEqual(
          saveShapeProblem(missing),
          null,
          "a save with no " + k + " was refused",
        );
        assert.strictEqual(
          saveShapeProblem(soundSave({ [k]: null })),
          null,
          "a save with a null " + k + " was refused",
        );
      }
    },
  );
  t("every number the economy reads is checked, not only the money", () => {
    const { saveShapeProblem } = shapeApi();
    for (const k of ["gold", "food", "prod", "turn"])
      assert.strictEqual(
        saveShapeProblem(soundSave({ [k]: "10" })),
        "its " + k + " is not a number",
        k + " as text was not refused",
      );
  });
  t("every era the game has is an era, and nothing else is", () => {
    const { saveShapeProblem } = shapeApi();
    for (const era of ["early", "colonial", "modern"])
      assert.strictEqual(
        saveShapeProblem(soundSave({ era })),
        null,
        era + " was refused as an era",
      );
    assert.strictEqual(
      saveShapeProblem(soundSave({ era: "medieval" })),
      "its era is not an era",
      "an era the game does not have was accepted",
    );
  });
  t(
    "a war and a southern station are objects, and an empty one is an object",
    () => {
      const { saveShapeProblem } = shapeApi();
      for (const k of ["war", "ant"]) {
        assert.strictEqual(
          saveShapeProblem(soundSave({ [k]: {} })),
          null,
          "an empty " + k + " was refused",
        );
        assert.strictEqual(
          saveShapeProblem(soundSave({ [k]: [] })),
          k === "war"
            ? "its war is not a war"
            : "its southern station is not a station",
          "an array as " + k + " was accepted",
        );
      }
    },
  );
}

module.exports = { tests };

if (require.main === module) {
  const { makeHarness } = require("./test_harness.js");
  const { t, code } = makeHarness(console.log);
  tests(t);
  process.exit(code());
}
