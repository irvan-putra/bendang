#!/usr/bin/env node
// The travel panels builder's own tests: each drawing from numbers written here, the run over a
// page of their own, and the rebuild of the page that ships compared with itself. Run:
// node tools/build_expedition_panels_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { failureArms } = require("./test_common.js");
const panels = require("./build_expedition_panels.js");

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
  rows: [
    { name: "Pasai", to: "Pasai", days: 12, kind: "documented" },
    {
      name: "Long",
      to: "a destination name longer than twenty-two",
      days: 40,
      kind: "no record",
    },
    { name: "Kedah", to: "Kedah", days: 20, kind: "design" },
  ],
  withWind: 0.8,
  against: 1.3,
  away: 1.2,
  sailUntil: 1891,
  late: [
    { id: "srivijaya", end: 1400, grace: 1550 },
    { id: "mataram-sultanate", end: 1800, grace: 1950 },
  ],
  margin: 150,
  fateCost: 4,
  sites: 12,
  firstMention: 700,
});

/** A page with both markers in it, the way the note carries them. */
const pageOf = () =>
  "<h1>How the game plays</h1>\n" +
  panels.MARK.routes[0] +
  "\nold routes\n" +
  panels.MARK.routes[1] +
  "\n<p>between</p>\n" +
  panels.MARK.lateness[0] +
  "\nold lateness\n" +
  panels.MARK.lateness[1] +
  "\n<p>after</p>\n";

/** A tree on disk holding one page, for the run itself. */
const treeOf = (body) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "travel-panels-"));
  const file = path.join(dir, "index.html");
  fs.writeFileSync(file, body);
  return { dir, file };
};

(async () => {
  await t(
    "the routes drawing carries the days and the kind of every voyage",
    () => {
      const svg = panels.svgRoutes(numbers());
      assert.match(svg, /data-days="12 40 20"/);
      assert.match(svg, /data-kinds="documented no-record design"/);
      assert.match(svg, /data-with="0\.8" data-against="1\.3"/);
      assert.match(svg, /12 days/);
    },
  );

  await t("a destination too long for the label is cut short", () => {
    const svg = panels.svgRoutes(numbers());
    assert.match(svg, /a destination name lo…/);
    assert.ok(!svg.includes("a destination name longer than twenty-two"));
  });

  await t("a voyage list with nothing in it still draws a frame", () => {
    const n = Object.assign(numbers(), { rows: [] });
    const svg = panels.svgRoutes(n);
    assert.match(svg, /data-days=""/);
    assert.match(svg, /viewBox="0 0 440 88"/);
    assert.ok(!svg.includes("<rect"), "a bar was drawn for no voyage");
  });

  await t(
    "a voyage that counts no days draws no bar rather than dividing by nothing",
    () => {
      const n = Object.assign(numbers(), {
        rows: [{ name: "Port", to: "Port", days: 0, kind: "design" }],
      });
      const svg = panels.svgRoutes(n);
      assert.match(svg, /data-days="0"/);
      assert.match(svg, /width="0"/);
      assert.ok(!svg.includes("NaN"), "a bar was drawn at no size");
    },
  );

  await t("what went wrong reads as a line, whatever was thrown", () => {
    assert.strictEqual(
      panels.reason(new Error("the page is missing")),
      "the page is missing",
    );
    assert.strictEqual(panels.reason("a bare reason"), "a bare reason");
  });

  await t(
    "the lateness band draws the end, the grace and the zone after it",
    () => {
      const svg = panels.svgLateness(numbers());
      assert.match(svg, /data-end="1400, 1800"/);
      assert.match(svg, /data-grace="1550, 1950"/);
      assert.match(svg, /data-margin="150" data-cost="4"/);
      assert.match(svg, /Mataram Sultanate/);
      assert.match(svg, /text-anchor="middle">600</);
    },
  );

  await t("a lateness band with no realms still draws its axis", () => {
    const n = Object.assign(numbers(), { late: [] });
    const svg = panels.svgLateness(n);
    assert.match(svg, /data-end=""/);
    assert.match(svg, /viewBox="0 0 440 66"/);
    assert.match(svg, /2100/);
  });

  await t("a realm id is written the way a reader says it", () => {
    assert.strictEqual(panels.title("mataram-sultanate"), "Mataram Sultanate");
    assert.strictEqual(panels.title("aceh"), "Aceh");
  });

  await t("a drawing goes between its markers and nothing else moves", () => {
    const html = panels.put(pageOf(), panels.MARK.routes, "<svg>drawn</svg>");
    assert.match(html, /<!-- panel:routes:start -->\n<svg>drawn<\/svg>\n/);
    assert.match(html, /<p>between<\/p>/);
    assert.ok(!html.includes("old routes"));
  });

  await t("a page without the markers is refused by name", () => {
    assert.throws(
      () => panels.put("<h1>no markers</h1>", panels.MARK.routes, "<svg />"),
      /the page has no markers: <!-- panel:routes:start -->/,
    );
  });

  await t("a drawing and its caption are one figure", () => {
    const f = panels.figure("<svg />", "the caption");
    assert.match(f, /^<figure style="margin: 16px 0">\n<svg \/>\n/);
    assert.match(f, /<figcaption[^>]*>the caption<\/figcaption>\n<\/figure>$/);
  });

  await t("the run draws both panels and says what it drew", async () => {
    said.length = 0;
    const { dir, file } = treeOf(pageOf());
    try {
      const code = await panels.main({
        page: file,
        n: numbers(),
        log,
        err,
      });
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "travel panels: 3 voyages, 2 realms, margin 150",
      ]);
      const out = fs.readFileSync(file, "utf8");
      assert.ok(!out.includes("old routes"), "the old drawing was left in");
      assert.ok(!out.includes("old lateness"), "the old drawing was left in");
      assert.match(out, /data-days="12 40 20"/);
      assert.match(out, /data-end="1400, 1800"/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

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
        assert.ok(fs.readFileSync(out, "utf8").includes("data-days"));
        assert.ok(
          !fs.readFileSync(file, "utf8").includes("data-days"),
          "the page was written over as well",
        );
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
        const code = await panels.main({
          page: file,
          n: numbers(),
          log,
          err,
        });
        assert.strictEqual(code, 1);
        assert.deepStrictEqual(said, [
          "travel panels: the page has no markers: <!-- panel:routes:start -->",
        ]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "rebuilding the page that ships writes the page that ships",
    async () => {
      // The real numbers, through the game's own tables and windSail(), over a copy of the committed
      // page: what comes out has to be the committed page itself, or the drawing on it is stale.
      said.length = 0;
      const committed = fs.readFileSync(panels.PAGE, "utf8");
      const { dir, file } = treeOf(committed);
      try {
        const code = await panels.main({ page: file, log, err });
        assert.strictEqual(code, 0);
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
