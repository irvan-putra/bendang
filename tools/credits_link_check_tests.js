#!/usr/bin/env node
// The credits link check's own tests: each shape of link it allows and each shape it refuses, the
// section read out of a page, and the two refusals the self test plants. Run:
// node tools/credits_link_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms } = require("./test_common.js");
const credits = require("./credits_link_check.js");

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

// What a run printed: the check's own report and its refusals both land here, and each test clears
// it before it starts.
const said = [];
const log = (m) => said.push(m);
const err = (m) => said.push(m);
/** Run the check over a page, and hand back what it said. */
const run = (o) => {
  said.length = 0;
  return credits.main(Object.assign({ log, err }, o));
};

/** A Details page whose Credits section holds the links given. */
const pageOf = (...links) =>
  '<h1>Details</h1><h2 id="credits">Credits</h2><ul>' +
  links.map((l) => '<li><a href="' + l + '">x</a></li>').join("") +
  '</ul><h2 id="next">Next</h2><p>more</p>';

(async () => {
  await t("a web page that is not this site is allowed", () => {
    assert.strictEqual(
      credits.hrefProblem("https://www.unesco.org/en/places"),
      null,
    );
  });

  await t(
    "the repository's own docs are allowed, both ways it is written",
    () => {
      assert.strictEqual(credits.hrefProblem("docs/borders-notice.md"), null);
      assert.strictEqual(
        credits.hrefProblem(
          "https://github.com/irvan-putra/bendang/blob/main/docs/borders-notice.md",
        ),
        null,
      );
    },
  );

  await t("the issue a credit comes from is allowed", () => {
    assert.strictEqual(
      credits.hrefProblem("https://github.com/irvan-putra/bendang/issues/5"),
      null,
    );
    assert.strictEqual(
      credits.hrefProblem(
        "https://github.com/irvan-putra/bendang/pull/12#discussion_r34",
      ),
      null,
    );
  });

  await t("a link to another page of this site is refused", () => {
    assert.match(
      credits.hrefProblem("../notes/regency-province-data/index.html#big-2026"),
      /another page of the site/,
    );
    assert.match(
      credits.hrefProblem("https://www.vanipy.com/notes/borders/"),
      /a page of this site/,
    );
  });

  await t("a link into the repository at something else is refused", () => {
    assert.match(
      credits.hrefProblem(
        "https://github.com/irvan-putra/bendang/blob/main/site/page.js",
      ),
      /something other than a docs markdown file/,
    );
  });

  await t("an anchor inside Details is refused", () => {
    assert.match(
      credits.hrefProblem("#border-credit"),
      /anchor inside Details/,
    );
  });

  await t("a link that is not a web link is refused", () => {
    assert.match(
      credits.hrefProblem("mailto:irvan.putra@gmail.com"),
      /not a web link/,
    );
  });

  await t("an empty link is refused", () => {
    assert.match(credits.hrefProblem("  "), /an empty link/);
  });

  await t("a relative file that is not a docs markdown is refused", () => {
    assert.match(
      credits.hrefProblem("docs/borders-notice.txt"),
      /another page of the site/,
    );
  });

  await t("the Credits section stops at the next heading", () => {
    const section = credits.creditsSection(pageOf("https://example.org/a"));
    assert.match(section, /^<h2 id="credits"/);
    assert.ok(!section.includes("more"));
  });

  await t(
    "a Credits section that runs to the end of the page is the rest of it",
    () => {
      const section = credits.creditsSection(
        '<h2 id="credits">Credits</h2><a href="#x">x</a>',
      );
      assert.match(section, /<a href="#x">x<\/a>$/);
    },
  );

  await t("a page with no Credits section has none to read", () => {
    assert.strictEqual(credits.creditsSection("<h1>Details</h1>"), "");
    assert.deepStrictEqual(credits.problems("<h1>Details</h1>"), [
      "Details carries no Credits section",
    ]);
  });

  await t("a section's links are named with what is wrong with each", () => {
    const found = credits.problems(
      pageOf("#top", "https://example.org/ok", "mailto:someone@example.org"),
    );
    assert.deepStrictEqual(found, [
      'the credit link "#top" points at an anchor inside Details',
      'the credit link "mailto:someone@example.org" is not a web link',
    ]);
  });

  await t("the run says how many links it read and exits zero", () => {
    const code = run({ html: pageOf("https://example.org/a", "docs/a.md") });
    assert.strictEqual(code, 0);
    assert.strictEqual(
      said[0],
      "credits links: 2 links in the Credits section, all of them point outward",
    );
  });

  await t("the run names each problem and exits one", () => {
    const code = run({ html: pageOf("#top") });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      'FAIL the credit link "#top" points at an anchor inside Details',
      "credits links: 1 links in the Credits section, 1 problem(s)",
    ]);
  });

  await t("the run says so when Details is not there", () => {
    assert.strictEqual(run({ html: "" }), 1);
    assert.deepStrictEqual(said, [
      "credits links: site/details/index.html is not there",
    ]);
  });

  await t(
    "the self test catches a page link and an anchor on this page",
    () => {
      assert.strictEqual(run({ selfTest: true }), 0);
      assert.deepStrictEqual(said, [
        "credits links self-test: a page link and an anchor are both caught",
        said[1],
      ]);
      assert.match(said[1], /^credits links: \d+ links in the Credits section/);
    },
  );

  await t(
    "the self test says what went unreported when the page has no section",
    () => {
      // A page with no Credits section: neither fault has anywhere to be planted, so nothing is
      // reported and the self test has to say which links it could not get caught.
      assert.strictEqual(run({ html: "<h1>Details</h1>", selfTest: true }), 1);
      assert.deepStrictEqual(said, [
        "credits links self-test: nothing was reported for " +
          "../notes/regency-province-data/index.html#big-2026 or #border-credit",
      ]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
