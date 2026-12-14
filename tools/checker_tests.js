#!/usr/bin/env node
// The checkers' own tests: every one of them is run against a fixture that breaks the thing it
// checks, and has to fail. A gate whose failure path never runs is a gate nobody has seen work,
// which is the shape of the drift issue 31 found. Run: node tools/checker_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawnSync } = require("child_process");
const bootstrap = require("./bootstrap.js");
const lintGlobals = require("./lint_globals.js");
const scriptOrder = require("./check_script_order.js");
const noteLinks = require("./check_note_links.js");
const labCopy = require("./check_lab_copy.js");
const drift = require("./build_drift_check.js");
const budget = require("./budget_check.js");
const { makeHarness } = require("./test_harness.js");

let pass = 0,
  fail = 0;

async function t(name, fn) {
  try {
    await fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
  }
}

/** A throwaway folder that is removed when the test file ends. */
const made = [];
function tmp(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix || "bendang-test-"));
  made.push(dir);
  return dir;
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

// ---------------------------------------------------------------- bootstrap.js

function bootstrapRun(log, failOn) {
  return (cmd, args) => {
    log.push([cmd, ...args].join(" "));
    if (failOn && cmd.includes(failOn)) throw new Error("pip said no");
    // `python3 -m venv DIR` is what makes the folder the pip step then fills.
    if (args.includes("-m") && args.includes("venv"))
      fs.mkdirSync(args[args.length - 1], { recursive: true });
  };
}

async function bootstrapTests() {
  await t("bootstrap builds the venv once and then has it", async () => {
    const root = tmp(),
      log = [],
      said = [];
    const o = {
      root,
      tools: path.join(root, ".tools"),
      venv: path.join(root, ".tools", "venv"),
      run: bootstrapRun(log),
      quiet: true,
      say: (s) => said.push(s),
    };
    write(path.join(root, "requirements-dev.txt"), "pytest==9.2.0\n");
    await bootstrap.main(o);
    assert.strictEqual(log.length, 2);
    assert.ok(log[0].startsWith("python3 -m venv "));
    assert.ok(log[1].includes("pip install --quiet -r "));
    assert.ok(fs.existsSync(path.join(o.venv, ".ready")));
    assert.deepStrictEqual(said, [
      "installing the Python tools into .tools/venv",
      "the Python check tools are ready in .tools/venv",
    ]);
    await bootstrap.main(o);
    assert.strictEqual(log.length, 2, "a built venv is not built twice");
    assert.strictEqual(said[2], "have the Python tools");
  });

  await t("bootstrap keeps a venv that is already there", async () => {
    const root = tmp(),
      log = [],
      venv = path.join(root, ".tools", "venv");
    fs.mkdirSync(venv, { recursive: true });
    await bootstrap.main({
      root,
      venv,
      run: bootstrapRun(log),
      say: () => undefined,
    });
    assert.strictEqual(log.length, 1, "no venv creation, only the install");
    assert.ok(log[0].includes("pip install"));
  });

  await t("bootstrap as a script reports the failure and exits 1", async () => {
    const root = tmp();
    const r = spawnSync(
      process.execPath,
      [path.join(__dirname, "bootstrap.js"), "--quiet"],
      {
        encoding: "utf8",
        env: { ...process.env, BENDANG_TOOLS_ROOT: root, PATH: "" },
      },
    );
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.length > 0, "it says why it could not build the venv");
  });

  await t(
    "bootstrap is quiet unless asked, and reports a failure as exit 1",
    async () => {
      const root = tmp();
      const said = [];
      await bootstrap.main({
        root,
        venv: path.join(root, ".tools", "venv"),
        run: bootstrapRun([]),
        quiet: true,
        say: (s) => said.push(s),
      });
      assert.ok(
        said.length === 2,
        "quiet still says its two lines to the caller's say",
      );

      const oldError = console.error;
      const errors = [];
      console.error = (s) => errors.push(s);
      const before = process.exitCode;
      const fresh = tmp();
      await bootstrap.cli([], {
        root: fresh,
        venv: path.join(fresh, ".tools", "venv"),
        run: bootstrapRun([], "pip"),
      });
      console.error = oldError;
      assert.strictEqual(process.exitCode, 1);
      assert.strictEqual(errors[0], "pip said no");
      process.exitCode = before;
    },
  );
}

