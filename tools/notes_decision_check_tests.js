#!/usr/bin/env node
// The notes decision check's own tests: every shape of decision block it refuses, read off pages
// written here rather than off the one review page that ships. Run:
// node tools/notes_decision_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { failureArms } = require("./test_common.js");
const decisions = require("./notes_decision_check.js");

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

// What a run printed, one recorder for the whole file: the check's report and its refusals both
// land here, and each test clears it before it starts.
const said = [];
const log = (m) => said.push(m);
/** Run the check over a tree, and hand back what it said. */
const run = (o) => {
  said.length = 0;
  return decisions.main(Object.assign({ log }, o));
};

/** A radio input, with the attributes a page sets on it. */
const radio = (name, value, attrs) =>
  `<input type="radio" name="${name}" value="${value}"${attrs ? " " + attrs : ""} />`;
/** A label holding the option that was taken, with the CHOSEN tag where a reader sees it. */
const chosen = (name, value, attrs = "checked disabled") =>
  `<label class="choice">${radio(name, value, attrs)} <span class="tag chosen">CHOSEN</span></label>`;
/** A label holding an option that was not taken, enabled unless the page disables it. */
const other = (name, value, attrs = "") =>
  `<label class="choice">${radio(name, value, attrs)}</label>`;
/** A block row: the question, the option it took, or open. */
const row = (q, pick, extra) =>
  pick === null
    ? `<tr data-q="${q}" data-open${extra || ""}></tr>`
    : `<tr data-q="${q}" data-chosen="${pick}"${extra || ""}></tr>`;
/** A decision block, open or settled. */
const blockOf = (rows, open) =>
  `<section class="decision${open ? " open" : ""}">${rows.join("")}</section>`;
/** A page: a block, then the form it describes. */
const pageOf = (blockHtml, ...fields) =>
  "<h1>Sample</h1>" + blockHtml + fields.join("");

/** A settled page that answers its one question, and the two options it was choosing between. */
const settled = () =>
  pageOf(blockOf([row("q", "A")]), chosen("q", "A"), other("q", "B"));

/** A tree on disk holding one review page, for the run itself. */
const treeOf = (body) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "notes-decision-test-"));
  const at = path.join(root, "site/notes", "world-map-plan");
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, "index.html"), body);
  return root;
};

