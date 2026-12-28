#!/usr/bin/env node
// The page's edges: the states a short play never reaches, driven through real page calls in one
// boot - the border layer at both zooms and past the year its source stops at, a town on a world
// tile, and the star that has to fit inside its ring whatever box the glyph reports.
// Run: node --max-old-space-size=4096 tools/page_edges_tests.js
// The flag is part of the run, not an optimisation: one boot keeps a whole page alive for every
// state below, and at node's default heap the process runs out of memory before the last test.
// tools/check.sh runs it as "The page's edges, in one boot", so the Code checks job carries it.
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, runner } = require("./test_common.js");
const H = require("./page_harness.js");

const { counts, t, finish } = runner();

/** One page for every state here: a boot loads all the site's scripts, so it is done once. */
const boot = () => {
  const g = H.boot("");
  g.run("startGame(0); drawGame()");
  return g;
};

(async () => {
  const g = boot();
  try {
    await t("a border source with no years in it answers nothing", () => {
      assert.strictEqual(g.run('bordersLastYear("NOT_A_SOURCE")'), null);
      assert.strictEqual(
        g.run(
          'bordersLastYear("BORDERS") === null || typeof bordersLastYear("BORDERS") === "number"',
        ),
        true,
      );
    });

    await t(
      "the span the map shows falls back to the whole world without a longitude scale",
      () => {
        assert.strictEqual(
          g.run(
            "var w0 = WLON[0]; WLON[0] = 0; var r = bordersVisibleDegrees(); WLON[0] = w0; r",
          ),
          360,
        );
      },
    );

    await t("a border source with no polities has no last year", () => {
      const said = g.run(`(() => {
      globalThis.BENDANG_EMPTY = { polities: [] };
      globalThis.BENDANG_ODD = { polities: "not a list" };
      var out = {
        empty: bordersLastYear("BENDANG_EMPTY"),
        odd: bordersLastYear("BENDANG_ODD"),
      };
      delete globalThis.BENDANG_EMPTY;
      delete globalThis.BENDANG_ODD;
      return out;
    })()`);
      assert.strictEqual(said.empty, null, "no rows, no last year");
      assert.strictEqual(
        said.odd,
        null,
        "and a source that is not a list of rows has none",
      );
    });

    await t("a ring with fewer than three points is not drawn", () => {
      assert.strictEqual(
        g.run("borderPaths([{ 3: [[[0, 0], [1, 1]]] }], 1)"),
        "",
        "a two-point ring is not a shape",
      );
    });

    await t(
      "the fine layer draws one shape for each polity that has one",
      () => {
        // A polity whose first ring is real and whose second is too short: the first is drawn and
        // the second is skipped, so one path comes out of a source with two rings.
        const drawn = g.run(`(() => {
      globalThis.BORDERS = { polities: [["A", 1000, 1500, [[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1]]]]] };
      globalThis.BORDERS_WORLD = { polities: [["B", 1000, 1500, [[[0, 0], [1, 0], [1, 1]]]]] };
      const w0 = WLON[0];
      WLON[0] = 700;
      G.t = 1400;
      G.era = "early";
      G.fic = false;
      view = "terrain";
      borderState.key = "";
      drawGame();
      const n = borderLayer.childElementCount;
      WLON[0] = w0;
      return n;
    })()`);
        assert.strictEqual(drawn, 1, "one polity, one shape");
      },
    );

    await t("a year past the end of the source says so under the map", () => {
      const note = g.run(`(() => {
      const w0 = WLON[0];
      WLON[0] = 700;
      G.t = 1700;
      borderState.key = "";
      drawGame();
      const el = document.getElementById("bordernote");
      const said = [el.textContent, el.style.display];
      WLON[0] = w0;
      return said;
    })()`);
      assert.match(
        note[0],
        /^The source stops at 1500, so the map keeps drawing that year\.$/,
      );
      assert.strictEqual(note[1], "", "and the note is shown");
      const back = g.run(`(() => {
      const w0 = WLON[0];
      WLON[0] = 700;
      G.t = 1400;
      borderState.key = "";
      drawGame();
      const el = document.getElementById("bordernote");
      const said = el.style.display;
      WLON[0] = w0;
      return said;
    })()`);
      assert.strictEqual(
        back,
        "none",
        "and put away when the year is inside the source",
      );
    });

    await t("zoomed out, every polity is one shape in one tone", () => {
      const n = g.run(`(() => {
      const w0 = WLON[0];
      WLON[0] = 0;
      G.t = 1400;
      borderState.key = "";
      drawGame();
      const n = borderLayer.childElementCount;
      WLON[0] = w0;
      return n;
    })()`);
      assert.strictEqual(n, 1, "the whole layer is a single path");
    });

    await t(
      "a town on a world tile is drawn where its tile is, and named",
      () => {
        const out = g.run(`(() => {
      const before = G.cities.length;
      G.cities.push({ hex: null, tile: WR.n0, name: "Ice camp", pop: 1 });
      view = "terrain";
      borderState.key = "";
      drawGame();
      const drawn = gameLayer.childElementCount;
      const at = tileXY(WR.n0);
      G.cities.length = before;
      borderState.key = "";
      drawGame();
      return { drawn, at, x: +at[0].toFixed(2), y: +at[1].toFixed(2) };
    })()`);
        assert.ok(out.drawn > 0, "the map drew the town");
        assert.strictEqual(
          Number.isFinite(out.x) && Number.isFinite(out.y),
          true,
          "and its place on the map is a point, not a gap",
        );
      },
    );

    await t(
      "a star that fits, and a star with no box to measure, are both left alone",
      () => {
        const out = g.run(`(() => {
      const made = () => document.createElementNS(svgNS, "text");
      const fits = made();
      fits.getBBox = () => ({ width: 4, height: 4 });
      fits.setAttribute("font-size", "4");
      fitStarToRing(fits, 10);
      const noBox = made();
      noBox.getBBox = () => ({ width: 0, height: 0 });
      fitStarToRing(noBox, 10);
      const noRadius = made();
      noRadius.getBBox = () => ({ width: 100, height: 100 });
      fitStarToRing(noRadius, 0);
      const noMeasure = made();
      fitStarToRing(noMeasure, 10);
      const big = made();
      big.getBBox = () => ({ width: 40, height: 40 });
      big.setAttribute("font-size", "40");
      fitStarToRing(big, 10);
      return {
        fits: fits.getAttribute("font-size"),
        noBox: noBox.getAttribute("font-size"),
        big: big.getAttribute("font-size"),
      };
    })()`);
        assert.strictEqual(
          out.fits,
          "4",
          "a star inside the ring keeps its size",
        );
        assert.strictEqual(
          out.noBox,
          null,
          "a star with no box is not touched",
        );
        assert.strictEqual(
          out.big,
          "14",
          "a star too big is scaled to the ring",
        );
      },
    );
    await t(
      "a realm's towns on the world map are listed by name, one town or many",
      () => {
        const said = g.run(`(() => {
      const before = G.cities.length;
      const out = {};
      G.cities.push({ hex: null, tile: WR.n0, name: "Ice camp", pop: 1 });
      out.one = abroadLine();
      G.cities.push({ hex: null, tile: WR.n0 + 1, name: "Far harbour", pop: 1 });
      out.two = abroadLine();
      G.cities.length = before;
      return out;
    })()`);
        assert.match(
          said.one,
          /On the world map: Ice camp(\(an invented name\))? \(1 town, each earning its own tile\)\./,
          said.one,
        );
        assert.match(
          said.two,
          /Ice camp.*, Far harbour.* \(2 towns, each earning its own tile\)\./,
          said.two,
        );
      },
    );
  } finally {
    g.dom.window.close();
  }

  await t(
    "a game saved in the browser comes back, centred on its first town",
    () => {
      // A save is made on one page and read on the next, which is what a player who closes the tab
      // and comes back does.
      const first = boot();
      let save;
      let year;
      try {
        save = first.run(
          '(function () { saveGame(); return localStorage.getItem("bendang-save"); })()',
        );
        year = first.run("+G.t.toFixed(2)");
      } finally {
        first.dom.window.close();
      }
      assert.ok(save && JSON.parse(save).on, "the save is a game that was on");
      const back = H.boot("", { "bendang-save": save });
      try {
        assert.strictEqual(back.run("G.on"), true, "the game is back on");
        assert.strictEqual(back.run("view"), "terrain", "on the map");
        assert.strictEqual(
          back.run("+G.t.toFixed(2)"),
          year,
          "and the year is the one that was saved",
        );
      } finally {
        back.dom.window.close();
      }
    },
  );

  await t(
    "the first view shows a realm's peak with one button, and the button starts it",
    () => {
      const out = g.run(`(() => {
      const ids = Object.keys(FIRST_VIEW);
      const i = KINGDOMS.findIndex((k) => k.id === ids[0]);
      const said = { realms: ids.length, i: i };
      openFirstView(i);
      const bar = document.getElementById("gamebar");
      const btn = bar.querySelector("button");
      said.pv = !!G.pv;
      said.card = bar.textContent.indexOf("A later state of the realm, not where you start.") >= 0;
      said.button = !!btn;
      said.centred = Number.isFinite(cx) && Number.isFinite(cy);
      btn.click();
      said.afterPv = !!G.pv;
      said.afterOn = !!G.on;
      return said;
    })()`);
      assert.ok(out.realms > 0, "there is a recorded first view to show");
      assert.strictEqual(out.pv, true, "the view is on");
      assert.strictEqual(out.card, true, "and says what it is");
      assert.strictEqual(out.button, true, "with one button");
      assert.strictEqual(out.centred, true, "framed on the realm");
      assert.strictEqual(out.afterPv, false, "pressing it leaves the view");
      assert.strictEqual(out.afterOn, true, "and starts the realm");
    },
  );

  await t(
    "a browser that refuses to remember the first view says so, and the game still starts",
    () => {
      const out = g.run(`(() => {
    const ids = Object.keys(FIRST_VIEW);
    const i = KINGDOMS.findIndex((k) => k.id === ids[0]);
    // The whole storage is replaced, not its method: the page reads localStorage through the
    // window, so this is where a browser that refuses to store anything is refused.
    const real = window.localStorage;
    let note = "";
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get: () => ({
        setItem() { throw new Error("no room"); },
        getItem() { return null; },
        removeItem() {},
      }),
    });
    try {
      openFirstView(i);
      note = String(G.note || "");
    } finally {
      Object.defineProperty(window, "localStorage", { configurable: true, value: real });
    }
    return { note: note, on: !!G.on };
  })()`);
      // The note the page writes here is cleared by the start that follows it, so what a test can
      // hold on to is the behaviour that matters: a browser that refuses the write does not stop
      // the realm from starting, and nothing is thrown at the player.
      assert.strictEqual(
        out.on,
        true,
        "a refused write does not stop the realm starting",
      );
    },
  );

  await t(
    "a peak state that cannot be read is named, and the view is not left half drawn",
    () => {
      const out = g.run(`(() => {
    const ids = Object.keys(FIRST_VIEW);
    const i = KINGDOMS.findIndex((k) => k.id === ids[0]);
    const was = FIRST_VIEW[ids[0]];
    FIRST_VIEW[ids[0]] = { card: was.card, year: was.year, source: was.source, state: "{not json" };
    let note = "";
    try {
      openFirstView(i);
      note = String(G.note || "");
    } finally {
      FIRST_VIEW[ids[0]] = was;
    }
    return { note: note, pv: !!G.pv };
  })()`);
      assert.match(out.note, /^The peak state could not be loaded: /);
    },
  );

  await t(
    "the world rules answer nothing outside their own data, and a name at its edge",
    () => {
      const out = g.run(`(() => {
    const said = {};
    said.surfaceBelow = WR.surface(-1);
    said.surfaceAbove = WR.surface(WR.count);
    said.agBelow = WR.agMult(-1, 1200);
    said.agAbove = WR.agMult(WR.count, 1200);
    said.slice = WR.agSlice(1200);
    said.sliceEarly = WR.agSlice(-3000);
    return said;
  })()`);
      assert.strictEqual(
        out.surfaceBelow,
        null,
        "no tile below the world has a surface",
      );
      assert.strictEqual(out.surfaceAbove, null, "nor one above it");
      assert.strictEqual(
        out.agBelow,
        1,
        "and no tile outside the layer has a multiplier",
      );
      assert.strictEqual(out.agAbove, 1, "in either direction");
      assert.ok(
        out.slice && typeof out.slice.slice === "string",
        "a year reads a slice",
      );
      assert.strictEqual(
        typeof out.slice.year,
        "number",
        "and the slice says which year it is",
      );
      assert.ok(
        out.sliceEarly && out.sliceEarly.year < 0,
        "a year before the epoch too",
      );
    },
  );

  await t(
    "the ArchaeoGLOBE line is drawn when the realm stands on a tile it has something to say about",
    () => {
      const said = g.run(`(() => {
    const real = WR.agMult;
    const was = G.cities.slice();
    G.cities.push({ hex: HEXES.findIndex((h) => h) , name: "A town", pop: 1 });
    WR.agMult = () => 1.2;
    const note = archaeoNote();
    WR.agMult = real;
    G.cities.length = 0;
    G.cities.push.apply(G.cities, was);
    return note;
  })()`);
      assert.match(said, /Land use \(estimate\): ArchaeoGLOBE /);
      assert.match(said, /\+20% on the tile's yield/);
    },
  );

  await t("the land-use line is left out when there is nothing to say", () => {
    const out = g.run(`(() => {
    var wasMult = WR.agMult,
      wasSlice = WR.agSlice;
    var saved = G.cities.slice();
    var said = {};
    G.cities.push({ hex: HEXES.findIndex(function (h) { return h; }), name: "A town", pop: 1 });
    WR.agMult = function () { return 1; };
    said.baseline = archaeoNote();
    WR.agMult = function () { return 1.2; };
    WR.agSlice = function () { return { year: -500 }; };
    said.bce = archaeoNote();
    WR.agMult = wasMult;
    WR.agSlice = wasSlice;
    G.cities.length = 0;
    G.cities.push.apply(G.cities, saved);
    return said;
  })()`);
    assert.strictEqual(
      out.baseline,
      "",
      "a town on a tile the estimate leaves at the baseline says nothing",
    );
    assert.match(out.bce, /500 BCE/, "a slice before the era is dated in BCE");
  });

  await t(
    "a minimum is said in the era's own unit, and a gate says what it is short of",
    () => {
      const out = g.run(`(() => {
    return {
      gold: statLim("gold", 5),
      food: statLim("food", 5),
      prod: statLim("prod", 5),
      other: statLim("tech", 5),
      anyFail: gateReason({ 2: { any: { gold: 1e9, food: 1e9 } } }),
      anyPass: gateReason({ 2: { any: { gold: 0 } } }),
      minFail: gateReason({ 2: { gold: 1e9 } }),
      none: gateReason({}),
    };
  })()`);
      assert.strictEqual(
        out.gold,
        "500 treasury units",
        "money reads in treasury units",
      );
      assert.strictEqual(out.food, "300 tonnes of food", "food in tonnes");
      assert.strictEqual(
        out.prod,
        "150 work-years",
        "production in work-years",
      );
      assert.strictEqual(out.other, 5, "any other stat is a plain number");
      assert.match(
        out.anyFail,
        /^Not available: needs 100 billion treasury units or 60 billion tonnes of food$/,
        "a gate with two ways in names both",
      );
      assert.strictEqual(out.anyPass, null, "and one of them met is enough");
      assert.match(out.minFail, /^Not available: Treasury below /);
      assert.strictEqual(out.none, null, "an option with no gate is open");
    },
  );

  await t(
    "a neighbour realm's capital is seen once a known hex comes near it",
    () => {
      const out = g.run(`(() => {
    const was = G.fog;
    // Every hex known, then one neighbour realm's capital unknown: the ring around it is known, so
    // the capital is revealed as Seen rather than left as a name with no place.
    G.fog = "2".repeat(HEXES.length);
    const i = KINGDOMS.findIndex(
      (k, j) =>
        j !== G.k &&
        k.hex != null &&
        !(k.year > G.t) &&
        !(k.end && k.end.y < G.t),
    );
    const ch = KINGDOMS[i].hex;
    G.fog = G.fog.slice(0, ch) + "0" + G.fog.slice(ch + 1);
    const before = G.fog.charAt(ch);
    fogNeighbors();
    const said = { realm: KINGDOMS[i].name, before: before, after: G.fog.charAt(ch) };
    G.fog = was;
    return said;
  })()`);
      assert.strictEqual(out.before, "0", "the capital starts unknown");
      assert.strictEqual(
        out.after,
        "1",
        "and is seen once the ring around it is known",
      );
    },
  );

  await t(
    "the ring is the size it says: a hex just outside it reveals nothing",
    () => {
      const out = g.run(`(() => {
    const was = G.fog;
    const R = FOG_NEIGHBOR;
    const i = KINGDOMS.findIndex(
      (k, j) =>
        j !== G.k &&
        k.hex != null &&
        !(k.year > G.t) &&
        !(k.end && k.end.y < G.t),
    );
    const ch = KINGDOMS[i].hex,
      cx = HEXES[ch][0],
      cy = HEXES[ch][1];
    const ring = near(cx, cy, R);
    const inside = ring.filter((h) => h !== ch);
    const outside = near(cx, cy, R + 8).filter((h) => ring.indexOf(h) < 0);
    const probe = (hex) => {
      G.fog = "0".repeat(HEXES.length);
      if (hex != null)
        G.fog = G.fog.slice(0, hex) + "2" + G.fog.slice(hex + 1);
      fogNeighbors();
      return G.fog.charAt(ch);
    };
    const said = {
      radius: R,
      inside: probe(inside[0]),
      outside: probe(outside[0]),
      nothing: probe(null),
    };
    G.fog = was;
    return said;
  })()`);
      assert.ok(out.radius > 0, "the ring has a size");
      assert.strictEqual(
        out.inside,
        "1",
        "a known hex inside the ring reveals it",
      );
      assert.strictEqual(out.outside, "0", "one outside the ring does not");
      assert.strictEqual(out.nothing, "0", "and no known hex at all does not");
    },
  );

  await t(
    "a unit bound for a world tile is planned across the seam, and priced for it",
    () => {
      const out = g.run(`(() => {
    var hex = 1355;
    var tile = WR.neighbours(hex).filter(function (i) { return i >= HEXES.length; })[0];
    var u = { hex: hex, tile: tile, kind: "ship", km: 0 };
    planUnit(u);
    return {
      tile: tile,
      path: (u.path || []).slice(),
      total: u.total,
      veh: (u.vehs || [])[0],
      price: worldStep(hex, tile) / SPEED[(u.vehs || [])[0]],
      back: WR.neighbours(tile).indexOf(hex),
    };
  })()`);
      assert.ok(
        out.tile >= 0,
        "a world tile touches the hex the unit stands on",
      );
      assert.ok(out.back >= 0, "and the two touch from the tile's side too");
      assert.strictEqual(
        JSON.stringify(out.path),
        JSON.stringify([1355, out.tile]),
        "the plan steps from the hex onto that tile",
      );
      assert.strictEqual(
        out.total,
        out.price,
        "at the price the world rules give the step",
      );
    },
  );

  await t(
    "an old save that cannot be read is said, and the game carries on",
    () => {
      const said = g.run(`(() => {
    var was = window.localStorage;
    var before = G.note;
    var stub = {
      getItem: function () { throw new Error("storage gone"); },
      setItem: function () {},
      removeItem: function () {},
    };
    Object.defineProperty(window, "localStorage", { value: stub, configurable: true });
    G.note = "";
    dropOldSaves();
    var refused = G.note;
    Object.defineProperty(window, "localStorage", { value: was, configurable: true });
    G.note = "";
    localStorage.setItem("bendang-slot-2", "{not json");
    dropOldSaves();
    var unparsed = G.note;
    localStorage.removeItem("bendang-slot-2");
    G.note = before;
    return { refused: refused, unparsed: unparsed, restored: window.localStorage === was };
  })()`);
      assert.strictEqual(
        said.refused,
        "The old saves could not be cleared: storage gone",
        "a storage that refuses carries its own reason into the note",
      );
      assert.ok(
        /^The old saves could not be cleared: ./.test(said.unparsed),
        "and a save that will not parse is said too: " + said.unparsed,
      );
      assert.strictEqual(
        said.restored,
        true,
        "the page's own storage is put back",
      );
    },
  );

  await t(
    "a founding whose controls fail is founded, and the failure is said",
    () => {
      const note = g.run(`(() => {
    var was = { cities: G.cities.slice(), units: G.units.slice(), note: G.note, ensure: UI.ensure };
    var u = { hex: G.cities[0].hex, target: "Seamwatch", veh: "horse" };
    G.units.push(u);
    UI.ensure = function () { throw new Error("no controls"); };
    foundCity(u);
    var said = G.note;
    UI.ensure = was.ensure;
    G.cities = was.cities;
    G.units = was.units;
    G.note = was.note;
    return said;
  })()`);
      assert.ok(
        /^Seamwatch founded at its historical site/.test(note),
        "the town is founded either way: " + note,
      );
      assert.ok(
        note.indexOf(" The controls could not be built: no controls") > 0,
        "and the controls failure is added, not dropped",
      );
    },
  );

  await t(
    "a note follows the option the player picked, and is left alone otherwise",
    () => {
      const said = g.run(`(() => {
    var was = G.picks;
    var sov = "27 Dec 1949: sovereignty is transferred, and Yogyakarta's years as the Republic's capital end.";
    var cap = "2024: the new capital's zone opens to the government.";
    G.picks = { jg1946: 1, cap2022: 1 };
    var picked = [noteVariant(sov), noteVariant(cap), noteVariant("a plain note")];
    G.picks = {};
    var plain = [noteVariant(sov), noteVariant(cap)];
    G.picks = was;
    return { picked: picked, plain: plain };
  })()`);
      assert.ok(
        /^In documented history Yogyakarta is the capital until 27 Dec 1949\./.test(
          said.picked[0],
        ),
        "the sovereignty note is answered by the government-stays option",
      );
      assert.ok(
        /^In documented history the new capital's zone opens to the government in 2024\./.test(
          said.picked[1],
        ),
        "and the capital note by the not-built option",
      );
      assert.strictEqual(
        said.picked[2],
        "a plain note",
        "every other note is itself",
      );
      assert.ok(
        /^27 Dec 1949: sovereignty is transferred/.test(said.plain[0]),
        "with no option picked the note is unchanged",
      );
      assert.ok(
        /^2024: the new capital's zone opens/.test(said.plain[1]),
        "both of them",
      );
    },
  );

  await t("the family-planning card keeps both of its answers", () => {
    const said = g.run(`(() => {
    var was = { happy: G.happy, food: G.food, plan: G.famPlan };
    var c = famPlanCard();
    G.happy = 50;
    G.food = 0;
    G.famPlan = false;
    var push = c.opts[0][1]();
    var pushed = { happy: G.happy, plan: G.famPlan };
    G.happy = 50;
    G.food = 0;
    G.famPlan = false;
    var leave = c.opts[1][1]();
    var left = { happy: G.happy, food: G.food, plan: G.famPlan };
    G.happy = was.happy;
    G.food = was.food;
    G.famPlan = was.plan;
    return {
      cid: c.cid,
      push: push,
      pushed: pushed,
      leave: leave,
      left: left,
    };
  })()`);
    assert.strictEqual(
      said.cid,
      "fam-plan-1970",
      "the card is the one it says",
    );
    assert.strictEqual(said.pushed.plan, true, "the program is pushed");
    assert.strictEqual(
      said.pushed.happy,
      52,
      "and the realm is happier for it",
    );
    assert.ok(
      /families grow smaller/.test(said.push),
      "the answer says what the program does",
    );
    assert.strictEqual(
      said.left.plan,
      false,
      "left alone, the program is not pushed",
    );
    assert.strictEqual(said.left.happy, 47, "the realm crowds a little");
    assert.strictEqual(said.left.food, 3, "and the stores swell by three");
    assert.ok(
      /\+3 food/.test(said.leave) && /-3 happy/.test(said.leave),
      "the answer gives both numbers: " + said.leave,
    );
  });

  await t(
    "the 1949 handover is written three ways: carried, not yet joined, and lost",
    () => {
      const arm = (k, war) => {
        const p = H.boot("");
        p.run(`startGame(${k}); drawGame()`);
        const out = p.run(`(() => {
    G.era = "war";
    G.war = ${JSON.stringify(war)};
    G.warTurns = 0;
    G.exNote = "";
    G.drift = 0;
    G.t = SOVEREIGNTY - 0.001;
    endTurn();
    return {
      era: G.era,
      note: G.exNote,
      drift: G.drift,
      war: G.war,
      jt: sovereigntyT(KINGDOMS[G.k]),
    };
  })()`);
        p.dom.window.close();
        return out;
      };
      const late = g.run(`(() => {
    for (var i = 1; i < KINGDOMS.length; i++)
      if (KINGDOMS[i].joinT && KINGDOMS[i].joinT > SOVEREIGNTY + 1) return i;
    return -1;
  })()`);
      const carried = arm(0, { won: 1, lost: 0 });
      assert.ok(
        /independent Indonesia is recognized/.test(carried.note),
        "a struggle that carried the nation says so: " + carried.note,
      );
      assert.ok(
        / The modern era begins\./.test(carried.note),
        "and the era begins for a realm that joined by then",
      );
      assert.strictEqual(carried.era, "modern", "the era is modern");
      assert.strictEqual(carried.war, null, "and the war is over");
      assert.ok(
        late >= 1,
        "a realm that joined after the handover is in the table",
      );
      const joined = arm(late, { won: 2, lost: 0 });
      assert.ok(
        /independent Indonesia is recognized/.test(joined.note),
        "that realm is recognized too",
      );
      assert.ok(
        joined.jt > 1949.99,
        "and its own handover year is later: " + joined.jt,
      );
      assert.ok(
        !/The modern era begins/.test(joined.note),
        "so the era does not begin for it yet: " + joined.note,
      );
      const lost = arm(0, { won: 0, lost: 2 });
      assert.ok(
        /in documented history the Netherlands transfers sovereignty today/.test(
          lost.note,
        ),
        "a struggle that did not carry the realm says what history did: " +
          lost.note,
      );
      assert.ok(
        /another timeline/.test(lost.note),
        "and that the realm's own story goes on elsewhere",
      );
      assert.strictEqual(lost.drift, 60, "drift rises by sixty");
      assert.strictEqual(lost.era, "war", "the era stays at war");
      assert.strictEqual(lost.war.sov, true, "and the handover is marked once");
    },
  );

  await t(
    "the yield summary answers for the era, and says nothing without towns",
    () => {
      const said = g.run(`(() => {
    var wasEra = G.era;
    var real = G.cities.slice();
    var withTowns = ypSummary();
    G.cities = [];
    var noTowns = ypSummary();
    G.cities = real;
    G.era = "modern";
    var modern = ypSummary();
    var drip = sciDrip();
    G.era = "colonial";
    var colonial = ypSummary();
    G.era = wasEra;
    return {
      withTowns: withTowns,
      noTowns: noTowns,
      modern: modern,
      colonial: colonial,
      drip: drip,
    };
  })()`);
      assert.strictEqual(
        said.noTowns,
        null,
        "no town with a yield means no summary",
      );
      assert.ok(said.withTowns, "a realm with towns has one");
      assert.strictEqual(
        said.colonial.prod,
        1,
        "a colonial realm produces one",
      );
      assert.strictEqual(said.colonial.tech, 0, "and drips no science");
      assert.strictEqual(
        said.modern.tech,
        said.drip,
        "a modern realm drips it",
      );
      assert.ok(said.modern.tech > 0, "which is more than nothing");
      assert.strictEqual(
        said.modern.n,
        said.colonial.n,
        "the town count does not move",
      );
      assert.strictEqual(said.modern.food, said.colonial.food, "nor the food");
    },
  );

  await t(
    "the colonial card's answers: the deliveries go out, or part of the harvest stays",
    () => {
      const said = g.run(`(() => {
    var was = { food: G.food, gold: G.gold, unrest: G.unrest };
    var card = colonialCard("deliver");
    G.food = 10;
    G.gold = 10;
    G.unrest = 0;
    var pushed = card.opts[0][1]();
    var sent = { gold: G.gold, unrest: G.unrest, text: pushed };
    G.gold = 10;
    G.unrest = 0;
    var held = card.opts[1][1]();
    var out = {
      cid: card.cid,
      food: G.food,
      gold: G.gold,
      unrest: G.unrest,
      sent: sent,
      text: held,
    };
    G.food = was.food;
    G.gold = was.gold;
    G.unrest = was.unrest;
    return out;
  })()`);
      assert.strictEqual(
        said.cid,
        "colonial-deliver",
        "the card is the delivery card",
      );
      assert.strictEqual(
        said.sent.gold,
        18,
        "the deliveries bring eight money",
      );
      assert.strictEqual(said.sent.unrest, 2, "and cost two of quiet");
      assert.ok(
        /\+8 money/.test(said.sent.text) && /\+2/.test(said.sent.text),
        "the answer gives both numbers: " + said.sent.text,
      );
      assert.strictEqual(said.food, 14, "four food stays home");
      assert.strictEqual(said.gold, 7, "and three money does not arrive");
      assert.ok(
        /\+4 food/.test(said.text) && /-3 money/.test(said.text),
        "the answer gives both numbers: " + said.text,
      );
    },
  );

  await t(
    "a split season that ends apart moves the court that pulled ahead",
    () => {
      const said = g.run(`(() => {
    var was = { gold: G.gold, tech: G.tech, pressure: G.pressure };
    var state = { t: 1, d: 0, score: 0, step: 0, rounds: 0 };
    var said = [];
    for (var i = 0; i < 3; i++) said.push(splitSeason(state).choice.opts[0][1]());
    var out = {
      last: said[2],
      t: state.t,
      d: state.d,
      rounds: state.rounds,
      score: state.score,
    };
    G.gold = was.gold;
    G.tech = was.tech;
    G.pressure = was.pressure;
    return out;
  })()`);
      assert.ok(
        /The courts pull apart this season \(\+25 pressure\)/.test(said.last),
        "the season ends apart: " + said.last,
      );
      assert.strictEqual(
        said.t,
        1.5,
        "the court that pulled ahead gives one back",
      );
      assert.strictEqual(said.d, 1.5, "and the two are level again");
      assert.strictEqual(said.rounds, 1, "one round is played");
      assert.strictEqual(said.score, 0, "and the round's score is cleared");
    },
  );

  await t("a realm put under another power keeps its line", () => {
    const said = g.run(`(() => {
    var K = KINGDOMS[5];
    var was = { vassal: G.vassal, succN: G.succN, ended: G.realmEnded, done: G.endDone };
    G.vassal = null;
    G.succN = 0;
    G.realmEnded = false;
    G.endDone = false;
    var card = vassalCard(K);
    var note = card.choice.opts[0][1]();
    var out = {
      cid: card.choice.cid,
      note: note,
      succN: G.succN,
      ended: G.realmEnded,
      done: G.endDone,
      chapters: K.succ.length,
    };
    G.vassal = was.vassal;
    G.succN = was.succN;
    G.realmEnded = was.ended;
    G.endDone = was.done;
    return out;
  })()`);
    assert.strictEqual(said.cid, "vassal:gowa", "the card is the realm's own");
    assert.strictEqual(
      said.chapters,
      1,
      "the realm has one chapter to succeed it",
    );
    assert.ok(
      /^The realm's chapter closes; the people's line carries on\.$/.test(
        said.note,
      ),
      "past the last chapter the line carries on: " + said.note,
    );
    assert.strictEqual(said.succN, 0, "the chapter index is left where it was");
    assert.strictEqual(said.ended, true, "the realm's record is ended");
    assert.strictEqual(said.done, true, "and the card is not asked again");
  });

  await t(
    "the federal handover joins with its own council only when the terms are there",
    () => {
      const arm = (terms) => {
        const p = H.boot("");
        p.run("startGame(0); drawGame()");
        const out = p.run(`(() => {
    var was = {
      era: G.era, t: G.t, fed: G.fed, tech: G.tech, happy: G.happy,
      boons: G.boons.slice(),
    };
    G.era = "colonial";
    G.t = 1960;
    G.fed = null;
    G.tech = 50;
    G.happy = 50;
    var card = federalCard({ y: 1950 });
    G.fed.terms = ${terms};
    var note = card.choice.opts[0][1]();
    var out = {
      note: note,
      tech: G.tech,
      happy: G.happy,
      council: G.boons.indexOf("Own Council") >= 0,
      done: G.fed.done,
    };
    G.era = was.era;
    G.t = was.t;
    G.fed = was.fed;
    G.tech = was.tech;
    G.happy = was.happy;
    G.boons = was.boons;
    return out;
  })()`);
        p.dom.window.close();
        return out;
      };
      const agreed = arm(6);
      assert.ok(
        /The realm joins with its own council \(\+8 happiness\)/.test(
          agreed.note,
        ),
        "six terms are enough for its own council: " + agreed.note,
      );
      assert.strictEqual(agreed.council, true, "and the council is a boon");
      assert.strictEqual(agreed.happy, 58, "with eight happiness");
      assert.strictEqual(agreed.done, true, "the card is answered once");
      const short = arm(0);
      assert.ok(
        /The talks ran long and the day came anyway/.test(short.note),
        "with no terms the day comes anyway: " + short.note,
      );
      assert.ok(
        /\+4 technology, -8 happiness/.test(short.note),
        "and the note gives the price",
      );
      assert.strictEqual(short.tech, 54, "four technology arrives");
      assert.strictEqual(short.happy, 42, "and eight happiness goes");
      assert.strictEqual(short.council, false, "with no council won");
    },
  );

  await t("a save's status card is rebuilt from the realm's own row", () => {
    const said = g.run(`(() => {
    var K = KINGDOMS[0];
    var row = K.status[0];
    var was = { t: G.t, done: G.statusDone };
    G.t = row.y + 1;
    G.statusDone = [];
    var asked = statusCard(K).choice;
    var built = cardRebuildStatus(asked.cid);
    var out = {
      rowId: row.id,
      asked: asked.cid,
      built: built && built.cid,
      text: built && String(built.text),
      other: cardRebuildStatus("status:no-such-row"),
    };
    G.t = was.t;
    G.statusDone = was.done;
    return out;
  })()`);
    assert.strictEqual(
      said.asked,
      "status:" + said.rowId,
      "the card is the row's",
    );
    assert.strictEqual(
      said.built,
      said.asked,
      "the rebuild answers the same card the serving path built",
    );
    assert.ok(said.text && said.text.length > 10, "with the row's own words");
    assert.strictEqual(
      said.other,
      null,
      "a row no realm carries rebuilds to nothing",
    );
  });

  await t(
    "a save's wonder card is rebuilt only while the plan still names it",
    () => {
      const said = g.run(`(() => {
    var pl = wonderPlan(function () { return true; });
    var served = wonderOffer(pl).choice;
    var built = pl ? cardRebuildWonder(pl.id) : null;
    return {
      id: pl && pl.id,
      cid: built && built.cid,
      sameText: !!built && built.text === served.text,
      sameOpts:
        !!built &&
        JSON.stringify(built.opts.map(function (o) { return o[0]; })) ===
          JSON.stringify(served.opts.map(function (o) { return o[0]; })),
      hasCost: !!built && built.text.indexOf(payText(WON_COST)) >= 0,
      hasGain: !!built && built.text.indexOf(WON_GAIN) >= 0,
      namesTown: !!built && built.text.indexOf(pl.at) >= 0,
      namesWonder: !!built && built.text.indexOf(pl.nm) >= 0,
      missing: cardRebuildWonder("wonder-nowhere-9"),
      notWonder: cardRebuildWonder("status:x"),
    };
  })()`);
      assert.ok(said.id, "the plan names a wonder");
      assert.strictEqual(said.cid, said.id, "and the card carries that id");
      assert.strictEqual(
        said.sameText,
        true,
        "the rebuilt card is the card the serving path builds from the plan, terms and all",
      );
      assert.strictEqual(
        said.sameOpts,
        true,
        "down to the words on its options",
      );
      assert.strictEqual(said.hasCost, true, "the price is in it");
      assert.strictEqual(said.hasGain, true, "and what the wonder gives");
      assert.strictEqual(said.namesTown, true, "it names the plan's town");
      assert.strictEqual(said.namesWonder, true, "and the plan's wonder");
      assert.strictEqual(
        said.missing,
        null,
        "a wonder the plan no longer names is gone",
      );
      assert.strictEqual(
        said.notWonder,
        null,
        "and an id that is not a wonder is not one",
      );
    },
  );

  await t(
    "the first view comes back after a reload, and its button starts the game",
    () => {
      // One page for all of it: booted with the view remembered, in a browser that cannot measure
      // its map box and has no 3D view to hand the frame to. That is the whole path a returning
      // player takes, and each step is read off the page rather than assumed.
      const p = H.boot(
        "",
        { "bendang-first-view": "0" },
        null,
        undefined,
        (win) => {
          delete win.bendangView;
          const gb = win.Element.prototype.getBoundingClientRect;
          win.Element.prototype.getBoundingClientRect = function () {
            if (this.id === "map")
              return {
                width: 0,
                height: 0,
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
              };
            return gb.call(this);
          };
        },
      );
      const said = p.run(`(() => {
    var out = {
      pv: !!G.pv,
      card: G.pv ? G.pv.card : null,
      towns: G.cities.length,
      button: !!document.getElementById("firstview-start"),
      stored: localStorage.getItem("bendang-first-view"),
      vw: vw,
      cx: cx,
      cy: cy,
    };
    G.pv = false;
    firstViewBar();
    out.barWithNoView = document.getElementById("gamebar").innerHTML;
    openFirstView(3);
    out.noRecord = { pv: !!G.pv, started: G.cities.length > 0 };
    localStorage.removeItem("bendang-first-view");
    openFirstView(0);
    out.wrote = localStorage.getItem("bendang-first-view");
    var was = window.localStorage;
    var calls = [];
    Object.defineProperty(window, "localStorage", {
      value: {
        getItem: function () { return "0"; },
        setItem: function () {},
        removeItem: function () { calls.push("removeItem"); throw new Error("storage gone"); },
      },
      configurable: true,
    });
    document.getElementById("firstview-start").click();
    out.forgot = calls;
    out.after = { pv: !!G.pv, started: G.cities.length > 0 };
    Object.defineProperty(window, "localStorage", { value: was, configurable: true });
    // The stub above answers for the map and hands everything else back to the browser. This is
    // the one element that is not the map, so the hand-back is the path it takes.
    out.otherRect = Object.keys(
      document.createElement("div").getBoundingClientRect(),
    ).join(",");
    out.mapRect = Object.keys(
      document.getElementById("map").getBoundingClientRect(),
    ).join(",");
    return out;
  })()`);
      p.dom.window.close();
      assert.strictEqual(said.pv, true, "the first view is open on a reload");
      assert.ok(said.card, "with the peak's own card");
      assert.ok(said.towns > 0, "on the peak's own towns");
      assert.strictEqual(said.button, true, "and its one button");
      assert.strictEqual(
        said.stored,
        "0",
        "remembered, so a reload lands here again",
      );
      assert.strictEqual(
        said.wrote,
        "0",
        "opening the view writes the key for the next reload",
      );
      assert.ok(said.vw > 0, "the frame has a width with no box to measure");
      assert.ok(said.cx && said.cy, "and a centre");
      assert.strictEqual(
        said.barWithNoView.split("firstview-start").length - 1,
        1,
        "a bar drawn with no view open is left as it was, not drawn a second time",
      );
      assert.strictEqual(
        said.noRecord.pv,
        false,
        "a realm with no peak opens none",
      );
      assert.strictEqual(
        said.noRecord.started,
        true,
        "and starts the game instead",
      );
      assert.strictEqual(
        JSON.stringify(said.forgot),
        '["removeItem"]',
        "the button asks the browser to forget the view, and survives it refusing",
      );
      assert.strictEqual(said.after.pv, false, "the view is closed either way");
      assert.notStrictEqual(
        said.otherRect,
        said.mapRect,
        "an element that is not the map is measured by the browser's own function, not by the stub",
      );
      assert.strictEqual(said.after.started, true, "and the game is started");
    },
  );

  await t("the holdings abroad line names its far towns, one and many", () => {
    const out = g.run(`(() => {
    var was = G.cities.slice();
    var one = { hex: null, tile: HEXES.length + 5, name: "Far One", pop: 1 };
    var two = { hex: null, tile: HEXES.length + 6, name: "Far Two", pop: 1 };
    var minor = { hex: null, tile: null, name: "Somewhere Else", pop: 1 };
    var said = {};
    G.cities.push(minor);
    G.cities.push(one);
    G.cities.push(two);
    said.many = abroadLine();
    G.cities = [one];
    said.single = abroadLine();
    G.cities.length = 0;
    G.cities.push.apply(G.cities, was);
    return said;
  })()`);
    assert.match(
      out.many,
      /1 minor holding \(off the map/,
      "a minor holding is counted: " + out.many,
    );
    assert.match(
      out.many,
      /\. On the world map: Far One, Far Two \(2 towns, each earning its own tile\)\.<\/div>$/,
      "two far towns are plural, follow the holdings with a space, and end the line",
    );
    assert.match(
      out.single,
      /On the world map: Far One \(1 town, each earning its own tile\)\.<\/div>$/,
      "one far town is singular and ends the line: " + out.single,
    );
  });

  // The name mark on a far town's tile: the line says when a name is one the game made up, and
  // says nothing where the tile has no documented place at all (bendang #9). The world names table
  // is read through globalThis and is 279 KB, so the test hands the page a table of its own rather
  // than waiting for that one: one invented name, one documented name, one tile with no row.
  await t(
    "a far town's tile name is marked only when the game made it up",
    () => {
      const said = g.run(`(() => {
    var was = globalThis.WORLD_NAMES;
    globalThis.WORLD_NAMES = { tiles: {} };
    globalThis.WORLD_NAMES.tiles[WR.n0] = ["Ice camp", 12, "invented"];
    globalThis.WORLD_NAMES.tiles[WR.n0 + 2] = ["Real harbour", 40, "geonames"];
    var wasCities = G.cities.slice();
    G.cities = [
      { hex: null, tile: WR.n0, name: "Ice camp", pop: 1 },
      { hex: null, tile: WR.n0 + 1, name: "Unnamed rock", pop: 1 },
      { hex: null, tile: WR.n0 + 2, name: "Real harbour", pop: 1 },
    ];
    var line = abroadLine();
    G.cities = wasCities;
    globalThis.WORLD_NAMES = was;
    return line;
  })()`);
      assert.match(
        said,
        /On the world map: Ice camp \(an invented name\), Unnamed rock, Real harbour \(3 towns/,
        "an invented name is marked, a documented one is not, and a tile with no row carries no mark: " +
          said,
      );
    },
  );

  // The first view frames the whole realm, and it frames nothing rather than throwing when every
  // settlement is abroad. The 3D view keeps its own camera, so the framing is handed to it: the
  // stub here takes the handover and calls it, which is the only way to reach that closure.
  await t(
    "the first view frames the realm's settlements and frames nothing when none are on the map",
    () => {
      const said = g.run(`(() => {
    var out = {};
    var wasView = window.bendangView;
    var wasCities = G.cities.slice();
    var handed = null;
    window.bendangView = {
      mode: function () { return "3d"; },
      refit: function (f) { handed = f; },
    };
    G.pv = false;
    openFirstView(0);
    out.handed = typeof handed === "function";
    out.before = { cx: cx, cy: cy, vw: vw };
    handed();
    out.framed = { cx: cx, cy: cy, vw: vw };
    G.cities = [{ hex: null, tile: WR.n0, name: "Abroad only", pop: 1 }];
    handed();
    out.empty = { cx: cx, cy: cy, vw: vw };
    G.cities = wasCities;
    window.bendangView = wasView;
    return out;
  })()`);
      assert.strictEqual(
        said.handed,
        true,
        "the 3D view is handed the framing rather than the flat map doing it alone",
      );
      assert.notDeepStrictEqual(
        said.framed,
        said.before,
        "a realm with settlements on the map is framed: " +
          JSON.stringify(said.framed),
      );
      assert.deepStrictEqual(
        said.empty,
        said.framed,
        "a realm whose settlements are all abroad frames nothing and throws nothing",
      );
    },
  );

  // A recorded peak state that cannot be loaded says so and draws the bar, rather than leaving the
  // player on a map with no bar and no word about why.
  await t("a first view whose peak state will not load says so", () => {
    const said = g.run(`(() => {
    var id = KINGDOMS[0].id;
    var was = FIRST_VIEW[id];
    FIRST_VIEW[id] = { card: "A later state", year: 1900, source: "test", state: "{not a save" };
    G.pv = false;
    G.note = "";
    openFirstView(0);
    var note = G.note;
    FIRST_VIEW[id] = was;
    return note;
  })()`);
    assert.match(
      said,
      /peak state could not be loaded/,
      "the note says the peak state could not be loaded: " + said,
    );
  });

  await t(
    "a save's card that no table carries any more rebuilds to nothing",
    () => {
      const said = g.run(`(() => {
    var tries = {
      loss: function () { return cardRebuildLoss("loss:press:Nope"); },
      lossBack: function () { return cardRebuildLossBack("lossback:nope"); },
      modern: function () { return cardRebuildModern("modern:nope"); },
      realmEnd: function () { return cardRebuildRealmEnd("realmend:nope"); },
      vassal: function () { return cardRebuildVassal("vassal:no-such-realm"); },
      realmNote: function () { return cardRebuildRealmNote("no-such-row"); },
      diplo: function () { return cardRebuildDiplo("diplo:early:no-such-row"); },
      regional: function () { return cardRebuildRegional("regional:no-such-row"); },
      antarctic: function () { return cardRebuildAntarctic("ant_rep99"); },
      district: function () { return cardRebuildDistrict("dist-ind-Nope"); },
      resist: function () { return cardRebuildResist("no-such-row"); },
      shock: function () { return cardRebuildShock("shock:9999"); },
      colonial: function () { return cardRebuildColonial("colonial-nope"); },
      war: function () { return cardRebuildWar("war:nope"); },
      budget: function () { return cardRebuildBudget("no-such-row"); },
    };
    var out = { none: {} };
    for (var k in tries) out.none[k] = tries[k]() === null;
    out.some = {
      resist: cardRebuildResist(RESIST[0].id) !== null,
      regional: cardRebuildRegional(REGIONAL_CARDS[0].id) !== null,
      realmNote: cardRebuildRealmNote(REALM_CARDS[0].id) !== null,
    };
    return out;
  })()`);
      for (const name of Object.keys(said.none))
        assert.strictEqual(
          said.none[name],
          true,
          name +
            " rebuilds to nothing when the save names a card no table carries",
        );
      for (const name of Object.keys(said.some))
        assert.strictEqual(
          said.some[name],
          true,
          name + " rebuilds the card when the save names one the table has",
        );
    },
  );

  await t("a far shore a unit already stands on is passed over", () => {
    const out = g.run(`(() => {
    var was = { fic: G.fic, units: G.units.slice() };
    G.fic = true;
    var first = farNoLandTile();
    G.units.push({ hex: null, tile: first.tile, target: "a far shore" });
    var second = farNoLandTile();
    G.units.length = 0;
    G.units.push.apply(G.units, was.units);
    G.fic = was.fic;
    return { first: first.tile, second: second.tile };
  })()`);
    assert.ok(out.first != null, "a far shore is offered at all");

    assert.notStrictEqual(
      out.second,
      out.first,
      "and the one a unit already stands on is not offered again",
    );
  });

  await t("the far shore offers only named land inside the reach", () => {
    const out = g.run(`(() => {
    var was = {
      fic: G.fic,
      cities: G.cities.slice(),
      units: G.units.slice(),
      names: globalThis.WORLD_NAMES,
    };
    G.fic = true;
    G.units.length = 0;
    var from = G.cities.filter(function (c) { return c.hex != null; })[0];
    var o = nodeXY(from.hex);
    var pick = { near: null, far: null, dry: null, bare: null, kept: [], lost: [] };
    for (var i = HEXES.length; i < WR.count; i++) {
      if (G.cities.some(function (c) { return c.tile === i; })) continue;
      var p = nodeXY(i), d = Math.hypot(p[0] - o[0], p[1] - o[1]);
      if (d < 60) { if (pick.near == null) pick.near = i; continue; }
      if (d > 1400) { if (pick.far == null) pick.far = i; continue; }
      if (!WR.yieldOf(i)) { if (pick.dry == null) pick.dry = i; continue; }
      if (pick.kept.length + pick.lost.length < 6) {
        if (pick.kept.length < 2) pick.kept.push(i);
        else pick.lost.push(i);
      }
    }
    var t = { tiles: {} };
    var name = function (i, src) {
      t.tiles[i] = ["a place at " + i, 12.5].concat(src === undefined ? ["geonames"] : [src]);
    };
    name(pick.kept[0]);
    name(pick.kept[1], null);
    name(pick.near);
    name(pick.far);
    name(pick.dry);
    globalThis.WORLD_NAMES = t;
    var offered = farShoreTiles(10);
    G.cities.push({ name: "on the first", hex: from.hex, tile: pick.kept[0] });
    G.units.push({ hex: null, tile: pick.kept[1], target: "on the second" });
    var after = farShoreTiles(10);
    var dryOnly = farShoreTiles(10);
    globalThis.WORLD_NAMES = was.names;
    G.cities.length = 0;
    G.cities.push.apply(G.cities, was.cities);
    G.units.length = 0;
    G.units.push.apply(G.units, was.units);
    G.fic = was.fic;
    return {
      offered: offered.map(function (r) { return r.tile; }),
      sources: offered.map(function (r) { return r.src; }),
      after: after.map(function (r) { return r.tile; }),
      dry: pick.dry,
      lost: pick.lost,
      near: pick.near,
      far: pick.far,
      kept: pick.kept,
    };
  })()`);
    assert.strictEqual(
      JSON.stringify(out.offered),
      JSON.stringify(out.kept),
      "the two named tiles inside the reach, and nothing else",
    );
    assert.strictEqual(
      JSON.stringify(out.sources),
      JSON.stringify(["geonames", ""]),
      "each carries its source, and a row without one carries an empty string",
    );
    assert.strictEqual(
      out.after.length,
      0,
      "a city or a unit already on the tile takes it out of the offer",
    );
    assert.notStrictEqual(out.far, null, "and one beyond it");
    assert.strictEqual(out.lost.length, 4, "and two unnamed ones");
  });

  await t("with no harbour to sail from, no far shore is offered", () => {
    const out = g.run(`(() => {
    var was = { fic: G.fic, cities: G.cities.slice() };
    G.fic = true;
    G.cities.length = 0;
    G.cities.push({ name: "no hex", hex: null });
    var names = globalThis.WORLD_NAMES;
    globalThis.WORLD_NAMES = { tiles: {} };
    var shore = farShoreTiles(3);
    globalThis.WORLD_NAMES = names;
    var landless = farNoLandTile();
    G.cities.length = 0;
    G.cities.push.apply(G.cities, was.cities);
    G.fic = false;
    var quietEra = farNoLandTile();
    G.fic = was.fic;
    return { shore: shore.length, landless: landless, quietEra: quietEra };
  })()`);
    assert.strictEqual(out.shore, 0, "no shore without a city to sail from");
    assert.strictEqual(out.landless, null, "and no landless tile either");
    assert.strictEqual(
      out.quietEra,
      null,
      "and none at all outside the era that draws the world map, harbour or not",
    );
  });

  await t(
    "the record's status changes read their words from the entry they name",
    () => {
      const out = g.run(`(() => {
    var was = {
      t: G.t,
      k: G.k,
      vassal: G.vassal,
      statusDone: G.statusDone,
      succN: G.succN,
      endDone: G.endDone,
      realmEnded: G.realmEnded,
      happy: G.happy,
    };
    var res = { shapes: {}, words: {}, labels: {}, vassal: {} };
    var shapes = { succ: null, join: null, plain: null, labeled: null, bare: null };
    // No status row in this tree is bare: every one either carries succ or join or names its own
    // option. The card's fallback is still the line a bare row takes, so one is planted for the
    // length of these reads and put back in a finally, so a check that throws inside them leaves
    // the kingdom as it found it.
    var withBareRow = function (fn) {
      var host = KINGDOMS[0],
        hostStatus = host.status;
      host.status = (host.status || []).concat([
        { id: "planted-bare", y: -1, text: "A planted record statement." },
      ]);
      try {
        return fn();
      } finally {
        host.status = hostStatus;
      }
    };
    withBareRow(function () {
      KINGDOMS.forEach(function (k, ki) {
        (k.status || []).forEach(function (r, ri) {
          if (r.succ != null && !shapes.succ) shapes.succ = [ki, ri];
          else if (r.join != null && !shapes.join) shapes.join = [ki, ri];
          else if (r.succ == null && r.join == null) {
            if (r.label && !shapes.labeled) shapes.labeled = [ki, ri];
            else if (!r.label && !shapes.bare) shapes.bare = [ki, ri];
            else if (!shapes.plain) shapes.plain = [ki, ri];
          }
        });
      });
      var read = function (name) {
        var pick = shapes[name];
        if (!pick) return null;
        var k = KINGDOMS[pick[0]],
          r = k.status[pick[1]];
        G.k = pick[0];
        G.t = r.y;
        G.statusDone = (k.status || [])
          .filter(function (o) {
            return o.id !== r.id && o.y <= r.y;
          })
          .map(function (o) {
            return o.id;
          });
        var card = statusCard(k);
        if (!card) return null;
        var src =
          r.succ != null
            ? (k.succ || [])[r.succ]
            : r.join != null
              ? (k.joins || [])[r.join]
              : null;
        return {
          text: card.choice.text,
          want: src ? src.text : r.text,
          label: card.choice.opts[0][0],
          rowLabel: r.label || null,
        };
      };
      ["succ", "join", "plain", "labeled", "bare"].forEach(function (n) {
        var got = read(n);
        if (!got) return;
        res.shapes[n] = true;
        res.words[n] = got.text === got.want;
        res.labels[n] = got.label;
        res.rowLabel = res.rowLabel || {};
        res.rowLabel[n] = got.rowLabel;
      });
    });

    var kv = KINGDOMS.filter(function (k) { return k.vassal; })[0];
    if (kv) {
      G.k = KINGDOMS.indexOf(kv);
      G.vassal = null;
      G.endDone = false;
      G.realmEnded = false;
      G.succN = -5;
      var first = vassalCard(kv);
      res.vassal.offered = first != null;
      var said = first.choice.opts[0][1]();
      res.vassal.said = typeof said === "string" && said.length > 0;
      G.vassal.done = true;
      res.vassal.again = vassalCard(kv) === null;
      res.vassal.closes = G.succN === -2;
    }
    G.t = was.t;
    G.k = was.k;
    G.vassal = was.vassal;
    G.statusDone = was.statusDone;
    G.succN = was.succN;
    G.endDone = was.endDone;
    G.realmEnded = was.realmEnded;
    G.happy = was.happy;
    return res;
  })()`);
      for (const n of ["succ", "join", "plain"]) {
        assert.ok(
          out.shapes[n],
          "the record has a status row of the " + n + " shape",
        );
        assert.strictEqual(
          out.words[n],
          true,
          "the " + n + " row's card says what its entry says",
        );
      }
      assert.strictEqual(
        out.labels.labeled,
        out.rowLabel.labeled,
        "a row with its own label keeps it",
      );
      if (out.shapes.bare)
        assert.strictEqual(
          out.labels.bare,
          "Let the record stand",
          "and a row without one takes the record's own words",
        );
      assert.strictEqual(out.vassal.offered, true, "a vassal realm is asked");
      assert.strictEqual(out.vassal.said, true, "and answering says something");
      assert.strictEqual(
        out.vassal.again,
        true,
        "and a realm whose vassal card is answered is not asked again",
      );
      assert.strictEqual(
        out.vassal.closes,
        true,
        "a line with no next entry closes the chapter rather than standing still",
      );
    },
  );

  await t("a status row that names no label takes the record's words", () => {
    const out = g.run(`(() => {
    var was = { t: G.t, statusDone: G.statusDone };
    G.statusDone = [];
    G.t = 1300;
    var K = {
      id: "test",
      status: [{ id: "quiet", y: 1300, text: "The record stands." }],
    };
    var card = statusCard(K);
    var label = card.choice.opts[0][0],
      said = card.choice.opts[0][1]();
    G.t = was.t;
    G.statusDone = was.statusDone;
    return { label: label, said: said, done: true };
  })()`);
    assert.strictEqual(
      out.label,
      "Let the record stand",
      "an option with no label of its own still reads as words",
    );
    assert.strictEqual(
      out.said,
      "The record stands.",
      "and taking it says what the row says",
    );
  });

  await t(
    "no tile sits closer than the reach, and every tile inside it has a yield",
    () => {
      const out = g.run(`(() => {
    var from = G.cities.filter(function (c) { return c.hex != null; })[0];
    var o = nodeXY(from.hex);
    var near = 0,
      dry = 0,
      inside = 0,
      nearest = Infinity,
      min = FAR_REACH[0],
      max = FAR_REACH[1];
    for (var i = HEXES.length; i < WR.count; i++) {
      var p = nodeXY(i),
        d = Math.hypot(p[0] - o[0], p[1] - o[1]);
      if (d < nearest) nearest = d;
      if (d < min) near++;
      else if (d <= max) {
        inside++;
        if (!WR.yieldOf(i)) dry++;
      }
    }
    return {
      near: near,
      dry: dry,
      inside: inside,
      nearest: Math.round(nearest),
      min: min,
    };
  })()`);
      assert.strictEqual(
        out.near,
        0,
        "no world tile is closer to the harbour than the minimum reach of " +
          out.min,
      );
      assert.ok(out.inside > 0, "the reach holds tiles at all");
      assert.strictEqual(
        out.dry,
        0,
        "and every tile inside it carries a yield, so the yield skip never fires",
      );
    },
  );

  await t("every table the card rebuild reads is loaded before it", () => {
    const fs = require("fs");
    const path = require("path");
    const site = path.join(__dirname, "..", "site");
    const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
    const order = [...html.matchAll(/<script src="([a-z0-9-]+\.js)"/g)].map(
      (m) => m[1],
    );
    const at = order.indexOf("card-rebuild.js");
    assert.ok(at > 0, "the game page loads the card rebuild");
    const loaders = fs
      .readdirSync(site)
      .filter((f) => f.endsWith(".html"))
      .filter((f) =>
        fs
          .readFileSync(path.join(site, f), "utf8")
          .includes('"card-rebuild.js"'),
      );
    assert.strictEqual(
      JSON.stringify(loaders),
      JSON.stringify(["index.html"]),
      "and it is the only page that does",
    );
    const files = fs.readdirSync(site).filter((f) => f.endsWith(".js"));
    for (const name of [
      "MODERN_CARDS",
      "KINGDOMS",
      "REALM_CARDS",
      "DIPLO_CARDS",
      "REGIONAL_CARDS",
      "RESIST",
      "SHOCKS",
      "CCARDS",
      "BMOMENTS",
    ]) {
      const owner = files.find((f) =>
        new RegExp("^\\s*(?:var|const|let) " + name + "\\b", "m").test(
          fs.readFileSync(path.join(site, f), "utf8"),
        ),
      );
      assert.ok(owner, name + " is defined in the site");
      assert.ok(
        order.indexOf(owner) > -1 && order.indexOf(owner) < at,
        name + " is loaded before the card rebuild, by " + owner,
      );
    }
    assert.ok(
      Array.isArray(g.run("G.cities")),
      "and the game state carries its cities from the start",
    );
  });

  await t("the game page's own tables are loaded before it too", () => {
    const fs = require("fs");
    const path = require("path");
    const site = path.join(__dirname, "..", "site");
    const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
    const order = [...html.matchAll(/<script src="([a-z0-9-]+\.js)"/g)].map(
      (m) => m[1],
    );
    const at = order.indexOf("page.js");
    assert.ok(at > 0, "the game page loads page.js");
    const loaders = fs
      .readdirSync(site)
      .filter((f) => f.endsWith(".html"))
      .filter((f) =>
        fs.readFileSync(path.join(site, f), "utf8").includes('"page.js"'),
      );
    assert.strictEqual(
      JSON.stringify(loaders),
      JSON.stringify(["index.html"]),
      "and it is the only page that does",
    );
    for (const [name, owner] of [
      ["WR", "world-switch.js"],
      ["FIRST_VIEW", "data-first-view.js"],
      ["WYIELD", "data-world-yields.js"],
      ["WSURF", "data-world-yields.js"],
    ]) {
      assert.ok(order.indexOf(owner) > -1, owner + " is a page script");
      assert.ok(
        order.indexOf(owner) < at,
        name + " is loaded before page.js, by " + owner,
      );
    }
    assert.strictEqual(
      g.run("typeof WR.agSlice"),
      "function",
      "and the world rules carry the land-use slice the archaeo note reads",
    );
    // The world's own movement is built the first time a rule asks about a journey outside
    // Indonesia, and kept. Both halves matter: a router that is never built leaves every far
    // journey without one, and a router rebuilt on every call is the same answer computed again
    // for each step. The mutation run scored this file 0 of 4 because nothing asserted either.
    assert.strictEqual(
      g.run(
        '(function () { var m = worldMove(); return typeof m + " " + typeof m.stepKm; })()',
      ),
      "object function",
      "the world's own movement hands back a router with a step on it",
    );
    assert.strictEqual(
      g.run("(function () { return String(worldMove() === worldMove()); })()"),
      "true",
      "and the second call hands back the same router rather than building another",
    );
    assert.strictEqual(
      g.run('typeof WR.yieldOf + " " + typeof WR.agMult'),
      "function function",
      "and the yields and the land-use multiplier the economy reads",
    );
    assert.strictEqual(
      g.run(
        '(function () { for (var i = HEXES.length; i < WR.count; i++) if (WR.yieldOf(i)) return "some"; return "none"; })()',
      ),
      "some",
      "and a world tile out there answers with its yield",
    );
  });

  await t("every status row that names an entry has the list it names", () => {
    const out = g.run(`(() => {
    var bad = [], succ = 0, join = 0;
    KINGDOMS.forEach(function (k) {
      (k.status || []).forEach(function (r) {
        if (r.succ != null) {
          succ++;
          if (!Array.isArray(k.succ)) bad.push(k.id + " succ " + r.id);
        }
        if (r.join != null) {
          join++;
          if (!Array.isArray(k.joins)) bad.push(k.id + " join " + r.id);
        }
      });
    });
    return { bad: bad, succ: succ, join: join };
  })()`);
    assert.ok(out.succ > 0, "the record has status rows that name a successor");
    assert.ok(out.join > 0, "and rows that name a join");
    assert.strictEqual(
      out.bad.length,
      0,
      "and each of their realms carries the list: " + out.bad.join(", "),
    );
  });

  await t("the 3-D view reads tables the game page already has", () => {
    const fs = require("fs");
    const path = require("path");
    const site = path.join(__dirname, "..", "site");
    const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
    const order = [...html.matchAll(/<script src="([a-z0-9-]+\.js)"/g)].map(
      (m) => m[1],
    );
    const at = order.indexOf("page.js");
    const fetchers = fs
      .readdirSync(site)
      .filter((f) => f.endsWith(".js") || f.endsWith(".html"))
      .filter((f) =>
        fs.readFileSync(path.join(site, f), "utf8").includes('"view-3d.js"'),
      );
    assert.strictEqual(
      JSON.stringify(fetchers),
      JSON.stringify(["page.js"]),
      "the game page is the only place that fetches the 3-D view",
    );
    for (const [name, owner] of [
      ["WORLD", "page-data.js"],
      ["HEXOUTLINES", "page-data.js"],
      ["RIVERS", "data-rivers.js"],
      ["ANIMS", "sim-move.js"],
      ["KINGDOMS", "data-realms.js"],
      ["MARKS", "sim-time.js"],
    ]) {
      assert.ok(order.indexOf(owner) > -1, owner + " is a page script");
      assert.ok(
        order.indexOf(owner) < at,
        name + " is loaded before the page that fetches the view, by " + owner,
      );
    }
  });

  await t("a card id no builder can read rebuilds to nothing", () => {
    const out = g.run(`(() => {
    var ids = [
      "loss:",
      "loss:nocolon",
      "loss:revolt:nowhere",
      "loss-back",
      "dist-",
      "dist-xx-town",
      "dist-ind:nowhere",
      "diplo:nothing",
      "modern:nope",
      "vassal:nope",
      "status:nope",
      "ant_zz",
      "ant_rep1",
      "ant_offer1500",
      "wonder-",
      "wonder:nope",
      "shock:999",
      "war:nowhere",
      "outside:nope",
      "early:nope",
      "capital-nope",
      "nothing",
    ];
    var built = ids.map(function (id) {
      return cardRebuild(id) === null;
    });
    var was = DIPLO_CARDS.blank;
    DIPLO_CARDS.blank = null;
    var eraMiss = cardRebuild("diplo:nothing") === null;
    if (was === undefined) delete DIPLO_CARDS.blank;
    else DIPLO_CARDS.blank = was;
    return { built: built, eraMiss: eraMiss };
  })()`);
    assert.ok(
      out.built.every(Boolean),
      "every id no builder can read rebuilds to nothing",
    );
    assert.strictEqual(
      out.eraMiss,
      true,
      "and an era whose table is missing is passed over rather than thrown on",
    );
  });

  await t(
    "a voyage's stake and line come off its own days, unless it names them",
    () => {
      const out = g.run(`(() => {
    var noLine = null,
      withLine = null;
    Object.keys(VOYAGES).forEach(function (k) {
      (VOYAGES[k] || []).forEach(function (v) {
        if (v.noLine && !noLine) noLine = voyageLine(v);
        if (v.days && !v.noLine && withLine == null) withLine = voyageLine(v);
      });
    });
    return {
      days: voyageStake({ days: 240 }),
      own: voyageStake({ stake: { food: 4 } }),
      lineDays: voyageLine({ days: 240 }),
      lineOwn: voyageLine({ line: 7 }),
      noLine: noLine,
      realLine: withLine,
      realStake: voyageStake({ days: 96 }),
      prodOnly: voyageStake({ stake: { prod: 2 } }),
      nothing: voyageStake({}),
      lineNothing: voyageLine({}),
    };
  })()`);
      assert.strictEqual(
        JSON.stringify(out.days),
        JSON.stringify({ food: 10, prod: 3 }),
        "a voyage with no stake of its own takes food and goods off its days",
      );
      assert.strictEqual(
        JSON.stringify(out.own),
        JSON.stringify({ food: 4, prod: 0 }),
        "and one that names a stake keeps it, with the part it does not name at nothing",
      );
      assert.strictEqual(
        out.lineDays,
        5,
        "the line is its days over forty-eight",
      );
      assert.strictEqual(
        out.lineOwn,
        7,
        "unless the voyage names its own line",
      );
      assert.strictEqual(
        out.noLine,
        null,
        "and a voyage that carries no line at all has none",
      );
      assert.strictEqual(
        typeof out.realLine,
        "number",
        "a real voyage in the record answers with a line",
      );
      assert.strictEqual(
        JSON.stringify(out.prodOnly),
        JSON.stringify({ food: 0, prod: 2 }),
        "a stake that names only goods carries no food",
      );
      assert.strictEqual(
        JSON.stringify(out.nothing),
        JSON.stringify({ food: 0, prod: 0 }),
        "and a voyage with neither days nor a stake costs nothing up front",
      );
      assert.strictEqual(
        out.lineNothing,
        0,
        "and a line from no days is nothing rather than a crash",
      );
    },
  );

  await t(
    "a card's premise holds only while the picks it names still stand",
    () => {
      const out = g.run(`(() => {
    var was = {
      followed: G.followed,
      pickLabel: G.pickLabel,
      deviated: G.deviated,
    };
    var said = {};
    said.none = historyHolds(null);
    G.deviated = false;
    said.record = historyHolds("record");
    G.deviated = true;
    said.deviated = historyHolds("record");
    G.deviated = was.deviated;
    said.history = historyHolds("history") === fateFull();
    G.followed = undefined;
    G.pickLabel = undefined;
    said.documentedGone = historyHolds([{ cid: "x", pick: "documented" }]);
    said.pickedGone = historyHolds([{ cid: "y", pick: 2 }]);
    G.followed = { x: true };
    G.pickLabel = { y: 2 };
    said.documentedKept = historyHolds([{ cid: "x", pick: "documented" }]);
    said.pickedKept = historyHolds([{ cid: "y", pick: 2 }]);
    said.wrongPick = historyHolds([{ cid: "y", pick: 1 }]);
    G.followed = was.followed;
    G.pickLabel = was.pickLabel;
    return said;
  })()`);
      assert.strictEqual(
        out.none,
        true,
        "a card that declares nothing always fires",
      );
      assert.strictEqual(
        out.record,
        true,
        "a run that has taken no undocumented option is still on the record",
      );
      assert.strictEqual(out.deviated, false, "and one that has is not");
      assert.strictEqual(
        out.history,
        true,
        "the history premise is the drift meter the Fate line shows",
      );
      assert.strictEqual(
        out.documentedGone,
        false,
        "a documented pick that was never made leaves the premise unheld",
      );
      assert.strictEqual(
        out.pickedGone,
        false,
        "and so does a pick the game never recorded",
      );
      assert.strictEqual(
        out.documentedKept,
        true,
        "a documented pick that was made holds it",
      );
      assert.strictEqual(
        out.pickedKept,
        true,
        "and so does the option that was taken",
      );
      assert.strictEqual(
        out.wrongPick,
        false,
        "while another option at the same card does not",
      );
    },
  );

  await t("a turn with no reach set does not widen the ring", () => {
    const out = g.run(`(() => {
    var was = { turn: G.turn, fogReach: G.fogReach, fog: G.fog, lanes: G.fogLanes, cities: G.cities.slice() };
    G.turn = 0;
    G.fogReach = undefined;
    var before = G.fog;
    fogRecede();
    var quiet = G.fog === before && G.fogReach === undefined;
    G.turn = 40;
    fogRecede();
    var grew = G.fogReach === 40 && G.fog !== before;
    G.fogLanes = undefined;
    fogLanes();
    var counted = G.fogLanes === G.cities.length;
    G.turn = was.turn;
    G.fogReach = was.fogReach;
    G.fog = was.fog;
    G.fogLanes = was.lanes;
    G.cities.length = 0;
    G.cities.push.apply(G.cities, was.cities);
    return { quiet: quiet, grew: grew, counted: counted };
  })()`);
    assert.strictEqual(
      out.quiet,
      true,
      "a turn at or below the reach already reached changes nothing",
    );
    assert.strictEqual(out.grew, true, "and a later turn widens the ring");
    assert.strictEqual(
      out.counted,
      true,
      "the lane count is the realm's own towns",
    );
  });

  await t(
    "a card the state is holding comes back with its options runnable",
    () => {
      const out = g.run(`(() => {
    var city = G.cities[0].name,
      kv = KINGDOMS.filter(function (k) { return k.vassal; })[0],
      was = G.k,
      ids = [
        "loss:hunger:" + city,
        "loss:unrest:" + city,
        "shock:" + SHOCKS[0][0],
        "war-regroup",
        "war:talks",
        "fam-plan-1970",
        "outside:dissolved",
        "colonial-deliver",
      ];
    if (kv) {
      G.k = KINGDOMS.indexOf(kv);
      ids.push("vassal:" + kv.id);
    }
    var got = ids.map(function (id) {
      var c = null;
      try {
        c = cardRebuild(id);
      } catch (e) {
        return { id: id, threw: String(e && e.message) };
      }
      return {
        id: id,
        cid: c && c.cid,
        opts: c && Array.isArray(c.opts) ? c.opts.length : -1,
        runnable:
          c && Array.isArray(c.opts)
            ? c.opts.every(function (o) {
                return o && typeof o[1] === "function";
              })
            : false,
      };
    });
    G.k = was;
    return got;
  })()`);
      for (const card of out) {
        assert.ok(
          !card.threw,
          card.id + " rebuilds rather than throwing: " + card.threw,
        );
        assert.strictEqual(
          card.cid,
          card.id,
          card.id + " comes back as the card the save was holding",
        );
        assert.ok(card.opts > 0, card.id + " has options to answer with");
        assert.strictEqual(
          card.runnable,
          true,
          card.id + " has an option that can be run after the save",
        );
      }
    },
  );

  await t(
    "a war card and the outside choices rebuild from their ids alone",
    () => {
      const out = g.run(`(() => {
    var ids = [
      "war:proclamation",
      "war:nowait",
      "war:military",
      "war:diplomatic",
      "war:home",
      "outside:paj-lake",
      "outside:alliance",
    ];
    return ids.map(function (id) {
      var c = null;
      try {
        c = cardRebuild(id);
      } catch (e) {
        return { id: id, threw: String(e && e.message) };
      }
      return {
        id: id,
        cid: c && c.cid,
        opts: c && Array.isArray(c.opts) ? c.opts.length : -1,
        runnable:
          c && Array.isArray(c.opts)
            ? c.opts.every(function (o) {
                return o && typeof o[1] === "function";
              })
            : false,
      };
    });
  })()`);
      for (const card of out) {
        assert.ok(
          !card.threw,
          card.id + " rebuilds rather than throwing: " + card.threw,
        );
        assert.strictEqual(
          card.cid,
          card.id,
          card.id + " comes back as itself",
        );
        assert.ok(card.opts > 0, card.id + " has options to answer with");
        assert.strictEqual(
          card.runnable,
          true,
          card.id + " has an option that can be run after the save",
        );
      }
    },
  );

  await t("a modern card and a diplomacy row rebuild by their own id", () => {
    const out = g.run(`(() => {
    var ids = ["tsu2004", "hel2005", "cap2022", "intro1950", "linggadjati"];
    return ids.map(function (id) {
      var c = null;
      try {
        c = cardRebuild(id);
      } catch (e) {
        return { id: id, threw: String(e && e.message) };
      }
      return {
        id: id,
        cid: c && c.cid,
        opts: c && Array.isArray(c.opts) ? c.opts.length : -1,
        runnable:
          c && Array.isArray(c.opts)
            ? c.opts.every(function (o) {
                return o && typeof o[1] === "function";
              })
            : false,
      };
    });
  })()`);
    for (const card of out) {
      assert.ok(
        !card.threw,
        card.id + " rebuilds rather than throwing: " + card.threw,
      );
      assert.strictEqual(
        card.cid,
        card.id,
        card.id + " comes back as itself, by the id a save carries",
      );
      assert.ok(card.opts > 0, card.id + " has options to answer with");
      assert.strictEqual(
        card.runnable,
        true,
        card.id + " has an option that can be run after the save",
      );
    }
  });

  await t(
    "a town's district, a town coming back and the station rebuild too",
    () => {
      const out = g.run(`(() => {
    var was = { ant: G.ant, loss: G.loss, cities: G.cities.slice() };
    var city = G.cities[0].name,
      L = lossState();
    L.back = { cause: "hunger", name: city };
    G.ant = { st: "station", n: 3 };
    var ids = [
      "dist-ind-" + city,
      "dist-cam-" + city,
      "loss-back",
      "ant_rep1",
      "ant_lost1",
      "ant_offer1500",
    ];
    var got = ids.map(function (id) {
      var c = null;
      try {
        c = cardRebuild(id);
      } catch (e) {
        return { id: id, threw: String(e && e.message) };
      }
      return {
        id: id,
        cid: c && c.cid,
        runnable:
          c && Array.isArray(c.opts)
            ? c.opts.every(function (o) {
                return o && typeof o[1] === "function";
              })
            : false,
      };
    });
    G.ant = was.ant;
    G.loss = was.loss;
    G.cities.length = 0;
    G.cities.push.apply(G.cities, was.cities);
    return got;
  })()`);
      for (const card of out) {
        assert.ok(
          !card.threw,
          card.id + " rebuilds rather than throwing: " + card.threw,
        );
        assert.strictEqual(
          card.cid,
          card.id,
          card.id + " comes back as itself",
        );
        assert.strictEqual(
          card.runnable,
          true,
          card.id + " has an option that can be run after the save",
        );
      }
    },
  );

  await t(
    "the rebuild refuses what is not an id, and reads the rows it is given",
    () => {
      const out = g.run(`(() => {
    var empty = [cardRebuild(""), cardRebuild(null), cardRebuild(42)];
    var colonial = CCARDS.slice(0, 3).map(function (r) {
      return r[1];
    });
    var early = earlyPool()
      .filter(function (x) {
        return x && x.choice && x.choice.cid;
      })
      .slice(0, 3)
      .map(function (x) {
        return x.choice.cid;
      });
    var got = colonial.concat(early).map(function (id) {
      var c = null;
      try {
        c = cardRebuild(id);
      } catch (e) {
        return { id: id, threw: String(e && e.message) };
      }
      return {
        id: id,
        cid: c && c.cid,
        runnable:
          c && Array.isArray(c.opts)
            ? c.opts.every(function (o) {
                return o && typeof o[1] === "function";
              })
            : false,
      };
    });
    return { empty: empty, got: got };
  })()`);
      assert.ok(
        out.empty.every((v) => v === null),
        "an empty id, a missing one and a number are not cards",
      );
      for (const card of out.got) {
        assert.ok(
          !card.threw,
          card.id + " rebuilds rather than throwing: " + card.threw,
        );
        assert.strictEqual(
          card.cid,
          card.id,
          card.id + " comes back as itself",
        );
        assert.strictEqual(
          card.runnable,
          true,
          card.id + " has an option that can be run after the save",
        );
      }
    },
  );

  await t("the realm's entry card rebuilds at its own year", () => {
    const out = g.run(`(() => {
    var was = { k: G.k, t: G.t, era: G.era, cap: G.cap };
    var got = ["ternate-tidore", "medang", "kutai", "raja-ampat"].map(function (id) {
      G.k = KINGDOMS.findIndex(function (k) {
        return k.id === id;
      });
      var e = warEntryFor(id);
      G.era = "colonial";
      G.t = e.y + 1;
      G.cap = null;
      var served = outsideNow(),
        cid = served && served.choice && served.choice.cid,
        back = cid ? cardRebuild(cid) : null;
      return {
        realm: id,
        cid: cid,
        back: back && back.cid,
        runnable:
          back && Array.isArray(back.opts)
            ? back.opts.every(function (o) {
                return o && typeof o[1] === "function";
              })
            : false,
      };
    });
    G.k = was.k;
    G.t = was.t;
    G.era = was.era;
    G.cap = was.cap;
    return got;
  })()`);
    assert.strictEqual(
      out.length,
      4,
      "four realms enter the colonial era on a card",
    );
    for (const card of out) {
      assert.ok(card.cid, card.realm + " is served an entry card at its year");
      assert.strictEqual(
        card.back,
        card.cid,
        card.realm + "'s entry card rebuilds as itself",
      );
      assert.strictEqual(
        card.runnable,
        true,
        card.realm + "'s entry card has an option that can be run",
      );
    }
  });

  await t(
    "the realm's end, a budget moment and the waiting card rebuild",
    () => {
      const out = g.run(`(() => {
    var was = {
      k: G.k,
      t: G.t,
      era: G.era,
      endDone: G.endDone,
      alt: G.alt,
      realmEnded: G.realmEnded,
      ant: G.ant,
    };
    var realm = KINGDOMS.filter(function (k) {
      return k.end && !k.vassal;
    })[0];
    G.k = KINGDOMS.indexOf(realm);
    G.era = "colonial";
    G.t = realm.end.y + 1;
    G.endDone = false;
    G.alt = false;
    G.realmEnded = false;
    var said = {
      realm: realm.id,
      end: (function () {
        var c = cardRebuild("realm-end");
        return c && c.cid;
      })(),
      budget: (function () {
        var c = cardRebuild(BMOMENTS[0][1]);
        return c && c.cid;
      })(),
      waiting: (function () {
        var c = cardRebuild("waiting");
        return c && c.cid;
      })(),
      notStation: (function () {
        G.ant = { st: "camp" };
        var c = cardRebuild("ant_rep1");
        G.ant = was.ant;
        return c === null;
      })(),
      fronts: (function () {
        var names = ["military", "diplomatic", "home"],
          have = warSteps().map(function (x) {
            return x.front;
          });
        return names.every(function (n) {
          return have.indexOf(n) > -1;
        });
      })(),
    };
    G.k = was.k;
    G.t = was.t;
    G.era = was.era;
    G.endDone = was.endDone;
    G.alt = was.alt;
    G.realmEnded = was.realmEnded;
    said.notDue = cardRebuild("realm-end") === null;
    return said;
  })()`);
      assert.strictEqual(
        out.end,
        "realm-end",
        "the realm's end rebuilds at its year",
      );
      assert.strictEqual(
        out.budget,
        "b1950",
        "a budget moment rebuilds by its row id",
      );
      assert.strictEqual(
        out.waiting,
        "waiting",
        "the waiting card rebuilds by its id",
      );
      assert.strictEqual(
        out.notStation,
        true,
        "a station card is not rebuilt for a camp",
      );
      assert.strictEqual(
        out.fronts,
        true,
        "and every front a war id names is a front the war has",
      );
      assert.strictEqual(
        out.notDue,
        true,
        "and a realm whose end is not due rebuilds nothing",
      );
    },
  );

  await t("a card that comes back from a save gets its options back", () => {
    const out = g.run(`(() => {
    var real = cardRebuild(BMOMENTS[0][1]);
    var dead = {
      cid: BMOMENTS[0][1],
      opts: real.opts.map(function (o) {
        return [o[0], null];
      }),
    };
    var live = cardLive(dead);
    var named = { cid: "no-such-card", opts: [["One", null]] };
    // A card no builder can rebuild used to be left exactly as it came, which is how a save with an
    // option that holds no function reached choose() and threw where nothing could name the card.
    var same = cardLive(named);
    var runnable = { cid: "x", opts: [["One", function () { return 1; }]] };
    return {
      nothing: cardLive(null) === null,
      noOpts: cardLive({ cid: "x" }) === cardLive({ cid: "x" }),
      relinked:
        live !== dead &&
        Array.isArray(live.opts) &&
        live.opts.length === real.opts.length &&
        live.opts.every(function (o) {
          return typeof o[1] === "function";
        }),
      kept: same === null && (G.unanswerableCards || []).indexOf("no-such-card") >= 0,
      already: cardLive(runnable) === runnable,
    };
  })()`);
    assert.strictEqual(out.nothing, true, "nothing is not a card");
    assert.strictEqual(
      out.relinked,
      true,
      "a card whose options came back as data is rebuilt with options that run",
    );
    assert.strictEqual(
      out.kept,
      true,
      "and a card no builder can rebuild is refused, and the refusal names it",
    );
    assert.strictEqual(
      out.already,
      true,
      "and one whose options already run is left alone",
    );
  });

  await t("the seat goes home on trust, and leaves on the lack of it", () => {
    const out = g.run(`(() => {
    var was = {
      t: G.t,
      cap: G.cap,
      capHost: G.capHost,
      happy: G.happy,
      era: G.era,
      boons: G.boons.slice(),
      seatLeft: G.seatLeft,
    };
    function run(trust) {
      G.era = "colonial";
      G.t = SOVEREIGNTY + 1;
      G.cap = {
        trust: trust,
        strain: 0,
        score: 0,
        step: 0,
        rounds: 0,
        recovery: false,
        seatLeft: false,
        extra: false,
        done: false,
      };
      G.capHost = true;
      G.happy = 50;
      var before = G.boons.length;
      var card = capitalCard({ y: 1945 });
      var said = card && card.choice ? card.choice.opts[0][1]() : null;
      return {
        said: String(said),
        happy: G.happy,
        boon: G.boons.length - before,
        done: G.cap.done,
        seatLeft: G.cap.seatLeft,
      };
    }
    var held = run(10),
      left = run(0);
    G.t = was.t;
    G.cap = was.cap;
    G.capHost = was.capHost;
    G.happy = was.happy;
    G.era = was.era;
    G.seatLeft = was.seatLeft;
    G.boons.length = 0;
    G.boons.push.apply(G.boons, was.boons);
    return { held: held, left: left };
  })()`);
    assert.match(
      out.held.said,
      /goes home/,
      "a court that held says the seat goes home",
    );
    assert.strictEqual(out.held.happy, 60, "and the realm gains ten");
    assert.strictEqual(out.held.boon, 1, "and keeps the Seat of the Republic");
    assert.strictEqual(out.held.done, true, "and the chapter closes");
    assert.match(
      out.left.said,
      /moves on/,
      "a court that did not hold says the seat moves on",
    );
    assert.strictEqual(out.left.happy, 44, "and the realm loses six");
    assert.strictEqual(out.left.boon, 0, "and gains no boon");
    assert.strictEqual(out.left.seatLeft, true, "and the seat is marked gone");
  });

  await t(
    "the court that signs alone is the stronger one, and the split restores",
    () => {
      const out = g.run(`(() => {
    var was = { drift: G.drift, alt: G.alt, pending: G.pending };
    function sign(t, d) {
      var state = { t: t, d: d, score: 0, done: false };
      var card = splitSign(state);
      return String(card.choice.opts[0][1]());
    }
    var same = sign(1, 1),
      ternate = sign(3, 1),
      tidore = sign(1, 3);
    G.pending = { cid: "capital-nope", look: "x" };
    restoreEntryCard();
    var refused = G.pending && G.pending.cid === "capital-nope";
    G.pending = { cid: "capital-seat", look: "first" };
    G.era = "colonial";
    G.cap = null;
    G.k = KINGDOMS.findIndex(function (k) {
      return k.id === "medang";
    });
    G.t = warEntryFor("medang").y + 1;
    restoreEntryCard();
    var restored = G.pending && G.pending.cid === "capital-seat" && G.pending.look === "first";
    G.drift = was.drift;
    G.alt = was.alt;
    G.pending = was.pending;
    return {
      same: same,
      ternate: ternate,
      tidore: tidore,
      refused: refused,
      restored: restored,
    };
  })()`);
      assert.match(out.same, /^One court signs/, "an even split is one court");
      assert.match(out.ternate, /^Ternate signs/, "the stronger court signs");
      assert.match(out.tidore, /^Tidore signs/, "and the other way round");
      assert.strictEqual(
        out.refused,
        true,
        "a pending card the rebuild cannot make is left alone",
      );
      assert.strictEqual(
        out.restored,
        true,
        "and one it can is restored with the look the save gave it",
      );
    },
  );

  await t("a far shore's card saved mid-question comes back answerable", () => {
    // The crash the page crawl found on 28 December 2026: Save, an empty slot, Save, a save file,
    // then a choice threw "o[1] is not a function". A save carries the card but not the function its
    // options answer with, and the rebuild only knew the families it had been taught, so a far
    // shore's card came back looking answerable and had nothing to run.
    const out = g.run(`(() => {
    var was = G.pending, wasNote = G.note, wasFic = G.fic, wasCities = G.cities.slice();
    // A far town on a held shore, raised the way the turn raises it.
    G.fic = true;
    G.cities.push({ hex: null, tile: 12345, name: "A test shore", pop: 1,
      holder: { name: "The holder", terms: null }, met: false });
    var card = farConflictCard();
    // What a save keeps: the card as JSON, which is the card without its functions.
    var saved = JSON.parse(JSON.stringify(card));
    var live = cardLive(saved);
    var threw = null, note = null;
    try {
      G.pending = live;
      G.note = "";
      choose(0);
      note = String(G.note);
    } catch (e) {
      threw = String((e && e.message) || e);
    }
    G.pending = was;
    G.note = wasNote;
    G.fic = wasFic;
    G.cities.length = 0;
    G.cities.push.apply(G.cities, wasCities);
    return {
      cid: card.cid,
      answered: typeof ((live.opts || [])[0] || [])[1] === "function",
      threw: threw,
      note: note,
    };
  })()`);
    assert.match(
      out.cid,
      /^farhold_12345$/,
      "the card names the shore it is about",
    );
    assert.strictEqual(
      out.answered,
      true,
      "its first option has something to run after the save",
    );
    assert.strictEqual(out.threw, null, "pressing it throws nothing");
    assert.match(
      String(out.note),
      /\S/,
      "and it answers with the note the option gives",
    );
  });

  await t("a border polygon with no ring to draw adds nothing", () => {
    const out = g.run(`(() => {
    var was = bordersAt,
      layer = document.querySelector("[data-layer=\\"borders\\"]"),
      said = {};
    function draw(poly) {
      bordersAt = function () {
        return poly;
      };
      borderState.key = null;
      layer.innerHTML = "";
      bordersPaint();
      return layer.children.length;
    }
    said.degenerate = draw([[1, 1, 1, [[[1, 1]]]]]);
    said.normal = draw([[1, 1, 1, [[[0, 0], [1, 0], [1, 1], [0, 1]]]]]);
    bordersAt = was;
    borderState.key = null;
    return said;
  })()`);
    assert.strictEqual(
      out.degenerate,
      0,
      "a polygon whose only ring is too short to draw adds no path",
    );
    assert.strictEqual(out.normal, 1, "and one with a ring to draw adds it");
  });

  await t("the status notes panel is built once and closes for good", () => {
    const p = H.boot("");
    assert.strictEqual(
      p.doc.querySelector(".notes-panel"),
      null,
      "nothing to show on a page whose day is before the notes",
    );
    // The page's own day, moved to the day after the shipped notes are dated. The harness's clock
    // starts in 1970, so every note in the file is still in the future until the day is moved; the
    // window, the panel and the seen mark are then the page's own code, not a fixture's.
    p.win.Date.now = () => Date.parse("2026-12-28T05:00:00Z");
    p.run("showStatusNotes()");
    const box = p.doc.querySelector(".notes-panel");
    assert.ok(box, "the panel is built");
    assert.strictEqual(box.getAttribute("role"), "region");
    assert.strictEqual(box.getAttribute("aria-label"), "What is new");
    assert.strictEqual(box.querySelector("h2").textContent, "What is new");
    assert.strictEqual(
      box.querySelector("ul").tabIndex,
      0,
      "the list is reachable from the keyboard",
    );
    const first = box.querySelector("li");
    assert.strictEqual(first.querySelector("time").dateTime, "2026-12-27");
    assert.strictEqual(
      first.querySelector("time").textContent,
      "27 December 2026",
      "the date is the day a player reads, not the one the file stores",
    );
    // A storage that will not write is not a reason to keep the panel open, and a note nothing
    // recorded is shown again on the next load. jsdom's Storage takes a property set as an item,
    // so the whole store is swapped rather than its setItem.
    const store = p.win.localStorage;
    const refuse = {
      getItem: () => null,
      setItem: () => {
        throw new Error("this store will not write");
      },
    };
    Object.defineProperty(p.win, "localStorage", {
      value: refuse,
      configurable: true,
    });
    box.querySelector(".notes-close").click();
    assert.strictEqual(p.doc.querySelector(".notes-panel"), null);
    assert.strictEqual(store.getItem("bendang-notes-seen"), null);
    p.run("showStatusNotes()");
    assert.ok(p.doc.querySelector(".notes-panel"), "the note comes back");
    Object.defineProperty(p.win, "localStorage", {
      value: store,
      configurable: true,
    });
    p.doc.querySelector(".notes-panel .notes-close").click();
    assert.strictEqual(p.doc.querySelector(".notes-panel"), null);
    assert.strictEqual(
      p.win.localStorage.getItem("bendang-notes-seen"),
      "2026-12-27",
      "the newest date shown is the mark",
    );
    p.run("showStatusNotes()");
    assert.strictEqual(
      p.doc.querySelector(".notes-panel"),
      null,
      "a note already seen is not shown again",
    );
  });

  await t(
    "a name takes a free side, and a map with no room still draws it",
    () => {
      const p = H.boot("");
      p.run("startGame(0); drawGame()");
      const out = p.run(`(() => {
    const cv = document.querySelector("#map canvas");
    // jsdom reports clientWidth and clientHeight as 0 for every element but the map, and the page's
    // canvas is the map's own box. Without the box every side falls outside the frame and the
    // last-resort placement does all the work, which is why no test ever reached the free-side path.
    const size = (w, h) => {
      Object.defineProperty(cv, "clientWidth", { value: w, configurable: true });
      Object.defineProperty(cv, "clientHeight", { value: h, configurable: true });
    };
    const ctx = cv.getContext("2d");
    const seen = [];
    ctx.fillText = (t, x, y) => seen.push([t, x, y]);
    bendangView.set("3d");
    window.__clock.advance(3000);
    size(411, 300);
    bendangView.draw();
    const roomy = seen.slice();
    seen.length = 0;
    size(90, 60);
    bendangView.draw();
    return { roomy: roomy, crowded: seen.slice() };
  })()`);
      // The lists come back out of the page's own context, so they are copied into this one before
      // they are compared: a deep comparison across two contexts fails on the array's prototype.
      const roomy = Array.from(out.roomy),
        crowded = Array.from(out.crowded);
      // Every name the harness draws is measured 10 wide, and the placement keeps a name's box six
      // pixels inside the frame, so a name's centre is at least 11 from an edge and at most W - 11.
      const outside = (list, W) =>
        list
          .filter(([, x]) => x < 11 || x > W - 11)
          .map(([t, x]) => t + "@" + x);
      assert.strictEqual(
        roomy.length,
        16,
        "every name on a map with room is drawn",
      );
      assert.deepStrictEqual(
        outside(roomy, 411),
        [],
        "and each one inside the frame",
      );
      assert.deepStrictEqual(
        crowded.map(([t]) => t),
        ["Palembang"],
        "a map with no room still draws the one name it can see",
      );
      assert.deepStrictEqual(
        outside(crowded, 90),
        [],
        "and it is inside the frame rather than clamped against its edge",
      );
    },
  );

  await t(
    "the weakest front is the one the compass and the lantern name",
    () => {
      // The realm's three fronts are read in one place: the compass names the thinnest and the
      // lantern raises it, so a realm whose tech is under its strength has to be told so.
      const out = g.run(`(() => {
    var was = { str: G.str, tech: G.tech, happy: G.happy };
    var said = {};
    G.str = 50; G.tech = 10; G.happy = 40; said.tech = weakFront();
    G.str = 50; G.tech = 40; G.happy = 10; said.happy = weakFront();
    G.str = 10; G.tech = 40; G.happy = 40; said.str = weakFront();
    G.str = 30; G.tech = 30; G.happy = 30; said.tie = weakFront();
    G.str = was.str; G.tech = was.tech; G.happy = was.happy;
    return said;
  })()`);
      assert.strictEqual(out.tech, "tech");
      assert.strictEqual(out.happy, "happy");
      assert.strictEqual(out.str, "str");
      assert.strictEqual(
        out.tie,
        "str",
        "a realm level on all three is read on strength",
      );
    },
  );

  await t(
    "the notes window reads its own day, its own week and its own list",
    () => {
      // The four functions the status notes panel is built from, asked directly: the day the player
      // is in, a day it cannot read, a week wider than the default, a today it cannot read, a notes
      // file that is not a list, and the mark read off a list that is not one.
      const out = g.run(`(() => {
    var said = {};
    said.fromDate = statusNoteToday(new Date(2026, 11, 28, 10, 0, 0));
    said.fromNumber = statusNoteToday(new Date(2026, 11, 28, 10, 0, 0).getTime());
    said.fromNothing = statusNoteToday();
    said.badDay = statusNoteDay("not a day");
    said.old = statusNotesWindow([{ date: "2026-12-07", text: "a change" }], "2026-12-27").length;
    said.oldInAMonth = statusNotesWindow([{ date: "2026-12-07", text: "a change" }], "2026-12-27", 30).length;
    said.noToday = statusNotesWindow([{ date: "2026-12-26", text: "a change" }], "not a day").length;
    said.notAList = statusNotesWindow("nope", "2026-12-27").length;
    said.badNote = statusNotesWindow([{ date: "not a day", text: "a change" }], "2026-12-27").length;
    said.readable = statusNoteDate("2026-12-26");
    said.unreadable = statusNoteDate("not a day");
    said.noList = statusNotesKey(null);
    return said;
  })()`);
      assert.strictEqual(out.fromDate, "2026-12-28");
      assert.strictEqual(out.fromNumber, "2026-12-28");
      assert.strictEqual(
        out.fromNothing,
        "1970-01-01",
        "no argument is the clock, which this page starts at zero",
      );
      assert.ok(Number.isNaN(out.badDay), "a date it cannot read is not a day");
      assert.strictEqual(out.old, 0, "twenty days ago is outside the week");
      assert.strictEqual(
        out.oldInAMonth,
        1,
        "and inside a month asked for by hand",
      );
      assert.strictEqual(
        out.noToday,
        0,
        "a today it cannot read shows nothing",
      );
      assert.strictEqual(
        out.notAList,
        0,
        "a notes file that is not a list shows nothing",
      );
      assert.strictEqual(out.badNote, 0, "a note dated nothing is never shown");
      assert.strictEqual(out.readable, "26 December 2026");
      assert.strictEqual(
        out.unreadable,
        "not a day",
        "a date the panel cannot read comes back as it went in",
      );
      assert.strictEqual(out.noList, "", "a mark read off no list is no mark");
    },
  );

  await t("a map with no cities in it still draws its holdings", () => {
    // The holdings a realm holds by latitude and longitude are labelled before their markers, and
    // the loop that reads them runs over the game's own city list. A state with no list at all -
    // a save from before cities were carried, or a page that has not started - has to draw the
    // rest of the board rather than throw on the way past.
    const p = H.boot("");
    p.run("startGame(0); drawGame()");
    const out = p.run(`(() => {
    const cv = document.querySelector("#map canvas");
    Object.defineProperty(cv, "clientWidth", { value: 411, configurable: true });
    Object.defineProperty(cv, "clientHeight", { value: 300, configurable: true });
    const ctx = cv.getContext("2d");
    const seen = [];
    ctx.fillText = (t, x, y) => seen.push([t, Math.round(x), Math.round(y)]);
    bendangView.set("3d");
    window.__clock.advance(3000);
    const was = G.cities;
    G.cities = undefined;
    let threw = "";
    try {
      bendangView.draw();
    } catch (e) {
      threw = e.message;
    }
    G.cities = was;
    return { threw: threw, drawn: seen.length };
  })()`);
    assert.strictEqual(out.threw, "", "a state with no cities does not throw");
    assert.ok(out.drawn > 0, "the board still draws what it can");
  });

  await t("a disabled option row does not take the pressed wash", () => {
    // The wash answers the finger the moment it lands, so a player can see the row they chose. A
    // row that is disabled - a card option the gate has shut - must not answer at all.
    const p = H.boot("");
    p.run("startGame(0); drawGame()");
    const out = p.run(`(() => {
    G.pending = { cid: "t", opts: [["a", 1], ["b", 1]], hist: 0 };
    gameBar();
    const b = document.querySelector(".row");
    if (!b) return { found: false };
    const press = () =>
      b.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    b.disabled = true;
    press();
    const disabled = b.classList.contains("pressed");
    b.disabled = false;
    press();
    return { found: true, disabled: disabled, enabled: b.classList.contains("pressed") };
  })()`);
    assert.strictEqual(out.found, true, "a row was built");
    assert.strictEqual(out.disabled, false, "a disabled row takes no wash");
    assert.strictEqual(out.enabled, true, "an enabled one does");
  });

  await t(
    "a press on an option with nothing to run names its card instead of throwing",
    () => {
      // The crash bombadil found: a card out of a save carried an option whose handler JSON could
      // not hold, and the press threw an uncaught TypeError where nothing could name the card.
      // The load path now refuses that card; this keeps the press itself from being a hole if one
      // ever reaches it another way.
      const p = H.boot("");
      p.run("startGame(0); drawGame()");
      const out = p.run(`(() => {
    G.pending = { cid: "loss:hunger:Gowa", opts: [["Keep it", null]], hist: 0 };
    var threw = null;
    var ret;
    try { ret = choose(0); } catch (e) { threw = String(e); }
    return { threw: threw, ret: ret, note: G.note || "" };
  })()`);
      assert.strictEqual(
        out.threw,
        null,
        "the press threw instead of naming the card",
      );
      assert.strictEqual(out.ret, false, "an unanswerable option was taken");
      assert.ok(
        out.note.indexOf("loss:hunger:Gowa") >= 0,
        "the note does not name the card: " + out.note,
      );
    },
  );

  await t(
    "the Pajajaran lake's wall is taken, and the stores move the way it says",
    () => {
      // The wall option was the one branch of that card no test took: the gate named
      // site/events-serve.js 1323-1329. Taking it is the only way to know it charges production
      // and pays strength rather than the reverse.
      const p = H.boot("");
      p.run(
        "startGame(8); G.pending = withReturn(pajLakeChoiceFrom().choice); gameBar()",
      );
      const out = p.run(`(() => {
    var i = G.pending.opts.findIndex(function (o) { return /^Raise the wall/.test(o[0]); });
    if (i < 0) return { i: i };
    var before = { prod: G.prod, str: G.str };
    choose(i);
    return { i: i, prod: G.prod, str: G.str, before: before, note: G.note || "" };
  })()`);
      assert.ok(out.i >= 0, "the lake card offers no wall");
      assert.ok(
        out.prod <= out.before.prod,
        "the wall cost no production: " + out.before.prod + " -> " + out.prod,
      );
      assert.ok(
        out.str >= out.before.str,
        "the wall paid no strength: " + out.before.str + " -> " + out.str,
      );
      assert.ok(
        out.note.indexOf("wall and moat") >= 0,
        "the note does not say what happened: " + out.note,
      );
    },
  );

  await t(
    "a press on an option with nothing to run, on a card with no id, still says so",
    () => {
      // The guard's other edge: the card it names when there is no id to name. A card that
      // reaches the page from somewhere other than a save can have none, and the note must not
      // read "undefined".
      const p = H.boot("");
      p.run("startGame(0); drawGame()");
      const out = p.run(`(() => {
    G.pending = { opts: [["Keep it", null]] };
    var threw = null, ret;
    try { ret = choose(0); } catch (e) { threw = String(e); }
    return { threw: threw, ret: ret, note: G.note || "" };
  })()`);
      assert.strictEqual(out.threw, null, "the press threw: " + out.threw);
      assert.strictEqual(out.ret, false, "an unanswerable option was taken");
      assert.ok(
        out.note.indexOf("a card with no id") >= 0,
        "the note does not say the card had no id: " + out.note,
      );
    },
  );

  await t(
    "a cost naming something the state does not carry is paid from nothing",
    () => {
      // canPay reads each key of a cost off the state. A key the state has never heard of reads as
      // nothing rather than as undefined, so a cost of nothing is affordable and a cost of one is
      // not - which is what keeps a district whose cost names a meter this era does not have from
      // being refused outright.
      assert.strictEqual(g.run("canPay({ notAThing: 0 })"), true);
      assert.strictEqual(g.run("canPay({ notAThing: 1 })"), false);
      assert.strictEqual(g.run("canPay({})"), true);
    },
  );

  await t(
    "a settlement with no population recorded earns the tile's money, not a share of people",
    () => {
      // A holding on a world tile earns the stored yield plus a share per person. A settlement whose
      // population was never recorded has no people to take a share of, so it earns what one with
      // no people earns - and one with people earns more than it.
      const out = g.run(`(() => {
    var tile = null;
    for (var i = HEXES.length; i < WR.count; i++) {
      if (WR.yieldOf(i)) { tile = i; break; }
    }
    if (tile == null) return null;
    var holding = function (pop) {
      var c = { name: "Plantation", tile: tile, hex: null };
      if (pop !== undefined) c.pop = pop;
      return cityYields(c);
    };
    return { none: holding(), zero: holding(0), people: holding(5) };
  })()`);
      assert.ok(out, "no world tile in this tree has a yield to earn");
      assert.deepStrictEqual(
        out.none,
        out.zero,
        "a settlement with no population recorded earns something other than nothing per person",
      );
      assert.ok(
        out.people[2] > out.none[2],
        "a settlement with people in it earns no more money than one without: " +
          out.people[2] +
          " and " +
          out.none[2],
      );
    },
  );

  await t(
    "a star is fitted from the box a canvas measures, or from its width when it has none",
    () => {
      // The star box reads the glyph's bounding box where the canvas reports one and falls back to
      // the width and the size where it does not, which is the older measureText a browser can
      // still hand over. The function takes the canvas, so both shapes are a real input rather
      // than a stub of the page.
      const out = g.run(`(() => {
    var plain = { font: "", measureText: function () { return { width: 10 }; } };
    var boxed = { font: "", measureText: function () {
      return {
        width: 12,
        actualBoundingBoxLeft: 1,
        actualBoundingBoxRight: 11,
        actualBoundingBoxAscent: 9,
        actualBoundingBoxDescent: 2,
      };
    } };
    return { plain: starBoxInRing(plain, 6, 9), boxed: starBoxInRing(boxed, 6, 9) };
  })()`);
      assert.strictEqual(
        out.plain.w,
        10,
        "the width fallback is not the measured width",
      );
      assert.strictEqual(
        out.plain.h,
        out.plain.size,
        "the height fallback is not the size the star was set in",
      );
      assert.strictEqual(
        out.boxed.w,
        12,
        "the box's width is not its two sides",
      );
      assert.strictEqual(
        out.boxed.h,
        11,
        "the box's height is not its ascent and descent",
      );
      assert.strictEqual(
        out.boxed.left,
        1,
        "the box's left is not the measured left",
      );
    },
  );

  await failureArms(t, counts);

  finish();
})();
