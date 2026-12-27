#!/usr/bin/env node
// The ArchaeoGLOBE check's own tests: the ladder, the coverage, the board, the uncovered choice and
// the rebuild, each asked with a layer doctored to break it, so a check that has stopped looking
// says so here rather than on the gate. Run: node tools/archaeoglobe_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const path = require("path");
const { failureArms, quiet, runner, tempFile } = require("./test_common.js");
const arc = require("./archaeoglobe_check.js");

const { counts, t, finish } = runner();

/** The layer the site ships, and a copy of it a test can break. */
const real = () =>
  arc.layerAt(path.join(__dirname, "..", "site", "data-archaeoglobe.js"));
const copy = () => JSON.parse(JSON.stringify(real().L));

(async () => {
  await t("the layer the site ships holds", async () => {
    const { said } = await quiet(async () => arc.check({ L: real().L }));
    assert.deepStrictEqual(said, [
      "archaeoglobe: the source is not here, so the rebuild was not run (ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab)",
    ]);
  });

  await t("a multiplier the ladder does not give is named", () => {
    const L = copy();
    const slice = L.AG_SLICES[0][0];
    const region = Object.keys(L.AG_LEVELS[slice]).find(
      (r) => r !== "indonesia",
    );
    L.AG_MULT[slice][region] = L.AG_MULT[slice][region] + 0.5;
    const problems = arc.check({ L: L, hexes: L.AG_HEXREGION.length });
    assert.strictEqual(problems.length, 1, problems.join(" | "));
    assert.match(problems[0], /the ladder gives/);
  });

  await t("a slice the layer carries no intensities for is named", () => {
    const L = copy();
    const slice = L.AG_SLICES[0][0];
    delete L.AG_LEVELS[slice];
    const problems = arc.check({ L: L, hexes: L.AG_HEXREGION.length });
    assert.strictEqual(problems.length, 1);
    assert.match(problems[0], /^the layer has no intensities for /);
  });

  await t("a region digit the layer does not know is named", () => {
    const L = copy();
    L.AG_REGIONS = ["a"];
    const problems = arc.check({ L: L, hexes: L.AG_HEXREGION.length });
    assert.ok(
      problems.some((p) => /is not one of the layer's regions/.test(p)),
    );
  });

  await t("a digit that is not base 36 is named", () => {
    const L = copy();
    L.AG_HEXREGION =
      L.AG_HEXREGION.slice(0, 10) + "!" + L.AG_HEXREGION.slice(11);
    const problems = arc.check({ L: L, hexes: L.AG_HEXREGION.length });
    assert.ok(
      problems.some((p) =>
        /carries something that is not a base-36 digit/.test(p),
      ),
      problems.join(" | "),
    );
  });

  await t("the uncovered choice is kept both ways it can be read", () => {
    const none = copy();
    none.AG_UNCOVERED = "none";
    assert.ok(
      arc
        .check({ L: none, hexes: none.AG_HEXREGION.length })
        .some((p) => /no hex is left uncovered/.test(p)),
      "the none choice with every hex covered",
    );
    const indo = copy();
    indo.AG_UNCOVERED = "indonesia";
    indo.AG_REGIONS = ["none"].concat(indo.AG_REGIONS);
    indo.AG_HEXREGION = "0".repeat(indo.AG_HEXREGION.length);
    assert.ok(
      arc
        .check({ L: indo, hexes: indo.AG_HEXREGION.length })
        .some((p) => /hexes are still uncovered/.test(p)),
      "the Indonesia choice with hexes left uncovered",
    );
  });

  await t("a layer with no uncovered region counts no hex as uncovered", () => {
    const L = copy();
    L.AG_REGIONS = L.AG_REGIONS.filter((r) => r !== "none");
    L.AG_UNCOVERED = "indonesia";
    const problems = arc.check({ L: L, hexes: L.AG_HEXREGION.length });
    assert.ok(!problems.some((p) => /uncovered/.test(p)), problems.join(" | "));
  });

  await t("a hex counted against a region the layer names nothing of", () => {
    // A layer whose own region list carries "none" but whose hexes are all somewhere else: the
    // count for the uncovered region is missing, and it counts as none.
    const L = {
      AG_PIN: { file: "x.tab" },
      AG_SLICES: [],
      AG_REGIONS: ["a", "none"],
      AG_HEXREGION: "00",
      AG_MULT: {},
      AG_LEVELS: {},
      AG_UNCOVERED: "none",
    };
    assert.deepStrictEqual(arc.check({ L: L, hexes: 2 }), [
      'no hex is left uncovered, but the uncovered choice is "none"',
    ]);
  });

  await t("a layer that does not speak for the whole board is named", () => {
    const L = copy();
    const problems = arc.check({ L: L, hexes: L.AG_HEXREGION.length + 1 });
    assert.deepStrictEqual(problems, [
      "the layer covers " +
        L.AG_HEXREGION.length +
        " hexes, the board has " +
        (L.AG_HEXREGION.length + 1),
    ]);
  });

  await t("the rebuild has to come out byte for byte the layer", async () => {
    const layer = real();
    const same = await tempFile(
      "archaeo-",
      "source.tab",
      "a source\n",
      async (dir, file) => {
        const { said } = await quiet(async () =>
          arc.check({
            L: layer.L,
            src: layer.src,
            source: file,
            build: { layer: () => ({ text: layer.src }) },
          }),
        );
        assert.deepStrictEqual(said, [], "nothing is said when it matches");
        return true;
      },
    );
    assert.strictEqual(same, true);
    await tempFile(
      "archaeo-",
      "source.tab",
      "a source\n",
      async (dir, file) => {
        const problems = arc.check({
          L: layer.L,
          src: layer.src,
          source: file,
          build: { layer: () => ({ text: "not the layer" }) },
        });
        assert.deepStrictEqual(problems, [
          "the layer is not what the source builds: run tools/build_archaeoglobe.js",
        ]);
      },
    );
  });

  await t("the run over the layer the site ships answers with 0", async () => {
    const { code, said } = await quiet(async () => arc.main({}));
    assert.strictEqual(code, 0);
    assert.match(
      said[said.length - 1],
      /^archaeoglobe: the ladder, the coverage and the release hold, [0-9]+ hexes$/,
    );
  });

  await t(
    "a run over a layer with a problem answers with 1 and names it",
    async () => {
      const L = copy();
      const slice = L.AG_SLICES[0][0];
      delete L.AG_LEVELS[slice];
      const { code, said } = await quiet(async () =>
        arc.main({ layer: { L: L, src: "" }, argv: [] }),
      );
      assert.strictEqual(code, 1);
      assert.match(
        said[said.length - 1],
        /^[0-9]+ problem\(s\) with the ArchaeoGLOBE layer$/,
      );
    },
  );

  await t(
    "a --source with no file after it falls back to the file in data",
    async () => {
      // The fallback is the file the layer pins, so the layer is handed one that is not here: the
      // run then says plainly that the rebuild was not run.
      const layer = real();
      const L = JSON.parse(JSON.stringify(layer.L));
      L.AG_PIN = { file: "no-such-source.tab" };
      const { code, said } = await quiet(async () =>
        arc.main({ layer: { L: L, src: layer.src }, argv: ["--source"] }),
      );
      assert.strictEqual(code, 0);
      assert.ok(
        said.some((l) => /the source is not here/.test(l)),
        said.join(" | "),
      );
    },
  );

  await t(
    "a source named on the command line is the file the rebuild reads",
    async () => {
      const layer = real();
      await tempFile(
        "archaeo-",
        "source.tab",
        "a source\n",
        async (dir, file) => {
          const { code, said } = await quiet(async () =>
            arc.main({
              layer: { L: layer.L, src: layer.src },
              argv: ["--source", file],
              build: { layer: () => ({ text: layer.src }) },
            }),
          );
          assert.strictEqual(code, 0);
          assert.ok(!said.some((l) => /the source is not here/.test(l)));
        },
      );
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