// ---------------------------------------------------------------- lint_globals.js

async function lintGlobalsTests() {
  await t(
    "lint_globals reads every shape a global is declared in",
    async () => {
      const into = {};
      lintGlobals.names(
        "window.setLater = 1;\n" +
          "function fn() {}\n" +
          "class Cls {}\n" +
          "const { a, b: [c, ...d] } = src;\n" +
          "let [e = 1, f] = arr;\n" +
          "var plain;\n",
        into,
        "a.js",
      );
      for (const name of [
        "setLater",
        "fn",
        "Cls",
        "a",
        "c",
        "d",
        "e",
        "f",
        "plain",
      ])
        assert.strictEqual(into[name], "a.js", name + " is collected");
    },
  );

  await t("lint_globals reads a rest element on both sides", async () => {
    const into = {};
    lintGlobals.names(
      "const { ...objectRest } = a;\nconst [...arrayRest] = b;\n",
      into,
      "a.js",
    );
    assert.strictEqual(into.objectRest, "a.js");
    assert.strictEqual(into.arrayRest, "a.js");
  });

  await t(
    "lint_globals skips files it is told to skip and reads inline scripts",
    async () => {
      const site = tmp();
      write(path.join(site, "a.js"), "function fromFile() {}\n");
      write(path.join(site, "_private.js"), "function skipped() {}\n");
      write(
        path.join(site, "index.html"),
        '<script src="a.js"></script><script>function inline() {}</script>\n',
      );
      const g = lintGlobals.collect(site);
      assert.strictEqual(g.fromFile, "a.js");
      assert.strictEqual(g.inline, "index.html");
      assert.strictEqual(g.skipped, undefined);
    },
  );
}

// ---------------------------------------------------------------- check_script_order.js

async function scriptOrderTests() {
  const fixture = (later) => {
    const site = tmp();
    write(path.join(site, "a.js"), later);
    write(path.join(site, "b.js"), "function fromB() {}\n");
    write(
      path.join(site, "index.html"),
      '<script src="a.js"></script><script src="b.js"></script>\n',
    );
    return site;
  };

  await t(
    "check_script_order fails when a script uses a name defined later",
    async () => {
      const site = fixture("var x = fromB();\n");
      const r = scriptOrder.main({
        site,
        tools: site,
        collect: lintGlobals.collect,
      });
      assert.strictEqual(r.scripts, 2);
      assert.strictEqual(r.issues.length, 1);
      assert.ok(
        r.issues[0].includes("uses fromB (defined later in b.js)"),
        r.issues[0],
      );
    },
  );

  await t("check_script_order names a script nothing loads", async () => {
    const site = fixture("");
    write(path.join(site, "c.js"), "function lonely() {}\n");
    const r = scriptOrder.main({
      site,
      tools: site,
      collect: lintGlobals.collect,
    });
    assert.deepStrictEqual(r.orphans, ["c.js"]);
    assert.strictEqual(r.issues.length, 0);
  });

  await t(
    "check_script_order sets the exit code from what it found",
    async () => {
      const before = process.exitCode;
      const ok = fixture("");
      scriptOrder.cli({ site: ok, tools: ok });
      assert.strictEqual(process.exitCode, undefined);
      const bad = fixture("var x = fromB();\n");
      scriptOrder.cli({ site: bad, tools: bad });
      assert.strictEqual(process.exitCode, 1);
      process.exitCode = before;
    },
  );
}

// ---------------------------------------------------------------- check_note_links.js

