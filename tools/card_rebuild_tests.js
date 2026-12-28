#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// The tests for site/card-rebuild.js: a card saved mid-question comes back as the same card, built
// again from its id (bendang #5; Irvan's rule that everything in a save is derivable from ids).
//
// Each family is tested on its own, with the builder it names stubbed so the test is about the id
// and the rebuild, not about the card's contents. The whole-game test that a save taken mid-card
// loads and continues lives in the page harness, where a real game can be driven.
//
// Run on its own: node tools/card_rebuild_tests.js
const path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const FILE = path.join(__dirname, "..", "site", "card-rebuild.js");

// The handlers a card carries before it is saved. A save is JSON, so these are exactly what it
// loses, and they answer something, so what a load puts back is a working handler rather than a
// placeholder. The checks below use the same two both as the handlers a rebuild supplies and as
// the ones a save drops.
const keepIt = () => "kept";
const letItGo = () => "let go";

/** The registry, in a context with the families it reads as stubs that record their arguments. */
const api = (over) => {
  const seen = [];
  const c = strykerContext({
    seen,
    G: Object.assign(
      {
        cities: [{ name: "Gowa" }, { name: "Tallo" }],
        loss: { back: { name: "Maros", hex: 12, pop: 2, cause: "hunger" } },
      },
      (over || {}).G || {},
    ),
    lossState: () => c.G.loss || {},
    lossCardFor: (cause, city) => {
      seen.push(["loss", cause, city && city.name]);
      return { cid: "loss:" + cause + ":" + (city && city.name), opts: [] };
    },
    lossBackCard: (b) => {
      seen.push(["loss-back", b && b.name]);
      return { cid: "loss-back", opts: [] };
    },
    MODERN_CARDS: [
      { id: "padri", y: 1803, opts: [] },
      { id: "cultivation", y: 1830, opts: [] },
    ],
    REALM_CARDS: [
      { id: "nw1628-aceh", text: "word reaches the court", opts: [] },
      { id: "te1606-gowa", text: "the Company asks", opts: [] },
    ],
    realmChoiceFrom: (row) => {
      seen.push(["realm-note", row.id]);
      return { choice: { cid: row.id, opts: [] } };
    },
    realmEndCard: () => {
      seen.push(["realm-end"]);
      return c.realmEndGone ? null : { choice: { cid: "realm-end", opts: [] } };
    },
    waitingCard: () => {
      seen.push(["waiting"]);
      return { cid: "waiting", opts: [] };
    },
    expeditionCard: () => {
      seen.push(["expedition"]);
      return { choice: { cid: "expedition", opts: [] } };
    },
    KINGDOMS: [
      {
        id: "gowa",
        vassal: { text: "the Bungaya settlement", src: "x", accept: "Sign" },
      },
      { id: "srivijaya" },
    ],
    vassalCard: (K) => {
      seen.push(["vassal", K.id]);
      return K.vassal ? { choice: { cid: "vassal:" + K.id, opts: [] } } : null;
    },
    modernCardFrom: (row) => {
      seen.push(["modern", row.id]);
      return { cid: row.id, opts: [] };
    },
    DIPLO_CARDS: {
      war: [{ id: "linggadjati", opts: [] }],
      modern: [{ id: "asean1967", opts: [] }],
    },
    diploChoiceFrom: (row) => {
      seen.push(["diplo", row.id]);
      return { choice: { cid: row.id, opts: [] } };
    },
    REGIONAL_CARDS: [{ id: "afc1969", opts: [] }],
    regionalChoiceFrom: (row) => {
      seen.push(["regional", row.id]);
      return { choice: { cid: row.id, opts: [] } };
    },
    antReportCard: (A, k) => {
      seen.push(["ant-rep", k]);
      return { cid: "ant_rep" + k, opts: [] };
    },
    antLostCard: (A, k) => {
      seen.push(["ant-lost", k]);
      return { cid: "ant_lost" + k, opts: [] };
    },
    antOfferCard: (A, cid) => {
      seen.push(["ant-offer", cid]);
      return { cid: cid, opts: [] };
    },
    shipCard: () => {
      seen.push(["ship-card"]);
      return { cid: "ship_77", opts: [] };
    },
    farConflictCard: () => {
      seen.push(["far-card"]);
      return c && c.farCid ? { cid: c.farCid, opts: [] } : null;
    },
    openingCard: () => {
      seen.push(["opening-card"]);
      return { cid: "opening:3", opts: [] };
    },
    RESIST: [{ id: "pattimura", name: "Pattimura" }],
    resistChoiceFrom: (c) => {
      seen.push(["resist", c.id]);
      return { choice: { cid: c.id, opts: [] } };
    },
    SHOCKS: [
      [1257, "the Samalas eruption", () => undefined, [["Share the grain"]]],
      [1902, "a shock with no card", () => undefined],
    ],
    shockChoiceFrom: (s) => {
      seen.push(["shock", s[0]]);
      return { cid: "shock:" + s[0], opts: [] };
    },
    CCARDS: [[1602, "c1602", "deliver", "the company is chartered"]],
    colonialChoiceFrom: (c) => {
      seen.push(["colonial", c[1]]);
      return { cid: c[1], opts: [] };
    },
    warSteps: () => [
      { front: "military" },
      { front: "diplomatic" },
      { front: "home" },
    ],
    warChoiceFrom: (st) => {
      seen.push(["war", st.front]);
      return { choice: { cid: "war:" + st.front, opts: [] } };
    },
    warRegroupChoiceFrom: () => {
      seen.push(["war-regroup"]);
      return { cid: "war-regroup", opts: [] };
    },
    warTalksChoiceFrom: () => {
      seen.push(["war-talks"]);
      return { cid: "war:talks", opts: [] };
    },
    warProclaimChoiceFrom: () => {
      seen.push(["war-proclaim"]);
      return { cid: "war:proclamation", opts: [] };
    },
    warNoWaitChoiceFrom: () => {
      seen.push(["war-nowait"]);
      return { cid: "war:nowait", opts: [] };
    },
    allianceChoiceFrom: () => {
      seen.push(["alliance"]);
      return { choice: { cid: "outside:alliance", opts: [] } };
    },
    earlyPool: () => [
      () => "a plain event",
      { choice: { cid: "early:harbor-masters", opts: [] } },
    ],
    outsideNow: () => ({ choice: { cid: "capital-seat", opts: [] } }),
    BMOMENTS: [[1950, "b1950", "the federal states dissolve"]],
    budgetCardFrom: (b) => {
      seen.push(["budget", b[1]]);
      return { cid: b[1], opts: [] };
    },
    famPlanCard: () => {
      seen.push(["fam-plan"]);
      return { cid: "fam-plan-1970", opts: [] };
    },
    dissolvedChoiceFrom: () => {
      seen.push(["dissolved"]);
      return { choice: { cid: "outside:dissolved", opts: [] } };
    },
    pajLakeChoiceFrom: () => {
      seen.push(["paj-lake"]);
      return { choice: { cid: "outside:paj-lake", opts: [] } };
    },
    pajBubatChoiceFrom: () => {
      seen.push(["paj-bubat"]);
      return { choice: { cid: "outside:paj-bubat", opts: [] } };
    },
    colonialCard: (kind) => {
      seen.push(["colonial-card", kind]);
      return { cid: "colonial-" + kind, opts: [] };
    },
  });
  vm.runInContext(source(FILE) + ";this.api={cardRebuild,cardLive};", c, {
    filename: FILE,
  });
  return {
    cardRebuild: c.api.cardRebuild,
    cardLive: c.api.cardLive,
    seen,
    ctx: c,
  };
};

