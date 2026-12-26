#!/usr/bin/env node
// The table label check's own tests: a page whose cells have no label, a table with no header row,
// a spanning cell, and the write that puts the labels in, all over a tree the test builds. Run:
// node tools/table_labels_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { failureArms } = require("./test_common.js");
const table = require("./table_labels.js");

const made = [];
const counts = { pass: 0, fail: 0 };
// One test's outcome: nothing when it held, or the reason it did not. A value rather than a branch
// inside the runner, so the runner's own failure line can be driven by a test that throws.
const why = async (fn) => {
  try {
    await fn();
    return "";
  } catch (e) {
    return (e && e.message) || "it threw";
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

/** A throwaway site tree, with the pages a case needs. */
const tree = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-tables-"));
  made.push(dir);
  for (const [name, body] of Object.entries(files)) {
    const at = path.join(dir, "site", name, "index.html");
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, body);
  }
  return dir;
};

/** A table whose one body row has no labels, with the header row the labels come from. */
const BARE = `<table><tr><th>Realm</th><th>Treasury</th></tr><tr><td>Kutai</td><td>105</td></tr></table>`;
/** The same table with the labels already written in. */
const LABELLED = `<table><tr><th>Realm</th><th>Treasury</th></tr><tr><td data-label="Realm">Kutai</td><td data-label="Treasury">105</td></tr></table>`;

(async () => {
  await t("a cell with no label is named, and nothing is written", () => {
    const dir = tree({ notes: BARE });
    const r = table.run({ root: dir });
    assert.deepStrictEqual(r.missing, [
      'site/notes/index.html: a cell under "Realm" has no label',
      'site/notes/index.html: a cell under "Treasury" has no label',
    ]);
    assert.strictEqual(r.pages, 1);
    assert.strictEqual(r.tables, 1);
    assert.strictEqual(r.added, 0);
    assert.strictEqual(
      fs.readFileSync(path.join(dir, "site/notes/index.html"), "utf8"),
      BARE,
      "the check wrote to the page",
    );
  });

  await t("a labelled table has nothing to say", () => {
    const dir = tree({ notes: LABELLED });
    assert.deepStrictEqual(table.run({ root: dir }).missing, []);
  });

  await t("--write puts the labels in and counts them", () => {
    const dir = tree({ notes: BARE });
    const r = table.run({ root: dir, write: true });
    assert.strictEqual(r.added, 2);
    assert.deepStrictEqual(r.missing, []);
    assert.strictEqual(
      fs.readFileSync(path.join(dir, "site/notes/index.html"), "utf8"),
      LABELLED,
    );
  });

  await t("a table with no header row is left alone and said so", () => {
    const dir = tree({ notes: "<table><tr><td>Kutai</td></tr></table>" });
    const r = table.run({ root: dir });
    assert.deepStrictEqual(r.skipped, ["site/notes/index.html: no header row"]);
    assert.deepStrictEqual(r.missing, []);
  });

  await t("a spanning cell is not given the header of one column", () => {
    const dir = tree({
      notes: `<table><tr><th>Realm</th><th>Treasury</th></tr><tr><td colspan="2">both</td></tr></table>`,
    });
    const r = table.run({ root: dir });
    assert.deepStrictEqual(r.missing, []);
    assert.strictEqual(r.tables, 1);
  });

  await t("a page with no table is not counted", () => {
    const dir = tree({ notes: "<p>no table here</p>" });
    const r = table.run({ root: dir });
    assert.strictEqual(r.pages, 0);
    assert.strictEqual(r.tables, 0);
  });

  await t("the game page is not one of the pages", () => {
    const dir = tree({ notes: BARE });
    fs.writeFileSync(path.join(dir, "site/index.html"), BARE);
    const found = table.pages(dir).map((p) => path.relative(dir, p));
    assert.deepStrictEqual(found, ["site/notes/index.html"]);
  });

  await t("a header row is read with its tags and spacing taken out", () => {
    assert.deepStrictEqual(
      table.headers("<tr><th> a <b>bold</b>  head </th></tr>"),
      ["a bold head"],
    );
    assert.strictEqual(table.headers("<tr><td>no header</td></tr>"), null);
  });

  await t(
    "body rows are the cells after the header, and a row with none is skipped",
    () => {
      const rows = table.body(
        "<tr><th>h</th></tr><tr><td>a</td></tr><tr><p>no cell</p></tr>",
      );
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].length, 1);
    },
  );

  await t(
    "a label is skipped when the header row has no name for the column",
    () => {
      assert.deepStrictEqual(
        table.label("<tr><th></th></tr><tr><td>x</td></tr>", "", false),
        {
          added: 0,
          missing: [],
          next: "<tr><th></th></tr><tr><td>x</td></tr>",
        },
      );
    },
  );

  await t(
    "labelHtml labels the tables in a string a generator is about to write",
    () => {
      const out = table.labelHtml("<p>hi</p>" + BARE);
      assert.strictEqual(out, "<p>hi</p>" + LABELLED);
    },
  );

  await t(
    "the command line exits one on a cell with no label and says so",
    () => {
      const dir = tree({ notes: BARE });
      const said = [];
      assert.strictEqual(table.cli({ root: dir, log: (m) => said.push(m) }), 1);
      assert.deepStrictEqual(said, [
        'site/notes/index.html: a cell under "Realm" has no label',
        'site/notes/index.html: a cell under "Treasury" has no label',
        "1 pages, 1 tables, 2 cells with no label",
      ]);
    },
  );

  await t("the command line writes and exits zero when it is told to", () => {
    const dir = tree({ notes: BARE });
    const said = [];
    assert.strictEqual(
      table.cli({ root: dir, write: true, log: (m) => said.push(m) }),
      0,
    );
    assert.deepStrictEqual(said, [
      "2 labels written across 1 pages, 0 tables left alone",
    ]);
  });

  await t("the command line exits zero when every cell is labelled", () => {
    const dir = tree({ notes: LABELLED });
    const said = [];
    assert.strictEqual(table.cli({ root: dir, log: (m) => said.push(m) }), 0);
    assert.deepStrictEqual(said, ["1 pages, 1 tables, 0 cells with no label"]);
  });

  await t("the pages can be handed in instead of walked", () => {
    const dir = tree({ notes: BARE });
    const file = path.join(dir, "site/notes/index.html");
    assert.deepStrictEqual(table.run({ root: dir, files: [file] }).pages, 1);
    assert.ok(table.pages().length > 0, "the real tree has no pages");
  });

  await t(
    "a table with no header row is said so by the command line too",
    () => {
      const dir = tree({ notes: "<table><tr><td>Kutai</td></tr></table>" });
      const said = [];
      assert.strictEqual(table.cli({ root: dir, log: (m) => said.push(m) }), 0);
      assert.deepStrictEqual(said, [
        "site/notes/index.html: no header row",
        "1 pages, 1 tables, 0 cells with no label",
      ]);
    },
  );

  await t("both entries answer when called with nothing at all", () => {
    const log = console.log;
    console.log = (l) => void l;
    try {
      assert.ok(table.run().pages > 0, "the tree has no pages");
      assert.strictEqual(table.cli(), 0);
    } finally {
      console.log = log;
    }
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
