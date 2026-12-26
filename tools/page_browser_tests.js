#!/usr/bin/env node
// The page browser's own tests: the protocol driven through a connection that answers by itself,
// the pieces that read the browser's own lines, and one page opened in the real Chrome the checks
// use. Run: node tools/page_browser_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { failureArms } = require("./test_common.js");
const browser = require("./page_browser.js");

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

/**
 * A connection that answers the protocol the way a browser does: each method's answer comes from
 * `answers`, a page's load event follows its navigate, and anything asked is kept in `sent`.
 */
const fakeBrowser = (answers) => {
  const sent = [];
  const listeners = new Map();
  const pending = new Map();
  let id = 0;
  let closed = false;
  const dispatch = (msg) => {
    if (msg.id && pending.has(msg.id)) {
      const answer = pending.get(msg.id);
      pending.delete(msg.id);
      answer(msg);
    }
    const wait = msg.method && listeners.get(msg.method);
    if (wait) {
      listeners.delete(msg.method);
      wait();
    }
  };
  return {
    sent,
    isClosed: () => closed,
    connect: async () => ({
      send: (method, params, sessionId) =>
        new Promise((resolve) => {
          const i = ++id;
          pending.set(i, resolve);
          sent.push({ id: i, method, params, sessionId });
          const body = answers[method];
          if (body !== undefined)
            queueMicrotask(() =>
              dispatch(
                Object.assign(
                  { id: i },
                  typeof body === "function" ? body() : body,
                ),
              ),
            );
          if (method === "Page.navigate")
            queueMicrotask(() => dispatch({ method: "Page.loadEventFired" }));
        }),
      once: (method) =>
        new Promise((resolve) => listeners.set(method, resolve)),
      close: () => {
        closed = true;
      },
    }),
  };
};

/** The answers every run needs, with the evaluation results handed out in order. */
const answers = (results) => {
  let at = 0;
  return {
    "Target.createTarget": () => ({ result: { targetId: "target-1" } }),
    "Target.attachToTarget": () => ({ result: { sessionId: "session-1" } }),
    "Page.enable": { result: {} },
    "Page.navigate": { result: { frameId: "frame-1" } },
    "Target.closeTarget": { result: { success: true } },
    "Emulation.setDeviceMetricsOverride": { result: {} },
    "Runtime.evaluate": () => results[at++],
  };
};

/** The launch the tests hand in, so no browser is started. */
const fakeLaunch = () => ({
  url: "ws://127.0.0.1:9222/devtools/browser/fake",
  kill: () => {
    fakeLaunch.killed++;
  },
});
fakeLaunch.killed = 0;

