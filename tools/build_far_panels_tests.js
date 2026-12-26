#!/usr/bin/env node
// The far settlement panels builder's own tests: each drawing from numbers written here, the run
// over a page of their own, and the rebuild of the page that ships compared with itself. Run:
// node tools/build_far_panels_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { failureArms } = require("./test_common.js");
const panels = require("./build_far_panels.js");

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
const log = (m) => said.push(m);
const err = (m) => said.push(m);

/** The numbers the drawings need, written here rather than measured from the game. */
const numbers = () => ({
  land: 1000,
  closed: 250,
  range: [
    [1, 3],
    [1, 3],
    [1, 2.6],
  ],
  floor: [1, 1, 1],
  noLand: [1, 1, 1],
  one: [2, 1, 1],
  two: [4, 2, 2],
});

/** A page with both markers in it, the way the note carries them. */
const pageOf = () =>
  "<h1>How the game plays</h1>\n" +
  panels.MARK.yields[0] +
  "\nold yields\n" +
  panels.MARK.yields[1] +
  "\n<p>between</p>\n" +
  panels.MARK.merge[0] +
  "\nold merge\n" +
  panels.MARK.merge[1] +
  "\n<p>after</p>\n";

/** A tree on disk holding one page, for the run itself. */
const treeOf = (body) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "far-panels-"));
  const file = path.join(dir, "index.html");
  fs.writeFileSync(file, body);
  return { dir, file };
};

(async () => {
  await t("a number is written whole when it is whole", () => {
    assert.strictEqual(panels.num(1), "1");
    assert.strictEqual(panels.num(2.64), "2.6");
    assert.strictEqual(panels.num(2.65), "2.7");
  });

  await t("a tick is a rule with its value at the end of it", () => {
    const s = panels.tick(46, 334, 150, 2);
    assert.match(s, /<line x1="46" y1="150" x2="334" y2="150"/);
    assert.match(s, /text-anchor="end">2<\/text>/);
  });

  await t(
    "the floor's line is the drawing's own scale, worked out once",
    () => {
      assert.deepStrictEqual(
        panels.floorLineY(numbers()),
        [108.13, 108.13, 108.13],
      );
    },
  );

  await t(
    "the yields drawing carries the ranges, the floor and the no-land settlement",
    () => {
      const svg = panels.svgYields(numbers());
      assert.match(svg, /data-floor="1 1 1"/);
      assert.match(svg, /data-range-f="1 3"/);
      assert.match(svg, /data-range-p="1 3"/);
      assert.match(svg, /data-range-m="1 2.6"/);
      assert.match(svg, /data-noland="1 1 1"/);
      assert.match(svg, />food</);
      assert.match(svg, />production</);
      assert.match(svg, />money</);
      assert.match(svg, /1,000 land tiles, 250 with no land/);
    },
  );

  await t("the merge drawing carries both settlements' yields", () => {
    const svg = panels.svgMerge(numbers());
    assert.match(svg, /data-merge-one="2 1 1" data-merge-two="4 2 2"/);
    assert.match(svg, /one settlement/);
    assert.match(svg, /two on one tile/);
  });

  await t(
    "a build puts both drawings between their markers and nothing else moves",
    () => {
      const html = panels.build(pageOf(), numbers());
      assert.ok(
        !html.includes("old yields"),
        "the old yields drawing was left in",
      );
      assert.ok(
        !html.includes("old merge"),
        "the old merge drawing was left in",
      );
      assert.match(html, /<p>between<\/p>/);
      assert.match(html, /data-floor="1 1 1"/);
      assert.match(html, /data-merge-one="2 1 1"/);
    },
  );

  await t("a build with no numbers given measures them from the game", () => {
    const html = panels.build(pageOf());
    assert.match(html, /data-floor="[0-9. ]+"/);
    assert.match(html, /data-merge-one="[0-9. ]+"/);
  });

  await t("a page without the markers is refused by name", () => {
    assert.throws(
      () => panels.build("<h1>no markers</h1>", numbers()),
      /the page has no <!-- panel:yields:start --> \.\.\. <!-- panel:yields:end --> block/,
    );
  });

  await t("what went wrong reads as a line, whatever was thrown", () => {
    assert.strictEqual(
      panels.reason(new Error("the page is missing")),
      "the page is missing",
    );
    assert.strictEqual(panels.reason("a bare reason"), "a bare reason");
  });

  await t("the run writes the drawings and says what it measured", async () => {
    said.length = 0;
    const { dir, file } = treeOf(pageOf());
    try {
      const code = await panels.main({ page: file, n: numbers(), log, err });
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "far panels: written, floor 1 / 1 / 1, land ranges 1-3, 1-3, 1-2.6, no land 1 / 1 / 1",
      ]);
      const out = fs.readFileSync(file, "utf8");
      assert.match(out, /data-floor="1 1 1"/);
      assert.match(out, /data-merge-two="4 2 2"/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t(
    "a second run over the same page says it is already what the game measures",
    async () => {
      said.length = 0;
      const { dir, file } = treeOf(pageOf());
      try {
        await panels.main({ page: file, n: numbers(), log, err });
        const once = fs.readFileSync(file, "utf8");
        said.length = 0;
        const code = await panels.main({ page: file, n: numbers(), log, err });
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(said, [
          "far panels: already what the game measures",
        ]);
        assert.strictEqual(fs.readFileSync(file, "utf8"), once);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "the run writes where it is told rather than over the page",
    async () => {
      said.length = 0;
      const { dir, file } = treeOf(pageOf());
      const out = path.join(dir, "drawn.html");
      try {
        const code = await panels.main({
          page: file,
          out,
          n: numbers(),
          log,
          err,
        });
        assert.strictEqual(code, 0);
        assert.match(fs.readFileSync(out, "utf8"), /data-floor="1 1 1"/);
        assert.ok(!fs.readFileSync(file, "utf8").includes("data-floor"));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "the run refuses a page with no markers, and says which one",
    async () => {
      said.length = 0;
      const { dir, file } = treeOf("<h1>no markers</h1>");
      try {
        const code = await panels.main({ page: file, n: numbers(), log, err });
        assert.strictEqual(code, 1);
        assert.deepStrictEqual(said, [
          "far panels: the page has no <!-- panel:yields:start --> ... <!-- panel:yields:end --> block",
        ]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "rebuilding the page that ships finds the page that ships",
    async () => {
      // The real numbers, through the game's own yields(), over a copy of the committed page: the
      // drawing has to be the one already there, or what the note shows is not what the rule says.
      said.length = 0;
      const committed = fs.readFileSync(panels.PAGE, "utf8");
      const { dir, file } = treeOf(committed);
      try {
        const code = await panels.main({ page: file, log, err });
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(said, [
          "far panels: already what the game measures",
        ]);
        assert.strictEqual(
          fs.readFileSync(file, "utf8"),
          committed,
          "the rebuild differs from the page that ships",
        );
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
