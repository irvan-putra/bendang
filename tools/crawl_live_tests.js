#!/usr/bin/env node
// The tests for tools/crawl_live.js, driven against a fixture tree with a stubbed fetch rather
// than the live site, so both answers are measured: every page and reference answering, and a
// page or a reference that does not. Run: node tools/crawl_live_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { crawl, statusOf } = require("./crawl_live.js");

const made = [];
let pass = 0,
  fail = 0;
const t = async (name, fn) => {
  try {
    await fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
  }
};

/** A throwaway site tree, the same shape check_page_refs_tests.js builds. */
function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-crawl-"));
  made.push(dir);
  for (const [name, body] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, body);
  }
  return dir;
}

/** A fetch that answers from a table of path -> status, and counts what it was asked. */
function server(table) {
  const asked = [];
  global.fetch = async (url) => {
    const rel = String(url)
      .split("?")[0]
      .replace(/^https?:\/\/[^/]+\/bendang\//, "");
    asked.push(rel);
    const status = rel in table ? table[rel] : 404;
    if (status === "throw") throw new Error("no route");
    return { status };
  };
  return asked;
}

const quiet = async (fn) => {
  const said = [];
  const log = console.log;
  console.log = (...a) => said.push(a.join(" "));
  try {
    return { code: await fn(), said };
  } finally {
    console.log = log;
  }
};

const BASE = "https://example.test/bendang/";

(async () => {
  await t("a page and every reference answering is a clean crawl", async () => {
    const dir = tree({
      "index.html": '<script src="a.js"></script>',
      "a.js": "",
    });
    server({ "index.html": 200, "a.js": 200 });
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 0, said.join(" | "));
    assert(
      /ok   1 pages live, and all 1 references answer/.test(said.join(" ")),
    );
  });

  await t(
    "a page that does not answer fails the crawl, and says so",
    async () => {
      const dir = tree({
        "index.html": "<p>hi</p>",
        "gone.html": "<p>gone</p>",
      });
      server({ "index.html": 200, "gone.html": 404 });
      const { code, said } = await quiet(() =>
        crawl({ base: BASE, site: dir, reportOnly: false }),
      );
      assert.strictEqual(code, 1);
      assert(
        /FAIL site[\\/]gone.html: the page itself gone.html answered 404/.test(
          said.join(" "),
        ),
        said.join(" | "),
      );
    },
  );

  await t(
    "a reference that does not answer is reported with the page",
    async () => {
      const dir = tree({
        "index.html": '<script src="missing.js"></script>',
      });
      server({ "index.html": 200, "missing.js": 404 });
      const { code, said } = await quiet(() =>
        crawl({ base: BASE, site: dir, reportOnly: false }),
      );
      assert.strictEqual(code, 1);
      assert(
        /FAIL site[\\/]index.html: a reference missing.js answered 404/.test(
          said.join(" "),
        ),
        said.join(" | "),
      );
    },
  );

  await t("report-only prints the failures and still exits 0", async () => {
    const dir = tree({ "index.html": "<p>hi</p>" });
    server({ "index.html": 500 });
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: true }),
    );
    assert.strictEqual(code, 0);
    assert(
      /report-only: the failures above did not fail this run/.test(
        said.join(" "),
      ),
      said.join(" | "),
    );
  });

  await t(
    "a cold edge is retried once, and a second 500 is an answer",
    async () => {
      let n = 0;
      global.fetch = async () => ({ status: ++n === 1 ? 503 : 200 });
      assert.strictEqual(await statusOf(BASE + "index.html"), 200);
      n = 0;
      global.fetch = async () => ({ status: 500 });
      assert.strictEqual(await statusOf(BASE + "index.html"), 500);
    },
  );

  await t("a fetch that throws is reported, not swallowed", async () => {
    global.fetch = async () => {
      throw new Error("no route");
    };
    assert.strictEqual(await statusOf(BASE + "index.html"), "no route");
  });

  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  console.log(pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
