#!/usr/bin/env node
// The data invariants check's own tests: every rule asked with data doctored to break it, so a
// check that has stopped looking says so here rather than on the gate.
// Run: node tools/data_invariants_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, runner } = require("./test_common.js");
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

  await failureArms(t, counts);
  finish();
})();
