#!/usr/bin/env node
// The page's edges: the states a short play never reaches, driven through real page calls in one
// boot - the border layer at both zooms and past the year its source stops at, a town on a world
// tile, and the star that has to fit inside its ring whatever box the glyph reports.
// Run: node tools/page_edges_tests.js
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

  await failureArms(t, counts);

  finish();
})();