async function noteLinkTests() {
  const fixture = (note, pages) => {
    const root = tmp();
    const noteFile = path.join(
      root,
      "site",
      "notes",
      "test-pages",
      "index.html",
    );
    write(noteFile, note);
    for (const p of pages)
      write(path.join(root, "site", "debug", p), "<html></html>");
    return { root, note: noteFile, debug: path.join(root, "site", "debug") };
  };

  await t(
    "check_note_links passes when every link resolves and every page is listed",
    async () => {
      const o = fixture('<a href="../../debug/dbg.html">dbg</a>\n', [
        "dbg.html",
      ]);
      assert.strictEqual(noteLinks.main(o), 0);
    },
  );

  await t(
    "check_note_links fails on a broken link and an unlisted page",
    async () => {
      const o = fixture(
        '<a href="../../debug/gone.html">gone</a><a href="https://x.test/">x</a>\n',
        ["dbg.html"],
      );
      assert.strictEqual(noteLinks.main(o), 2);
    },
  );

  await t(
    "check_note_links reads a link with an anchor and a query",
    async () => {
      const o = fixture(
        '<a href="../../debug/dbg.html#top">dbg</a><a href="?only">q</a>\n',
        ["dbg.html"],
      );
      assert.strictEqual(noteLinks.main(o), 0);
    },
  );

  await t(
    "check_note_links sets the exit code from what it found",
    async () => {
      const before = process.exitCode;
      const good = fixture('<a href="../../debug/dbg.html">dbg</a>\n', [
        "dbg.html",
      ]);
      noteLinks.cli(good);
      assert.strictEqual(process.exitCode, 0);
      const bad = fixture('<a href="../../debug/gone.html">gone</a>\n', [
        "dbg.html",
      ]);
      noteLinks.cli(bad);
      assert.strictEqual(process.exitCode, 1);
      process.exitCode = before;
    },
  );
}

// ---------------------------------------------------------------- check_lab_copy.js

async function labCopyTests() {
  const game =
    '<!doctype html>\n<html lang="en">\n  <body>\n    <p>hi</p>\n  </body>\n</html>\n';
  const block = (name, text) =>
    "<!-- lab:insert-start " +
    name +
    " -->\n" +
    text +
    "<!-- lab:insert-end -->\n";
  const fixture = (lab, index) => {
    const root = tmp();
    const labFile = path.join(root, "site", "flood-lab.html");
    const indexFile = path.join(root, "site", "index.html");
    write(indexFile, index);
    write(labFile, lab);
    return { root, lab: labFile, index: indexFile };
  };
  // The game page with two blocks put in it, which is what the lab page is meant to be.
  const withBlocks = (head, body) =>
    game
      .replace("<body>\n", block("head", head) + "  <body>\n")
      .replace("  </body>\n", block("driver", body) + "  </body>\n");

  await t(
    "check_lab_copy passes when the lab page is the game page plus its blocks",
    async () => {
      const o = fixture(withBlocks("<p>flag</p>\n", "<p>drive</p>\n"), game);
      assert.strictEqual(labCopy.main(o), 0);
    },
  );

  await t("check_lab_copy fails when the copy has drifted", async () => {
    const lab = withBlocks("<p>flag</p>\n", "<p>drive</p>\n").replace(
      "<p>hi</p>",
      "<p>hello</p>",
    );
    assert.strictEqual(labCopy.main(fixture(lab, game)), 1);
  });

  await t(
    "check_lab_copy fails when the game page changed under the copy",
    async () => {
      const lab = withBlocks("<p>flag</p>\n", "<p>drive</p>\n");
      const moved = game.replace("<p>hi</p>", "<p>hello</p>");
      assert.strictEqual(labCopy.main(fixture(lab, moved)), 1);
    },
  );

  await t("check_lab_copy fails when a block has no end", async () => {
    const lab = game.replace("<body>\n", "<!-- lab:insert-start head -->\n");
    assert.strictEqual(labCopy.main(fixture(lab, game)), 1);
  });

  await t("check_lab_copy fails when there are no markers at all", async () => {
    assert.strictEqual(labCopy.main(fixture(game, game)), 1);
  });

  await t("check_lab_copy sets the exit code from what it found", async () => {
    const before = process.exitCode;
    labCopy.cli(fixture(withBlocks("<p>flag</p>\n", "<p>drive</p>\n"), game));
    assert.strictEqual(process.exitCode, 0);
    labCopy.cli(fixture(game, game));
    assert.strictEqual(process.exitCode, 1);
    process.exitCode = before;
  });
}