const tests = (t) => {
  t(
    "a card out of a save is built again, so its options can be answered",
    () => {
      const { cardLive, ctx } = api();
      // A save is JSON, and JSON cannot hold the function an option answers with, so the card the
      // state carried back has the labels and nothing to run.
      ctx.lossCardFor = () => ({
        cid: "loss:hunger:Gowa",
        text: "Gowa is going its own way",
        opts: [
          ["Keep it", () => "kept"],
          ["Let it go", () => "let go"],
        ],
      });
      const dead = {
        cid: "loss:hunger:Gowa",
        text: "Gowa is going its own way",
        opts: [
          ["Keep it", null],
          ["Let it go", null],
        ],
      };
      const live = cardLive(dead);
      assert.strictEqual(
        typeof live.opts[0][1],
        "function",
        "the handler is still missing",
      );
      assert.strictEqual(live.opts[0][1](), "kept");
      assert.strictEqual(live.opts[0][0], "Keep it", "the label moved");
      assert.strictEqual(
        live.opts[1][1](),
        "let go",
        "the second label's handler does not answer",
      );
    },
  );

  t("a card whose options carry their handlers is served as it is", () => {
    const { cardLive } = api();
    const card = { cid: "loss:hunger:Gowa", opts: [["Keep it", () => "kept"]] };
    assert.strictEqual(cardLive(card), card);
    assert.strictEqual(
      card.opts[0][1](),
      "kept",
      "the handler does not answer",
    );
  });

  // This used to assert the card came back exactly as it went in. That was the hole: a card whose
  // options hold no function reached choose() looking answerable, and the first press threw an
  // uncaught TypeError that could not name the card (bombadil: Save, Load, Load file). A card the
  // load path cannot make answerable is now refused, and the refusal names it.
  t("a card nothing can rebuild is refused by name, not served", () => {
    const { cardLive, ctx } = api();
    const card = { cid: "no-such-card", opts: [["Keep it", null]] };
    assert.strictEqual(
      cardLive(card),
      null,
      "a card with no builder was handed to the page anyway",
    );
    // The array was built inside the context's own realm, so it is read back as plain data.
    assert.strictEqual(
      JSON.stringify(ctx.G.unanswerableCards),
      JSON.stringify(["no-such-card"]),
      "the refused card was not named",
    );
  });

  t(
    "a rebuild that answers with an option to run nothing is refused too",
    () => {
      const { cardLive, ctx } = api();
      ctx.lossCardFor = () => ({
        cid: "loss:hunger:Gowa",
        opts: [["Keep it", keepIt]],
      });
      // The save carries two options and the rebuild answers one: the index the player pressed would
      // land on nothing, so the card is refused rather than served half-built.
      const card = {
        cid: "loss:hunger:Gowa",
        opts: [
          ["Keep it", null],
          ["Let it go", null],
        ],
      };
      assert.strictEqual(cardLive(card), null);
      assert.strictEqual(
        JSON.stringify(ctx.G.unanswerableCards),
        JSON.stringify(["loss:hunger:Gowa"]),
      );
    },
  );

  // The property that keeps the class closed: whatever a save carries, loading it either gives a
  // card whose every option can be run, or gives no card and names the id. There is no third
  // outcome where the page holds a card that throws on its first press.
  t(
    "every literal card id the draw path stamps loads answerable or is refused by name",
    () => {
      const dir = path.join(__dirname, "..", "site");
      const cids = new Set();
      for (const f of require("fs").readdirSync(dir))
        if (f.endsWith(".js")) {
          const src = require("fs").readFileSync(path.join(dir, f), "utf8");
          for (const m of src.matchAll(/cid:\s*"([^"]+)"/g)) cids.add(m[1]);
        }
      assert.ok(cids.size >= 20, "the sweep found only " + cids.size + " ids");
      const { cardLive, ctx } = api();
      // No literal id in this tree is answerable from the state as it starts: every family's
      // builder here answers with no options, so the sweep would only ever see refusals. One
      // family is registered for it, so the property is asked for both of its outcomes.
      ctx.lossCardFor = () => ({
        cid: "loss:hunger:Gowa",
        opts: [
          ["Keep it", keepIt],
          ["Let it go", letItGo],
        ],
      });
      cids.add("loss:hunger:Gowa");
      const refused = [];
      for (const cid of cids) {
        // A save is JSON: the labels survive, the handlers do not.
        const saved = JSON.parse(
          JSON.stringify({
            cid,
            text: "a card",
            opts: [
              ["Keep it", keepIt],
              ["Let it go", letItGo],
            ],
          }),
        );
        const live = cardLive(saved);
        if (live === null) {
          refused.push(cid);
          continue;
        }
        for (const o of live.opts)
          assert.strictEqual(
            typeof o[1],
            "function",
            cid + " loaded with an option nothing can run",
          );
      }
      // The list is the one cardLive itself creates before it refuses, so a refusal that did not
      // name its id would be a failure here rather than a pass on an empty list.
      for (const cid of refused)
        assert.ok(
          ctx.G.unanswerableCards.includes(cid),
          cid + " was refused without being named",
        );
    },
  );

  t(
    "a card built at runtime loads answerable when its builder is registered",
    () => {
      const { cardLive, ctx } = api();
      // The rebuild answers the same number of options, each with something to run: the load path
      // must keep it, and every option must be callable.
      ctx.lossCardFor = () => ({
        cid: "loss:hunger:Gowa",
        opts: [
          ["Keep it", keepIt],
          ["Let it go", letItGo],
        ],
      });
      const saved = JSON.parse(
        JSON.stringify({
          cid: "loss:hunger:Gowa",
          opts: [
            ["Keep it", keepIt],
            ["Let it go", letItGo],
          ],
        }),
      );
      const live = cardLive(saved);
      assert.ok(live, "a registered family was refused");
      assert.strictEqual(live.opts.length, 2);
      assert.strictEqual(live.opts[0][1](), "kept");
      assert.strictEqual(live.opts[1][1](), "let go");
    },
  );

  t(
    "nothing at all, and a card with no options, come back as they went in",
    () => {
      const { cardLive } = api();
      assert.strictEqual(cardLive(null), null);
      const noOpts = { cid: "waiting" };
      assert.strictEqual(cardLive(noOpts), noOpts);
    },
  );

  t("the expedition card is rebuilt from the serving path", () => {
    const { cardRebuild, seen } = api();
    const card = cardRebuild("expedition");
    assert.ok(card, "the builder answered nothing");
    assert.strictEqual(card.cid, "expedition");
    assert.deepStrictEqual(seen, [["expedition"]]);
  });

  t("the expedition builder answers nothing when the card cannot open", () => {
    const { cardRebuild, ctx } = api();
    ctx.expeditionCard = () => null;
    assert.strictEqual(
      cardRebuild("expedition"),
      null,
      "a builder that answered with no card still returned one",
    );
  });

  t("a card with no id at all is refused and named as nothing", () => {
    // A card the save carried without an id cannot be rebuilt, and there is no name to report it
    // by: it is refused, and the list says so with the empty name rather than leaving the slot out.
    const { cardLive, ctx } = api();
    assert.strictEqual(cardLive({ opts: [["Keep it", null]] }), null);
    assert.strictEqual(
      JSON.stringify(ctx.G.unanswerableCards),
      JSON.stringify([""]),
    );
  });

  t("two refused cards are both named, in one context", () => {
    const { cardLive, ctx } = api();
    cardLive({ cid: "no-such-card", opts: [["Keep it", null]] });
    cardLive({ cid: "also-no-such-card", opts: [["Keep it", null]] });
    assert.strictEqual(
      JSON.stringify(ctx.G.unanswerableCards),
      JSON.stringify(["no-such-card", "also-no-such-card"]),
    );
  });

  t("a card is rebuilt from the id a save carries", () => {
    const { cardRebuild, seen } = api();
    const card = cardRebuild("loss:hunger:Gowa");
    assert.strictEqual(card.cid, "loss:hunger:Gowa");
    assert.deepStrictEqual(seen, [["loss", "hunger", "Gowa"]]);
  });

  t("a loss card is rebuilt against the town the id names", () => {
    const { cardRebuild, seen } = api();
    cardRebuild("loss:unrest:Tallo");
    assert.deepStrictEqual(
      seen,
      [["loss", "unrest", "Tallo"]],
      "the wrong town",
    );
  });

  t("a town asking to come back is rebuilt from the loss state", () => {
    const { cardRebuild, seen } = api();
    const card = cardRebuild("loss-back");
    assert.strictEqual(card.cid, "loss-back");
    assert.deepStrictEqual(seen, [["loss-back", "Maros"]]);
  });

  t("a modern card is rebuilt from its own row", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("padri").cid, "padri");
    assert.deepStrictEqual(seen, [["modern", "padri"]]);
  });

  t("a dated realm card is rebuilt from the row its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("nw1628-aceh").cid, "nw1628-aceh");
    assert.deepStrictEqual(seen, [["realm-note", "nw1628-aceh"]]);
  });

  t("a realm card id no row answers comes back empty", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("nw9999-nowhere"), null);
    assert.deepStrictEqual(seen, []);
  });

  t("the realm's end card is rebuilt as itself while it is still due", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("realm-end").cid, "realm-end");
    assert.deepStrictEqual(seen, [["realm-end"]]);
  });

  t("a realm that has already ended answers no end card at all", () => {
    const a = api();
    a.ctx.realmEndGone = true;
    assert.strictEqual(a.cardRebuild("realm-end"), null);
  });

  t("a vassalage card is rebuilt from the realm its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("vassal:gowa").cid, "vassal:gowa");
    assert.deepStrictEqual(seen, [["vassal", "gowa"]]);
  });

  t("a realm whose record has no vassalage answers no vassalage card", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("vassal:srivijaya"), null);
    assert.deepStrictEqual(
      seen,
      [],
      "a realm with no vassalage calls no builder",
    );
  });

  t("the waiting card is rebuilt as itself, with no state to read", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("waiting").cid, "waiting");
    assert.deepStrictEqual(seen, [["waiting"]]);
  });

  t("a diplomatic card is rebuilt from the row its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("asean1967").cid, "asean1967");
    assert.deepStrictEqual(seen, [["diplo", "asean1967"]]);
  });

  t(
    "a far shore's card is rebuilt from its id, and only when it is that card",
    () => {
      const { cardRebuild, seen, ctx } = api();
      ctx.farCid = "farhold_123";
      assert.strictEqual(cardRebuild("farhold_123").cid, "farhold_123");
      assert.strictEqual(
        cardRebuild("farhold_124"),
        null,
        "a different tile is not this card",
      );
      ctx.farCid = "farhold_unknown_9";
      assert.strictEqual(
        cardRebuild("farhold_unknown_9").cid,
        "farhold_unknown_9",
      );
      ctx.farCid = null;
      assert.strictEqual(
        cardRebuild("farhold_125"),
        null,
        "no card waiting answers nothing",
      );
      assert.strictEqual(
        cardRebuild("farhold_"),
        null,
        "an id with no tile names no card",
      );
      assert.deepStrictEqual(seen, [
        ["far-card"],
        ["far-card"],
        ["far-card"],
        ["far-card"],
      ]);
    },
  );

  t("a ship's card is rebuilt from the ship's own id", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("ship_77").cid, "ship_77");
    assert.strictEqual(
      cardRebuild("ship_78"),
      null,
      "a different ship is not this card",
    );
    assert.deepStrictEqual(seen, [["ship-card"], ["ship-card"]]);
  });

  t("an opening card is rebuilt from its step, and nothing else is", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("opening:3").cid, "opening:3");
    assert.strictEqual(
      cardRebuild("opening:4"),
      null,
      "a different step is not this card",
    );
    assert.strictEqual(
      cardRebuild("opener:3"),
      null,
      "an id that is not an opening asks nothing",
    );
    assert.deepStrictEqual(seen, [["opening-card"], ["opening-card"]]);
  });

  t("a regional card is rebuilt from the row its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("afc1969").cid, "afc1969");
    assert.deepStrictEqual(seen, [["regional", "afc1969"]]);
  });

  t(
    "a report from the southern station is rebuilt for the report its id names",
    () => {
      const { cardRebuild, seen, ctx } = api();
      ctx.G.ant = { st: "station", k: 4 };
      assert.strictEqual(cardRebuild("ant_rep3").cid, "ant_rep3");
      assert.deepStrictEqual(seen, [["ant-rep", 3]]);
    },
  );

  t("a winter check is rebuilt for the check its id names", () => {
    const { cardRebuild, seen, ctx } = api();
    ctx.G.ant = { st: "station", k: 4 };
    assert.strictEqual(cardRebuild("ant_lost2").cid, "ant_lost2");
    assert.deepStrictEqual(seen, [["ant-lost", 2]]);
  });

  t("the station's offer is rebuilt from the year its id names", () => {
    const { cardRebuild, seen, ctx } = api();
    ctx.G.ant = { st: "lost", k: 0 };
    assert.strictEqual(cardRebuild("ant_offer2007").cid, "ant_offer2007");
    assert.deepStrictEqual(seen, [["ant-offer", "ant_offer2007"]]);
  });

  t("a station card with no station in the save comes back empty", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("ant_rep3"), null);
    assert.deepStrictEqual(seen, [], "a save with no station called a builder");
  });

  t("a resist card is rebuilt from the row its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("pattimura").cid, "pattimura");
    assert.deepStrictEqual(seen, [["resist", "pattimura"]]);
  });

  t("a dated shock is rebuilt from the year its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("shock:1257").cid, "shock:1257");
    assert.deepStrictEqual(seen, [["shock", 1257]]);
  });

  t("a shock that never became a card answers nothing", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("shock:1902"), null);
    assert.deepStrictEqual(seen, []);
  });

  t(
    "a colonial card is rebuilt from its row, and the villages card as itself",
    () => {
      const { cardRebuild, seen } = api();
      assert.strictEqual(cardRebuild("c1602").cid, "c1602");
      assert.strictEqual(cardRebuild("colonial-food").cid, "colonial-food");
      assert.deepStrictEqual(seen, [
        ["colonial", "c1602"],
        ["colonial-card", "food"],
      ]);
    },
  );

  t("a struggle round is rebuilt for the front its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("war:home").cid, "war:home");
    assert.deepStrictEqual(seen, [["war", "home"]]);
  });

  t("a lost round's regroup card is rebuilt as itself", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("war-regroup").cid, "war-regroup");
    assert.deepStrictEqual(seen, [["war-regroup"]]);
  });

  t("a budget moment is rebuilt from the row its id names", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("b1950").cid, "b1950");
    assert.deepStrictEqual(seen, [["budget", "b1950"]]);
  });

  t("the family-planning card is rebuilt as itself", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("fam-plan-1970").cid, "fam-plan-1970");
    assert.deepStrictEqual(seen, [["fam-plan"]]);
  });

  t(
    "the company's dissolution and Pajajaran's lake are rebuilt as themselves",
    () => {
      const { cardRebuild, seen } = api();
      assert.strictEqual(
        cardRebuild("outside:dissolved").cid,
        "outside:dissolved",
      );
      assert.strictEqual(
        cardRebuild("outside:paj-lake").cid,
        "outside:paj-lake",
      );
      assert.deepStrictEqual(seen, [["dissolved"], ["paj-lake"]]);
    },
  );

  t("the struggle's opening cards are rebuilt as themselves", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("war:talks").cid, "war:talks");
    assert.strictEqual(cardRebuild("war:proclamation").cid, "war:proclamation");
    assert.strictEqual(cardRebuild("war:nowait").cid, "war:nowait");
    assert.deepStrictEqual(seen, [
      ["war-talks"],
      ["war-proclaim"],
      ["war-nowait"],
    ]);
  });

  t("the company's alliance offer is rebuilt as itself", () => {
    const { cardRebuild, seen } = api();
    assert.strictEqual(cardRebuild("outside:alliance").cid, "outside:alliance");
    assert.deepStrictEqual(seen, [["alliance"]]);
  });

  t(
    "an early-pool card is rebuilt from the pool the serving path builds",
    () => {
      const { cardRebuild } = api();
      assert.strictEqual(
        cardRebuild("early:harbor-masters").cid,
        "early:harbor-masters",
      );
      assert.strictEqual(cardRebuild("early:no-such-card"), null);
    },
  );

  t("an entry card is rebuilt from the route that serves it", () => {
    const { cardRebuild } = api();
    assert.strictEqual(cardRebuild("capital-seat").cid, "capital-seat");
    assert.strictEqual(
      cardRebuild("split-entry"),
      null,
      "a card the route does not serve is not rebuilt",
    );
  });

  t(
    "an id nothing answers comes back empty, so a broken file can be refused",
    () => {
      const { cardRebuild, seen } = api();
      assert.strictEqual(cardRebuild("no-such-card"), null);
      assert.strictEqual(cardRebuild("loss:hunger:Nowhere"), null);
      assert.strictEqual(cardRebuild(""), null);
      assert.strictEqual(cardRebuild(null), null);
      assert.deepStrictEqual(seen, [], "a miss still called a builder");
    },
  );

  t("every fixture in the context answers what it is asked for", () => {
    const { ctx } = api({ G: { loss: undefined } });
    assert.deepStrictEqual(
      ctx.lossState(),
      {},
      "a state with no loss does not come back empty",
    );
    assert.strictEqual(
      ctx.vassalCard({ id: "srivijaya" }),
      null,
      "a realm with no vassal offer was given a card",
    );
    assert.strictEqual(
      ctx.earlyPool()[0](),
      "a plain event",
      "the plain event in the early pool does not read",
    );
    assert.strictEqual(
      ctx.SHOCKS[0][2](),
      undefined,
      "a shock's own builder is not the fixture's",
    );
    assert.strictEqual(
      ctx.SHOCKS[1][2](),
      undefined,
      "the shock with no card built one",
    );
  });

  t("the runner names a test that throws, and counts it", () => {
    const said = [];
    const failed = run(
      (inner) =>
        inner("a test that throws on purpose", () => {
          throw new Error("deliberate");
        }),
      (l) => said.push(l),
    );
    assert.strictEqual(failed, 1, "a test that throws was not counted");
    assert.strictEqual(
      said[0],
      "FAIL a test that throws on purpose\n     deliberate",
      "a test that throws was not named",
    );
    assert.strictEqual(exitCode(0), 0, "a clean run does not exit 0");
    assert.strictEqual(exitCode(2), 1, "a failed run does not exit 1");
  });
};

/**
 * Run the tests, naming each one and counting the ones that threw.
 * @param {(t: Function) => void} suite the tests to run
 * @param {Function} log where to print
 * @returns {number} how many tests failed
 */
function run(suite, log = console.log) {
  let failed = 0;
  const t = (name, fn) => {
    try {
      fn();
      log("ok   " + name);
    } catch (e) {
      failed++;
      log("FAIL " + name + "\n     " + e.message);
    }
  };
  suite(t);
  return failed;
}

/** The exit code a run with this many failures ends with. */
const exitCode = (failed) => (failed ? 1 : 0);

module.exports = { tests, run, exitCode, api };
if (require.main === module) {
  process.exit(exitCode(run(tests)));
}
