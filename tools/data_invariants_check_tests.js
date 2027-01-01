#!/usr/bin/env node
// The data invariants check's own tests: every rule asked with data doctored to break it, so a
// check that has stopped looking says so here rather than on the gate.
// Run: node tools/data_invariants_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, quiet, runner } = require("./test_common.js");
const data = require("./data_invariants_check.js");

const { counts, t, finish } = runner();

/** A realm that breaks nothing, so a case can break exactly one thing. */
const realm = (over) =>
  Object.assign(
    {
      id: "r",
      name: "R",
      region: "sumatra",
      year: 1500,
      end: { y: 1600 },
      color: "#0f7b6c",
    },
    over,
  );
/** A card that breaks nothing. */
const card = (over) => Object.assign({ id: "c", regions: ["sumatra"] }, over);

/** What the check says about one realm and one card, with the card kept clean. */
const aboutRealm = (over) => data.check({ realms: [realm(over)], decks: [] });
const aboutCard = (over) =>
  data.check({ realms: [realm()], decks: [[card(over)]] });

(async () => {
  await t("the data the site ships holds every rule", () => {
    const shipped = data.load();
    assert.ok(shipped.realms.length > 1, "the realms did not load");
    assert.ok(shipped.cards.length > 1, "the cards did not load");
    assert.deepStrictEqual(data.check(shipped), []);
  });

  await t("a clean realm and a clean card say nothing", () => {
    assert.deepStrictEqual(aboutRealm({}), []);
    assert.deepStrictEqual(aboutCard({}), []);
  });

  await t("archaeoglobe data with no slice at all is named", () => {
    // The region the multiplier reads is data the game cannot run without, and a file that lost its
    // slices is a file nothing else notices: world-rules reads AG_SLICES without a guard.
    const said = data.check({
      realms: [realm()],
      decks: [],
      slices: [],
      hexRegion: "",
      regions: [],
      mult: {},
    });
    assert.ok(
      said.some((p) => /archaeoglobe: AG_SLICES is empty/.test(p)),
      said.join(" | "),
    );
  });

  await t(
    "a slice with no multipliers, and a region with none, are named",
    () => {
      const said = data.check({
        realms: [realm()],
        decks: [],
        slices: [
          ["1500CE", 1],
          ["1750CE", 2],
        ],
        hexRegion: "0",
        regions: ["sumatra"],
        mult: { "1500CE": { sumatra: 1 } },
      });
      assert.ok(
        said.some((p) => /slice 1750CE has no multipliers/.test(p)),
        said.join(" | "),
      );
      assert.ok(
        said.some((p) =>
          /"sumatra" has no multiplier for slice 1750CE/.test(p),
        ),
        said.join(" | "),
      );
    },
  );

  await t("a hex naming a region the data does not have is named", () => {
    const said = data.check({
      realms: [realm()],
      decks: [],
      slices: [["1500CE", 1]],
      // "1" is the second region, and the data names only one.
      hexRegion: "1",
      regions: ["sumatra"],
      mult: { "1500CE": { sumatra: 1 } },
    });
    assert.ok(
      said.some((p) => /hex 0 names the region undefined/.test(p)),
      said.join(" | "),
    );
  });

  await t("a hex naming the none region is named", () => {
    const said = data.check({
      realms: [realm()],
      decks: [],
      slices: [["1500CE", 1]],
      hexRegion: "0",
      regions: ["none"],
      mult: { "1500CE": { none: 1 } },
    });
    assert.ok(
      said.some((p) => /hex 0 names the region "none"/.test(p)),
      said.join(" | "),
    );
  });

  await t("two realms with one id are named", () => {
    const said = data.check({
      realms: [realm({}), realm({ name: "Other" })],
      decks: [],
    });
    assert.ok(
      said.some((p) => /two realms share the id "r"/.test(p)),
      said.join(" | "),
    );
  });

  await t("a realm with no name or region is named", () => {
    assert.ok(aboutRealm({ name: "" }).some((p) => /no name/.test(p)));
    assert.ok(aboutRealm({ region: "" }).some((p) => /no region/.test(p)));
  });

  await t("a realm that ends before it starts is named", () => {
    assert.ok(
      aboutRealm({ end: { y: 1400 } }).some((p) => /before it starts/.test(p)),
    );
  });

  await t("an early name change outside the run is named", () => {
    assert.ok(
      aboutRealm({ early: { y: 1450, name: "Old" } }).some((p) =>
        /falls outside/.test(p),
      ),
    );
    assert.ok(
      aboutRealm({ early: { y: 1650, name: "Old" } }).some((p) =>
        /falls outside/.test(p),
      ),
    );
  });

  await t("an early name change with no name is named", () => {
    assert.ok(
      aboutRealm({ early: { y: 1550, name: "" } }).some((p) =>
        /early\.name is empty/.test(p),
      ),
    );
  });

  await t(
    "a label that is not two numbers is named, and no label is fine",
    () => {
      assert.ok(
        aboutRealm({ lab: [0] }).some((p) => /lab is not two numbers/.test(p)),
      );
      assert.ok(
        aboutRealm({ lab: [0, "left"] }).some((p) =>
          /lab is not two numbers/.test(p),
        ),
      );
      assert.deepStrictEqual(aboutRealm({ lab: undefined }), []);
    },
  );

  await t("a colour that is not a six-digit hex is named", () => {
    assert.ok(
      aboutRealm({ color: "#abc" }).some((p) => /six-digit hex/.test(p)),
    );
  });

  await t("two cards with one id across two decks are named", () => {
    const said = data.check({
      realms: [realm()],
      decks: [[card({})], [card({ name: "Other" })]],
    });
    assert.ok(
      said.some((p) => /two cards share the id "c"/.test(p)),
      said.join(" | "),
    );
  });

  await t("a card that ends before it starts is named", () => {
    assert.ok(
      aboutCard({ y0: 1800, y1: 1700 }).some((p) => /before it starts/.test(p)),
    );
  });

  await t("a card naming a region no realm holds is named", () => {
    assert.ok(
      aboutCard({ regions: ["atlantis"] }).some((p) =>
        /no realm holds/.test(p),
      ),
    );
  });

  await t("the regions a card may name come from the realms", () => {
    const said = data.check({
      realms: [realm({ region: "sulawesi" })],
      decks: [[card({ regions: ["sulawesi"] })]],
    });
    assert.deepStrictEqual(said, []);
  });

  // The shapes that are not a realm or a card at all, and the fields that are absent rather than
  // wrong. Each of these lines had never printed: the shipped data always has objects with ids and
  // years, so nothing reached them (31 December 2026).
  await t("data with no realms or decks at all holds every rule", () => {
    assert.deepStrictEqual(data.check({}), []);
  });

  await t("a realm that is not an object is named rather than read", () => {
    for (const notARealm of [null, "sumatra", 7, true]) {
      const said = data.check({ realms: [notARealm], decks: [] });
      assert.deepStrictEqual(said, ["a realm is not an object"]);
    }
  });

  await t("a realm with no id says why the id matters", () => {
    assert.ok(
      aboutRealm({ id: "" }).some((p) =>
        /no id, and a save and a card dependency point at that id/.test(p),
      ),
    );
  });

  await t(
    "a realm whose year, end or early.y is not a number says which",
    () => {
      assert.ok(
        aboutRealm({ year: "1500" }).some((p) =>
          /year is not a number/.test(p),
        ),
      );
      assert.ok(
        aboutRealm({ end: undefined }).some((p) =>
          /end\.y is not a number/.test(p),
        ),
      );
      assert.ok(
        aboutRealm({ early: { y: "1500", name: "E" } }).some((p) =>
          /early\.y is not a number/.test(p),
        ),
      );
    },
  );

  await t(
    "a deck that is not there is skipped, and a card that is not an object is named",
    () => {
      assert.deepStrictEqual(
        data.check({ realms: [realm()], decks: [null] }),
        [],
        "a missing deck holds nothing to complain about",
      );
      for (const notACard of [null, "card", 3]) {
        const said = data.check({ realms: [realm()], decks: [[notACard]] });
        assert.deepStrictEqual(said, ["a card is not an object"]);
      }
    },
  );

  await t(
    "a card with no id, or with years that are not numbers, says which",
    () => {
      assert.ok(
        aboutCard({ id: "" }).some((p) =>
          /no id, and a dependency names a card by id/.test(p),
        ),
      );
      assert.ok(
        aboutCard({ y0: "1500", y1: 1600 }).some((p) =>
          /y0 or y1 is not a number/.test(p),
        ),
      );
    },
  );

  // The run's own two answers, which used to be the body of the `require.main` block and so could
  // only be reached by a tree whose data was broken: a red gate, never a test. It is a function
  // now, and both answers are driven from here (31 December 2026).
  await t("the run names every broken rule and exits 1", async () => {
    const said = await quiet(() =>
      data.report({
        realms: [realm({ id: "zz", end: { y: 1400 } })],
        decks: [[card({ id: "zz-card", y0: 1600, y1: 1500 })]],
        cards: [card({ id: "zz-card", y0: 1600, y1: 1500 })],
      }),
    );
    assert.strictEqual(said.code, 1);
    assert.ok(
      said.said.some((l) =>
        /data invariants: zz: ends at 1400, before it starts at 1500/.test(l),
      ),
      said.said.join("\n"),
    );
    assert.ok(
      said.said.some((l) =>
        /data invariants: card "zz-card": ends at 1500, before it starts at 1600/.test(
          l,
        ),
      ),
      said.said.join("\n"),
    );
  });

  await t("the run counts what held and exits 0", async () => {
    const said = await quiet(() =>
      data.report({
        realms: [realm()],
        decks: [[card()]],
        cards: [card()],
      }),
    );
    assert.strictEqual(said.code, 0, said.said.join("\n"));
    assert.ok(
      said.said.some((l) => /1 realms and 1 cards hold every rule/.test(l)),
      said.said.join("\n"),
    );
  });

  // The three defaults inside checkArchaeoglobe: check() only reaches it when slices were handed
  // over, so a bare object is the only way to take them (1 January 2027, the coverage gate's
  // open branches 222, 223 and 224 on b058a889).
  await t(
    "the archaeological check holds up when it is given nothing at all",
    () => {
      assert.deepStrictEqual(data.checkArchaeoglobe({}), [
        "archaeoglobe: AG_SLICES is empty",
      ]);
    },
  );

  // A card in the realm deck with no window: realmCard reads w without a default, so the data
  // has to state it (the gate's open branch on line 191).
  await t("a realm card with no window is named", () => {
    // REALM_CARDS is the third deck, and realmCard reads w without a default: a card in it that
    // does not state one would be offered for ever.
    const said = data.check({
      realms: [realm()],
      decks: [[], [], [card({ w: undefined })]],
    });
    assert.ok(
      said.some((p) =>
        /no window w, and realmCard reads it without a default/.test(p),
      ),
      said.join("\n"),
    );
  });

  await failureArms(t, counts);
  finish();
})();