// ---------------------------------------------------------------- build_drift_check.js

async function driftTests() {
  await t(
    "build_drift_check passes when the generator writes what is committed",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "data.js"), "const V = 1;\n");
      const bad = drift.check({
        root,
        cases: [{ committed: "site/data.js", tool: "x.js", exprs: ["V"] }],
        run: (tool, out) => write(out, "const V = 1;\n"),
      });
      assert.strictEqual(bad, 0);
    },
  );

  await t("build_drift_check fails when a value drifted", async () => {
    const root = tmp();
    write(path.join(root, "site", "data.js"), "const V = 1;\n");
    const bad = drift.check({
      root,
      cases: [{ committed: "site/data.js", tool: "x.js", exprs: ["V"] }],
      run: (tool, out) => write(out, "const V = 2;\n"),
    });
    assert.strictEqual(bad, 1);
  });

  await t("build_drift_check fails when a page drifted by a byte", async () => {
    const root = tmp();
    write(path.join(root, "site", "page.html"), "one\ntwo\n");
    const bad = drift.check({
      root,
      cases: [{ committed: "site/page.html", tool: "x.js", bytes: true }],
      run: (tool, out) => write(out, "one\nthree\nfour\n"),
    });
    assert.strictEqual(bad, 1);
  });

  await t("build_drift_check fails when a generator does not run", async () => {
    const root = tmp();
    write(path.join(root, "site", "data.js"), "const V = 1;\n");
    const bad = drift.check({
      root,
      cases: [{ committed: "site/data.js", tool: "not_a_generator.js" }],
    });
    assert.strictEqual(bad, 1);
  });

  await t(
    "build_drift_check names a generator that failed on stdout alone",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "data.js"), "const V = 1;\n");
      write(
        path.join(root, "tools", "quiet_failure.js"),
        'console.log("it broke");\nprocess.exit(3);\n',
      );
      const bad = drift.check({
        root,
        cases: [{ committed: "site/data.js", tool: "quiet_failure.js" }],
      });
      assert.strictEqual(bad, 1);
    },
  );

  await t(
    "build_drift_check sets the exit code from what it found",
    async () => {
      const before = process.exitCode;
      const ok = tmp();
      write(path.join(ok, "site", "data.js"), "const V = 1;\n");
      const cases = [{ committed: "site/data.js", tool: "x.js", exprs: ["V"] }];
      drift.cli({
        root: ok,
        cases,
        run: (t, out) => write(out, "const V = 1;\n"),
      });
      assert.strictEqual(process.exitCode, undefined);
      drift.cli({
        root: ok,
        cases,
        run: (t, out) => write(out, "const V = 2;\n"),
      });
      assert.strictEqual(process.exitCode, 1);
      process.exitCode = before;
    },
  );
}

// ---------------------------------------------------------------- test_harness.js

async function harnessTests() {
  await t("the harness counts a pass and a failure and says why", async () => {
    const said = [];
    const h = makeHarness((s) => said.push(s));
    h.t("a good one", () => undefined);
    h.t("a bad one", () => {
      throw new Error("boom");
    });
    assert.deepStrictEqual(h.counts, { pass: 1, fail: 1 });
    assert.deepStrictEqual(said, ["ok   a good one", "FAIL a bad one: boom"]);
    assert.strictEqual(h.code(), 1);
    const clean = makeHarness(() => undefined);
    clean.t("fine", () => undefined);
    assert.strictEqual(clean.code(), 0);
  });
}

