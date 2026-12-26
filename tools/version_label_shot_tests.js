#!/usr/bin/env node
// The version label shot's own tests: the script it runs in the page, one shot taken through a tab
// that answers without Chrome, and the two ways the run refuses. Run:
// node tools/version_label_shot_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { failureArms } = require("./test_common.js");
const shot = require("./version_label_shot.js");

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

// What a run printed, one recorder for the whole file.
const said = [];
const log = (m) => said.push(m);
const err = (m) => said.push(m);

/** The label writer the runs are handed when the test does not care about it. */
const noLabel = () => undefined;
const INFO = {
  y: 150,
  height: 1041,
  bar: { text: "bendang", top: 6, left: 0, w: 411, h: 23, bottom: 29 },
};
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);

/**
 * A tab that answers the way Chrome does: the page script's value for one call, the screenshot's
 * base64 for the other. `seen` keeps what the tool asked it, so a test can read the view and the
 * expression back.
 */
const fakeTab = () => {
  const seen = { opened: [], expressions: [], closed: 0 };
  return {
    seen,
    open: async (o) => {
      seen.opened.push(o);
      return {
        session: "session-1",
        send: async (method, params) => {
          if (method === "Runtime.evaluate") {
            seen.expressions.push(params.expression);
            return { result: { result: { value: INFO } } };
          }
          return { result: { data: PNG.toString("base64") } };
        },
        close: async () => {
          seen.closed++;
        },
      };
    },
  };
};

(async () => {
  await t("the page script asks for the bottom when told bottom", () => {
    const script = shot.scrollScript("bottom");
    assert.match(script, /const at = "bottom";/);
    assert.match(script, /window\.scrollTo/);
    assert.match(script, /\.version-bar/);
  });

  await t("the page script asks for a fraction when given one", () => {
    assert.match(shot.scrollScript("0.5"), /const at = "0\.5";/);
  });

  await t(
    "a shot is the page at the phone's size, settled, then closed",
    async () => {
      const tab = fakeTab();
      const got = await shot.shoot("index.html", "bottom", tab);
      assert.deepStrictEqual(got.png, PNG);
      assert.deepStrictEqual(got.info, INFO);
      assert.deepStrictEqual(tab.seen.opened, [
        {
          view: { width: 411, height: 891, scale: 2.625 },
          page: "index.html",
          settleMs: 700,
        },
      ]);
      assert.strictEqual(tab.seen.closed, 1);
      assert.match(tab.seen.expressions[0], /const at = "bottom";/);
    },
  );

  await t(
    "the run writes the shot and says where it landed and where the bar was",
    async () => {
      said.length = 0;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-label-"));
      const out = path.join(dir, "shot.png");
      const written = [];
      try {
        const code = await shot.main({
          args: ["index.html", out],
          deps: fakeTab(),
          writeLabel: (where) => written.push(where),
          log,
          err,
        });
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(fs.readFileSync(out), PNG);
        assert.deepStrictEqual(written, ["site"]);
        assert.deepStrictEqual(said, [
          out + ": scrolled to 150 of 1041, bar " + JSON.stringify(INFO.bar),
        ]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "a fraction on the command line is passed through to the page",
    async () => {
      said.length = 0;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-label-"));
      const tab = fakeTab();
      try {
        const code = await shot.main({
          args: ["details/", path.join(dir, "half.png"), "0.5"],
          deps: tab,
          writeLabel: noLabel,
          log,
          err,
        });
        assert.strictEqual(code, 0);
        assert.match(tab.seen.expressions[0], /const at = "0\.5";/);
        assert.match(tab.seen.opened[0].page, /^details\/$/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "the run says how to use it when it is given no arguments",
    async () => {
      said.length = 0;
      const code = await shot.main({
        args: [],
        deps: fakeTab(),
        writeLabel: noLabel,
        log,
        err,
      });
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "usage: node tools/version_label_shot.js <page> <out.png>",
      ]);
    },
  );

  await t(
    "the run names what went wrong when the shot cannot be written",
    async () => {
      said.length = 0;
      const code = await shot.main({
        args: ["index.html", "/nonexistent-directory-xyz/shot.png"],
        deps: fakeTab(),
        writeLabel: noLabel,
        log,
        err,
      });
      assert.strictEqual(code, 1);
      assert.match(said[0], /ENOENT|no such file/i);
    },
  );

  await t(
    "the run names a failure that carries no message of its own",
    async () => {
      // A tab that throws a bare string: the run still has something to say, and still refuses.
      said.length = 0;
      const code = await shot.main({
        args: ["index.html", "/tmp/never-written.png"],
        deps: {
          open: async () => {
            // eslint-disable-next-line no-throw-literal
            throw "the tab went away";
          },
        },
        writeLabel: noLabel,
        log,
        err,
      });
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, ["the tab went away"]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
