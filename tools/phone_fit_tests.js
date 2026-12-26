#!/usr/bin/env node
// The phone fit script's own tests: every table shape it has an answer for, driven in a document
// of its own rather than in the pages that ship. Run:
// node tools/phone_fit_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { JSDOM } = require("jsdom");
const { failureArms } = require("./test_common.js");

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

const FILE = path.join(__dirname, "..", "site", "notes", "phone-fit.js");
const SOURCE = fs.readFileSync(FILE, "utf8");

/**
 * The script run in a document of its own: the page it fits, a screen that is narrow unless the
 * test says otherwise, and the timers it asks for kept so a test can fire them by hand.
 */
const page = (html, narrow) => {
  const dom = new JSDOM(html);
  dom.window.matchMedia = () => ({ matches: narrow !== false });
  const timers = [];
  const ctx = vm.createContext({
    window: dom.window,
    document: dom.window.document,
    setTimeout: (fn) => {
      timers.push(fn);
    },
  });
  vm.runInContext(SOURCE, ctx, { filename: FILE });
  const doc = dom.window.document;
  return {
    dom,
    doc,
    timers,
    /** The page has parsed, which is the first thing the script waits for. */
    ready: () => doc.dispatchEvent(new dom.window.Event("DOMContentLoaded")),
    /** The page has loaded, which fits again and asks for one more fit after it settles. */
    loaded: () => dom.window.dispatchEvent(new dom.window.Event("load")),
  };
};

/** A table with a header row and `rows` body rows, all plain cells. */
const table = (rows, head) =>
  "<table><thead><tr>" +
  (head || "<th>Place</th><th>Year</th>") +
  "</tr></thead><tbody>" +
  Array.from(
    { length: rows },
    (_, i) => "<tr><td>place " + i + "</td><td>" + (1500 + i) + "</td></tr>",
  ).join("") +
  "</tbody></table>";

(async () => {
  await t("the page gets the stylesheet the script carries", () => {
    const p = page(table(1));
    const style = p.doc.getElementById("phone-fit");
    assert.ok(style, "no style element with the phone-fit id");
    assert.match(style.textContent, /^\.permalink/);
    assert.match(style.textContent, /@media\(max-width:700px\)/);
  });

  await t("a small table becomes a stack of labelled rows", () => {
    const p = page(table(2));
    p.ready();
    const el = p.doc.querySelector("table");
    assert.strictEqual(el.className, "pf-stack");
    assert.strictEqual(el.rows[0].className, "pf-head");
    assert.strictEqual(el.rows[1].cells[0].getAttribute("data-label"), "Place");
    assert.strictEqual(el.rows[2].cells[1].getAttribute("data-label"), "Year");
  });

  await t(
    "a table longer than fourteen rows is only fitted to the width",
    () => {
      const p = page(table(15));
      p.ready();
      assert.strictEqual(p.doc.querySelector("table").className, "pf-fit");
      assert.strictEqual(
        p.doc.querySelector("tbody tr td").getAttribute("data-label"),
        null,
      );
    },
  );

  await t("a table with a spanning cell is only fitted to the width", () => {
    const p = page(
      '<table><thead><tr><th>Place</th><th>Year</th></tr></thead><tbody><tr><td colspan="2">both</td></tr></tbody></table>',
    );
    p.ready();
    assert.strictEqual(p.doc.querySelector("table").className, "pf-fit");
  });

  await t("a table whose first row is not all headers is only fitted", () => {
    const p = page(
      "<table><thead><tr><td>Place</td><td>Year</td></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>",
    );
    p.ready();
    assert.strictEqual(p.doc.querySelector("table").className, "pf-fit");
  });

  await t("a table with no rows is left alone", () => {
    const p = page("<table></table>");
    p.ready();
    assert.strictEqual(p.doc.querySelector("table").className, "");
  });

  await t("a table already stacked is left alone", () => {
    const p = page(table(1).replace("<table>", '<table class="pf-stack">'));
    p.ready();
    const el = p.doc.querySelector("table");
    assert.strictEqual(el.className, "pf-stack");
    assert.strictEqual(
      el.rows[1].cells[0].getAttribute("data-label"),
      null,
      "a stacked table was labelled a second time",
    );
  });

  await t("a table already fitted is left alone", () => {
    const p = page(table(1).replace("<table>", '<table class="pf-fit">'));
    p.ready();
    assert.strictEqual(p.doc.querySelector("table").className, "pf-fit");
  });

  await t("a header cell with no text labels nothing", () => {
    const p = page(table(1, "<th></th><th>Year</th>"));
    p.ready();
    const cells = p.doc.querySelector("tbody tr").cells;
    assert.strictEqual(cells[0].getAttribute("data-label"), null);
    assert.strictEqual(cells[1].getAttribute("data-label"), "Year");
  });

  await t("a wide screen is left alone", () => {
    const p = page(table(1), false);
    p.ready();
    assert.strictEqual(p.doc.querySelector("table").className, "");
  });

  await t(
    "the load event fits again, and once more after the page settles",
    () => {
      // A table that arrives after the page has parsed: the fit on load is what catches it, and the
      // timer the script asks for is the second pass.
      const p = page('<div id="later"></div>');
      p.ready();
      const doc = p.doc;
      const late = doc.createElement("table");
      late.innerHTML =
        "<thead><tr><th>Place</th><th>Year</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>";
      doc.body.appendChild(late);
      p.loaded();
      assert.strictEqual(late.className, "pf-stack");
      assert.strictEqual(
        p.timers.length,
        1,
        "the settle pass was not asked for",
      );
      p.timers[0]();
      assert.strictEqual(late.className, "pf-stack");
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
