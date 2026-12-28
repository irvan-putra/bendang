#!/usr/bin/env node
// The tests for tools/check_page_refs.js, run against fixture trees rather than the repo, so the
// passing and the failing path are both measured. Run: node tools/check_page_refs_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const refs = require("./check_page_refs.js");
const { failureArms } = require("./test_common.js");

const BASE = "https://vanipy.com/bendang/";
const counts = { pass: 0, fail: 0 };
const made = [];

/** One test's outcome: nothing when it held, or the reason it did not. The failing answer is a
 * value here so the runner's own failure line is something a test can ask for. */
function why(fn) {
  try {
    fn();
    return "";
  } catch (e) {
    return (e && e.message) || "it threw";
  }
}

function t(name, fn) {
  const reason = why(fn);
  if (reason) {
    counts.fail++;
    console.log("FAIL " + name + ": " + reason);
  } else {
    counts.pass++;
    console.log("ok   " + name);
  }
}

/** A throwaway site tree: { "page.html": "<html…", "a.js": "" } under one folder. */
function site(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-refs-"));
  made.push(dir);
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body, "utf8");
  }
  return dir;
}

const page = (body) =>
  "<!doctype html>\n<html><body>\n" + body + "\n</body></html>\n";

t("check_page_refs passes when every reference resolves", () => {
  const dir = site({
    "index.html": page(
      '<script src="a.js"></script><link href="sub/" />' +
        '<a href="' +
        BASE +
        'sub/">abs</a><a href="?embed=1">q</a><a href="#top">f</a>' +
        '<a href="https://example.test/x">out</a><a href="mailto:a@b.c">m</a>',
    ),
    "a.js": "",
    "sub/index.html": page('<a href="../index.html">up</a>'),
  });
  assert.strictEqual(refs.main({ site: dir, base: BASE }), 0);
});

t(
  "check_page_refs fails on a relative reference to a file that is gone",
  () => {
    const dir = site({ "index.html": page('<a href="gone.html">gone</a>') });
    assert.strictEqual(refs.main({ site: dir, base: BASE }), 1);
  },
);

t("check_page_refs fails on a missing script", () => {
  const dir = site({ "index.html": page('<script src="nope.js"></script>') });
  assert.strictEqual(refs.main({ site: dir, base: BASE }), 1);
});

t("check_page_refs catches a full address split across two lines", () => {
  // The shape that walked past the local link check and the anchor unwrap: a full address with
  // the closing tag split, on a page one directory down.
  const dir = site({
    "notes/plan/index.html": page(
      '<a href="' +
        BASE +
        'horizon-tiles-3.html"\n            >Horizon tiles 3</a\n          >',
    ),
  });
  assert.strictEqual(refs.main({ site: dir, base: BASE }), 1);
});

t("check_page_refs reads a directory address as its index.html", () => {
  const good = site({
    "index.html": page('<a href="notes/x/">x</a>'),
    "notes/x/index.html": page(""),
  });
  assert.strictEqual(refs.main({ site: good, base: BASE }), 0);
  const bad = site({ "index.html": page('<a href="notes/x/">x</a>') });
  assert.strictEqual(refs.main({ site: bad, base: BASE }), 1);
});

t(
  "check_page_refs resolves a path beside the page, not beside the site",
  () => {
    // notes/a/index.html linking "b/" means notes/a/b/, and that is the path that has to exist.
    const beside = site({
      "notes/a/index.html": page('<a href="b/">b</a>'),
      "notes/a/b/index.html": page(""),
    });
    assert.strictEqual(refs.main({ site: beside, base: BASE }), 0);
    const atRoot = site({
      "notes/a/index.html": page('<a href="b/">b</a>'),
      "b/index.html": page(""),
    });
    assert.strictEqual(refs.main({ site: atRoot, base: BASE }), 1);
  },
);

t("check_page_refs sets the exit code from what it found", () => {
  const before = process.exitCode;
  refs.cli({
    site: site({
      "index.html": page('<a href="a.html">a</a>'),
      "a.html": page(""),
    }),
    base: BASE,
    requireLabel: false,
  });
  assert.strictEqual(process.exitCode, 0);
  refs.cli({
    site: site({ "index.html": page('<a href="gone.html">gone</a>') }),
    base: BASE,
    requireLabel: false,
  });
  assert.strictEqual(process.exitCode, 1);
  process.exitCode = before;
});

t("a page without the version label fails when the label is required", () => {
  const dir = site({ "index.html": page("") });
  assert.strictEqual(
    refs.main({ site: dir, base: BASE, requireLabel: true }),
    1,
  );
  assert.strictEqual(
    refs.main({ site: dir, base: BASE, requireLabel: false }),
    0,
  );
  const labelled = site({
    "index.html": page('<script src="version-label.js" defer></script>'),
    "version-label.js": "// label\n",
  });
  assert.strictEqual(
    refs.main({ site: labelled, base: BASE, requireLabel: true }),
    0,
  );
});

t("check_page_refs treats a protocol-relative address as external", () => {
  const dir = site({ "index.html": page('<a href="//example.test/x">x</a>') });
  assert.strictEqual(refs.main({ site: dir, base: BASE }), 0);
});

t("check_page_refs treats a path above the site root as external", () => {
  const dir = site({
    "index.html": page('<a href="../../outside.html">up</a>'),
  });
  assert.strictEqual(refs.main({ site: dir, base: BASE }), 0);
});

t(
  "the site's own base is the page itself, and a path from the server root is external",
  () => {
    // Two references the fixture pages never wrote: the base with nothing after it is this page,
    // and a path from the server's root is somewhere this check does not look, so it is external
    // rather than a page that is missing.
    assert.deepStrictEqual(refs.resolve(BASE, "index.html", BASE), {
      kind: "self",
    });
    assert.deepStrictEqual(
      refs.resolve(BASE, "index.html", "/elsewhere/page.html"),
      { kind: "external" },
    );
  },
);

for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
// The runner's own failure line: a test that throws has to be counted and named, or a broken check
// would be read as a passing one. The arm lives in tools/test_common.js, shared with the other
// runner in tools; it runs here and puts the counts back, so the deliberate failure is not counted
// in this file's own total.
(async () => {
  await failureArms(t, counts);
  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exitCode = Math.min(counts.fail, 1);
})();
