#!/usr/bin/env node
// The tests for tools/crawl_live.js, driven against a fixture tree with a stubbed fetch rather
// than the live site, so both answers are measured: every page and reference answering, and a
// page or a reference that does not. Run: node tools/crawl_live_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  { spawnSync } = require("child_process"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { crawl, statusOf, bodyOf } = require("./crawl_live.js");
const { failureArms, runner } = require("./test_common.js");

const made = [];
const { counts, t, finish } = runner();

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

/**
 * A fetch that answers from a table of path -> status, and serves the file the tree holds unless
 * the table names other bytes for it. That is what the byte check compares against. The answer is
 * bytes, because the crawl compares bytes: a body read as text and written back is a different
 * length for anything that is not UTF-8.
 */
function server(table, dir, bodies = {}) {
  const asked = [];
  global.fetch = async (url) => {
    const rel = String(url)
      .split("?")[0]
      .replace(/^https?:\/\/[^/]+\/bendang\//, "");
    asked.push(rel);
    const status = rel in table ? table[rel] : 404;
    if (status === "throw") throw new Error("no route");
    return {
      status,
      arrayBuffer: async () => {
        if (rel in bodies) return Buffer.from(bodies[rel]);
        // Every caller gives the tree; a stub with no tree would be one nothing asked for.
        const file = path.join(dir, rel);
        return fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
      },
    };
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
    server({ "index.html": 200, "a.js": 200 }, dir);
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 0, said.join(" | "));
    assert(
      /ok +1 of 1 pages live, and all 1 references answer/.test(said.join(" ")),
    );
  });

  await t(
    "a page that does not answer fails the crawl, and says so",
    async () => {
      const dir = tree({
        "index.html": "<p>hi</p>",
        "gone.html": "<p>gone</p>",
      });
      server({ "index.html": 200, "gone.html": 404 }, dir);
      const { code, said } = await quiet(() =>
        crawl({ base: BASE, site: dir, reportOnly: false }),
      );
      assert.strictEqual(code, 1);
      assert(
        said.join(" ").includes("the page itself gone.html answered 404"),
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
      server({ "index.html": 200, "missing.js": 404 }, dir);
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

  await t(
    "a deploy that serves the previous tree fails, byte for byte",
    async () => {
      const dir = tree({ "index.html": "<p>the tree in hand</p>" });
      server({ "index.html": 200 }, dir, {
        "index.html": "<p>the tree before</p>",
      });
      const { code, said } = await quiet(() =>
        crawl({ base: BASE, site: dir, reportOnly: false }),
      );
      assert.strictEqual(code, 1, said.join(" | "));
      assert(
        said
          .join(" ")
          .includes(
            "the bytes served index.html answered 22 bytes, the tree has 23",
          ),
        said.join(" | "),
      );
    },
  );

  await t("a binary file served unchanged is not a mismatch", async () => {
    // Bytes that are not UTF-8. Read as text and written back they are longer than the file, so
    // every PDF and PNG the site references read as a mismatch against its own tree copy.
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0x80,
    ]);
    const dir = tree({ "index.html": '<img src="shot.png">', "shot.png": png });
    server({ "index.html": 200, "shot.png": 200 }, dir);
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 0, said.join(" | "));
    assert(!/the bytes served/.test(said.join(" ")), said.join(" | "));
  });

  await t(
    "a binary file served with a byte changed is a mismatch",
    async () => {
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]);
      const other = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00]);
      const dir = tree({
        "index.html": '<img src="shot.png">',
        "shot.png": png,
      });
      server({ "index.html": 200, "shot.png": 200 }, dir, {
        "shot.png": other,
      });
      const { code, said } = await quiet(() =>
        crawl({ base: BASE, site: dir, reportOnly: false }),
      );
      assert.strictEqual(code, 1, said.join(" | "));
      // The same length, and still a mismatch: the check compares the bytes, not the size.
      assert(
        said
          .join(" ")
          .includes(
            "the bytes served shot.png answered 6 bytes, the tree has 6",
          ),
        said.join(" | "),
      );
    },
  );

  await t("report-only prints the failures and still exits 0", async () => {
    const dir = tree({ "index.html": "<p>hi</p>" });
    server({ "index.html": 500 }, dir);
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

  await t("a reference that is not on the site is left alone", async () => {
    const dir = tree({
      "index.html": '<a href="https://elsewhere.test/x">out</a>',
    });
    server({ "index.html": 200 }, dir);
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 0, said.join(" | "));
  });

  await t(
    "a reference the tree does not hold is skipped, not invented",
    async () => {
      const dir = tree({
        "index.html": '<script src="not-in-tree.js"></script>',
      });
      server({ "index.html": 200, "not-in-tree.js": 200 }, dir);
      const { code, said } = await quiet(() =>
        crawl({ base: BASE, site: dir, reportOnly: false }),
      );
      assert.strictEqual(code, 0, said.join(" | "));
    },
  );

  // The stub itself, asked for the two shapes the crawl does not ask for: a page the table names
  // other bytes for, and a page the tree does not hold at all.
  await t(
    "the stub answers the bytes it was given, and none for a page it lacks",
    async () => {
      const dir = tree({ "index.html": "<p>hi</p>" });
      server({ "index.html": 200 }, dir, { "index.html": "<p>other</p>" });
      const named = await global.fetch(BASE + "index.html");
      assert.strictEqual(
        Buffer.from(await named.arrayBuffer()).toString(),
        "<p>other</p>",
      );
      const missing = await global.fetch(BASE + "not-there.html");
      assert.strictEqual(Buffer.from(await missing.arrayBuffer()).length, 0);
    },
  );

  await t("a fetch that throws is a failure, not a crash", async () => {
    const dir = tree({ "index.html": "<p>hi</p>" });
    server({ "index.html": "throw" }, dir);
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 1, said.join(" | "));
    assert(/no route/.test(said.join(" ")), said.join(" | "));
  });

  await t("a body that does not answer is a failure with no size", async () => {
    const dir = tree({ "index.html": "<p>hi</p>" });
    let n = 0;
    global.fetch = async () => ({ status: ++n <= 1 ? 200 : 500 });
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 1, said.join(" | "));
    assert(
      said.join(" ").includes("the bytes served index.html answered no body"),
      said.join(" | "),
    );
  });

  await t("a page with no body is a failure, not a pass", async () => {
    const dir = tree({ "index.html": "<p>hi</p>" });
    server({ "index.html": 200 }, dir, {});
    // The page answers 200 with nothing in it: the status pass sees a page and the body pass gets
    // no bytes. The stub answers every URL the same way, because this tree holds one page.
    global.fetch = async () => ({
      status: 200,
      arrayBuffer: async () => Buffer.alloc(0),
    });
    // The first status pass sees 200, the body pass gets an empty page: the tree holds more.
    const { code, said } = await quiet(() =>
      crawl({ base: BASE, site: dir, reportOnly: false }),
    );
    assert.strictEqual(code, 1, said.join(" | "));
    assert(
      said.join(" ").includes("the bytes served index.html answered 0 bytes"),
      said.join(" | "),
    );
  });

  await t(
    "a URL that already carries a query keeps it and adds another",
    async () => {
      const asked = [];
      global.fetch = async (url) => {
        asked.push(String(url));
        // Only the status is read here, so the answer has no body reader to leave unrun.
        return { status: 200 };
      };
      await statusOf(BASE + "index.html?x=1");
      assert(
        /index\.html\?x=1&v=\d+$/.test(asked[0]),
        "the cache-buster did not follow the query: " + asked[0],
      );
    },
  );

  await t("a crawl with no base or site given uses the defaults", async () => {
    const dir = tree({ "index.html": "<p>hi</p>" });
    server({ "index.html": 200 }, dir);
    const noBase = await quiet(() => crawl({ site: dir, reportOnly: false }));
    assert.strictEqual(noBase.code, 0, noBase.said.join(" | "));
    // And with the site left out it reads this repository's own pages.
    const noSite = await quiet(() => crawl({ reportOnly: true }));
    assert.strictEqual(noSite.code, 0, noSite.said.join(" | "));
  });

  await t(
    "a URL that already carries a query gets a second separator",
    async () => {
      const asked = [];
      global.fetch = async (url) => {
        asked.push(String(url));
        return { status: 200, arrayBuffer: async () => Buffer.from("body") };
      };
      const got = await bodyOf(BASE + "index.html?x=1");
      assert.strictEqual(String(got), "body", "the body was not read");
      assert(
        /index\.html\?x=1&v=\d+$/.test(asked[0]),
        "the cache-buster did not follow the query: " + asked[0],
      );
      // A 500 answers no body at all, so the answer carries no reader either.
      global.fetch = async () => ({ status: 500 });
      assert.strictEqual(await bodyOf(BASE + "index.html"), null);
    },
  );

  await t(
    "the command line reports and still exits 0 with --report-only",
    async () => {
      const out = spawnSync(
        process.execPath,
        [
          path.join(__dirname, "crawl_live.js"),
          "--base",
          "http://127.0.0.1:9/bendang/",
          "--report-only",
        ],
        { encoding: "utf8", timeout: 60000 },
      );
      assert.strictEqual(out.status, 0, out.stdout + out.stderr);
      assert(/report-only/.test(out.stdout), out.stdout.slice(0, 200));
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runner in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  finish();
})();