// ---------------------------------------------------------------- budget_check.js

/** A rules core that answers only the four questions budget_check asks it. */
function fakeCore(all, realms, hist) {
  const answers = {
    "KINGDOMS.filter(k => !k.nostart).map(k => k.name)": realms,
    "KINGDOMS.map(k => k.name)": all,
  };
  for (const name of all) {
    answers["BUDGET_HIST[" + JSON.stringify(name) + "]"] = hist[name];
    answers["!!BUDGET_HIST[" + JSON.stringify(name) + "]"] = Boolean(
      hist[name],
    );
  }
  return (s) => {
    if (!(s in answers)) throw new Error("unexpected question: " + s);
    return answers[s];
  };
}

const playWith = (docPen, firstPen) => (realm, seed, policy) => ({
  hash: JSON.stringify({
    penTotal: policy === "doc" ? docPen : firstPen,
    happy: 91.4,
  }),
});

async function budgetTests() {
  const split = { pros: 25, mil: 25, sci: 25, keep: 25 };

  await t(
    "budget_check passes when the documented split costs nothing",
    async () => {
      const said = [];
      const bad = budget.main({
        run: fakeCore(["A"], ["A"], { A: split }),
        play: playWith(0, 12),
        log: (s) => said.push(s),
      });
      assert.strictEqual(bad, 0);
      assert.ok(said[0].includes("A"));
      assert.ok(said[0].includes("documented"));
      assert.strictEqual(said[1], "OK: documented split costs nothing");
    },
  );

  await t("budget_check fails on a split that does not add up", async () => {
    const said = [];
    const bad = budget.main({
      run: fakeCore(["A"], ["A"], {
        A: { pros: 50, mil: 50, sci: 50, keep: 0 },
      }),
      play: playWith(0, 0),
      log: (s) => said.push(s),
    });
    assert.strictEqual(bad, 1);
    assert.strictEqual(said[0], "missing or bad split: A");
  });

  await t(
    "budget_check fails when the documented split costs happiness",
    async () => {
      const said = [];
      const bad = budget.main({
        run: fakeCore(["A"], ["A"], { A: split }),
        play: playWith(4.2, 0),
        log: (s) => said.push(s),
      });
      assert.strictEqual(bad, 1);
      assert.strictEqual(said[1], "FAIL: documented split cost happiness");
      assert.ok(said[0].includes("doc penalty total 4.2, happy 91"));
    },
  );

  await t("budget_check sets the exit code from what it found", async () => {
    const before = process.exitCode;
    const split = { pros: 25, mil: 25, sci: 25, keep: 25 };
    budget.cli({
      run: fakeCore(["A"], ["A"], { A: split }),
      play: playWith(0, 0),
      log: () => undefined,
    });
    assert.strictEqual(process.exitCode, 0);
    budget.cli({
      run: fakeCore(["A"], ["A"], {}),
      play: playWith(0, 0),
      log: () => undefined,
    });
    assert.strictEqual(process.exitCode, 1);
    process.exitCode = before;
  });

  await t(
    "budget_check says so when a realm has no documented split",
    async () => {
      const said = [];
      budget.main({
        run: fakeCore(["A", "B"], ["B"], { A: split }),
        play: playWith(0, 0),
        log: (s) => said.push(s),
      });
      assert.strictEqual(said[0], "missing or bad split: B");
      assert.ok(said[1].includes("no documented split"));
      assert.ok(said[2].includes("documented"));
    },
  );
}

(async () => {
  try {
    await bootstrapTests();
    await lintGlobalsTests();
    await scriptOrderTests();
    await noteLinkTests();
    await labCopyTests();
    await driftTests();
    await harnessTests();
    await budgetTests();
  } finally {
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(pass + " passed, " + fail + " failed");
  if (fail) process.exitCode = 1;
})();