(async () => {
  await t("the browser's own line is read for its address", () => {
    const seen = [];
    browser.devtoolsUrl(
      "Chrome: something\nDevTools listening on ws://127.0.0.1:9222/devtools/browser/x\n",
      (u) => seen.push(u),
    );
    assert.deepStrictEqual(seen, ["ws://127.0.0.1:9222/devtools/browser/x"]);
    browser.devtoolsUrl("Chrome: still starting", () => seen.push("no"));
    assert.deepStrictEqual(seen, ["ws://127.0.0.1:9222/devtools/browser/x"]);
  });

  await t(
    "a profile directory is removed, and a removal that fails is not fatal",
    () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "page-browser-"));
      assert.ok(fs.existsSync(dir));
      browser.cleanup(dir);
      assert.ok(!fs.existsSync(dir), "the profile was left behind");
      assert.doesNotThrow(() =>
        browser.cleanup("/nowhere", () => {
          throw new Error("the browser is still writing it");
        }),
      );
    },
  );

  await t("a script's answer is its value or the reason there is none", () => {
    assert.deepStrictEqual(
      browser.answer({ result: { result: { value: 5 } } }),
      { value: 5, error: null },
    );
    assert.deepStrictEqual(browser.answer({ error: { message: "boom" } }), {
      value: null,
      error: "boom",
    });
    assert.deepStrictEqual(browser.answer({ result: {} }), {
      value: null,
      error: null,
    });
  });

  await t(
    "every page gets its own tab, its script run, and its tab closed",
    async () => {
      const fake = fakeBrowser(
        answers([
          { result: { result: { value: 2 } } },
          { error: { message: "boom" } },
        ]),
      );
      const removed = [];
      const out = await browser.inPages({
        pages: ["a.html", "b.html"],
        url: (p) => "http://x/" + p,
        script: "1+1",
        launch: fakeLaunch,
        connect: fake.connect,
        rm: (dir) => removed.push(dir),
      });
      assert.deepStrictEqual(out, [
        { page: "a.html", value: 2, error: null },
        { page: "b.html", value: null, error: "boom" },
      ]);
      assert.deepStrictEqual(
        fake.sent.map((m) => m.method),
        [
          "Target.createTarget",
          "Target.attachToTarget",
          "Page.enable",
          "Page.navigate",
          "Runtime.evaluate",
          "Target.closeTarget",
          "Target.createTarget",
          "Target.attachToTarget",
          "Page.enable",
          "Page.navigate",
          "Runtime.evaluate",
          "Target.closeTarget",
        ],
      );
      assert.deepStrictEqual(
        fake.sent
          .filter((m) => m.method === "Page.navigate")
          .map((m) => m.params),
        [{ url: "http://x/a.html" }, { url: "http://x/b.html" }],
      );
      assert.ok(fake.isClosed(), "the connection was left open");
      assert.ok(removed.length === 1, "the profile was not cleaned up");
      assert.ok(
        !fake.sent.some(
          (m) => m.method === "Emulation.setDeviceMetricsOverride",
        ),
      );
    },
  );

  await t("a size is set on the tab before the page is loaded", async () => {
    const fake = fakeBrowser(answers([{ result: { result: { value: 1 } } }]));
    await browser.inPages({
      pages: ["a.html"],
      url: (p) => "http://x/" + p,
      script: "1",
      width: 411,
      height: 891,
      launch: fakeLaunch,
      connect: fake.connect,
      rm: () => undefined,
    });
    const sized = fake.sent.find(
      (m) => m.method === "Emulation.setDeviceMetricsOverride",
    );
    assert.deepStrictEqual(sized.params, {
      width: 411,
      height: 891,
      deviceScaleFactor: 1,
      mobile: true,
    });
    assert.deepStrictEqual(sized.sessionId, "session-1");
    const order = fake.sent.map((m) => m.method);
    assert.ok(
      order.indexOf("Emulation.setDeviceMetricsOverride") <
        order.indexOf("Page.navigate"),
      "the size was set after the page loaded",
    );
  });

  await t(
    "the browser is killed and the connection closed even when a page fails",
    async () => {
      const before = fakeLaunch.killed;
      const fake = fakeBrowser(answers([{ result: { result: { value: 1 } } }]));
      await assert.rejects(
        browser.inPages({
          pages: ["a.html"],
          url: () => {
            throw new Error("no url for this page");
          },
          script: "1",
          launch: fakeLaunch,
          connect: fake.connect,
          rm: () => undefined,
        }),
        /no url for this page/,
      );
      assert.ok(fake.isClosed(), "the connection was left open");
      assert.strictEqual(
        fakeLaunch.killed,
        before + 1,
        "the browser was left running",
      );
    },
  );

  await t(
    "a browser that will not start is reported rather than waited for",
    async () => {
      await assert.rejects(
        browser.launch("/nonexistent-chrome-for-this-test", os.tmpdir()),
        /ENOENT|not found/i,
      );
    },
  );

  await t("a page opened in the real browser answers its script", async () => {
    // The one path a double cannot take: the browser's own protocol, over its own socket.
    const out = await browser.inPages({
      pages: ["index.html"],
      url: (p) => "file://" + path.join(__dirname, "..", "site", p),
      script: "document.title",
      width: 411,
      height: 891,
      scale: 2,
    });
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].error, null);
    assert.match(out[0].value, /bendang/);
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
