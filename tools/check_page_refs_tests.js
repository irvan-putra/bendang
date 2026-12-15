#!/usr/bin/env node
// The tests for tools/check_page_refs.js, run against fixture trees rather than the repo, so the
// passing and the failing path are both measured. Run: node tools/check_page_refs_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const refs = require("./check_page_refs.js");

const BASE = "https://vanipy.com/bendang/";
let pass = 0,
  fail = 0;
const made = [];

function t(name, fn) {
  try {
    fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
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
  });
  assert.strictEqual(process.exitCode, 0);
  refs.cli({
    site: site({ "index.html": page('<a href="gone.html">gone</a>') }),
    base: BASE,
  });
  assert.strictEqual(process.exitCode, 1);
  process.exitCode = before;
});

for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
console.log(pass + " passed, " + fail + " failed");
if (fail) process.exitCode = 1;
