#!/usr/bin/env node
// The shot machinery's own tests: the static server the shots are taken over - the page it serves,
// the type it serves it as, the file it does not have, the request that climbs out of the site
// folder - and the one failure that needs no browser, a browser that cannot be started at all.
// Run: node tools/shot_common_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const http = require("http");
const { failureArms, runner } = require("./test_common.js");
const shot = require("./shot_common.js");

const { counts, t, finish } = runner();

/** Ask a running server for one path, and answer with the status, type and body length. */
const ask = (port, path) =>
  new Promise((resolve, reject) => {
    http
      .get({ port, path, host: "127.0.0.1" }, (res) => {
        const chunks = [];
        res.on("data", (d) => chunks.push(d));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            type: res.headers["content-type"],
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      })
      .on("error", reject);
  });

/** The machinery, loaded with a browser of its own choosing, then put back. */
const withBrowser = (bin, fn) => {
  const file = require.resolve("./shot_common.js");
  const had = Object.prototype.hasOwnProperty.call(process.env, "CHROME_PATH");
  const was = process.env.CHROME_PATH;
  delete require.cache[file];
  process.env.CHROME_PATH = bin;
  try {
    return fn(require("./shot_common.js"));
  } finally {
    if (had) process.env.CHROME_PATH = was;
    else delete process.env.CHROME_PATH;
    delete require.cache[file];
  }
};

(async () => {
  await t(
    "a page is served with its own type, and a missing one is a 404",
    async () => {
      const server = await shot.serve();
      try {
        const port = server.address().port;
        const page = await ask(port, "/index.html");
        assert.strictEqual(page.status, 200);
        assert.strictEqual(page.type, "text/html");
        assert.ok(page.body.length > 0, "and the page itself comes back");
        const missing = await ask(port, "/no-such-page.html");
        assert.strictEqual(missing.status, 404);
        assert.strictEqual(missing.body, "no");
      } finally {
        server.close();
      }
    },
  );

  await t(
    "a folder is served as its index, and an unknown type as bytes",
    async () => {
      const server = await shot.serve();
      try {
        const port = server.address().port;
        const index = await ask(port, "/");
        assert.strictEqual(index.status, 200);
        assert.strictEqual(index.type, "text/html");
        // The site's one photograph is not a type the server knows, so it is served as bytes.
        const photo = await ask(port, "/globe-skin.jpg");
        assert.strictEqual(photo.status, 200);
        assert.strictEqual(photo.type, "application/octet-stream");
        assert.ok(photo.body.length > 0, "and the file itself comes back");
      } finally {
        server.close();
      }
    },
  );

  await t("a request that climbs out of the site folder is a 404", async () => {
    const server = await shot.serve();
    try {
      const port = server.address().port;
      const out = await ask(port, "/%2e%2e/package.json");
      assert.strictEqual(out.status, 404);
      assert.strictEqual(out.body, "no");
    } finally {
      server.close();
    }
  });

  await t(
    "a browser that cannot be started is named as the failure",
    async () => {
      const opens = (fresh) =>
        assert.rejects(
          fresh.open({
            view: { width: 400, height: 800, scale: 2 },
            page: "index.html",
          }),
          (e) => e.code === "ENOENT",
        );
      await withBrowser("/nonexistent/google-chrome", opens);
      // A browser path that was already set is put back as it was, not left as the test set it.
      process.env.CHROME_PATH = "/also/nonexistent";
      try {
        await withBrowser("/nonexistent/google-chrome", opens);
        assert.strictEqual(process.env.CHROME_PATH, "/also/nonexistent");
      } finally {
        delete process.env.CHROME_PATH;
      }
    },
  );

  // A real tab: what was captured has to be the page that was asked for, at the size the session
  // was told to use. The shard runs with a browser, so this runs rather than skipping: a machine
  // without one should fail loudly here, not pass quietly.
  {
    /** What a session says the page in its tab is called. */
    const titleOf = async (s) => {
      const r = await s.send(
        "Runtime.evaluate",
        { expression: "document.title", returnByValue: true },
        s.session,
      );
      return r.result.result.value;
    };
    /** The width and height of a PNG, read from the header rather than from the picture. */
    const pngSize = (b64) => {
      const b = Buffer.from(b64, "base64");
      return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    };
    const view = { width: 390, height: 844, scale: 2 };

    await t(
      "a capture is the page that was asked for, at the size the session set",
      async () => {
        const s = await shot.open({ view, page: "index.html", settleMs: 50 });
        try {
          assert.strictEqual(
            await titleOf(s),
            "bendang: Indonesia as a strategy game",
            "the tab holds the page that was asked for",
          );
          const shot1 = await s.send("Page.captureScreenshot", {}, s.session);
          assert.deepStrictEqual(
            pngSize(shot1.result.data),
            {
              width: view.width * view.scale,
              height: view.height * view.scale,
            },
            "and the picture is the viewport the session set, at its scale",
          );
          // The assertion can fail: asked for one page and answered with another's title, it says
          // so. This is the arm that keeps a capture of the wrong page from passing.
          await assert.rejects(
            async () =>
              assert.strictEqual(
                await titleOf(s),
                "Rules, code and tests",
                "the notes page, which this tab is not",
              ),
            (e) => /the notes page, which this tab is not/.test(e.message),
            "a capture of the game cannot pass as a capture of the notes",
          );
        } finally {
          await s.close();
        }
      },
    );
  }

  await failureArms(t, counts);

  finish();
})();