(async () => {
  await t("a settled page that answers its question has nothing wrong", () => {
    assert.deepStrictEqual(decisions.checkPage(settled()), []);
  });

  await t("a page with no choices needs no decision block", () => {
    assert.deepStrictEqual(
      decisions.checkPage("<h1>Nothing to choose</h1>"),
      [],
    );
  });

  await t("a page with choices and no block says so", () => {
    assert.deepStrictEqual(
      decisions.checkPage(pageOf("", chosen("q", "A"), other("q", "B"))),
      ["no decision block"],
    );
  });

  await t("a raw message id in an attribute is refused", () => {
    const html = settled().replace(
      '<section class="decision">',
      '<section class="decision" data-message="wamid.TEST0000">',
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "a raw message id or data-message attribute, neither of which belongs in public pages",
    ]);
  });

  await t("a raw message id quoted in the page's text is refused", () => {
    const html = settled() + "<p>from ingressevent-TEST0000</p>";
    assert.deepStrictEqual(decisions.checkPage(html), [
      "a raw message id or data-message attribute, neither of which belongs in public pages",
    ]);
  });

  await t("a question named twice is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A"), row("q", "A")]),
      chosen("q", "A"),
      other("q", "B"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), ["q: named twice"]);
  });

  await t("a row for a question the page does not ask is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A"), row("r", "C")]),
      chosen("q", "A"),
      other("q", "B"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "r: a row for a question the page does not ask",
    ]);
  });

  await t("a row that names neither an option nor open is refused", () => {
    const html = pageOf(
      blockOf(['<tr data-q="q"></tr>']),
      chosen("q", "A"),
      other("q", "B"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "q: neither an option nor open",
    ]);
  });

  await t("a row naming an option the form does not offer is refused", () => {
    const html = pageOf(
      blockOf([row("q", "C")]),
      chosen("q", "A"),
      other("q", "B"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      'q: "C" is not an option the form offers',
    ]);
  });

  await t("a decided option that is not checked is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A")]),
      chosen("q", "A", "disabled"),
      other("q", "B"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "q: the decided option is not checked",
    ]);
  });

  await t("a decided option that is not disabled is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A")]),
      chosen("q", "A", "checked"),
      other("q", "B", "disabled"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "q: the decided option is not disabled",
    ]);
  });

  await t("a decided option with no CHOSEN tag is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A")]),
      '<label class="choice">' +
        radio("q", "A", "checked disabled") +
        "</label>",
      other("q", "B"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "q: the decided option carries no CHOSEN tag",
    ]);
  });

  await t("a question with no row in the block is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A")]),
      chosen("q", "A"),
      other("q", "B"),
      other("r", "C"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "r: a question with no row in the block",
    ]);
  });

  await t("an open question in a block not marked open is refused", () => {
    const html = pageOf(
      blockOf([row("q", null)]),
      other("q", "A", ""),
      other("q", "B", ""),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "the page has an open question but its block is not marked open",
    ]);
  });

  await t("an open page with a disabled input is refused", () => {
    const html = pageOf(
      blockOf([row("q", null)], true),
      other("q", "A", "disabled"),
      other("q", "B", "disabled"),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "an open page has a disabled input",
    ]);
  });

  await t(
    "a block marked open over a page that answers everything is refused",
    () => {
      const html = pageOf(
        blockOf([row("q", "A")], true),
        chosen("q", "A"),
        other("q", "B"),
      );
      assert.deepStrictEqual(decisions.checkPage(html), [
        "the block says open and every question is answered",
      ]);
    },
  );

  await t("a settled page that leaves its inputs enabled is refused", () => {
    const html = pageOf(
      blockOf([row("q", "A")]),
      chosen("q", "A", "checked"),
      other("q", "B", ""),
    );
    assert.deepStrictEqual(decisions.checkPage(html), [
      "q: the decided option is not disabled",
      "a settled page leaves its inputs enabled",
    ]);
  });

  await t("the block is read as rows carrying their own question", () => {
    const b = decisions.block(
      '<section class="decision open"><tr data-q="q" data-open></tr></section>',
    );
    assert.strictEqual(b.open, true);
    assert.deepStrictEqual(b.rows, [{ q: "q", chosen: undefined, open: true }]);
    assert.strictEqual(decisions.block("<p>no block</p>"), null);
  });

  await t("a page's questions are read off its radio inputs", () => {
    const qs = decisions.questions(settled());
    assert.deepStrictEqual([...qs.keys()], ["q"]);
    assert.deepStrictEqual([...qs.get("q").keys()], ["A", "B"]);
  });

  await t("a radio with no name or no value is not a question", () => {
    const html = pageOf(
      "",
      '<input type="radio" value="A" />',
      '<input type="radio" name="q" />',
    );
    assert.deepStrictEqual(decisions.questions(html).size, 0);
  });

  await t(
    "the label around an option is read from where the option sits",
    () => {
      const html =
        '<label class="choice">' + radio("q", "A") + " CHOSEN</label>";
      const at = html.indexOf("<input");
      assert.match(decisions.labelled(html, at), /^<label class="choice">/);
      assert.strictEqual(decisions.labelled(html.slice(at), 0), "");
    },
  );

  await t("the run says the pages are fine and exits zero", () => {
    const root = treeOf(settled());
    try {
      assert.strictEqual(run({ root }), 0);
      assert.deepStrictEqual(said, [
        "1 review pages: every question carries its decision, and a settled page is closed, ok",
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  await t("the run names each problem and exits one", () => {
    const root = treeOf(pageOf("", chosen("q", "A"), other("q", "B")));
    try {
      assert.strictEqual(run({ root }), 1);
      assert.deepStrictEqual(said, [
        "world-map-plan: no decision block",
        "1 problems in the review pages' decisions: fix them",
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  await t("the run says a review page is missing", () => {
    const root = fs.mkdtempSync(
      path.join(os.tmpdir(), "notes-decision-empty-"),
    );
    try {
      assert.deepStrictEqual(decisions.check(root), [
        { page: "world-map-plan", what: "the page is missing" },
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  await t("this repository's review page passes", () => {
    assert.deepStrictEqual(decisions.check(path.join(__dirname, "..")), []);
  });

  await t("the self test with no cases has nothing to say", () => {
    // Called with no logger and no cases it prints nothing of its own, and nothing failed.
    assert.strictEqual(decisions.selfTest([]), 0);
  });

  await t("the self test passes on its own cases", () => {
    assert.strictEqual(run({ selfTest: true }), 0);
    assert.strictEqual(said[said.length - 1], "self-tests pass");
    assert.ok(
      said.some((l) => /^ok {3}a settled page with a decision passes$/.test(l)),
    );
  });

  await t("the self test names a case that did not behave", () => {
    // A case that asks for a failure on a page that has nothing wrong with it: the self test has to
    // count it and say how many failed.
    const code = run({
      selfTest: true,
      cases: [
        ["a case that asks for a failure it does not get", "<h1>x</h1>", 1],
      ],
    });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "FAIL a case that asks for a failure it does not get",
      "1 self-tests failed",
    ]);
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
