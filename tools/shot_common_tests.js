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

  await failureArms(t, counts);

  finish();
})();
