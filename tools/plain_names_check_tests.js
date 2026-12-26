#!/usr/bin/env node
// The plain names check's own tests: pages the test writes, each carrying one of the things the
// check looks for, so the arms run even though the review pages that carried codes have none left.
// Run: node tools/plain_names_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { failureArms } = require("./test_common.js");
const plain = require("./plain_names_check.js");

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

/** A throwaway tree with the files a page needs, and the three the old name is checked in. */
const tree = (pages = {}, files = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-plain-"));
  made.push(dir);
  for (const [name, body] of Object.entries(pages)) {
    const at = path.join(dir, "site", "notes", name, "index.html");
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, body);
  }
  for (const [name, body] of Object.entries(files)) {
    const at = path.join(dir, name);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, body);
  }
  return dir;
};

/** The three files the old name is looked for in, with nothing in them. */
const quiet = {
  "site/walkthrough/index.html": "<p>nothing</p>",
  "site/details/index.html": "<p>nothing</p>",
  "README.md": "nothing",
};

const what = (found) => found.map((f) => f.what);

(async () => {
  await t("a code in a page's readable text is named", () => {
    const dir = tree({ review: "<p>Pick C3 for the coast.</p>" }, quiet);
    const found = plain.check({ root: dir, pages: ["review"] });
    assert.deepStrictEqual(what(found), ["C3"]);
    assert.strictEqual(found[0].page, "review");
    assert.ok(found[0].at > 0);
  });

  await t("a stage label and a part number are named too", () => {
    const dir = tree({ review: "<p>Stage B comes before Part 3.</p>" }, quiet);
    assert.deepStrictEqual(
      what(plain.check({ root: dir, pages: ["review"] })),
      ["Stage B", "Part 3"],
    );
  });

  await t("a code in an attribute is not readable text", () => {
    // The page's own words carry no code; the stored value is held to its label instead, which is
    // the next test. Here the input has no label at all, so that is the only thing named.
    const dir = tree(
      {
        review:
          '<p>Choose the coast, and the sea beside it.</p><input type="radio" name="q" value="C3" />',
      },
      quiet,
    );
    assert.deepStrictEqual(
      what(plain.check({ root: dir, pages: ["review"] })),
      ["C3 has no plain words on its label"],
    );
  });

  await t("a stored code whose label says what it means passes", () => {
    const dir = tree(
      {
        review:
          '<label><input type="radio" name="q" value="C3" />Take the coast and hold the river mouth</label>',
      },
      quiet,
    );
    assert.deepStrictEqual(plain.check({ root: dir, pages: ["review"] }), []);
  });

  await t("a stored code with no plain words on its label is named", () => {
    const dir = tree(
      { review: '<input type="radio" name="q" value="C3" />' },
      quiet,
    );
    assert.deepStrictEqual(
      what(plain.check({ root: dir, pages: ["review"] })),
      ["C3 has no plain words on its label"],
    );
  });

  await t(
    "a copied answer that reads the code instead of the label is named",
    () => {
      const dir = tree(
        {
          review: `<script>function pick() {
      const r = document.querySelector("input:checked");
      return r.value;
      }</script><p>Pick the coast, and the sea beside it.</p>`,
        },
        quiet,
      );
      assert.deepStrictEqual(
        what(plain.check({ root: dir, pages: ["review"] })),
        ["the copied answer reads the code, not the label"],
      );
    },
  );

  await t("a copied answer that reads the label passes", () => {
    const dir = tree(
      {
        review: `<script>function pick() {
      const r = document.querySelector("input:checked");
      return r.labels[0].textContent;
      }</script><p>Pick the coast, and the sea beside it.</p>`,
      },
      quiet,
    );
    assert.deepStrictEqual(plain.check({ root: dir, pages: ["review"] }), []);
  });

  await t("which of the two the answer reads first is what decides it", () => {
    // A pick() that names a label before it reads a value is reading the label; one that reads the
    // value first is reading the code, whatever it does afterwards.
    const labels = tree(
      {
        review: `<script>function pick() {
      const l = document.querySelector("label");
      const r = document.querySelector("input:checked");
      return r.value;
      }</script><p>Pick the coast, and the sea beside it.</p>`,
      },
      quiet,
    );
    assert.deepStrictEqual(
      plain.check({ root: labels, pages: ["review"] }),
      [],
    );
    const values = tree(
      {
        review: `<script>function pick() {
      const r = document.querySelector("input:checked");
      return r.value + document.querySelector("label").textContent;
      }</script><p>Pick the coast, and the sea beside it.</p>`,
      },
      quiet,
    );
    assert.deepStrictEqual(
      what(plain.check({ root: values, pages: ["review"] })),
      ["the copied answer reads the code, not the label"],
    );
  });

  await t("a page that is not there is named", () => {
    const dir = tree({}, quiet);
    assert.deepStrictEqual(what(plain.check({ root: dir, pages: ["gone"] })), [
      "the page is missing",
    ]);
  });

  await t(
    "the old name of the walkthrough is named where it comes back",
    () => {
      const dir = tree(
        {},
        Object.assign({}, quiet, {
          "site/details/index.html":
            "<p>The golden path, as it was called.</p>",
        }),
      );
      assert.deepStrictEqual(what(plain.check({ root: dir, pages: [] })), [
        '"golden path" is the old name of the walkthrough',
      ]);
    },
  );

  await t("one of those files missing is named", () => {
    const dir = tree({}, { "site/walkthrough/index.html": "<p>x</p>" });
    assert.deepStrictEqual(what(plain.check({ root: dir, pages: [] })), [
      "the file is missing",
      "the file is missing",
    ]);
  });

  await t("the report says how many were found, and exits one", () => {
    const said = [];
    const log = console.log;
    console.log = (m) => said.push(m);
    try {
      assert.strictEqual(
        plain.report([{ page: "review", what: "C3" }], ["review"]),
        1,
      );
      assert.deepStrictEqual(said, [
        "review: C3",
        "1 codes or labels in readable text: fix them",
      ]);
      said.length = 0;
      assert.strictEqual(plain.report([], ["a", "b"]), 0);
      assert.deepStrictEqual(said, [
        "2 review pages: no code or stage label in readable text, ok",
      ]);
    } finally {
      console.log = log;
    }
  });

  await t("the readable text drops scripts, quotes and runs of space", () => {
    const text = plain.readable(
      '<style>p{}</style><script>var x = 1;</script><p>one "C3" two\u201cD4\u201d three</p>',
    );
    assert.strictEqual(text.trim(), "one two three");
  });

  await t("a label is read only when the input is inside one", () => {
    const inside = '<label><input value="C3" /></label>';
    assert.ok(plain.labelled(inside, inside.indexOf('value="C3"')).length > 0);
    const outside = '<input value="C3" />';
    assert.strictEqual(plain.labelled(outside, 0), "");
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
