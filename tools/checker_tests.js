#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The checkers' own tests: every one of them is run against a fixture that breaks the thing it
// checks, and has to fail. A gate whose failure path never runs is a gate nobody has seen work,
// which is the shape of the drift issue 31 found. Run: node tools/checker_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  vm = require("vm"),
  { spawnSync } = require("child_process");
const bootstrap = require("./bootstrap.js");
const lintGlobals = require("./lint_globals.js");
const scriptOrder = require("./check_script_order.js");
const drift = require("./build_drift_check.js");
const budget = require("./budget_check.js");
const golden = require("./golden_gate_check.js");
const cardAudit = require("./card_audit.js");
const worldTiles = require("./world_tiles_check.js");
const worldMove = require("./world_move_check.js");
const coreSim = require("./core_sim.js");
const worldRules = require("./world_rules_check.js");
const moduleMap = require("./module_map.js");
const moduleHost = require("./module_host.js");
const sweep = require("./sweep.js");
const checkTypes = require("./check_types.js");
const { makeHarness } = require("./test_harness.js");

/** Wait for a child to print `needle`, or kill it and fail with what it did print after `ms`. */
const waitForLine = (child, needle, ms) =>
  new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("the command line printed nothing: " + out));
    }, ms);
    child.stdout.on("data", (d) => {
      out += String(d);
      if (out.includes(needle)) {
        clearTimeout(timer);
        resolve(out);
      }
    });
    child.on("error", reject);
  });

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
/**
 * Run something with the coverage flag set to a value, or unset, and put back what was there.
 * @param {string|undefined} value
 * @param {Function} fn
 */
function withCover(value, fn) {
  const had = process.env.COVER;
  if (value === undefined) delete process.env.COVER;
  else process.env.COVER = value;
  try {
    return fn();
  } finally {
    if (had === undefined) delete process.env.COVER;
    else process.env.COVER = had;
  }
}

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
    write(path.join(o.tools, "bin", "bombadil"), "");
    await bootstrap.main(o);
    assert.strictEqual(log.length, 2);
    assert.ok(log[0].startsWith("python3 -m venv "));
    assert.ok(log[1].includes("pip install --quiet -r "));
    assert.ok(fs.existsSync(path.join(o.venv, ".ready")));
    assert.deepStrictEqual(said, [
      "installing the Python tools into .tools/venv",
      "the Python check tools are ready in .tools/venv",
      "have bombadil",
    ]);
    await bootstrap.main(o);
    assert.strictEqual(log.length, 2, "a built venv is not built twice");
    assert.strictEqual(said[2], "have bombadil");
    assert.strictEqual(said[3], "have the Python tools");
  });

  await t("bootstrap keeps a venv that is already there", async () => {
    const root = tmp(),
      log = [],
      venv = path.join(root, ".tools", "venv");
    fs.mkdirSync(venv, { recursive: true });
    write(path.join(root, ".tools", "bin", "bombadil"), "");
    await bootstrap.main({
      root,
      tools: path.join(root, ".tools"),
      venv,
      run: bootstrapRun(log),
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
      write(path.join(root, ".tools", "bin", "bombadil"), "");
      await bootstrap.main({
        root,
        venv: path.join(root, ".tools", "venv"),
        run: bootstrapRun([]),
        quiet: true,
        say: (s) => said.push(s),
      });
      assert.ok(
        said.length === 3,
        "quiet still says its three lines to the caller's say",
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
    "build_drift_check passes a page that matches byte for byte",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "page.html"), "one\ntwo\n");
      const bad = drift.check({
        root,
        cases: [{ committed: "site/page.html", tool: "x.js", bytes: true }],
        run: (tool, out) => write(out, "one\ntwo\n"),
      });
      assert.strictEqual(bad, 0);
    },
  );

  await t(
    "build_drift_check walks a page directory: what it stopped writing, what it writes, and what differs",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "walkthrough", "index.html"), "one\n");
      write(path.join(root, "site", "walkthrough", "kept.html"), "same\n");
      write(path.join(root, "site", "walkthrough", "gone.html"), "old\n");
      write(path.join(root, "site", "walkthrough", "drifted.html"), "one\n");
      const said = [];
      const log = console.log;
      console.log = (...args) => said.push(args.join(" "));
      let bad;
      try {
        bad = drift.check({
          root,
          cases: [
            {
              committed: "site/walkthrough/index.html",
              tool: "x.js",
              bytes: true,
              dir: true,
            },
          ],
          run: (tool, out) => {
            const dir = path.dirname(out);
            write(out, "one\n");
            write(path.join(dir, "kept.html"), "same\n");
            write(path.join(dir, "drifted.html"), "two\n");
            write(path.join(dir, "extra.html"), "new\n");
          },
        });
      } finally {
        console.log = log;
      }
      const told = said.join(" | ");
      assert.strictEqual(bad, 3, "three pages are wrong: " + told);
      assert.ok(
        told.includes("gone.html is committed but x.js no longer writes it"),
        "a page the generator stopped writing is named: " + told,
      );
      assert.ok(
        told.includes("extra.html is written by x.js but not committed"),
        "a page it writes and nobody committed is named: " + told,
      );
      assert.ok(
        told.includes("drifted.html differs from what x.js makes"),
        "a page that differs is named: " + told,
      );
      assert.ok(
        told.includes(
          "ok   " + path.join(root, "site", "walkthrough", "kept.html"),
        ),
        "and a page that matches is said to match: " + told,
      );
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
    "KINGDOMS.map(k => k.id)": all,
    "JSON.stringify(KINGDOMS.filter(k => !k.nostart).map(k => k.id))":
      JSON.stringify(realms),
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

// ---------------------------------------------------------------- golden_gate_check.js

/**
 * A rules core that plays the cards a scenario names, and nothing else. Every question the scripted playthrough
 * asks gets a scripted answer, so each way the check can fail can be reached on purpose.
 */
function goldenFake(sc) {
  const cards = (sc.cards || []).slice();
  const metres = sc.meters || {
    gold: 10,
    food: 10,
    prod: 10,
    tech: 10,
    str: 10,
  };
  const state = {
    t: 1600,
    ended: false,
    era: sc.era || "early",
    pending: null,
  };
  const next = () => {
    state.pending = cards.shift() || null;
  };
  const runIn = (ctx, src) => {
    if (src.startsWith("KINGDOMS.filter")) return ["Realm"];
    if (src.startsWith("startGame(")) return next();
    if (src === "G") return state;
    if (src.startsWith("gateReason(G.pending.opts[")) {
      const i = Number(src.match(/opts\[(\d+)\]/)[1]);
      return (sc.gate || {})[i];
    }
    if (src.includes("const s = {}")) return sc.probe || null;
    if (src.startsWith("choose(")) {
      if (sc.choose === "throw") throw new Error("it broke");
      if (sc.choose === "refuse") return false;
      next();
      if (!state.pending) state.ended = true;
      return true;
    }
    if (/^G\.\w+$/.test(src)) {
      const k = src.slice(2);
      if (sc.notFinite === k) return NaN;
      return metres[k];
    }
    // The place a documented join names, as the map holds it afterwards.
    if (src.includes("G.cities.some")) return !!sc.melayu;
    if (src === "openExpedition()") {
      if (sc.expedition && !state.opened) {
        state.opened = true;
        return true;
      }
      return false;
    }
    if (src === "skipAhead()") {
      state.t += 100;
      if (state.t > 1700) state.ended = true;
      return undefined;
    }
    throw new Error("unexpected script: " + src);
  };
  // The year the fake reached, so a test can say what the run did to it.
  return { load: () => ({}), runIn, state, known: sc.known };
}

const CARD = {
  cid: "c1",
  hist: 0,
  opts: [
    ["Documented", {}],
    ["Other", {}],
  ],
};

async function goldenTests() {
  await t(
    "golden gate passes a documented option that is open and usable",
    async () => {
      const r = golden.check(1, 1700, goldenFake({ cards: [CARD] }));
      assert.deepStrictEqual(r.keys, []);
      assert.strictEqual(r.stats.documented, 1);
      assert.strictEqual(r.stats.cards, 1);
    },
  );

  await t(
    "golden gate notes a documented option the real stats disable",
    async () => {
      const r = golden.check(
        1,
        1700,
        goldenFake({ cards: [CARD], gate: { 0: "needs 5 tech" } }),
      );
      assert.deepStrictEqual(r.keys, ["c1|0"]);
      assert.deepStrictEqual(r.found["c1|0"].how, { real: 1 });
      assert.strictEqual(r.found["c1|0"].detail, "Documented");
    },
  );

  await t("golden gate notes the full-meters probe arm", async () => {
    // One probe arm since 24 December 2026: the zero arm went with the promise it served, and the
    // full arm stays because it is what catches a cap set below what the documented path reaches.
    const r = golden.check(
      1,
      1700,
      goldenFake({ cards: [CARD], probe: "gated" }),
    );
    assert.deepStrictEqual(r.found["c1|0"].how, { full: 1 });
  });

  await t("golden gate notes a card with no open option at all", async () => {
    const r = golden.check(
      1,
      1700,
      goldenFake({ cards: [CARD], gate: { 0: "a", 1: "b" } }),
    );
    assert.deepStrictEqual(r.keys, ["c1|no-open-option"]);
    assert.deepStrictEqual(r.found["c1|no-open-option"].how, { broken: 1 });
  });

  await t(
    "golden gate notes a documented option choose() refuses",
    async () => {
      const r = golden.check(
        1,
        1700,
        goldenFake({ cards: [CARD], choose: "refuse" }),
      );
      assert.deepStrictEqual(r.keys, ["c1|0"]);
      assert.strictEqual(r.found["c1|0"].how.broken, 1);
      assert.strictEqual(
        r.found["c1|0"].detail,
        "choose() refused an open option",
      );
    },
  );

  await t("golden gate notes an option that throws", async () => {
    const r = golden.check(
      1,
      1700,
      goldenFake({ cards: [CARD], choose: "throw" }),
    );
    assert.strictEqual(r.found["c1|0"].detail, "threw: it broke");
  });

  await t("golden gate notes a meter that comes out not finite", async () => {
    const r = golden.check(
      1,
      1700,
      goldenFake({ cards: [CARD], notFinite: "gold" }),
    );
    assert.strictEqual(r.found["c1|0"].detail, "gold not finite");
  });

  // The documented join has to put the place it names on the map: a card that only says it did is
  // prose. This is the one card the check knows by id, so the fake answers for its place.
  const JOIN = {
    cid: "status:srivijaya680s",
    hist: 0,
    opts: [
      ["Join Melayu", {}],
      ["Wait", {}],
    ],
  };
  await t("golden gate notes a documented join whose place is missing", () => {
    const r = golden.check(
      1,
      1700,
      goldenFake({ cards: [JOIN], melayu: false }),
    );
    assert.deepStrictEqual(r.keys, ["status:srivijaya680s|place-missing"]);
    assert.strictEqual(
      r.found["status:srivijaya680s|place-missing"].detail,
      "Melayu is not on the map after the documented join",
    );
  });
  await t(
    "golden gate passes a documented join that put the place there",
    () => {
      const r = golden.check(
        1,
        1700,
        goldenFake({ cards: [JOIN], melayu: true }),
      );
      assert.deepStrictEqual(r.keys, []);
      assert.strictEqual(r.stats.documented, 1);
    },
  );
  await t(
    "golden gate asks about the place only when the documented row was taken",
    () => {
      const r = golden.check(
        1,
        1700,
        goldenFake({
          cards: [JOIN],
          gate: { 0: "needs 5 tech" },
          melayu: false,
        }),
      );
      assert.deepStrictEqual(r.keys, ["status:srivijaya680s|0"]);
      assert.deepStrictEqual(r.found["status:srivijaya680s|0"].how, {
        real: 1,
      });
    },
  );

  await t(
    "golden gate follows an expedition card when the scripted playthrough opens one",
    async () => {
      const r = golden.check(
        1,
        1700,
        goldenFake({ cards: [], expedition: true }),
      );
      assert.strictEqual(r.stats.games, 1);
      assert.strictEqual(
        r.stats.cards,
        0,
        "an opened expedition is not a card",
      );
    },
  );

  await t("golden gate keys a card with no id as expedition", async () => {
    const r = golden.check(
      1,
      1700,
      goldenFake({
        cards: [
          {
            hist: 0,
            opts: [
              ["Documented", {}],
              ["Other", {}],
            ],
          },
        ],
        gate: { 0: "a" },
      }),
    );
    assert.deepStrictEqual(r.keys, ["expedition|0"]);
  });

  await t(
    "golden gate calls an unnamed card card in its failures",
    async () => {
      const unnamed = {
        hist: 0,
        opts: [
          ["Documented", {}],
          ["Other", {}],
        ],
      };
      const none = golden.check(
        1,
        1700,
        goldenFake({ cards: [unnamed], gate: { 0: "a", 1: "b" } }),
      );
      assert.deepStrictEqual(none.keys, ["card|no-open-option"]);
      for (const mode of [
        { choose: "refuse" },
        { choose: "throw" },
        { notFinite: "gold" },
      ]) {
        const r = golden.check(
          1,
          1700,
          goldenFake(Object.assign({ cards: [unnamed] }, mode)),
        );
        assert.deepStrictEqual(r.keys, ["card|0"], JSON.stringify(mode));
      }
    },
  );

  await t("golden gate keys an expedition card as expedition", async () => {
    const r = golden.check(
      1,
      1700,
      goldenFake({
        cards: [
          {
            cid: "x",
            exp: true,
            hist: 0,
            opts: [
              ["Go", {}],
              ["Wait", {}],
            ],
          },
        ],
        gate: { 0: "a" },
      }),
    );
    assert.deepStrictEqual(r.keys, ["expedition|0"]);
  });

  await t("golden gate walks a colonial game too", async () => {
    const r = golden.check(1, 1700, goldenFake({ cards: [], era: "colonial" }));
    assert.strictEqual(r.stats.games, 1);
    assert.deepStrictEqual(r.keys, []);
  });

  await t(
    "golden gate runs as a script and reports a clean walk as ok",
    async () => {
      const r = spawnSync(
        process.execPath,
        [path.join(__dirname, "golden_gate_check.js"), "--games", "0"],
        { encoding: "utf8", cwd: path.join(__dirname, "..") },
      );
      assert.strictEqual(r.status, 0, r.stdout + r.stderr);
      assert.ok(
        r.stdout.includes(
          "walked 0 games, 0 cards, 0 with a documented option",
        ),
        r.stdout,
      );
      assert.ok(
        r.stdout.includes("0 greyed or unusable documented options: ok"),
        r.stdout,
      );
    },
  );

  await t(
    "golden gate fails a greyed documented option, names it, and exits 1",
    async () => {
      const said = [];
      const code = golden.cli([], {
        log: (x) => said.push(x),
        check: () => ({
          stats: { games: 1, cards: 1, documented: 1 },
          found: { "c1|0": { how: { real: 1 }, detail: "Documented" } },
          keys: ["c1|0"],
        }),
      });
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said[0],
        "walked 1 games, 1 cards, 1 with a documented option",
      );
      assert.strictEqual(said[1], "GREYED   c1|0  [real]  Documented");
      assert.strictEqual(
        said[2],
        "1 greyed or unusable documented options: FAIL",
      );
    },
  );

  await t("golden gate has no list and no way to write one", async () => {
    const said = [];
    const code = golden.cli(["--update"], { log: (x) => said.push(x) });
    assert.strictEqual(code, 1);
    assert.ok(said[0].includes("there is no list to update"), said[0]);
    // And the file it is has no allowlist in it to write to.
    const src = fs.readFileSync(
      path.join(__dirname, "golden_gate_check.js"),
      "utf8",
    );
    assert.ok(!/KNOWN/.test(src), "the check still carries a list");
    assert.ok(!/writeFileSync/.test(src), "the check can still write a list");
  });
}

function auditFake(sc) {
  const state = Object.assign(
    Object.fromEntries(cardAudit.KEYS.map((k) => [k, 10])),
    { towns: 3, pop: 300 },
  );
  const seen = [];
  const realmRuns = (sc.realmRuns || []).slice();
  const modernRuns = (sc.modernRuns || []).slice();
  const step = (which) => {
    const how = (which === "realm" ? realmRuns : modernRuns).shift() || "text";
    if (how === "throw") throw new Error("this option is broken");
    if (how === "change") state.gold += 25;
    if (how === "none") return undefined;
    return "text";
  };
  const runIn = (src) => {
    seen.push(src);
    if (src.startsWith("REALM_CARDS.map")) return sc.realmCards || [];
    if (src.startsWith("MODERN_CARDS.map")) return sc.modernCards || [];
    if (src.startsWith("KINGDOMS.findIndex"))
      return sc.realmIndex === undefined ? 0 : sc.realmIndex;
    if (src.startsWith("startGame(")) return undefined;
    if (src.startsWith("G.mH = 5;")) return undefined;
    if (src.startsWith("G.mon = true")) return undefined;
    if (src.includes("const o = {};")) return Object.assign({}, state);
    if (src.includes("return o.map(x => x.label || x[0])")) {
      if (sc.labelsThrow) throw new Error("the page will not answer");
      return sc.labels || [];
    }
    if (src.includes("REALM_CARDS.find(x => x.id ===")) return step("realm");
    if (src.includes("(x.run || x[1])(KINGDOMS[G.k])")) return step("modern");
    throw new Error("unexpected script: " + src.slice(0, 60));
  };
  return { runIn, seen, state };
}

const REALM_CARD = {
  id: "sr1025",
  realm: "Srivijaya",
  y: 1025,
  n: 2,
  labels: ["Build", "Wait"],
};
const MODERN_CARD = { id: "crisis2040", y: 2040, era: "modern", realms: null };

async function cardAuditTests() {
  await t(
    "card audit records the meters an option moves and stays quiet on one that moves nothing",
    async () => {
      const fake = auditFake({
        realmCards: [REALM_CARD],
        realmRuns: ["change", "none"],
      });
      const wrote = [];
      const r = cardAudit.audit({
        out: "/tmp/audit.json",
        runIn: fake.runIn,
        write: (file, json) => wrote.push([file, JSON.parse(json)]),
      });
      assert.strictEqual(r.out.length, 2);
      assert.deepStrictEqual(r.out[0].d, { gold: 25 });
      assert.deepStrictEqual(r.out[1].d, {});
      assert.strictEqual(r.out[0].src, "realm");
      assert.strictEqual(r.out[0].label, "Build");
      assert.strictEqual(wrote.length, 1);
      assert.strictEqual(wrote[0][0], "/tmp/audit.json");
      assert.deepStrictEqual(wrote[0][1], r.out);
      assert.deepStrictEqual(r.by, { realm: 2 });
    },
  );

  await t(
    "card audit records an option that throws instead of dropping it",
    async () => {
      const fake = auditFake({
        realmCards: [
          Object.assign({}, REALM_CARD, { n: 1, labels: ["Build"] }),
        ],
        realmRuns: ["throw"],
      });
      const r = cardAudit.audit({
        out: "/tmp/audit.json",
        runIn: fake.runIn,
        write: () => undefined,
      });
      assert.strictEqual(r.out.length, 1);
      assert.strictEqual(r.out[0].err, "this option is broken");
      assert.deepStrictEqual(r.out[0].d, {});
      assert.deepStrictEqual(r.by, { "realm error": 1 });
    },
  );

  await t(
    "card audit asks for realm 0 when the card names a realm the game does not have",
    async () => {
      const fake = auditFake({
        realmCards: [Object.assign({}, REALM_CARD, { realm: "Atlantis" })],
        realmIndex: -1,
      });
      cardAudit.audit({
        out: "/tmp/audit.json",
        runIn: fake.runIn,
        write: () => undefined,
      });
      assert.ok(
        fake.seen.includes("startGame(0)"),
        "a missing realm falls back to the first kingdom",
      );
    },
  );

  await t(
    "card audit falls back to Srivijaya when a card names no realm at all",
    async () => {
      const fake = auditFake({
        realmCards: [Object.assign({}, REALM_CARD, { realm: null })],
      });
      cardAudit.audit({
        out: "/tmp/audit.json",
        runIn: fake.runIn,
        write: () => undefined,
      });
      assert.ok(
        fake.seen.some((s) => s.includes('"Srivijaya"')),
        "the default realm is asked for by name",
      );
    },
  );

  await t(
    "card audit keeps the other pages when one page's options will not answer",
    async () => {
      const fake = auditFake({
        modernCards: [MODERN_CARD],
        labelsThrow: true,
      });
      const r = cardAudit.audit({
        out: "/tmp/audit.json",
        runIn: fake.runIn,
        write: () => undefined,
      });
      assert.deepStrictEqual(r.out, []);
      assert.deepStrictEqual(r.by, {});
    },
  );

  await t(
    "card audit plays a war page in the war era and records what its options move",
    async () => {
      const fake = auditFake({
        modernCards: [Object.assign({}, MODERN_CARD, { era: "war" })],
        labels: ["Fight", "Flee"],
        modernRuns: ["change", "throw"],
      });
      const r = cardAudit.audit({
        out: "/tmp/audit.json",
        runIn: fake.runIn,
        write: () => undefined,
      });
      assert.ok(
        fake.seen.some((s) => s.includes('G.era = "war"')),
        "a war page is set up in the war era",
      );
      assert.deepStrictEqual(r.out[0].d, { gold: 25 });
      assert.strictEqual(r.out[1].err, "this option is broken");
      assert.deepStrictEqual(r.by, { modern: 1, "modern error": 1 });
    },
  );

  await t("card audit writes to the path the cli is given", async () => {
    const dir = tmp("card-audit-");
    const file = path.join(dir, "given.json");
    const fake = auditFake({ realmCards: [REALM_CARD] });
    const wrote = [];
    const said = [];
    const realLog = console.log;
    console.log = (s) => said.push(s);
    let code;
    try {
      code = cardAudit.cli([file], {
        runIn: fake.runIn,
        write: (f, json) => {
          wrote.push(f);
          fs.writeFileSync(f, json);
        },
      });
    } finally {
      console.log = realLog;
    }
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(wrote, [file]);
    assert.strictEqual(JSON.parse(fs.readFileSync(file, "utf8")).length, 2);
    assert.strictEqual(said[0], '2 options {"realm":2}');
  });

  await t(
    "card audit runs the real game when nothing is handed in",
    async () => {
      const dir = tmp("card-audit-real-");
      const file = path.join(dir, "real.json");
      const r = spawnSync(process.execPath, [
        path.join(__dirname, "card_audit.js"),
        file,
      ]);
      assert.strictEqual(r.status, 0, String(r.stderr));
      const out = JSON.parse(fs.readFileSync(file, "utf8"));
      assert.ok(
        out.length > 200,
        "the audit records every option: " + out.length,
      );
      assert.ok(
        out.every((o) => o.src === "realm" || o.src === "modern"),
        "every record names the source it came from",
      );
    },
  );
}

// ---------------------------------------------------------------- world_tiles_check.js

/**
 * A small world with one of every defect the tile check looks for: a repeated link, a self link,
 * a one-way link, a tile with too many neighbours of its own size, a neighbour too far away and
 * one on top of it, outlines that touch without a link, a tile with two corners, and a linked
 * neighbour drawn over it. Twelve tiles, so the sampled checks visit the tiles that carry them.
 */
function brokenWorld() {
  const square = (x, y, s) => [
    [x, y],
    [x + s, y],
    [x + s, y + s],
    [x, y + s],
  ];
  const two = [
    [0, 0],
    [1, 1],
  ];
  const lat = [0, 0.1, 0.05, 0.3, 0.4, 0.5, 0.6, 0.7, 0.7, 0.8, 0.9, 1.0];
  const rad = [7.2, 7.2, 7.2, 7.2, 7.2, 7.2, 7.2, 7.2, 7.2, 7.2, 14.4, 28.8];
  const shapes = {};
  shapes[0] = two;
  shapes[9] = two;
  shapes[11] = two;
  const shape = (i) => shapes[i] || square(0, 0, 1);
  return {
    n: 12,
    n0: 1,
    n1: 1,
    n2: 10,
    lvl: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 0],
    lat,
    lon: lat.map(() => 0),
    rad,
    nbr: [
      [1, 1],
      [0, 1],
      [3],
      [],
      [0, 1, 2, 3, 5, 6, 7, 8, 9],
      [],
      [],
      [8, 9],
      [7],
      [],
      [],
      [],
    ],
    shape,
    offs: shape,
    polyDist: () => 1,
    seam: { pairs01: 3, touch: 1, sliver: 1, wider: 1 },
    buildMs: 1,
  };
}

async function worldTilesTests() {
  const { res } = worldTiles.check(brokenWorld());
  const failed = res.filter((r) => !r.ok).map((r) => r.name);
  const detail = (name) => {
    const r = res.find((x) => x.name.startsWith(name));
    assert.ok(r, "no check named " + name);
    return r.detail;
  };

  await t(
    "tile check names the count it expected and the counts it got",
    async () => {
      assert.strictEqual(detail("tile counts").trim(), "1 / 1 / 10 (12)");
      assert.ok(failed.some((n) => n.startsWith("tile counts")));
    },
  );

  await t(
    "tile check reports a repeated link, a self link and a one-way link",
    async () => {
      const said = detail("neighbour lists are symmetric");
      assert.ok(said.includes("1 self"), said);
      assert.ok(said.includes("1 repeated"), said);
      assert.ok(
        Number(said.split(" ")[0]) > 0,
        "the one-way count is reported: " + said,
      );
    },
  );

  await t("tile check reports a tile with too many neighbours", async () => {
    assert.strictEqual(detail("no tile has more than 8"), "1 tiles");
  });

  await t(
    "tile check reports a neighbour too far away and one on top of it",
    async () => {
      const said = detail("same-size neighbours are 0.8 to 1.4");
      const [bad, of] = said.split(" ");
      assert.ok(Number(bad) >= 2, said);
      assert.ok(of.startsWith("of"), said);
    },
  );

  await t(
    "tile check reports an outline that touches without a link",
    async () => {
      const said = detail("every same-size pair whose outlines touch");
      assert.ok(Number(said.split(" ")[0]) > 0, said);
      assert.ok(said.includes("touching but not linked"), said);
    },
  );

  await t(
    "tile check reports two linked tiles drawn over each other",
    async () => {
      const said = detail("drawn tile shapes never overlap");
      assert.ok(said.startsWith("1 overlapping"), said);
    },
  );

  await t(
    "tile check fails on the broken world and passes on the real one",
    async () => {
      assert.strictEqual(res.length, 9);
      assert.deepStrictEqual(failed.sort(), [
        "different-size neighbours exist where sizes meet",
        "drawn tile shapes never overlap a linked neighbour (every 7th tile)",
        "every same-size pair whose outlines touch is linked (every 11th tile, 2.5 km tolerance)",
        "neighbour lists are symmetric, no self links, no repeats",
        "no tile has more than 8 neighbours of its own size (6 on the lattice, a drifted row can add one or two)",
        "same-size neighbours are 0.8 to 1.4 tile-widths apart",
        "tile counts 4,505 / 5,078 / 21,212 (30,795 in all)",
      ]);
      const real = worldTiles.check();
      assert.deepStrictEqual(
        real.res.filter((r) => !r.ok).map((r) => r.detail),
        [],
        "the world in the repo passes every check",
      );
    },
  );

  await t("tile check exits 1 and prints FAIL when a check fails", async () => {
    const said = [];
    const realLog = console.log;
    console.log = (s) => said.push(s);
    let code;
    try {
      code = worldTiles.cli({ world: brokenWorld() });
    } finally {
      console.log = realLog;
    }
    assert.strictEqual(code, 1);
    const fails = said.filter((s) => s.startsWith("FAIL "));
    assert.strictEqual(fails.length, 7);
    assert.ok(
      fails.some((s) => s.includes("tile counts")),
      "the failing checks are printed by name",
    );
    assert.ok(said[said.length - 1].startsWith("built in 1 ms"), said.at(-1));
  });
}

// ---------------------------------------------------------------- world_move_check.js

/**
 * A two-tile world whose step price is a kilometre out, so the step check has something to catch,
 * and whose routes never answer, so the journey checks have nothing to compare.
 */
function moveFake() {
  const HEXES = [
    [0, 0],
    [0.01, 0],
  ];
  return {
    W: { n: 2, n0: 2, n1: 0, lvl: [0, 0], rad: [7.2, 7.2], nbr: [[1], [0]] },
    HEXES,
    M: {
      perTrue: 1,
      stepKm: (i, j) =>
        Math.hypot(HEXES[i][0] - HEXES[j][0], HEXES[i][1] - HEXES[j][1]) *
          6.25 +
        1,
    },
  };
}

/**
 * The same fake world with a piece of land of its own beyond the Indonesia tiles and a route that
 * answers, so the no-route check has a route to report instead of a missing one.
 */
function moveFakeRoute() {
  const f = moveFake();
  f.W = {
    ...f.W,
    n: 3,
    lvl: [0, 0, 1],
    nbr: [[1], [0], [0]],
    rad: [7.2, 7.2, 7.2],
  };
  f.HEXES = f.HEXES.concat([[0.02, 0]]);
  f.M = { ...f.M, route: () => ({ cost: 12.34, path: [0, 2] }) };
  return f;
}

// The world rules check compares the game's lazy copy of the lookups against the eager one, and
// every comparison is a return that only runs when the two disagree. Each is handed a copy that
// answers wrongly, so the check's failure arms are ones somebody has seen work.
async function worldRulesTests() {
  const byName = (opts, name) =>
    worldRules.check(opts).find((x) => x.name === name);
  await t(
    "world rules check: a lazy copy that answers differently fails",
    () => {
      const name = "the lazy copy answers as the checked one does";
      const judged = (patchLazy) => {
        const one = byName({ patchLazy }, name);
        return one && !one.ok;
      };
      const realOf = (L, k) => L[k].bind(L);
      const arms = {
        "the Indonesia count": (L) => ((L.n0 = -1), L),
        "an answer that changes between two calls": (L) => {
          let n = 0;
          L.get = () => ++n;
          return L;
        },
        "the Indonesia hex list": (L) => ((L.hexList = () => []), L),
        // The checker asks a region only for an Indonesia hex, so the answer this arm hands it
        // is the missing one and there is no second case to keep honest.
        "a region answer that is missing": (L) => (
          (L.regionOf = () => null),
          L
        ),
        "a region answer for a world tile": (L) => {
          const real = realOf(L, "regionOf");
          L.regionOf = (i) => (i >= 4505 ? real(0) : real(i));
          return L;
        },
        // A region for a world tile past the first one, so the out-of-range guard above it has
        // already passed and the comparison at the end of the loop is the one that catches it.
        "a region answer for a later world tile": (L) => {
          const real = realOf(L, "regionOf");
          L.regionOf = (i) => (i === 6000 ? real(0) : real(i));
          return L;
        },
        "the region list": (L) => ((L.reg = () => ({})), L),
        "the region id": (L) => ((L.rid = () => -1), L),
        "the neighbours": (L) => ((L.neighbours = () => []), L),
        "the neighbours of a world tile": (L) => {
          const real = realOf(L, "neighbours");
          L.neighbours = (i) => (i === 4505 ? [0] : real(i));
          return L;
        },
        "the region list of one tile": (L) => {
          const real = realOf(L, "regionOf");
          L.regionOf = (i) => {
            const r = real(i);
            return i === 1 && r ? { rid: r.rid, reg: ["not the same"] } : r;
          };
          return L;
        },
        "a yield inside Indonesia": (L) => ((L.yieldOf = () => 3), L),
        "the world hex list": (L) => {
          const real = realOf(L, "hexList");
          L.hexList = (n) => (n === 2 ? [] : real(n));
          return L;
        },
      };
      const missed = Object.entries(arms)
        .filter(([, patch]) => !judged(patch))
        .map(([k]) => k);
      assert.deepStrictEqual(
        missed,
        [],
        "these answers were never judged: " + missed.join(", "),
      );
    },
  );
  await t("world rules check: the helper answers are judged too", () => {
    const helpers =
      "the size, position and neighbour helpers answer for both kinds of tile";
    const symmetry = "neighbours are symmetric over all tiles";
    assert.strictEqual(
      byName({ patchRules: (R) => ((R.isIndonesia = () => true), R) }, helpers)
        .ok,
      false,
      "a copy that calls every tile Indonesia passed",
    );
    assert.strictEqual(
      byName({ patchRules: (R) => ((R.level = () => 3), R) }, helpers).ok,
      false,
      "a copy that puts every tile at the wrong level passed",
    );
    assert.strictEqual(
      byName(
        {
          patchRules: (R) => {
            const real = R.neighbours.bind(R);
            R.neighbours = (i) => (i === 0 ? real(1) : real(i));
            return R;
          },
        },
        symmetry,
      ).ok,
      false,
      "neighbours that are not symmetric passed",
    );
  });
  await t("world rules check: the eager copy's own answers are judged", () => {
    const fails = (patchRules, name) => {
      const one = byName({ patchRules }, name);
      return one && !one.ok;
    };
    const region =
      "region lookup equals hexReg and hexRid for every Indonesia tile";
    const tooMany = "no Indonesia tile has more than 8 Indonesia neighbours";
    const touching =
      "every pair the game counts as touching (5 map units or less) is linked";
    const yields =
      "world yields: Indonesia tiles give null, 1,817 closed tiles, every yield between 1 and 4";
    assert.ok(
      fails((R) => {
        const real = R.regionOf.bind(R);
        R.regionOf = (i) => (i === 0 ? null : real(i));
        return R;
      }, region),
      "a tile with no region passed the region check",
    );
    assert.ok(
      fails((R) => {
        const real = R.indonesiaNeighbours.bind(R);
        R.indonesiaNeighbours = (i) =>
          i === 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : real(i);
        return R;
      }, tooMany),
      "a tile with nine neighbours passed",
    );
    assert.ok(
      fails((R) => {
        const real = R.indonesiaNeighbours.bind(R);
        R.indonesiaNeighbours = (i) => (i === 0 ? real(0).slice(1) : real(i));
        return R;
      }, touching),
      "a dropped neighbour passed",
    );
    assert.ok(
      fails((R) => {
        const real = R.yieldOf.bind(R);
        R.yieldOf = (i) => (i < 4505 ? 5 : real(i));
        return R;
      }, yields),
      "an Indonesia tile with a yield passed",
    );
    assert.ok(
      fails((R) => {
        const real = R.yieldOf.bind(R);
        R.yieldOf = (i) => (i < 4505 ? null : i === 4505 ? null : real(i));
        return R;
      }, yields),
      "a missing world yield passed",
    );
    assert.ok(
      fails((R) => {
        const real = R.yieldOf.bind(R);
        R.yieldOf = (i) => (i === 4505 ? [9] : real(i));
        return R;
      }, yields),
      "a world tile yielding more than four passed",
    );
  });
  await t("world rules check: the command line says FAIL and exits 1", () => {
    const log = console.log;
    let code;
    // eslint-disable-next-line no-empty-function -- this test silences the checker's own printing
    console.log = () => {};
    try {
      code = worldRules.cli({ patchLazy: (L) => ((L.n0 = -1), L) });
    } finally {
      console.log = log;
    }
    assert.strictEqual(code, 1, "a broken world passed the command line");
  });
}

async function worldMoveTests() {
  await t(
    "world move check catches a step price that is not what planUnit charges",
    async () => {
      const { res } = worldMove.check(moveFake());
      const steps = res.find((r) => r.name.startsWith("Indonesia steps"));
      assert.strictEqual(steps.ok, false);
      assert.strictEqual(steps.detail, "1 of 1 pairs differ");
    },
  );

  await t(
    "world move check says so when no journey could be compared",
    async () => {
      const { res } = worldMove.check(moveFake());
      const journeys = res.find((r) =>
        r.name.startsWith("journeys over 50 km"),
      );
      assert.strictEqual(journeys.ok, false);
      assert.ok(journeys.detail.startsWith("0 journeys"), journeys.detail);
    },
  );

  await t(
    "world move check keeps the checks that have no bar to clear",
    async () => {
      const { res } = worldMove.check(moveFake());
      const ok = res.filter((r) => r.ok).map((r) => r.name.split(":")[0]);
      assert.strictEqual(ok.length, 3);
      assert.ok(ok[0].startsWith("drift price"));
      assert.ok(ok[1].startsWith("Indonesia land journeys"));
      // A world with no land of its own to ask about is not a failure of the no-route check: it
      // says so in its detail rather than pretending to have looked.
      assert.ok(ok[2].startsWith("a destination on another landmass"));
    },
  );

  await t(
    "world move check names the route it found between two landmasses",
    async () => {
      const { res } = worldMove.check(moveFakeRoute());
      const nr = res.find((r) =>
        r.name.startsWith("a destination on another landmass"),
      );
      assert.strictEqual(nr.ok, false);
      assert.strictEqual(nr.detail, "a route of 12.3 game km");
    },
  );

  await t(
    "world move check counts a faster route, a slower one and one that does not answer",
    async () => {
      const plan = [
        { old: null },
        { old: 10, nw: null },
        { old: 10, nw: 9 },
        { old: 10, nw: 12 },
        { old: 10, nw: 10 },
      ];
      let k = 0;
      const M = {
        route: (a, b, max, filter) => {
          const p = plan[k];
          if (filter)
            return p && p.old === null
              ? null
              : { cost: p ? p.old : 10, path: [] };
          const v = p ? p.nw : 10;
          k++;
          return v === null ? null : { cost: v, path: [] };
        },
      };
      let flip = 0;
      const rnd = () => (flip++ % 2 ? 0.6 : 0);
      const r = worldMove.routeCompare([[0, 1]], M, rnd, 2);
      assert.deepStrictEqual(r, {
        tested: 23,
        changed: 2,
        faster: 1,
        worse: 1,
        maxPct: 20,
      });
    },
  );

  await t(
    "world move check drops a journey to the same tile and one with too short a route",
    async () => {
      const rnds = [0, 0.9, 0, 0.9];
      let r = 0;
      const rnd = () => rnds[r++ % rnds.length];
      const short = { path: [1], cost: 1 };
      const long = { path: [1, 2, 3, 4, 5, 6, 7], cost: 1 };
      let call = 0;
      const M = { perTrue: 1, route: () => (call++ ? long : short) };
      const diffs = worldMove.journeyDiffs({ lvl: [2, 2] }, [0, 1], M, rnd, 2);
      assert.strictEqual(diffs.length, 1);
      assert.ok(
        diffs[0] < 0,
        "one step of the ideal width is cheaper: " + diffs[0],
      );
      const none = worldMove.journeyDiffs({ lvl: [2] }, [0], M, () => 0, 2);
      assert.deepStrictEqual(none, []);
    },
  );

  await t(
    "world move check exits 1 and prints FAIL when a check fails",
    async () => {
      const said = [];
      const realLog = console.log;
      console.log = (s) => said.push(s);
      let code;
      try {
        code = worldMove.cli({ data: moveFake() });
      } finally {
        console.log = realLog;
      }
      assert.strictEqual(code, 1);
      assert.strictEqual(said.filter((s) => s.startsWith("FAIL ")).length, 2);
    },
  );
}

// ---------------------------------------------------------------- core_sim.js

/**
 * A rules core that answers core_sim's scripts, so each way a game can end is reachable on
 * purpose: no open option at all, the three Antarctic cards, a soft cost, and the budget split.
 */
function simFake(sc) {
  const state = {
    t: sc.t === undefined ? 1600 : sc.t,
    era: sc.era || "early",
    pending: sc.first || null,
    cities: [{ pop: 10 }],
    gold: 100,
    food: 100,
    prod: 10,
    tech: 10,
    str: 10,
    happy: 50,
    bOpen: !!sc.budget,
  };
  const cards = (sc.cards || []).slice();
  const seen = [];
  const run = (src) => {
    seen.push(src);
    if (src.startsWith("KINGDOMS.findIndex"))
      return sc.realmIndex === undefined ? 0 : sc.realmIndex;
    if (src.startsWith("startGame(")) return undefined;
    if (src === "G.sv = SAVE_FORMAT") return undefined;
    if (src === "G") return state;
    // The turn step asks the game's own fields through `run` (bendang #5, the core moves), so the
    // stand-in answers them the way the context would.
    if (src === "G.pending") return state.pending;
    if (src === "G.bOpen") return state.bOpen;
    if (src === "G.t") return state.t;
    if (src.startsWith("gateReason(")) return sc.gate ? "needs 5 tech" : null;
    if (src.startsWith("choose(")) {
      state.pending = cards.shift() || null;
      state.t += 1;
      return true;
    }
    if (src === "openExpedition()") return false;
    if (src.startsWith("if (G.bOpen && budgetDoc())")) return undefined;
    if (src === "skipAhead()") {
      state.t += 100;
      return undefined;
    }
    if (src.startsWith("JSON.stringify")) return "{}";
    throw new Error("unexpected script: " + src.slice(0, 60));
  };
  // No random stub: nothing here picks a random option, so the fallback the code already has
  // is the one that would run, and a stub nothing calls is a function nobody has read.
  return { run, seen, state };
}

const SIM_CARD = (cid, label) => ({ cid, opts: [[label, {}]] });

async function coreSimTests() {
  await t(
    "core sim stops the game when no option is open and keeps the state it stuck at",
    async () => {
      const fake = simFake({ gate: true, first: SIM_CARD("c1", "Build") });
      const out = coreSim.play("Srivijaya", 1, "first", 1700, false, fake);
      assert.strictEqual(out.cards, 1);
      assert.ok(out.stuck, "the state it stuck at is kept");
      assert.strictEqual(out.stuck.t, 1600);
      assert.deepStrictEqual(
        out.gates,
        {},
        "a plain option is not one of the gated labs",
      );
    },
  );

  await t(
    "core sim counts the three Antarctic cards and the offer it takes",
    async () => {
      const fake = simFake({
        first: SIM_CARD("ant_offer1", "Sail south"),
        cards: [
          SIM_CARD("ant_rep1", "Read the report"),
          SIM_CARD("ant_lost1", "They are gone"),
        ],
      });
      const out = coreSim.play("Srivijaya", 1, "first", 1700, false, fake);
      assert.deepStrictEqual(out.ant, {
        offers: 1,
        sailed: 1,
        reports: 1,
        lost: 1,
        firstT: 1600,
      });
    },
  );

  await t(
    "core sim counts a soft cost against the lab it belongs to",
    async () => {
      const fake = simFake({
        first: SIM_CARD("c2", "Build walls (costs 5 more money)"),
      });
      const out = coreSim.play("Srivijaya", 1, "first", 1700, false, fake);
      assert.deepStrictEqual(out.gates["Build walls"], {
        offered: 1,
        disabled: 0,
        soft: 1,
      });
    },
  );

  await t(
    "core sim sets the documented budget split, and traces the steps it took",
    async () => {
      const fake = simFake({ budget: true, t: 1500 });
      const out = coreSim.play("Srivijaya", 1, "doc", 1700, true, fake);
      assert.ok(
        fake.seen.some((x) => x.startsWith("if (G.bOpen && budgetDoc())")),
        "the documented split was set at the budget moment",
      );
      assert.deepStrictEqual(out.steps, ["a1600.000", "a1700.000"]);
      assert.deepStrictEqual(Object.keys(out.snaps), ["1602"]);
    },
  );

  await t("core sim saves the marks the environment asks for", async () => {
    // Twice: once with the variable unset, and once with it already set, which is the arm that
    // puts an old value back instead of deleting the variable.
    for (const prior of [undefined, "1500"]) {
      const had = prior;
      if (prior === undefined) delete process.env.MARKS;
      else process.env.MARKS = prior;
      process.env.MARKS = "1650";
      try {
        const fake = simFake({ t: 1640 });
        const out = coreSim.play("Srivijaya", 1, "first", 1700, false, fake);
        assert.deepStrictEqual(Object.keys(out.snaps), ["1650"]);
      } finally {
        if (had === undefined) delete process.env.MARKS;
        else process.env.MARKS = had;
      }
    }
    delete process.env.MARKS;
  });

  await t("core sim names a realm the game does not have", async () => {
    const fake = simFake({ realmIndex: -1 });
    const out = coreSim.play("Atlantis", 1, "first", 1700, false, fake);
    assert.deepStrictEqual(out, { error: "no realm Atlantis" });
  });

  await t(
    "core sim loads its scripts joined when it is not under coverage",
    async () => {
      // Both ways: with the coverage flag unset, and with it set, which is the way the coverage
      // run itself sets it.
      const load = () => {
        const ctx = strykerContext({});
        coreSim.loadFiles(ctx, ["data-map.js", "data-hexes.js"]);
        assert.strictEqual(vm.runInContext("typeof WLON", ctx), "object");
        assert.strictEqual(vm.runInContext("typeof HEXES", ctx), "object");
      };
      withCover(undefined, load);
      withCover("1", load);
      // And both ways of putting the flag back, whichever way this run found it: a call made
      // inside another has a known value to restore.
      withCover("1", () => withCover(undefined, () => null));
      withCover(undefined, () => withCover("1", () => null));
    },
  );

  await t(
    "core sim gives the headless page a clock that does not move",
    async () => {
      const ctx = coreSim.load(1);
      assert.strictEqual(vm.runInContext("performance.now()", ctx), 0);
    },
  );

  await t("core sim applies a what-if patch file to the core", async () => {
    const dir = tmp("core-patch-");
    const file = path.join(dir, "patch.js");
    write(file, "var PATCH_SEEN = 42;\n");
    // Twice, for the same reason: an unset variable and one already set take different arms.
    for (const prior of [undefined, file]) {
      const had = prior;
      if (prior === undefined) delete process.env.CORE_PATCH;
      else process.env.CORE_PATCH = prior;
      process.env.CORE_PATCH = file;
      try {
        const ctx = coreSim.load(1);
        assert.strictEqual(ctx.PATCH_SEEN, 42);
      } finally {
        if (had === undefined) delete process.env.CORE_PATCH;
        else process.env.CORE_PATCH = had;
      }
    }
    delete process.env.CORE_PATCH;
  });

  await t(
    "core sim prints one game's trace from the command line",
    async () => {
      const r = spawnSync(process.execPath, [
        path.join(__dirname, "core_sim.js"),
        "one",
        "Srivijaya",
        "7",
        "first",
        "1650",
      ]);
      assert.strictEqual(r.status, 0, String(r.stderr));
      const out = JSON.parse(String(r.stdout));
      assert.strictEqual(out.realm, "Srivijaya");
      assert.ok(out.steps.length > 0, "the trace has steps in it");
    },
  );

  await t("core sim runs only the realm it is told to", async () => {
    const dir = tmp("core-run-");
    const file = path.join(dir, "run.json");
    const r = spawnSync(process.execPath, [
      path.join(__dirname, "core_sim.js"),
      "run",
      "--games",
      "1",
      "--until",
      "1650",
      "--realm",
      "Srivijaya",
      "--policy",
      "first",
      "--out",
      file,
    ]);
    assert.strictEqual(r.status, 0, String(r.stderr));
    const out = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].realm, "Srivijaya");
  });
}

// ---------------------------------------------------------------- sweep.js

/**
 * A rules core that answers the sweep's scripts, so every ending the sweep records can be
 * reached on purpose: a broken meter, an out of range one, a game that ends, one with nothing
 * open, one that throws, and one that never gets past the step guard.
 */
function sweepFake(sc) {
  const state = {
    t: sc.t === undefined ? 1600 : sc.t,
    era: sc.era || "early",
    ended: false,
    pending: sc.pending || null,
    cities: sc.cities || [{ pop: 10 }],
    gold: 100,
    food: 100,
    prod: 10,
    tech: 10,
    str: 10,
    happy: 50,
  };
  Object.assign(state, sc.meters || {});
  const run = (src) => {
    if (src.startsWith("KINGDOMS.findIndex")) return 0;
    if (src.startsWith("startGame(")) return undefined;
    if (src === "G") return state;
    // The card the one step function asks the page for by name, because a runner that fetched the
    // whole state on every step is the shape the three runners drifted apart in. The bar and the
    // clock are not asked that way: the sweep reads them off the state it already has, so there is
    // nothing here to answer for them.
    if (src === "G.pending") return state.pending;
    if (src === "openExpedition()") return false;
    if (src.startsWith("gateReason(")) return sc.gate ? "needs 5 tech" : null;
    if (src.startsWith("choose(")) {
      if (sc.chooseThrows) throw new Error("the core broke");
      state.pending = null;
      if (sc.tick !== false) state.t += 100;
      return true;
    }
    if (src.startsWith("if (G.bOpen && budgetDoc())")) return undefined;
    if (src === "skipAhead()") {
      if (sc.tick !== false) state.t += 100;
      return undefined;
    }
    throw new Error("unexpected script: " + src.slice(0, 60));
  };
  return { run, state };
}

// Every fake refuses a script it does not know, and says which one: that sentence is what tells a
// person a fake has gone deaf to the code it stands in for, and until this ran nothing produced it.
async function fakeAlarmTests() {
  await t(
    "a fake refuses a script it does not know, and names it",
    async () => {
      const unknown = "totallyUnknownCall()";
      const cases = [
        ["golden", () => goldenFake({}).runIn({}, unknown)],
        ["audit", () => auditFake({}).runIn(unknown)],
        ["sim", () => simFake({}).run(unknown)],
        ["sweep", () => sweepFake({}).run(unknown)],
      ];
      for (const [name, fn] of cases)
        assert.throws(
          fn,
          /unexpected script: totallyUnknownCall/,
          name + " did not refuse a script it does not know",
        );
    },
  );
  await t("a golden fake whose year passes 1700 ends the game", async () => {
    const fake = goldenFake({});
    fake.runIn({}, "startGame(0)");
    fake.runIn({}, "skipAhead()");
    assert.strictEqual(
      fake.state.ended,
      false,
      "the year passed 1700 too early",
    );
    fake.runIn({}, "skipAhead()");
    assert.strictEqual(
      fake.state.ended,
      true,
      "the year passed 1700 and did not end",
    );
  });

  await t("a sweep fake answers the bar's budget question", async () => {
    // The sweep asks this when the bar holds an open budget document; the fake has to answer it
    // rather than refuse it as a script it does not know.
    assert.strictEqual(
      sweepFake({}).run("if (G.bOpen && budgetDoc()) { openBudget() }"),
      undefined,
    );
  });

  await t(
    "a sweep whose choice throws is reported, not swallowed",
    async () => {
      const fake = sweepFake({ chooseThrows: true });
      assert.throws(
        () => fake.run("choose(0, 1)"),
        /the core broke/,
        "a broken choice was not reported",
      );
    },
  );
  await t("a fake asked a question it does not answer says which", async () => {
    const ask = fakeCore(["A"], ["A"], {});
    assert.throws(
      () => ask("somethingNew?"),
      /unexpected question: somethingNew\?/,
      "a question the fake does not answer was not reported",
    );
  });
  await t("a card list with no labels kept answers with none", async () => {
    const said = auditFake({}).runIn("return o.map(x => x.label || x[0])");
    assert.deepStrictEqual(said, [], "a card list with no labels was invented");
  });
  await t("a sweep choice that ticks moves the year on", async () => {
    const fake = sweepFake({});
    fake.run("choose(0, 1)");
    assert.strictEqual(fake.state.pending, null, "the choice did not clear");
    assert.strictEqual(
      fake.state.t,
      1700,
      "the year did not move on a choice that ticks",
    );
  });
  await t(
    "a sweep choice that does not tick leaves the year alone",
    async () => {
      const fake = sweepFake({ tick: false });
      fake.run("choose(0, 1)");
      assert.strictEqual(fake.state.pending, null, "the choice did not clear");
      assert.strictEqual(
        fake.state.t,
        1600,
        "the year moved when it should not",
      );
    },
  );
}

async function sweepTests() {
  await t("sweep names a meter that is not finite", async () => {
    const fake = sweepFake({ meters: { gold: NaN } });
    const out = sweep.play("Srivijaya", 1, "first", {
      run: fake.run,
      random: fake.random,
    });
    assert.strictEqual(out.inv, "gold not finite");
    assert.strictEqual(out.invT, 1600);
  });

  await t("sweep names every meter that is out of range", async () => {
    const bad = (meters) =>
      sweep.play("Srivijaya", 1, "first", {
        run: sweepFake({ meters }).run,
      }).inv;
    assert.strictEqual(bad({ happy: 101 }), "happy out of range 101");
    assert.strictEqual(bad({ str: -1 }), "str out of range -1");
    assert.strictEqual(bad({ food: -5 }), "food negative -5");
    assert.strictEqual(bad({ cities: [{ pop: NaN }] }), "city pop bad NaN");
    assert.strictEqual(
      sweep.inv({ gold: 1, food: 1, prod: 1, tech: 1, str: 1, happy: 1 }),
      null,
      "a game with no city list is fine",
    );
  });

  await t("sweep records the ending a game reached", async () => {
    const fake = sweepFake({});
    fake.state.ended = "conquest";
    const out = sweep.play("Srivijaya", 1, "first", {
      run: fake.run,
      random: fake.random,
    });
    assert.strictEqual(out.ended, "conquest");
  });

  await t("sweep records the state a game stuck at", async () => {
    const fake = sweepFake({
      gate: true,
      pending: { text: "A card nobody can take", opts: [["Build", {}]] },
    });
    const out = sweep.play("Srivijaya", 1, "first", {
      run: fake.run,
      random: fake.random,
    });
    assert.deepStrictEqual(out.stuck, {
      t: 1600,
      gold: 100,
      text: "A card nobody can take",
    });
    const blank = sweepFake({
      gate: true,
      pending: { opts: [["Build", {}]] },
    });
    const quiet = sweep.play("Srivijaya", 1, "first", {
      run: blank.run,
      random: blank.random,
    });
    assert.strictEqual(
      quiet.stuck.text,
      "",
      "a card with no text still records",
    );
  });

  await t("sweep records an exception instead of crashing", async () => {
    const fake = sweepFake({
      chooseThrows: true,
      pending: { text: "x", opts: [["Go", {}]] },
    });
    const out = sweep.play("Srivijaya", 1, "first", {
      run: fake.run,
      random: fake.random,
    });
    assert.strictEqual(out.err, "the core broke");
  });

  await t("sweep says when the step guard ran out", async () => {
    const fake = sweepFake({ tick: false, t: 1000 });
    const out = sweep.play("Srivijaya", 1, "first", {
      until: 2000,
      run: fake.run,
    });
    assert.strictEqual(out.guardOut, true);
    assert.strictEqual(out.t, 1000);
  });

  await t(
    "sweep picks the cheapest and the richest option it is offered",
    async () => {
      const opts = [
        ["a (-5 money)", {}],
        ["b (-40 money)", {}],
        ["c", {}],
      ];
      const open = [0, 1, 2];
      assert.strictEqual(
        sweep.pick("cheap", open, opts, () => 0, null),
        2,
        "the option with no price is the cheapest",
      );
      assert.strictEqual(
        sweep.pick("rich", open, opts, () => 0, null),
        1,
        "the 40 money option is the richest",
      );
      assert.strictEqual(sweep.costOf("a (-40 money)"), 40);
      assert.strictEqual(sweep.costOf("no price here"), 0);
    },
  );

  await t(
    "sweep follows the documented option when it is open, and the first when it is not",
    async () => {
      const opts = [
        ["a", {}],
        ["b", {}],
        ["c", {}],
      ];
      assert.strictEqual(
        sweep.pick("strict", [1, 2], opts, () => 0, 1),
        1,
      );
      assert.strictEqual(
        sweep.pick("strict", [1, 2], opts, () => 0, 0),
        1,
      );
      assert.strictEqual(
        sweep.pick("strict", [1, 2], opts, () => 0, null),
        1,
      );
    },
  );

  await t(
    "sweep's mix policies take the end they favour seven times in ten",
    async () => {
      const opts = [
        ["a", {}],
        ["b", {}],
        ["c", {}],
      ];
      const open = [0, 1, 2];
      assert.strictEqual(
        sweep.pick("mix70f", open, opts, () => 0.5, null),
        0,
      );
      assert.strictEqual(
        sweep.pick("mix70f", open, opts, () => 0.9, null),
        2,
      );
      assert.strictEqual(
        sweep.pick("mix70l", open, opts, () => 0.5, null),
        2,
      );
      assert.strictEqual(
        sweep.pick("mix70l", open, opts, () => 0.9, null),
        2,
      );
      assert.strictEqual(
        sweep.pick("last", open, opts, () => 0, null),
        2,
      );
      assert.strictEqual(
        sweep.pick("random", open, opts, () => 0.5, null),
        1,
      );
    },
  );
}

// ---------------------------------------------------------------- check_types.js

/**
 * A tree with one page, one script and a type error in it, so the check's failure path runs: the
 * real tree has no type error, which is the whole point of it, so nothing ever reached that path.
 */
function typedTree(
  dir,
  script,
  orphan = "/** @type {number} */\nconst m = 1;\n",
) {
  write(path.join(dir, "site", "index.html"), '<script src="x.js"></script>\n');
  write(path.join(dir, "site", "x.js"), script);
  write(path.join(dir, "site", "page.js"), "");
  // A page that loads the game's own page.js is a copy of the game page and gets its whole list,
  // and a page with no scripts at all is skipped rather than checked as an empty program.
  write(
    path.join(dir, "site", "copy.html"),
    '<script src="page.js"></script>\n',
  );
  write(path.join(dir, "site", "plain.html"), "<p>no scripts</p>\n");
  // A script at depth that no page names: the scripted playthrough is recursive, so this is a program of its own.
  write(path.join(dir, "site", "notes", "deep", "orphan.js"), orphan);
  write(
    path.join(dir, "types", "globals.d.ts"),
    "declare const GAME: number;\n",
  );
  write(
    path.join(dir, "types", "node-shims.d.ts"),
    "declare const require: any;\n",
  );
  return {
    root: dir,
    site: path.join(dir, "site"),
    tsc: path.join(__dirname, "..", "node_modules", ".bin", "tsc"),
  };
}

async function checkTypesTests() {
  await t(
    "type check names the error and exits 1 when a program has one",
    async () => {
      const dir = tmp("types-bad-");
      const tree = typedTree(
        dir,
        '/** @type {number} */\nconst n = "x";\n',
        '/** @type {number} */\nconst m = "y";\n',
      );
      const { programs, errors } = checkTypes.check(tree);
      const copy = programs.find((x) => x.name === "copy.html");
      const game = programs.find((x) => x.name === "index.html");
      assert.deepStrictEqual(
        copy.files,
        game.files,
        "a copy page gets the game's list",
      );
      assert.strictEqual(
        programs.find((x) => x.name === "plain.html"),
        undefined,
        "a page with no scripts is not a program",
      );
      assert.strictEqual(programs.length, 3);
      const orphan = programs.find((x) => x.name === "notes/deep/orphan.js");
      assert.ok(orphan, "a script at depth that no page names is a program");
      assert.strictEqual(errors.size, 2);
      assert.ok(
        [...errors].some((e) => e.includes("x.js")),
        [...errors].join(" | "),
      );
      assert.ok(
        [...errors].some((e) => e.includes("orphan.js")),
        [...errors].join(" | "),
      );
      const said = [];
      const realLog = console.log;
      console.log = (x) => said.push(x);
      let code;
      try {
        code = checkTypes.cli({ root: dir });
      } finally {
        console.log = realLog;
      }
      assert.strictEqual(code, 1);
      assert.ok(
        said.some((x) => /error TS/.test(x)),
        "the error is printed: " + said.join(" | "),
      );
      assert.ok(
        said.some((x) => x === "3 programs, 2 type errors"),
        said.join(" | "),
      );
    },
  );

  await t("type check passes a program with no error and exits 0", async () => {
    const dir = tmp("types-good-");
    typedTree(dir, "/** @type {number} */\nconst n = 1;\n");
    const { programs, errors } = checkTypes.check({
      root: dir,
      site: path.join(dir, "site"),
      tsc: path.join(__dirname, "..", "node_modules", ".bin", "tsc"),
    });
    assert.strictEqual(programs.length, 3);
    assert.deepStrictEqual([...errors], []);
    const said = [];
    const realLog = console.log;
    console.log = (x) => said.push(x);
    let code;
    try {
      code = checkTypes.cli({ root: dir });
    } finally {
      console.log = realLog;
    }
    assert.strictEqual(code, 0);
    assert.strictEqual(said[said.length - 1], "3 programs, 0 type errors");
  });
}

// ---------------------------------------------------------------- spell_check.js

async function spellCheckTests() {
  const spell = require("./spell_check.js");

  await t(
    "spell_check reads pages, Markdown and site scripts only",
    async () => {
      const root = tmp();
      write(path.join(root, "README.md"), "# Read me\n");
      write(path.join(root, "docs", "note.md"), "text\n");
      write(path.join(root, "site", "index.html"), "<p>text</p>\n");
      write(path.join(root, "site", "page.js"), "var a = 'text';\n");
      write(path.join(root, "site", "data-hyde.js"), "'AAAA'\n");
      write(path.join(root, "site", "data-world-yields.js"), "'AAAA'\n");
      write(path.join(root, "tools", "check.js"), "// text\n");
      write(path.join(root, "node_modules", "x", "readme.md"), "text\n");
      assert.deepStrictEqual(spell.filesUnder(root), [
        "docs/note.md",
        "README.md",
        "site/index.html",
        "site/page.js",
      ]);
    },
  );

  await t("spell_check masks a script down to its prose", async () => {
    const src = [
      "var nd = 1; // a comment about the card",
      "var s = 'a string a player reads';",
      "var t = `template text`;",
      "if (nd) { s = t; }",
      "",
    ].join("\n");
    const masked = spell.maskScript(src).split("\n");
    assert.strictEqual(masked[0].trim(), "// a comment about the card");
    assert.strictEqual(masked[1].trim(), "'a string a player reads'");
    assert.strictEqual(masked[2].trim(), "`template text`");
    assert.strictEqual(masked[3].trim(), "");
    assert.strictEqual(masked.length, 5);
  });

  await t(
    "spell_check spells a script that will not parse as written",
    async () => {
      const src = "this is not javascript at all, teh\n";
      assert.strictEqual(spell.maskScript(src), src);
    },
  );

  await t(
    "spell_check reads typos' JSON lines and names the real file",
    async () => {
      const scans = [{ real: "site/page.js", scanned: "/tmp/x/site/page.js" }];
      const out = [
        "not json at all",
        '{"type": broken',
        '{"type":"file","path":"/tmp/x/site/page.js"}',
        '{"type":"typo","path":"/tmp/x/site/page.js","line_num":4,"typo":"teh","corrections":["the"]}',
        '{"type":"typo","path":"/tmp/x/site/page.js","line_num":9,"typo":"recieve"}',
        '{"type":"typo","path":"/tmp/elsewhere.md","line_num":1,"typo":"adn"}',
      ].join("\n");
      assert.deepStrictEqual(spell.parse(undefined, scans), []);
      const found = spell.parse(out, scans);
      assert.deepStrictEqual(found, [
        { file: "site/page.js", line: 4, word: "teh", corrections: ["the"] },
        { file: "site/page.js", line: 9, word: "recieve", corrections: [] },
        { file: "/tmp/elsewhere.md", line: 1, word: "adn", corrections: [] },
      ]);
    },
  );

  await t("spell_check fails when there is no text to read", async () => {
    const root = tmp();
    const r = spell.main({ root, tmp: tmp() });
    assert.strictEqual(r.files, 0);
    assert.match(r.error, /found no text to read/);
    assert.strictEqual(spell.report(r), 1);
  });

  await t(
    "spell_check reports a typo it was given, and passes a clean tree",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "index.html"), "<p>text</p>\n");
      const scratch = tmp();
      const clean = spell.main({
        root,
        tmp: scratch,
        run: () => ({ status: 0, stdout: "", stderr: "" }),
      });
      assert.strictEqual(clean.files, 1);
      assert.deepStrictEqual(clean.findings, []);
      assert.strictEqual(spell.report(clean), 0);
      const one = spell.main({
        root,
        tmp: scratch,
        run: () => ({
          status: 2,
          stdout:
            '{"type":"typo","path":"' +
            path.join(root, "site", "index.html") +
            '","line_num":1,"typo":"teh","corrections":["the"]}',
          stderr: "",
        }),
      });
      assert.strictEqual(one.findings.length, 1);
      assert.strictEqual(one.findings[0].file, "site/index.html");
      assert.strictEqual(spell.report(one), 1);
    },
  );

  await t("spell_check says a word it has no suggestion for", async () => {
    const said = [];
    const log = console.log;
    console.log = (...a) => said.push(a.join(" "));
    try {
      const code = spell.report({
        files: 1,
        error: null,
        findings: [{ file: "a.md", line: 1, word: "zzz", corrections: [] }],
      });
      assert.strictEqual(code, 1);
    } finally {
      console.log = log;
    }
    assert.ok(
      said.some((l) => l === "a.md:1: zzz -> no suggestion"),
      said.join("\n"),
    );
  });

  await t("spell_check names a checker that could not run", async () => {
    const root = tmp();
    write(path.join(root, "a.md"), "text\n");
    const missing = spell.main({
      root,
      tmp: tmp(),
      run: () => ({ error: new Error("spawn typos ENOENT") }),
    });
    assert.match(missing.error, /could not run: spawn typos ENOENT/);
    const refused = spell.main({
      root,
      tmp: tmp(),
      run: () => ({ status: 3, stdout: "", stderr: "bad config\n" }),
    });
    assert.match(refused.error, /exit 3: bad config/);
  });

  await t("spell_check runs a real process when it is given one", async () => {
    const root = tmp();
    write(path.join(root, "a.md"), "text\n");
    const r = spell.main({ root, command: "true" });
    assert.strictEqual(r.error, null);
    assert.deepStrictEqual(r.findings, []);
    assert.strictEqual(r.files, 1);
  });

  await t("spell_check's command line answers with an exit code", async () => {
    const root = tmp();
    write(path.join(root, "a.md"), "text\n");
    const before = process.exitCode;
    try {
      const ok = spell.cli({
        root,
        tmp: tmp(),
        run: () => ({ status: 0, stdout: "", stderr: "" }),
      });
      assert.strictEqual(ok, 0);
      assert.strictEqual(process.exitCode, before);
      const bad = spell.cli({
        root,
        tmp: tmp(),
        run: () => ({
          status: 2,
          stdout:
            '{"type":"typo","path":"' +
            path.join(root, "a.md") +
            '","line_num":1,"typo":"teh","corrections":["the"]}',
          stderr: "",
        }),
      });
      assert.strictEqual(bad, 1);
      assert.strictEqual(process.exitCode, 1);
    } finally {
      process.exitCode = before;
    }
  });
}

// ---------------------------------------------------------------- licence_check.js

async function licenceCheckTests() {
  const lic = require("./licence_check.js");
  const policy = {
    allowed: {
      MIT: "permissive",
      "Apache-2.0": "permissive",
      "BSD-3-Clause": "permissive",
    },
    exceptions: {
      "python:setuptools": {
        states: "UNKNOWN",
        licence: "MIT",
        why: "it is MIT",
      },
      "python:numpy": {
        states: "BSD",
        licence: "BSD-3-Clause",
        why: "it is 3-clause",
      },
      "js:odd": { states: "MIT", licence: "MIT", why: "now allowed anyway" },
    },
  };

  await t("licence_check normalises the spellings metadata uses", async () => {
    assert.strictEqual(lic.normalize("MIT License"), "MIT");
    assert.strictEqual(lic.normalize("Apache 2.0"), "Apache-2.0");
    assert.strictEqual(lic.normalize("  BSD   License  "), "BSD");
    assert.strictEqual(lic.normalize(undefined), "");
  });

  await t(
    "licence_check reads an expression as groups that each have to hold",
    async () => {
      assert.deepStrictEqual(
        lic.groups("MIT OR (Apache-2.0 AND BSD-3-Clause)"),
        [["MIT"], ["Apache-2.0", "BSD-3-Clause"]],
      );
      assert.deepStrictEqual(lic.groups(""), []);
      assert.strictEqual(lic.covered("MIT OR GPL-3.0", ["MIT"]), true);
      assert.strictEqual(lic.covered("MIT AND GPL-3.0", ["MIT"]), false);
      assert.strictEqual(lic.covered("", ["MIT"]), false);
    },
  );

  await t("licence_check reads the licence a package states", async () => {
    assert.strictEqual(
      lic.stated({ expression: "MIT", licence: "BSD" }),
      "MIT",
    );
    assert.strictEqual(lic.stated({ licence: "ISC" }), "ISC");
    assert.strictEqual(lic.stated({ licence: "x".repeat(200) }), "");
    assert.strictEqual(lic.stated({ classifiers: ["BSD"] }), "BSD");
    assert.strictEqual(lic.stated({}), "");
  });

  await t("licence_check reads the JavaScript tree", async () => {
    const root = tmp();
    write(
      path.join(root, "node_modules", "a", "package.json"),
      '{"name":"a","version":"1.0.0","license":"MIT"}',
    );
    write(
      path.join(root, "node_modules", "@s", "b", "package.json"),
      '{"name":"@s/b","version":"2.0.0","licenses":[{"type":"MIT"},{"type":"Apache-2.0"}]}',
    );
    write(path.join(root, "node_modules", ".bin", "x"), "");
    write(path.join(root, "node_modules", "broken", "package.json"), "{");
    write(path.join(root, "node_modules", "bare", "package.json"), "{}");
    assert.deepStrictEqual(
      lic.jsPackages(root).map((p) => [p.name, p.licence, p.where]),
      [
        ["@s/b", "MIT OR Apache-2.0", "js"],
        ["a", "MIT", "js"],
        ["bare", "", "js"],
      ],
    );
    assert.deepStrictEqual(lic.jsPackages(tmp()), []);
  });

  await t(
    "licence_check reads the Python packages through the venv",
    async () => {
      const rows = JSON.stringify([
        {
          name: "setuptools",
          version: "80.0.0",
          expression: "",
          licence: "UNKNOWN",
          classifiers: [],
        },
        {
          name: "numpy",
          version: "2.0.0",
          expression: "",
          licence: "x".repeat(200),
          classifiers: ["BSD"],
        },
      ]);
      const r = lic.pythonPackages(() => ({
        status: 0,
        stdout: rows,
        stderr: "",
      }));
      assert.deepStrictEqual(r.packages, [
        { name: "numpy", version: "2.0.0", licence: "BSD", where: "python" },
        {
          name: "setuptools",
          version: "80.0.0",
          licence: "UNKNOWN",
          where: "python",
        },
      ]);
      const broke = lic.pythonPackages(() => ({
        status: 2,
        stdout: "",
        stderr: "no venv",
      }));
      assert.match(broke.error, /could not be read: exit 2: no venv/);
      const missing = lic.pythonPackages(() => ({
        error: new Error("spawn python3 ENOENT"),
      }));
      assert.match(missing.error, /spawn python3 ENOENT/);
      const garbage = lic.pythonPackages(() => ({
        status: 0,
        stdout: "not json",
        stderr: "",
      }));
      assert.match(garbage.error, /could not be read: /);
    },
  );

  await t("licence_check judges a licence against the policy", async () => {
    const p = (name, licence) => ({
      name,
      version: "1",
      licence,
      where: "python",
    });
    assert.strictEqual(lic.judge(p("a", "MIT"), policy), null);
    assert.strictEqual(lic.judge(p("setuptools", "UNKNOWN"), policy), null);
    assert.strictEqual(lic.judge(p("numpy", "BSD"), policy), null);
    const notAllowed = lic.judge(p("a", "GPL-3.0"), policy);
    assert.strictEqual(notAllowed.kind, "not allowed");
    assert.strictEqual(notAllowed.detail, "not on the allowed list");
    const noLicence = lic.judge(p("a", ""), policy);
    assert.strictEqual(noLicence.kind, "no licence");
    const changed = lic.judge(p("setuptools", "BSD"), policy);
    assert.strictEqual(changed.kind, "exception mismatch");
    assert.match(changed.detail, /records UNKNOWN \(MIT\)/);
    const stale = lic.judge(
      { name: "odd", version: "1", licence: "MIT", where: "js" },
      policy,
    );
    assert.strictEqual(stale.kind, "stale exception");
    assert.match(stale.detail, /remove the exception \(now allowed anyway\)/);
    const bare = lic.judge(p("a", "MIT"), {});
    assert.strictEqual(bare.kind, "not allowed");
    const nameless = lic.judge(
      { name: "x", version: "1", licence: "", where: "python" },
      {
        allowed: {},
        exceptions: { "python:x": { why: "no states recorded" } },
      },
    );
    assert.strictEqual(nameless.kind, "no licence");
    assert.match(nameless.detail, /records nothing/);
    const lost = lic.judge(p("setuptools", ""), policy);
    assert.strictEqual(lost.kind, "no licence");
    assert.match(lost.detail, /records UNKNOWN, the package now says nothing/);
  });

  await t("licence_check fails when there is no package to judge", async () => {
    const r = lic.main({
      root: tmp(),
      policy,
      run: () => ({ status: 0, stdout: "[]", stderr: "" }),
    });
    assert.strictEqual(r.count, 0);
    assert.match(r.error, /found no package/);
    assert.strictEqual(lic.report(r), 1);
  });

  await t(
    "licence_check reads the venv's python when there is one",
    async () => {
      const root = tmp();
      assert.strictEqual(lic.venvPython(root), "python3");
      write(path.join(root, ".tools", "venv", "bin", "python"), "");
      assert.strictEqual(
        lic.venvPython(root),
        path.join(root, ".tools", "venv", "bin", "python"),
      );
      assert.match(lic.venvPython(), /python/);
    },
  );

  await t("licence_check can check the JavaScript tree alone", async () => {
    const root = tmp();
    write(
      path.join(root, "node_modules", "a", "package.json"),
      '{"name":"a","version":"1","license":"MIT"}',
    );
    let reads = 0;
    const run = () => {
      reads++;
      throw new Error("the Python side must not be read");
    };
    const r = lic.main({ root, policy, jsOnly: true, run });
    // The counter counts when it is called, so its being zero means something.
    assert.throws(run, /must not be read/);
    assert.strictEqual(reads, 1);
    assert.strictEqual(r.count, 1);
    assert.deepStrictEqual(r.findings, []);
    assert.strictEqual(r.error, null);
  });

  await t(
    "licence_check runs a real process when it is given one",
    async () => {
      const root = tmp();
      write(
        path.join(root, "node_modules", "a", "package.json"),
        '{"name":"a","version":"1","license":"MIT"}',
      );
      // `true` answers with nothing, which the Python reader cannot parse: the point is that the
      // default process runner runs at all, so the line is measured in the job that has no venv.
      const r = lic.main({ root, python: "true" });
      assert.match(r.error, /could not be read/);
    },
  );

  await t(
    "licence_check stops when the Python side cannot be read",
    async () => {
      const r = lic.main({
        root: tmp(),
        policy,
        run: () => ({ status: 1, stdout: "", stderr: "no python" }),
      });
      assert.match(r.error, /could not be read/);
      assert.strictEqual(lic.report(r), 1);
    },
  );

  await t(
    "licence_check counts what it read and reports a finding",
    async () => {
      const root = tmp();
      write(
        path.join(root, "node_modules", "a", "package.json"),
        '{"name":"a","version":"1","license":"GPL-3.0"}',
      );
      const said = [];
      const log = console.log;
      console.log = (...a) => said.push(a.join(" "));
      let code, clean;
      try {
        const r = lic.main({
          root,
          policy,
          run: () => ({ status: 0, stdout: "[]", stderr: "" }),
        });
        assert.strictEqual(r.count, 1);
        assert.strictEqual(r.findings.length, 1);
        code = lic.report(r);
        write(
          path.join(root, "node_modules", "a", "package.json"),
          '{"name":"a","version":"1","license":"MIT"}',
        );
        clean = lic.report(
          lic.main({
            root,
            policy,
            run: () => ({ status: 0, stdout: "[]", stderr: "" }),
          }),
        );
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 1);
      assert.strictEqual(clean, 0);
      assert.ok(
        said.some(
          (l) => l === "js:a GPL-3.0: not allowed, not on the allowed list",
        ),
        said.join("\n"),
      );
      assert.ok(
        said.some((l) => l === "1 licence finding in 1 packages"),
        said.join("\n"),
      );
      assert.ok(
        said.some((l) => l === "0 licence findings in 1 packages"),
        said.join("\n"),
      );
      const none = [];
      const log2 = console.log;
      console.log = (...a) => none.push(a.join(" "));
      try {
        lic.report({
          count: 1,
          error: null,
          findings: [
            {
              package: "js:a",
              licence: "",
              kind: "no licence",
              detail: "states no licence",
            },
          ],
        });
      } finally {
        console.log = log2;
      }
      assert.ok(
        none.some((l) => l === "js:a (none): no licence, states no licence"),
        none.join("\n"),
      );
    },
  );

  await t(
    "licence_check's command line answers with an exit code",
    async () => {
      const root = tmp();
      write(
        path.join(root, "node_modules", "a", "package.json"),
        '{"name":"a","version":"1","license":"MIT"}',
      );
      const before = process.exitCode;
      try {
        const ok = lic.cli({
          root,
          policy,
          run: () => ({ status: 0, stdout: "[]", stderr: "" }),
        });
        assert.strictEqual(ok, 0);
        write(
          path.join(root, "node_modules", "a", "package.json"),
          '{"name":"a","version":"1","license":"GPL-3.0"}',
        );
        const bad = lic.cli({
          root,
          policy,
          run: () => ({ status: 0, stdout: "[]", stderr: "" }),
        });
        assert.strictEqual(bad, 1);
        assert.strictEqual(process.exitCode, 1);
      } finally {
        process.exitCode = before;
      }
    },
  );
}

// ---------------------------------------------------------------- dead_code_check.js

async function deadCodeTests() {
  const dead = require("./dead_code_check.js");

  await t("dead_code_check reads pages and scripts, not tests", async () => {
    const root = tmp();
    write(path.join(root, "site", "page.js"), "function a() {}\n");
    write(path.join(root, "site", "index.html"), "<p></p>\n");
    write(path.join(root, "tools", "check.js"), "module.exports = {}\n");
    write(path.join(root, "tools", "check.test.js"), "1\n");
    write(path.join(root, "node_modules", "x", "index.js"), "1\n");
    assert.deepStrictEqual(dead.filesUnder(root), [
      "site/index.html",
      "site/page.js",
      "tools/check.js",
    ]);
  });

  await t("dead_code_check reads the names a script declares", async () => {
    const src = [
      "function one() {}",
      "var two = function () {};",
      "const three = () => {};",
      "let notAFunction = 1;",
      "function four(a) { return a; }",
    ].join("\n");
    assert.deepStrictEqual(dead.declared(src), ["one", "two", "three", "four"]);
    assert.deepStrictEqual(dead.declared("not javascript at all"), []);
  });

  await t("dead_code_check reads the names a tool exports", async () => {
    const src = [
      "module.exports = { a, b: c, 's': d, ...rest };",
      "exports.d = 1;",
      "module.exports = function () {};",
    ].join("\n");
    assert.deepStrictEqual(dead.exported(src), ["a", "b", "s", "d"]);
    assert.deepStrictEqual(dead.exported("module.exports = 1"), []);
    assert.deepStrictEqual(dead.exported("not javascript"), []);
  });

  await t("dead_code_check counts a name outside its own file", async () => {
    const files = [
      { rel: "a.js", text: "function gone() {}" },
      { rel: "b.html", text: "gone()" },
    ];
    assert.strictEqual(dead.mentions(files, "gone", "a.js"), 1);
    assert.strictEqual(dead.mentions(files, "gone", "b.html"), 1);
    assert.strictEqual(dead.mentions(files, "nothing", "a.js"), 0);
  });

  await t(
    "dead_code_check finds a function and an export nothing names",
    async () => {
      const root = tmp();
      write(
        path.join(root, "site", "page.js"),
        "function live() {}\nfunction gone() {}\n",
      );
      write(
        path.join(root, "site", "index.html"),
        '<button onclick="live()"></button>\n',
      );
      write(path.join(root, "tools", "used.js"), "module.exports = { kept }\n");
      write(
        path.join(root, "tools", "caller.js"),
        'const { kept } = require("./used.js");\n',
      );
      write(
        path.join(root, "tools", "unused.js"),
        "module.exports = { dropped }\n",
      );
      const r = dead.main({ root });
      assert.deepStrictEqual(
        r.findings.map((f) => [f.file, f.kind, f.name]),
        [
          ["site/page.js", "function", "gone"],
          ["tools/unused.js", "export", "dropped"],
        ],
      );
      assert.strictEqual(dead.report(r), 1);
    },
  );

  await t("dead_code_check fails when it read no file", async () => {
    const r = dead.main({ root: tmp() });
    assert.strictEqual(r.files, 0);
    assert.match(r.error, /found no file/);
    assert.strictEqual(dead.report(r), 1);
  });

  await t(
    "dead_code_check reports a clean tree and its own command line",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "page.js"), "function live() {}\n");
      write(
        path.join(root, "site", "index.html"),
        '<b onclick="live()"></b>\n',
      );
      const said = [];
      const log = console.log;
      console.log = (...a) => said.push(a.join(" "));
      const before = process.exitCode;
      let code, bad;
      try {
        code = dead.report(dead.main({ root }));
        bad = dead.cli({ root });
      } finally {
        console.log = log;
        process.exitCode = before;
      }
      assert.strictEqual(code, 0);
      assert.strictEqual(bad, 0);
      assert.ok(
        said.some((l) => l === "0 dead names in 2 files"),
        said.join("\n"),
      );
    },
  );

  await t("dead_code_check's command line fails on a dead name", async () => {
    const root = tmp();
    write(path.join(root, "site", "page.js"), "function gone() {}\n");
    const before = process.exitCode;
    try {
      assert.strictEqual(dead.cli({ root }), 1);
      assert.strictEqual(process.exitCode, 1);
    } finally {
      process.exitCode = before;
    }
  });
}

// ---------------------------------------------------------------- pii_check.js

async function piiTests() {
  const pii = require("./pii_check.js");

  await t("pii_check knows a card number from a row of digits", async () => {
    assert.strictEqual(pii.luhn("4111111111111111"), true);
    assert.strictEqual(pii.luhn("5555555555554444"), true);
    assert.strictEqual(pii.luhn("4111111111111112"), false);
    assert.strictEqual(pii.luhn("411111"), false);
  });

  await t(
    "pii_check finds an address, a number and a card, and nothing else",
    async () => {
      const text = [
        "write to a.person@perusahaan.co.id",
        "call +62 812-3456-7890",
        "card 4111 1111 1111 1111",
        "timestamp 20261027154842",
        "row 1234567890123456789012",
        "ours irvan.putra@gmail.com",
        "documented at someone@example.com, a@b.test, x@example.org",
      ].join("\n");
      const found = pii.findingsIn("a.md", text, {
        "irvan.putra@gmail.com": "his own",
      });
      assert.deepStrictEqual(
        found.map((f) => [f.line, f.kind, f.value]),
        [
          [1, "email address", "a.person@perusahaan.co.id"],
          [2, "mobile number", "+62 812-3456-7890"],
          [3, "card-shaped number", "4111111111111111"],
        ],
      );
    },
  );

  await t(
    "pii_check treats a reserved domain as documentation, not a person",
    async () => {
      // RFC 2606 keeps these for documentation: nobody's address is at one, so a fixture or an
      // example can use one without publishing anybody's details.
      for (const addr of [
        "a@example.com",
        "a@example.net",
        "a@example.org",
        "a@b.test",
        "a@b.invalid",
        "a@localhost.test",
        "a@sub.example.com",
      ])
        assert.strictEqual(pii.personalEmail(addr), false, addr);
      // A domain that only starts with "example" is somebody's domain, not a reserved one.
      for (const addr of [
        "a@example.co.id",
        "a@example.org.evil.com",
        "a.person@perusahaan.co.id",
        "a@b.example.com.mirror.net",
      ])
        assert.strictEqual(pii.personalEmail(addr), true, addr);
      assert.deepStrictEqual(
        pii
          .findingsIn("a.md", "a@example.com and a.person@perusahaan.co.id", {})
          .map((f) => f.value),
        ["a.person@perusahaan.co.id"],
      );
    },
  );

  await t(
    "pii_check reads text files and skips pictures and blobs",
    async () => {
      const root = tmp();
      write(path.join(root, "a.md"), "text\n");
      write(path.join(root, "site", "data-hyde.js"), "text\n");
      write(path.join(root, "docs", "x.png"), "text\n");
      write(path.join(root, "node_modules", "y", "a.md"), "text\n");
      assert.deepStrictEqual(pii.filesUnder(root), ["a.md"]);
    },
  );

  await t(
    "pii_check reports a finding and fails, and passes a clean tree",
    async () => {
      const root = tmp();
      write(path.join(root, "a.md"), "mail me at a.person@perusahaan.co.id\n");
      const allow = path.join(root, "allow.json");
      write(allow, JSON.stringify({ allowed: {} }));
      const r = pii.main({ root, allowFile: allow });
      assert.strictEqual(r.findings.length, 1);
      assert.strictEqual(pii.report(r), 1);
      write(path.join(root, "a.md"), "nothing here\n");
      assert.strictEqual(pii.report(pii.main({ root, allowFile: allow })), 0);
    },
  );

  await t("pii_check fails when it read no file", async () => {
    const root = tmp();
    const allow = path.join(tmp(), "allow.json");
    write(allow, JSON.stringify({ allowed: {} }));
    const r = pii.main({ root, allowFile: allow });
    assert.strictEqual(r.files, 0);
    assert.match(r.error, /found no file/);
    assert.strictEqual(pii.report(r), 1);
  });

  await t("pii_check's command line answers with an exit code", async () => {
    const root = tmp();
    write(path.join(root, "a.md"), "a.person@perusahaan.co.id\n");
    const allow = path.join(root, "allow.json");
    write(allow, JSON.stringify({ allowed: {} }));
    const before = process.exitCode;
    try {
      assert.strictEqual(pii.cli({ root, allowFile: allow }), 1);
      assert.strictEqual(process.exitCode, 1);
    } finally {
      process.exitCode = before;
    }
  });
}

// ---------------------------------------------------------------- audit_check.js

async function auditTests() {
  const audit = require("./audit_check.js");

  await t("audit_check reads what requirements-dev.txt declares", async () => {
    const root = tmp();
    const req = path.join(root, "requirements-dev.txt");
    write(
      req,
      "# a comment\npytest==9.2.0\nnumpy>=2\n\n  coverage==7.16.2  # pinned\n",
    );
    assert.deepStrictEqual(audit.declared(req), [
      "pytest",
      "numpy",
      "coverage",
    ]);
  });

  await t(
    "audit_check finds the venv's site-packages, or nothing",
    async () => {
      const root = tmp();
      assert.strictEqual(audit.sitePackages(root), null);
      const dir = path.join(
        root,
        ".tools",
        "venv",
        "lib",
        "python3.12",
        "site-packages",
      );
      write(path.join(dir, "x.py"), "");
      assert.strictEqual(audit.sitePackages(root), dir);
    },
  );

  await t(
    "audit_check fails on any npm advisory, at any severity, unless it is accepted",
    async () => {
      // The npm half answers like the Python half (Irvan, 22 Dec 2026: "i would rather npm like
      // Python, not filtering out"), so a moderate advisory is a finding and the only way one is
      // excused is a dated entry in the acceptance list.
      const report = (vulns) => () => ({
        status: 1,
        stdout: JSON.stringify({
          metadata: { dependencies: { total: 7 } },
          vulnerabilities: vulns,
        }),
        stderr: "",
      });
      const ghsa = (id) => ({ url: "https://github.com/advisories/" + id });
      const one = audit.npmSide(
        report({
          qs: { severity: "moderate", via: [ghsa("GHSA-aaaa-bbbb-cccc")] },
        }),
      );
      assert.deepStrictEqual(
        one.findings.map((f) => [f.kind, f.value]),
        [["moderate npm advisory", "qs (GHSA-aaaa-bbbb-cccc)"]],
      );
      assert.strictEqual(one.packages, 7);
      // A low one is still a finding: nothing is filtered by severity.
      const low = audit.npmSide(
        report({ x: { severity: "low", via: [ghsa("GHSA-dddd-eeee-ffff")] } }),
      );
      assert.strictEqual(low.findings.length, 1);
      // A package that states neither a severity nor a via is still a finding, named for what npm
      // said rather than more.
      const bare = audit.npmSide(report({ z: {} }));
      assert.deepStrictEqual(
        bare.findings.map((f) => [f.kind, f.value]),
        [["unknown npm advisory", "z"]],
      );
      // Nothing is accepted today: the minimatch advisory this fixture names was fixed and its
      // entry went with the fix, so the same report is three findings and no excuses.
      const fixed = {
        minimatch: {
          severity: "moderate",
          via: [ghsa("GHSA-g3hv-75wg-m249")],
        },
        "the tool": { severity: "moderate", via: ["minimatch"] },
        "a third": { severity: "moderate", via: ["the tool"] },
      };
      const unexcused = audit.npmSide(report(fixed));
      assert.strictEqual(unexcused.findings.length, 3);
      assert.strictEqual(unexcused.accepted.length, 0);
      assert.strictEqual(audit.isAccepted("GHSA-g3hv-75wg-m249"), false);
      assert.strictEqual(audit.isAccepted("GHSA-not-a-thing"), false);
      // Excusal runs down a chain however deep, and a package already excused is passed over when
      // it comes round again. An entry is added for this case alone, because the list is empty.
      audit.ACCEPTED["GHSA-g3hv-75wg-m249"] = {
        date: "2026-12-24",
        why: "a fixture, not a live advisory: the checker's own test",
      };
      try {
        const chain = audit.npmSide(report(fixed));
        assert.deepStrictEqual(chain.findings, []);
        assert.strictEqual(chain.accepted.length, 3);
        assert.strictEqual(audit.isAccepted("GHSA-g3hv-75wg-m249"), true);
      } finally {
        delete audit.ACCEPTED["GHSA-g3hv-75wg-m249"];
      }
      assert.strictEqual(audit.isAccepted("GHSA-g3hv-75wg-m249"), false);
      assert.deepStrictEqual(audit.viaIds({ via: ["minimatch"] }), []);
      assert.deepStrictEqual(audit.viaIds({}), []);
      // An entry with no url at all has no id to name, so it is not counted as one.
      assert.deepStrictEqual(audit.viaIds({ via: [{ title: "no url" }] }), []);
      const broke = audit.npmSide(() => ({
        status: 1,
        stdout: "not json",
        stderr: "network",
      }));
      assert.match(broke.error, /npm audit gave no report: network/);
    },
  );

  await t(
    "audit_check reads pip-audit and keeps only the declared packages",
    async () => {
      const root = tmp();
      write(
        path.join(
          root,
          ".tools",
          "venv",
          "lib",
          "python3.12",
          "site-packages",
          "x.py",
        ),
        "",
      );
      const rows = JSON.stringify({
        dependencies: [
          { name: "pip", version: "22.0.2", vulns: [{ id: "PIP-1" }] },
          { name: "numpy", version: "2.2.6", vulns: [] },
          { name: "rasterio", version: "1.4.4", vulns: [{ id: "RAS-1" }] },
          { name: "unknown", version: "1", vulns: [{ id: "X-1" }] },
        ],
      });
      const r = audit.pipSide(
        () => ({ status: 1, stdout: rows, stderr: "" }),
        root,
      );
      assert.strictEqual(r.packages, 2);
      assert.deepStrictEqual(
        r.findings.map((f) => [f.kind, f.value]),
        [["RAS-1", "rasterio 1.4.4"]],
      );
      const empty = audit.pipSide(
        () => ({
          status: 0,
          stdout: JSON.stringify({ dependencies: [] }),
          stderr: "",
        }),
        root,
      );
      assert.match(empty.error, /read none of the packages/);
      const noVenv = audit.pipSide(
        () => ({ status: 0, stdout: "", stderr: "" }),
        tmp(),
      );
      assert.match(noVenv.error, /no .tools\/venv to audit/);
      const bad = audit.pipSide(
        () => ({ status: 0, stdout: "nope", stderr: "boom" }),
        root,
      );
      assert.match(bad.error, /pip-audit gave no report: boom/);
      // A run that said nothing at all: the report is still not JSON, and the sentence is the one
      // for a report that is missing rather than for an index that could not be reached.
      const silent = audit.pipSide(
        () => ({ status: 0, stdout: "nope", stderr: "" }),
        root,
      );
      assert.match(silent.error, /pip-audit gave no report: exit 0$/);
      let calls = 0;
      const index = audit.pipSide(() => {
        calls += 1;
        return {
          status: 1,
          stdout: "",
          stderr:
            "TimeoutError: _ssl.c:994: The handshake operation timed out\n" +
            "urllib3.exceptions.ReadTimeoutError: HTTPSConnectionPool(host='pypi.org', port=443): Read timed out.",
        };
      }, root);
      assert.match(
        index.error,
        /audit unavailable: could not reach the index/,
        "an unreachable index says so, and does not read as an advisory",
      );
      // The same answer when the failure arrives as a thrown error rather than as stderr: the
      // sentence names what the run said either way.
      const threw = audit.pipSide(
        () => ({
          status: 1,
          stdout: "",
          error: new Error("Max retries exceeded with url: /simple/"),
        }),
        root,
      );
      assert.match(
        threw.error,
        /audit unavailable: could not reach the index \(Max retries exceeded with url: \/simple\/\)/,
      );
      assert.strictEqual(
        calls,
        3,
        "the index was tried three times before it was called unavailable",
      );
      let flaky = 0;
      const retried = audit.pipSide(() => {
        flaky += 1;
        if (flaky === 1)
          return { status: 1, stdout: "", stderr: "Read timed out." };
        return { status: 0, stdout: rows, stderr: "" };
      }, root);
      assert.strictEqual(retried.error, null, "the second try answered");
      assert.strictEqual(
        flaky,
        2,
        "and the first was retried, not given up on",
      );
      assert.strictEqual(retried.packages, 2);
    },
  );

  await t(
    "audit_check runs both auditors and stops on the first that fails",
    async () => {
      const root = tmp();
      write(
        path.join(
          root,
          ".tools",
          "venv",
          "lib",
          "python3.12",
          "site-packages",
          "x.py",
        ),
        "",
      );
      const run = (c) =>
        c === "npm"
          ? {
              status: 0,
              stdout: JSON.stringify({
                metadata: { vulnerabilities: {}, dependencies: { total: 7 } },
                vulnerabilities: {},
              }),
              stderr: "",
            }
          : {
              status: 0,
              stdout: JSON.stringify({
                dependencies: [{ name: "pytest", version: "9.2.0", vulns: [] }],
              }),
              stderr: "",
            };
      const r = audit.main({ root, run });
      assert.strictEqual(r.error, null);
      assert.strictEqual(r.files, 8);
      assert.deepStrictEqual(r.findings, []);
      const failed = audit.main({
        root,
        run: () => ({ status: 1, stdout: "", stderr: "down" }),
      });
      assert.match(failed.error, /npm audit gave no report/);
    },
  );

  await t("audit_check names what it could not read", async () => {
    const empty = audit.npmSide(() => ({
      status: 0,
      stdout: JSON.stringify({}),
      stderr: "",
    }));
    assert.match(empty.error, /npm audit read no package/);
    const noNpm = audit.npmSide(() => ({
      error: new Error("spawn npm ENOENT"),
    }));
    assert.match(noNpm.error, /spawn npm ENOENT/);
    // Both answers sitePackages can give, from a tree built here rather than from whether this
    // machine happens to have a venv: the packages folder, or nothing.
    const fake = tmp();
    write(
      path.join(
        fake,
        ".tools",
        "venv",
        "lib",
        "python3.12",
        "site-packages",
        "x.txt",
      ),
      "x\n",
    );
    assert.ok(audit.sitePackages(fake).endsWith("site-packages"));
    assert.strictEqual(audit.sitePackages(tmp()), null);
    // Asked for nothing, it means this repository's root, whatever this machine has there.
    assert.strictEqual(
      audit.sitePackages(),
      audit.sitePackages(path.join(__dirname, "..")),
    );
    const bare = audit.npmSide(() => ({ status: 2, stdout: "", stderr: "" }));
    assert.match(bare.error, /exit 2/);
    const root = tmp();
    write(
      path.join(
        root,
        ".tools",
        "venv",
        "lib",
        "python3.12",
        "site-packages",
        "x.py",
      ),
      "",
    );
    const noDeps = audit.pipSide(
      () => ({ status: 0, stdout: "{}", stderr: "" }),
      root,
    );
    assert.match(noDeps.error, /read none of the packages/);
    const missing = audit.pipSide(
      () => ({ error: new Error("spawn pip-audit ENOENT") }),
      root,
    );
    assert.match(missing.error, /spawn pip-audit ENOENT/);
    const barePip = audit.pipSide(
      () => ({ status: 3, stdout: "", stderr: "" }),
      root,
    );
    assert.match(barePip.error, /exit 3/);
    const odd = audit.pipSide(
      () => ({
        status: 0,
        stdout: JSON.stringify({
          dependencies: [
            { name: "pytest", version: "9", vulns: [{ description: "no id" }] },
            { name: "coverage", version: "7" },
          ],
        }),
        stderr: "",
      }),
      root,
    );
    assert.strictEqual(odd.findings.length, 1);
    assert.strictEqual(odd.findings[0].kind, "python advisory");
    const bareLib = tmp();
    fs.mkdirSync(path.join(bareLib, ".tools", "venv", "lib"), {
      recursive: true,
    });
    assert.strictEqual(audit.sitePackages(bareLib), null);
    const npmOk = () => ({
      status: 0,
      stdout: JSON.stringify({
        metadata: { vulnerabilities: {}, dependencies: { total: 2 } },
        vulnerabilities: {},
      }),
      stderr: "",
    });
    assert.match(
      audit.main({ root: tmp(), run: npmOk }).error,
      /no .tools\/venv to audit/,
    );
  });

  await t("audit_check reports its findings and its command line", async () => {
    const root = tmp();
    write(
      path.join(
        root,
        ".tools",
        "venv",
        "lib",
        "python3.12",
        "site-packages",
        "x.py",
      ),
      "",
    );
    const run = (c) =>
      c === "npm"
        ? {
            status: 0,
            stdout: JSON.stringify({
              metadata: { vulnerabilities: {}, dependencies: { total: 7 } },
              vulnerabilities: {},
            }),
            stderr: "",
          }
        : {
            status: 1,
            stdout: JSON.stringify({
              dependencies: [
                { name: "pytest", version: "9.2.0", vulns: [{ id: "PY-1" }] },
              ],
            }),
            stderr: "",
          };
    const said = [];
    const log = console.log;
    console.log = (...a) => said.push(a.join(" "));
    const before = process.exitCode;
    let code, cliCode;
    try {
      code = audit.report(audit.main({ root, run }));
      cliCode = audit.cli({ root, run });
    } finally {
      console.log = log;
      process.exitCode = before;
    }
    assert.strictEqual(code, 1);
    assert.strictEqual(cliCode, 1);
    assert.ok(
      said.join("\n").includes("requirements-dev.txt: PY-1 (pytest 9.2.0)"),
      said.join("\n"),
    );
    assert.ok(
      said.some((l) => l === "1 dependency finding over 8 packages"),
      said.join("\n"),
    );
  });

  await t(
    "audit_check names an accepted finding and the day it was accepted",
    async () => {
      // Nothing is accepted today, so the line that names an accepted finding is only reached by
      // adding an entry for the length of this case. It is the one place the day an exception was
      // granted is printed, and it must not go unexercised just because the list is empty.
      const root = tmp();
      write(
        path.join(
          root,
          ".tools",
          "venv",
          "lib",
          "python3.12",
          "site-packages",
          "x.py",
        ),
        "",
      );
      const run = (c) =>
        c === "npm"
          ? {
              status: 1,
              stdout: JSON.stringify({
                metadata: { dependencies: { total: 7 } },
                vulnerabilities: {
                  qs: {
                    severity: "moderate",
                    via: [
                      {
                        url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
                      },
                    ],
                  },
                  // A package excused only through another has no advisory id of its own, which is
                  // the other side of the summary's id-or-value choice.
                  "a package": { severity: "moderate", via: ["qs"] },
                },
              }),
              stderr: "",
            }
          : {
              status: 0,
              stdout: JSON.stringify({
                dependencies: [{ name: "pytest", version: "9.2.0", vulns: [] }],
              }),
              stderr: "",
            };
      const said = [];
      const log = console.log;
      const before = process.exitCode;
      let code;
      audit.ACCEPTED["GHSA-aaaa-bbbb-cccc"] = {
        date: "2026-12-24",
        why: "a fixture, not a live advisory: the checker's own test",
      };
      try {
        console.log = (...a) => said.push(a.join(" "));
        code = audit.report(audit.main({ root, run }));
      } finally {
        console.log = log;
        process.exitCode = before;
        delete audit.ACCEPTED["GHSA-aaaa-bbbb-cccc"];
      }
      assert.strictEqual(code, 0);
      assert.ok(
        said
          .join("\n")
          .includes(
            "0 dependency findings over 8 packages, 2 accepted: GHSA-aaaa-bbbb-cccc (2026-12-24), a package",
          ),
        said.join("\n"),
      );
    },
  );
}

// ---------------------------------------------------------------- mutation_check.js

async function mutationTests() {
  const mut = require("./mutation_check.js");
  const one = {
    file: "tools/a.js",
    find: "return 1;",
    replace: "return 2;",
    group: "a",
    why: "a fault worth planting",
  };

  await t("mutation_check reads the faults it plants", async () => {
    const root = tmp();
    write(
      path.join(root, "tools", "mutants.json"),
      JSON.stringify({ mutants: [one] }),
    );
    assert.deepStrictEqual(mut.mutants(root), [one]);
    // Given no root it reads this repository's own list, which is not empty.
    assert.ok(mut.mutants().length > 0);
  });

  await t("mutation_check plants a fault only where its text is", async () => {
    assert.deepStrictEqual(mut.apply("a\nreturn 1;\nb", one), {
      text: "a\nreturn 2;\nb",
      error: null,
    });
    assert.match(mut.apply("a\nb", one).error, /not in the file/);
    assert.match(
      mut.apply("return 1;\nreturn 1;", one).error,
      /more than once/,
    );
    assert.strictEqual(mut.lineOf("a\nb\nreturn 1;", "return 1;"), 3);
    assert.strictEqual(mut.lineOf("nothing", "return 1;"), 0);
  });

  await t("mutation_check puts the source back either way", async () => {
    const root = tmp();
    const file = path.join(root, "tools", "a.js");
    write(file, "return 1;\n");
    const seen = [];
    const write2 = (f, t) => {
      seen.push(t);
      fs.writeFileSync(f, t, "utf8");
    };
    const caught = mut.plant(one, {
      root,
      runCheck: () => 1,
      read: (f) => fs.readFileSync(f, "utf8"),
      write: write2,
    });
    assert.strictEqual(caught.killed, true);
    assert.strictEqual(fs.readFileSync(file, "utf8"), "return 1;\n");
    assert.deepStrictEqual(seen, ["return 2;\n", "return 1;\n"]);
    // A run that throws still puts the source back.
    assert.throws(
      () =>
        mut.plant(one, {
          root,
          runCheck: () => {
            throw new Error("the runner fell over");
          },
          read: (f) => fs.readFileSync(f, "utf8"),
          write: write2,
        }),
      /fell over/,
    );
    assert.strictEqual(fs.readFileSync(file, "utf8"), "return 1;\n");
  });

  await t("mutation_check names a fault nothing caught", async () => {
    const root = tmp();
    write(path.join(root, "tools", "a.js"), "return 1;\n");
    const r = mut.main({
      root,
      list: [one],
      runCheck: () => 0,
      read: (f) => fs.readFileSync(f, "utf8"),
      write: (f, t) => fs.writeFileSync(f, t, "utf8"),
    });
    assert.strictEqual(r.count, 1);
    assert.strictEqual(r.findings.length, 1);
    assert.match(r.findings[0].why, /tests passed against the planted fault/);
    assert.strictEqual(mut.report(r), 1);
    // And an entry whose text has gone is a finding too, not a quiet pass, and costs nothing:
    // one fault in the list means one run of the tests and two writes, the fault and its restore.
    let runs = 0;
    let writes = 0;
    const both = mut.main({
      root,
      list: [one, Object.assign({}, one, { find: "return 99;" })],
      runCheck: () => {
        runs++;
        return 1;
      },
      read: (f) => fs.readFileSync(f, "utf8"),
      write: (f, t) => {
        writes++;
        fs.writeFileSync(f, t, "utf8");
      },
    });
    assert.strictEqual(runs, 1);
    assert.strictEqual(writes, 2);
    assert.strictEqual(both.findings.length, 1);
    assert.match(both.findings[0].why, /no longer applies/);
  });

  await t("mutation_check passes when every fault is caught", async () => {
    const root = tmp();
    write(path.join(root, "tools", "a.js"), "return 1;\n");
    const r = mut.main({
      root,
      list: [one],
      runCheck: () => 1,
      read: (f) => fs.readFileSync(f, "utf8"),
      write: (f, t) => fs.writeFileSync(f, t, "utf8"),
    });
    assert.deepStrictEqual(r.findings, []);
    assert.strictEqual(mut.report(r), 0);
    const before = process.exitCode;
    try {
      assert.strictEqual(
        mut.cli({
          root,
          list: [one],
          runCheck: () => 1,
          read: (f) => fs.readFileSync(f, "utf8"),
          write: (f, t) => fs.writeFileSync(f, t, "utf8"),
        }),
        0,
      );
      assert.strictEqual(
        mut.cli({
          root,
          list: [one],
          runCheck: () => 0,
          read: (f) => fs.readFileSync(f, "utf8"),
          write: (f, t) => fs.writeFileSync(f, t, "utf8"),
        }),
        1,
      );
      assert.strictEqual(process.exitCode, 1);
    } finally {
      process.exitCode = before;
    }
  });

  await t("mutation_check fails when it is given no fault at all", async () => {
    const r = mut.main({ root: tmp(), list: [] });
    assert.strictEqual(r.count, 0);
    assert.match(r.error, /found no fault/);
    assert.strictEqual(mut.report(r), 1);
  });

  await t("mutation_check lists the faults and names a stale one", async () => {
    const root = tmp();
    write(path.join(root, "tools", "a.js"), "return 1;\n");
    write(
      path.join(root, "tools", "mutants.json"),
      JSON.stringify({ mutants: [one] }),
    );
    const log = console.log;
    const said = [];
    console.log = (l) => said.push(l);
    try {
      assert.strictEqual(mut.listMode({ root }), 0);
      assert.match(said[0], /^ok {4}tools\/a\.js:1 /);
      write(
        path.join(root, "tools", "mutants.json"),
        JSON.stringify({ mutants: [Object.assign({}, one, { find: "gone" })] }),
      );
      said.length = 0;
      assert.strictEqual(mut.listMode({ root }), 1);
      assert.match(said[0], /^stale tools\/a\.js:0 /);
      assert.match(said[0], /not in the file/);
    } finally {
      console.log = log;
    }
  });
}

// ---------------------------------------------------------------- visual_check.js

/** A box on a page, as the browser reads one: what it is, where it sits and whose it is. */
function boxAt(over) {
  return Object.assign(
    {
      k: "h1#1",
      tag: "h1",
      x: 0,
      y: 0,
      w: 411,
      h: 40,
      in: null,
      t: "A heading",
    },
    over || {},
  );
}

/** A page as the browser answers one: its title, its width, and its boxes. */
function pageAt(over) {
  return Object.assign(
    {
      title: "Index",
      innerWidth: 411,
      scrollWidth: 411,
      boxes: [boxAt()],
      texts: [{ x: 0, y: 0, w: 100, h: 20, own: "h1#1" }],
    },
    over || {},
  );
}

/** A committed set of boxes for one page. */
function boxesFor(over) {
  const page = pageAt(over);
  return {
    page: "index.html",
    expect: "Index",
    viewport: { width: 411, height: 891, scale: 1 },
    overlaps: page.overlaps || [],
    covers: page.covers || [],
    boxes: page.boxes.map((b) => ({
      k: b.k,
      tag: b.tag,
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      in: b.in,
    })),
  };
}

/** A page list for a throwaway repository, with one page in it. */
function visualRoot(pages) {
  const root = tmp("bendang-visual-");
  write(path.join(root, "site", "index.html"), "<p>hello</p>\n");
  write(
    path.join(root, "tools", "screenshots.json"),
    JSON.stringify({
      viewport: { width: 411, height: 891, scale: 1 },
      pages: pages || [{ name: "index.html", expect: "Index" }],
    }),
  );
  return root;
}

/** The browser, stubbed: what it reads for each page, and the error it says instead. */
function fakeRead(answer) {
  return async (o) =>
    o.pages.map((name) => Object.assign({ page: name }, answer(name, o)));
}

async function visualTests() {
  const visual = require("./visual_check.js");
  const pageBrowser = require("./page_browser.js");
  const http = require("http");

  await t("visual_check reads the pages it looks at", async () => {
    const root = visualRoot();
    const list = visual.plan(root);
    assert.deepStrictEqual(list.pages, [
      { name: "index.html", expect: "Index" },
    ]);
    assert.deepStrictEqual(list.viewport, {
      width: 411,
      height: 891,
      scale: 1,
    });
    // With no root it reads this repository's own list.
    assert.ok(visual.plan().pages.length > 1);
  });

  await t("visual_check names one page's boxes and reads them", async () => {
    const root = visualRoot();
    const file = visual.boxFile(root, "notes/decisions/index.html");
    assert.strictEqual(
      file,
      path.join(root, "tools/geometry/notes-decisions-index.html.json"),
    );
    assert.strictEqual(visual.baseline(file), null);
    write(file, JSON.stringify({ page: "index.html", boxes: [] }));
    assert.deepStrictEqual(visual.baseline(file), {
      page: "index.html",
      boxes: [],
    });
  });

  // The collector, run against a document of plain objects: no browser, so the keying rule and the
  // comparison it feeds are both testable here.
  const collectorFor = (elements) => {
    const body = { parentElement: null };
    for (const el of elements) el.parentElement = el.parentElement ?? body;
    const doc = {
      title: "A page",
      documentElement: { scrollWidth: 411 },
      querySelectorAll: () => elements,
      createTreeWalker: () => ({ nextNode: () => null }),
      body,
    };
    const win = { scrollX: 0, scrollY: 0, innerWidth: 411 };
    return new Function(
      "document",
      "window",
      "NodeFilter",
      "return " + visual.COLLECTOR,
    )(doc, win, { SHOW_TEXT: 4 });
  };
  const landmark = (tag, id, rect, text = "") => ({
    tagName: tag.toUpperCase(),
    id,
    textContent: text,
    getBoundingClientRect: () => rect,
  });

  await t(
    "a page that gains a section leaves the boxes after it keyed as they were",
    () => {
      const before = collectorFor([
        landmark("h2", "budget", {
          left: 27,
          top: 100,
          width: 357,
          height: 20,
        }),
        landmark("ul", "", { left: 27, top: 130, width: 357, height: 60 }),
        landmark("h3", "picks", { left: 27, top: 200, width: 357, height: 20 }),
        landmark("table", "", { left: 27, top: 230, width: 357, height: 80 }),
      ]);
      // A heading and a list inserted under the first heading, with nothing else touched: the boxes
      // after it keep their keys and their places, and the check has nothing to say.
      const after = collectorFor([
        landmark("h2", "budget", {
          left: 27,
          top: 100,
          width: 357,
          height: 20,
        }),
        landmark("ul", "", { left: 27, top: 130, width: 357, height: 60 }),
        landmark("h3", "land", { left: 27, top: 200, width: 357, height: 20 }),
        landmark("ul", "", { left: 27, top: 230, width: 357, height: 40 }),
        landmark("h3", "picks", { left: 27, top: 280, width: 357, height: 20 }),
        landmark("table", "", { left: 27, top: 310, width: 357, height: 80 }),
      ]);
      assert.deepStrictEqual(
        after.boxes.map((b) => b.k),
        [
          "h2#budget",
          "ul@budget",
          "h3#land",
          "ul@land",
          "h3#picks",
          "table@picks",
        ],
      );
      // The two boxes that were there before still sit where they did, so nothing moved: only the
      // page grew.
      const moved = visual.compare({ name: "a.html" }, before, after, {
        width: 411,
        height: 891,
      });
      assert.deepStrictEqual(
        moved.map((f) => f.reason),
        [],
      );
    },
  );

  await t(
    "a real overlap fails and names the two elements by their ids",
    () => {
      const page = collectorFor([
        landmark("h3", "options", {
          left: 27,
          top: 200,
          width: 357,
          height: 20,
        }),
        landmark("table", "card-options", {
          left: 27,
          top: 210,
          width: 357,
          height: 80,
        }),
      ]);
      const want = {
        page: "a.html",
        boxes: [],
        texts: [],
        overlaps: [],
        covers: [],
      };
      const found = visual
        .compare({ name: "a.html" }, want, page, { width: 411, height: 891 })
        .map((f) => f.reason);
      const overlap = found.find((r) => r.includes(" overlaps "));
      assert.ok(overlap, found.join(" | "));
      assert.match(overlap, /h3#options/);
      assert.match(overlap, /table#card-options/);
    },
  );

  await t("visual_check serves the pages it reads", async () => {
    const root = visualRoot();
    write(path.join(root, "site", "sub", "index.html"), "<p>sub</p>\n");
    write(path.join(root, "site", "a.css"), "body{}");
    const site = await visual.serve(root);
    const get = (p) =>
      new Promise((resolve) => {
        http.get(site.url + p, (res) => {
          let body = "";
          res.on("data", (d) => (body += d));
          res.on("end", () => resolve({ code: res.statusCode, body }));
        });
      });
    assert.strictEqual((await get("/index.html")).code, 200);
    assert.match((await get("/sub/")).body, /sub/);
    assert.strictEqual((await get("/a.css")).code, 200);
    assert.strictEqual((await get("/nothing.html")).code, 404);
    // A request that climbs out of the page folder is a 404, not a file above it. The path is sent
    // raw: http.get with an address string resolves the dots away before the request leaves.
    const getRaw = (p) =>
      new Promise((resolve) => {
        const u = new URL(site.url);
        http.get({ host: u.hostname, port: u.port, path: p }, (res) => {
          let body = "";
          res.on("data", (d) => (body += d));
          res.on("end", () => resolve({ code: res.statusCode, body }));
        });
      });
    assert.strictEqual((await getRaw("/../package.json")).code, 404);
    // A folder asked for without its slash serves that folder's own page.
    assert.match((await get("/sub")).body, /sub/);
    // With no root it serves this repository's site.
    const own = await visual.serve();
    assert.match(own.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    own.close();
    site.close();
  });

  await t(
    "visual_check reads the browser's address from what it prints",
    async () => {
      const seen = [];
      pageBrowser.devtoolsUrl(
        "starting\nDevTools listening on ws://127.0.0.1:9/devtools/browser/x\n",
        (u) => seen.push(u),
      );
      assert.deepStrictEqual(seen, ["ws://127.0.0.1:9/devtools/browser/x"]);
      pageBrowser.devtoolsUrl("nothing here", (u) => seen.push(u));
      assert.strictEqual(seen.length, 1);
    },
  );

  await t("visual_check keeps going when the profile will not go", async () => {
    pageBrowser.cleanup("/tmp/nowhere", () => {
      throw new Error("busy");
    });
    let seen = null;
    pageBrowser.cleanup("/tmp/x", (dir, opts) => {
      seen = [dir, opts.maxRetries];
    });
    assert.deepStrictEqual(seen, ["/tmp/x", 5]);
  });

  await t("visual_check refuses a browser it cannot start", async () => {
    await assert.rejects(
      () =>
        visual.readPages({
          pages: ["index.html"],
          // The browser never starts, so no address is ever asked for: the point of the test is
          // that the spawn's refusal comes back as the check's own error.
          chrome: path.join(tmp(), "absent"),
          width: 411,
          height: 891,
          scale: 1,
        }),
      /ENOENT/,
    );
  });

  await t("visual_check passes a page whose boxes have not moved", () => {
    assert.deepStrictEqual(
      visual.compare(
        { name: "index.html", expect: "Index" },
        boxesFor(),
        pageAt(),
        {
          width: 411,
          height: 891,
        },
      ),
      [],
    );
  });

  await t("visual_check names a box that moved sideways", () => {
    const table = (x) =>
      boxAt({ k: "table#1", tag: "table", x: x, y: 100, w: 300 });
    const want = boxesFor({ boxes: [boxAt(), table(40)] });
    const right = visual.compare(
      { name: "index.html" },
      want,
      pageAt({ boxes: [boxAt(), table(80)], texts: [] }),
      { width: 411, height: 891 },
    );
    assert.strictEqual(right.length, 1);
    assert.match(
      right[0].reason,
      /table "A heading" \(table#\d+\) moved 40 pixels right/,
    );
    const left = visual.compare(
      { name: "index.html" },
      want,
      pageAt({ boxes: [boxAt(), table(0)], texts: [] }),
      { width: 411, height: 891 },
    );
    assert.match(left[0].reason, /moved 40 pixels left/);
  });

  await t("visual_check names a block that lost its width", () => {
    const got = pageAt({ boxes: [boxAt({ w: 200 })] });
    const r = visual.compare({ name: "index.html" }, boxesFor(), got, {
      width: 411,
      height: 891,
    });
    assert.match(
      r[0].reason,
      /h1 "A heading" \(h1#\d+\) is 200 pixels wide, not 411/,
    );
  });

  await t("visual_check names a landmark that is gone", () => {
    const want = boxesFor({
      boxes: [boxAt(), boxAt({ k: "h2#1", tag: "h2" })],
    });
    const r = visual.compare({ name: "index.html" }, want, pageAt(), {
      width: 411,
      height: 891,
    });
    assert.match(r[0].reason, /h2 at h2#\d+ is gone/);
  });

  await t("visual_check names the landmarks that changed places", () => {
    const want = boxesFor({
      boxes: [boxAt(), boxAt({ k: "h2#1", tag: "h2", y: 60 })],
    });
    const got = pageAt({
      boxes: [boxAt({ k: "h2#1", tag: "h2" }), boxAt({ y: 60 })],
    });
    const r = visual.compare({ name: "index.html" }, want, got, {
      width: 411,
      height: 891,
    });
    assert.ok(r.some((f) => /no longer comes where it did/.test(f.reason)));
  });

  await t("visual_check names a box that runs off the screen", () => {
    const got = pageAt({
      boxes: [boxAt({ x: 0, w: 900 })],
      texts: [],
      scrollWidth: 900,
    });
    const r = visual.compare({ name: "index.html" }, boxesFor(), got, {
      width: 411,
      height: 891,
    });
    assert.ok(
      r.some((f) =>
        /runs off the screen: it ends at 900 of 411/.test(f.reason),
      ),
    );
    assert.ok(
      r.some((f) =>
        /the page is 900 pixels wide and scrolls sideways/.test(f.reason),
      ),
    );
  });

  await t("visual_check names boxes that sit on top of each other", () => {
    const got = pageAt({
      boxes: [boxAt(), boxAt({ k: "h2#1", tag: "h2", y: 10 })],
      texts: [],
    });
    const r = visual.compare({ name: "index.html" }, boxesFor(), got, {
      width: 411,
      height: 891,
    });
    assert.match(
      r[0].reason,
      /h1 "A heading" \(h1#\d+\) overlaps h2 "A heading" \(h2#\d+\)/,
    );
  });

  await t("visual_check leaves an overlap the page already had", () => {
    const got = pageAt({
      boxes: [boxAt(), boxAt({ k: "h2#1", tag: "h2", y: 10 })],
      texts: [],
    });
    const want = boxesFor({
      boxes: [boxAt(), boxAt({ k: "h2#1", tag: "h2", y: 10 })],
    });
    want.overlaps = ["h1#1>h2#1"];
    assert.deepStrictEqual(
      visual.compare({ name: "index.html" }, want, got, {
        width: 411,
        height: 891,
      }),
      [],
    );
  });

  await t("visual_check names a box over words that are not its own", () => {
    const got = pageAt({
      boxes: [boxAt(), boxAt({ k: "nav#1", tag: "nav", y: 0 })],
      texts: [{ x: 0, y: 0, w: 100, h: 20, own: "h1#1" }],
    });
    const r = visual.compare({ name: "index.html" }, boxesFor(), got, {
      width: 411,
      height: 891,
    });
    assert.ok(
      r.some((f) => /covers words that are not its own/.test(f.reason)),
    );
  });

  await t(
    "visual_check leaves a box over its own words, and a parent's",
    () => {
      const got = pageAt({
        boxes: [
          boxAt({ k: "main#1", tag: "main" }),
          boxAt({ k: "h1#1", in: "main#1" }),
        ],
        texts: [{ x: 0, y: 0, w: 100, h: 20, own: "h1#1" }],
      });
      const want = boxesFor({
        boxes: [
          boxAt({ k: "main#1", tag: "main" }),
          boxAt({ k: "h1#1", in: "main#1" }),
        ],
      });
      assert.deepStrictEqual(
        visual.compare({ name: "index.html" }, want, got, {
          width: 411,
          height: 891,
        }),
        [],
      );
    },
  );

  await t(
    "visual_check leaves a box over the words of a grandparent's landmark",
    () => {
      // Two levels up, not one: the walk from a box to the landmark that owns the words has to
      // follow the chain past the box's own parent, which is what a heading inside a section
      // inside the page's main does.
      const boxes = () => [
        boxAt({ k: "main#1", tag: "main" }),
        boxAt({ k: "section#1", in: "main#1" }),
        boxAt({ k: "h1#1", in: "section#1" }),
      ];
      const got = pageAt({
        boxes: boxes(),
        texts: [{ x: 0, y: 0, w: 100, h: 20, own: "h1#1" }],
      });
      assert.deepStrictEqual(
        visual.compare(
          { name: "index.html" },
          boxesFor({ boxes: boxes() }),
          got,
          {
            width: 411,
            height: 891,
          },
        ),
        [],
      );
    },
  );

  await t("visual_check ignores words a box never meets", () => {
    // A page's text and a box on it that do not overlap are not a cover: the pair is dropped
    // before anything is named, which is the ordinary case on a long page.
    const boxes = () => [boxAt({ k: "main#1", tag: "main" })];
    const got = pageAt({
      boxes: boxes(),
      texts: [{ x: 0, y: 400, w: 100, h: 20, own: null }],
    });
    assert.deepStrictEqual(
      visual.compare(
        { name: "index.html" },
        boxesFor({ boxes: boxes() }),
        got,
        {
          width: 411,
          height: 891,
        },
      ),
      [],
    );
  });

  await t(
    "visual_check writes a page's boxes once, and a second update leaves them",
    async () => {
      // The recorder is the check's other half: the first run writes the file, and the second
      // finds the file it just wrote and has nothing to change. A recorder that rewrote the file
      // every time would hide the difference between "nothing moved" and "everything rewritten".
      const root = visualRoot();
      const value = pageAt({});
      const o = {
        root,
        update: true,
        serve: async () => ({
          url: "http://site.test",
          close() {
            // Nothing to close: the stub serves no socket, it only has to be there for the
            // recorder's own teardown to call.
          },
        }),
        read: async () => [{ page: "index.html", value }],
      };
      await visual.main(o);
      const file = visual.boxFile(root, "index.html");
      assert.ok(
        fs.existsSync(file),
        "the first update writes the page's boxes",
      );
      const wrote = fs.readFileSync(file, "utf8");
      const second = await visual.main(o);
      assert.strictEqual(
        fs.readFileSync(file, "utf8"),
        wrote,
        "the second update finds it already there and writes nothing",
      );
      assert.deepStrictEqual(
        second.findings,
        [],
        "and it has nothing to report",
      );
    },
  );

  await t("visual_check refuses a page that is not the page", () => {
    assert.strictEqual(
      visual.wrongPage(
        { expect: "Notes" },
        { title: "Notes", boxes: [boxAt()] },
      ),
      null,
    );
    assert.match(
      visual.wrongPage({ expect: "Notes" }, { title: null, boxes: [boxAt()] }),
      /no title/,
    );
    assert.match(
      visual.wrongPage(
        { expect: "Notes" },
        { title: "Index", boxes: [boxAt()] },
      ),
      /it is "Index", not "Notes"/,
    );
    assert.match(
      visual.wrongPage({ expect: "Notes" }, { title: "Notes", boxes: [] }),
      /no landmark/,
    );
  });

  await t(
    "visual_check writes the boxes it reads, and then passes on them",
    async () => {
      const root = visualRoot();
      const read = fakeRead(() => ({ value: pageAt(), error: null }));
      assert.deepStrictEqual(await visual.main({ root, read, update: true }), {
        pages: 1,
        findings: [{ page: "index.html", reason: "no boxes committed for it" }],
        error: null,
        update: true,
      });
      const file = visual.boxFile(root, "index.html");
      const written = JSON.parse(fs.readFileSync(file, "utf8"));
      assert.strictEqual(written.page, "index.html");
      assert.strictEqual(written.expect, "Index");
      assert.deepStrictEqual(written.boxes[0], {
        k: "h1#1",
        tag: "h1",
        x: 0,
        y: 0,
        w: 411,
        h: 40,
        in: null,
      });
      const r = await visual.main({ root, read });
      assert.deepStrictEqual(r, {
        pages: 1,
        findings: [],
        error: null,
        update: false,
      });
      assert.strictEqual(visual.report(r), 0);
    },
  );

  await t("visual_check names a page with no boxes committed", async () => {
    const root = visualRoot();
    const r = await visual.main({
      root,
      read: fakeRead(() => ({ value: pageAt(), error: null })),
    });
    assert.match(r.findings[0].reason, /no boxes committed/);
    assert.strictEqual(visual.report(r), 1);
  });

  await t("visual_check names a page the browser could not read", async () => {
    const root = visualRoot();
    const r = await visual.main({
      root,
      read: fakeRead(() => ({ value: null, error: "the tab closed" })),
    });
    assert.match(r.error, /the tab closed/);
    assert.strictEqual(visual.report(r), 1);
    const silent = await visual.main({
      root,
      read: fakeRead(() => ({ value: null, error: null })),
    });
    assert.match(silent.error, /answered with nothing/);
    const missing = await visual.main({ root, read: async () => [] });
    assert.match(missing.error, /read nothing/);
  });

  await t("visual_check fails on a page that is not the page", async () => {
    const root = visualRoot();
    const r = await visual.main({
      root,
      read: fakeRead(() => ({
        value: pageAt({ title: "Index of /site" }),
        error: null,
      })),
    });
    assert.match(r.error, /it is "Index of \/site", not "Index"/);
    assert.strictEqual(visual.report(r), 1);
  });

  await t(
    "visual_check reads this repository when it is given no root",
    async () => {
      const r = await visual.main({
        read: fakeRead(() => ({ value: null, error: "stub" })),
      });
      assert.ok(r.pages > 1);
    },
  );

  await t("visual_check fails when it is given no page at all", async () => {
    const root = visualRoot([]);
    const r = await visual.main({ root });
    assert.strictEqual(r.pages, 0);
    assert.match(r.error, /found no page/);
    assert.strictEqual(visual.report(r), 1);
  });

  await t("visual_check names a page's boxes with no root", () => {
    assert.strictEqual(
      visual.boxFile(null, "index.html"),
      path.join(
        path.join(__dirname, ".."),
        "tools",
        "geometry",
        "index.html.json",
      ),
    );
  });

  await t("visual_check serves a file it has no type for", async () => {
    const root = visualRoot();
    write(path.join(root, "site", "a.bin"), "bytes");
    const site = await visual.serve(root);
    const type = await new Promise((resolve) => {
      http.get(site.url + "/a.bin", (res) => {
        res.resume();
        resolve(res.headers["content-type"]);
      });
    });
    site.close();
    assert.strictEqual(type, "application/octet-stream");
  });

  await t(
    "visual_check's record run names what it is about to rewrite, and still passes",
    async () => {
      const root = visualRoot();
      await visual.main({
        root,
        read: fakeRead(() => ({ value: pageAt(), error: null })),
        update: true,
      });
      const moved = await visual.main({
        root,
        read: fakeRead(() => ({
          value: pageAt({ boxes: [boxAt({ w: 200 })], texts: [] }),
          error: null,
        })),
        update: true,
      });
      assert.ok(moved.findings.length > 0, "a box that moved is named");
      assert.match(moved.findings[0].reason, /200 pixels wide/);
      assert.strictEqual(visual.report(moved), 0);
      const written = JSON.parse(
        fs.readFileSync(visual.boxFile(root, "index.html"), "utf8"),
      );
      assert.strictEqual(written.boxes[0].w, 200);
    },
  );

  await t("visual_check names a box with no words in it", () => {
    const got = pageAt({ boxes: [boxAt({ t: "", w: 200 })], texts: [] });
    const r = visual.compare({ name: "index.html" }, boxesFor(), got, {
      width: 411,
      height: 891,
    });
    assert.match(r[0].reason, /h1#\d+ is 200 pixels wide/);
  });

  await t("visual_check names words that belong to no landmark", () => {
    const got = pageAt({
      boxes: [boxAt({ k: "nav#1", tag: "nav" })],
      texts: [{ x: 0, y: 0, w: 100, h: 20, own: null }],
    });
    const want = boxesFor({ boxes: [boxAt({ k: "nav#1", tag: "nav" })] });
    const said = visual
      .compare({ name: "index.html" }, want, got, { width: 411, height: 891 })
      .map((f) => f.reason);
    assert.match(
      said[0],
      /nav "A heading" \(nav#\d+\) covers words that are not its own/,
    );
  });

  await t("visual_check's command line answers with an exit code", async () => {
    const before = process.exitCode;
    try {
      const root = visualRoot();
      const read = fakeRead(() => ({ value: pageAt(), error: null }));
      assert.strictEqual(await visual.cli({ root, read, update: true }), 0);
      assert.strictEqual(process.exitCode, before);
      const moved = await visual.cli({
        root,
        read: fakeRead(() => ({
          value: pageAt({ boxes: [boxAt({ w: 200 })], texts: [] }),
          error: null,
        })),
      });
      assert.strictEqual(moved, 1);
      assert.strictEqual(process.exitCode, 1);
    } finally {
      process.exitCode = before;
    }
  });

  await t("visual_check counts what moved in its summary", () => {
    const said = [];
    const log = console.log;
    console.log = (line) => said.push(line);
    try {
      assert.strictEqual(
        visual.report({
          pages: 2,
          findings: [{ page: "a", reason: "x" }],
          error: null,
        }),
        1,
      );
      assert.deepStrictEqual(said, ["a: x", "1 thing moved of 2 pages"]);
      said.length = 0;
      assert.strictEqual(
        visual.report({ pages: 2, findings: [], error: null }),
        0,
      );
      assert.deepStrictEqual(said, ["0 things moved of 2 pages"]);
    } finally {
      console.log = log;
    }
  });
}

// ---------------------------------------------------------------- page_weight.js

async function anchorTests() {
  const anchor = require("./anchor_check.js");

  /** What a check said, with the line it prints taken rather than shown. */
  function said(fn) {
    const lines = [];
    const log = console.log;
    console.log = (line) => lines.push(String(line));
    let result;
    try {
      result = fn();
    } finally {
      console.log = log;
    }
    return { result, lines };
  }

  await t(
    "anchor_check passes a link that lands on an id the page carries",
    () => {
      const site = tmp();
      write(
        path.join(site, "a/index.html"),
        '<h2 id="here">a</h2><a href="../b/index.html#kept">b</a>',
      );
      write(path.join(site, "b/index.html"), '<h2 id="kept">b</h2>');
      const r = said(() => anchor.main({ site }));
      assert.strictEqual(r.result, 0, r.lines.join("\n"));
      assert.ok(
        r.lines.some(
          (l) => l.startsWith("ok") && l.includes("1 page-and-fragment link"),
        ),
        r.lines.join("\n"),
      );
    },
  );

  await t(
    "anchor_check names the page and the anchor when the id is missing",
    () => {
      const site = tmp();
      write(
        path.join(site, "a/index.html"),
        '<a href="../b/index.html#gone">b</a>',
      );
      write(path.join(site, "b/index.html"), '<h2 id="kept">b</h2>');
      const r = said(() => anchor.main({ site }));
      assert.strictEqual(r.result, 1);
      assert.ok(
        r.lines.some(
          (l) =>
            l.includes(path.join("site", "a/index.html")) &&
            l.includes("../b/index.html#gone") &&
            l.includes('no id "gone"'),
        ),
        r.lines.join("\n"),
      );
    },
  );

  await t(
    "anchor_check refuses a relative link that names a folder, the shape lychee cannot read",
    () => {
      const site = tmp();
      write(path.join(site, "a/index.html"), '<a href="../b/#kept">b</a>');
      write(path.join(site, "b/index.html"), '<h2 id="kept">b</h2>');
      const r = said(() => anchor.main({ site }));
      assert.strictEqual(r.result, 1);
      assert.ok(
        r.lines.some(
          (l) =>
            l.includes("../b/#kept") &&
            l.includes("names a folder") &&
            l.includes("b/index.html#kept"),
        ),
        r.lines.join("\n"),
      );
    },
  );

  await t(
    "anchor_check reads a full address's fragment from the page the folder serves",
    () => {
      const site = tmp();
      write(
        path.join(site, "a/index.html"),
        '<a href="https://vanipy.com/bendang/b/#kept">b</a>',
      );
      write(path.join(site, "b/index.html"), '<h2 id="kept">b</h2>');
      const r = said(() => anchor.main({ site }));
      assert.strictEqual(r.result, 0, r.lines.join("\n"));
    },
  );

  await t("anchor_check fails a run that checked no link at all", () => {
    const site = tmp();
    write(path.join(site, "a/index.html"), "<p>no links here</p>");
    const r = said(() => anchor.main({ site }));
    assert.strictEqual(r.result, 1);
    assert.ok(
      r.lines.some((l) => l.includes("no page-and-fragment link was checked")),
      r.lines.join("\n"),
    );
  });
}

async function historyDepTests() {
  const dep = require("./history_dep_check.js");

  /** A tree with one card file and an optional inventory, run the way the check runs. */
  function run(cards, inventory) {
    const root = tmp();
    fs.mkdirSync(path.join(root, "site"), { recursive: true });
    fs.writeFileSync(path.join(root, "site", "cards.js"), cards, "utf8");
    if (inventory) {
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "tools", "history_deps.json"),
        JSON.stringify(inventory),
        "utf8",
      );
    }
    const lines = [];
    const log = console.log;
    console.log = (l) => lines.push(String(l));
    let bad;
    try {
      bad = dep.main({ root });
    } finally {
      console.log = log;
    }
    return { bad, lines };
  }

  await t(
    "history_dep_check passes a card that declares nothing and reads nothing",
    () => {
      const r = run('REALM_CARDS.push({ id: "plain", text: "A card." });');
      assert.strictEqual(r.bad, 0, r.lines.join("\n"));
    },
  );

  await t(
    "history_dep_check names a card that reads G.picks with no declaration",
    () => {
      const r = run(
        'REALM_CARDS.push({ id: "silent", text: (G.picks || {}).earlier === 1 ? "a" : "b" });',
      );
      assert.strictEqual(r.bad, 1);
      assert.ok(
        r.lines.some(
          (l) => l.includes("silent") && l.includes("reads G.picks"),
        ),
        r.lines.join("\n"),
      );
    },
  );

  await t("history_dep_check passes a card that declares what it reads", () => {
    const r = run(
      'REALM_CARDS.push({ id: "earlier", text: "x" });' +
        'REALM_CARDS.push({ id: "adapts", reads: ["earlier"], text: (G.picks || {}).earlier === 1 ? "a" : "b" });',
    );
    assert.strictEqual(r.bad, 0, r.lines.join("\n"));
  });

  await t("history_dep_check names a needs that points at no card", () => {
    const r = run(
      'REALM_CARDS.push({ id: "later", needs: [{ cid: "missing", pick: "documented" }], text: "x" });',
    );
    assert.strictEqual(r.bad, 1);
    assert.ok(
      r.lines.some((l) => l.includes("later") && l.includes('"missing"')),
      r.lines.join("\n"),
    );
  });

  await t(
    "history_dep_check names an inventory card whose needs went missing",
    () => {
      const r = run('REALM_CARDS.push({ id: "presuming", text: "x" });', [
        { id: "presuming", needs: [{ cid: "presuming", pick: "documented" }] },
      ]);
      assert.ok(
        r.lines.some(
          (l) => l.includes("presuming") && l.includes("declares no needs"),
        ),
        r.lines.join("\n"),
      );
    },
  );
}

async function historyGateTests() {
  const core = require("./core_sim.js");

  /** Bali at 1384, after the 1343 invasion was answered as asked; what the serve path gives back. */
  function baliAt1383(deviation) {
    const { run } = core.runner(7);
    core.startAt(run, "Bali");
    run("G.t = 1343.5; G.statusDone = []; G.turn = 40; G.lastEv = 0;");
    run(`(() => { const c = rollEvent(); G.pending = withReturn(c.choice);
      const h = G.pending.hist != null ? G.pending.hist : 0;
      choose(${deviation ? "(h === 0 ? 1 : 0)" : "h"}); })()`);
    run("G.t = 1384; G.statusDone = []; G.turn = 60; G.lastEv = 0;");
    return run(
      "(() => { const c = rollEvent(); return c && c.choice ? c.choice.cid : null; })()",
    );
  }

  await t(
    "a declared handover fires when the player took the documented option",
    () => {
      assert.strictEqual(baliAt1383(false), "status:bali1383");
    },
  );

  await t(
    "the same handover does not fire when the player refused the invasion",
    () => {
      assert.strictEqual(baliAt1383(true), null);
    },
  );

  await t(
    "a record row fires for a player who has taken no option off the record",
    () => {
      const { run } = core.runner(7);
      core.startAt(run, "Medang");
      const served =
        run(`(() => { G.t = 1223; G.deviated = false; G.statusDone = []; G.turn = 60; G.lastEv = 0;
        const c = rollEvent();
        return c && c.choice ? c.choice.cid : null; })()`);
      assert.strictEqual(served, "status:md1222");
    },
  );

  await t(
    "the same row goes quiet once the player has taken one option off the record",
    () => {
      const { run } = core.runner(7);
      core.startAt(run, "Medang");
      const served =
        run(`(() => { G.t = 1223; G.deviated = true; G.statusDone = []; G.turn = 60; G.lastEv = 0;
        const c = rollEvent();
        return c && c.choice ? c.choice.cid : null; })()`);
      assert.strictEqual(served, null);
    },
  );

  await t(
    "one option off the record is what sets the fact the rows read",
    () => {
      const { run } = core.runner(7);
      core.startAt(run, "Bali");
      run("G.t = 1343.5; G.turn = 40; G.lastEv = 0; G.statusDone = [];");
      run(`(() => { const c = rollEvent(); G.pending = withReturn(c.choice);
      const h = G.pending.hist != null ? G.pending.hist : 0; choose(h === 0 ? 1 : 0); })()`);
      assert.strictEqual(run("!!G.deviated"), true);
      assert.strictEqual(run("historyHolds('record')"), false);
    },
  );
}

async function pageWeightTests() {
  const weight = require("./page_weight.js");

  await t("page_weight passes a page inside its band", () => {
    assert.deepStrictEqual(
      weight.over({ eager: 400 * 1024, lazy: { "big.js": 300 * 1024 } }),
      [],
    );
    assert.deepStrictEqual(
      weight.lines({ eager: 400 * 1024, lazy: { "big.js": 300 * 1024 } }),
      [
        "the page's own scripts weigh 400 KB gzipped, inside the 700 KB band",
        "big.js weigh 300 KB gzipped, inside the 1400 KB band",
      ],
    );
  });

  await t(
    "page_weight names a page over its band and a table over its own",
    () => {
      const over = weight.over({
        eager: 1262 * 1024,
        lazy: { "big.js": 1500 * 1024 },
      });
      assert.deepStrictEqual(over, [
        { what: "the page's own scripts", size: 1262 * 1024, band: 700 * 1024 },
        { what: "big.js", size: 1500 * 1024, band: 1400 * 1024 },
      ]);
      assert.match(
        weight.line(over[0]),
        /weigh 1262 KB gzipped, over the 700 KB band/,
      );
      assert.match(weight.line(over[1]), /over the 1400 KB band/);
    },
  );

  await t("page_weight reads a page with no tables on demand", () => {
    assert.deepStrictEqual(weight.over({ eager: 1 }), []);
    assert.strictEqual(weight.lines({ eager: 1 }).length, 1);
  });
}

// ---------------------------------------------------------------- a11y_check.js

async function a11yTests() {
  const a11y = require("./a11y_check.js");
  const driver = require("./a11y_browser.js");

  await t("a11y_check lists the pages the site serves", async () => {
    const root = tmp();
    write(path.join(root, "site", "index.html"), "<p></p>\n");
    write(path.join(root, "site", "notes", "a", "index.html"), "<p></p>\n");
    write(path.join(root, "site", "page.js"), "1\n");
    write(path.join(root, "site", "node_modules", "x.html"), "<p></p>\n");
    assert.deepStrictEqual(a11y.pagesUnder(root), [
      "index.html",
      "notes/a/index.html",
    ]);
  });

  await t(
    "a11y_check reads the browser's address from what it prints",
    async () => {
      const seen = [];
      driver.devtoolsUrl(
        "starting\nDevTools listening on ws://127.0.0.1:9/devtools/browser/x\n",
        (u) => seen.push(u),
      );
      assert.deepStrictEqual(seen, ["ws://127.0.0.1:9/devtools/browser/x"]);
      driver.devtoolsUrl("nothing here", (u) => seen.push(u));
      assert.strictEqual(seen.length, 1);
    },
  );

  await t("a11y_check records a page it could not audit", async () => {
    // What the browser answered, as the check records it: its violations, or the reason there
    // are none. Both answers, because a page the browser could not read is a finding too.
    assert.deepStrictEqual(
      driver.auditResult({
        page: "index.html",
        value: { violations: [{ id: "region" }] },
        error: null,
      }),
      { file: "site/index.html", violations: [{ id: "region" }], error: null },
    );
    assert.deepStrictEqual(
      driver.auditResult({ page: "index.html", value: null, error: "no tab" }),
      { file: "site/index.html", violations: [], error: "no tab" },
    );
  });

  await t("a11y_check keeps going when the profile will not go", async () => {
    // A profile the browser is still writing cannot be removed; that must not fail the check.
    driver.cleanup("/tmp/nowhere", () => {
      throw new Error("busy");
    });
    let seen = null;
    driver.cleanup("/tmp/x", (dir, opts) => {
      seen = [dir, opts.maxRetries];
    });
    assert.deepStrictEqual(seen, ["/tmp/x", 5]);
  });

  await t(
    "a11y_check refuses an answer that carries no violations",
    async () => {
      assert.deepStrictEqual(
        driver.auditResult({ page: "index.html", value: {}, error: null }),
        {
          file: "site/index.html",
          violations: [],
          error: "axe answered with nothing",
        },
      );
    },
  );

  await t("a11y_check names every violation the audit found", async () => {
    const root = tmp();
    write(path.join(root, "site", "index.html"), "<p></p>\n");
    const audit = () =>
      Promise.resolve([
        {
          file: "site/index.html",
          error: null,
          violations: [
            {
              id: "region",
              impact: "moderate",
              nodes: [1],
              help: "a section sits outside a landmark",
            },
            {
              id: "label",
              impact: "critical",
              nodes: [2, 3],
              help: "a label is missing",
            },
          ],
        },
      ]);
    const r = await a11y.main({ root, audit });
    assert.strictEqual(r.pages, 1);
    assert.deepStrictEqual(
      r.findings.map((f) => [f.rule, f.nodes]),
      [
        ["region", 1],
        ["label", 2],
      ],
    );
    assert.strictEqual(a11y.report(r), 1);
  });

  await t("a11y_check names a page it could not read", async () => {
    const root = tmp();
    write(path.join(root, "site", "index.html"), "<p></p>\n");
    const r = await a11y.main({
      root,
      audit: () =>
        Promise.resolve([{ file: "site/index.html", error: "no browser" }]),
    });
    assert.match(r.error, /no browser/);
    assert.strictEqual(a11y.report(r), 1);
  });

  await t(
    "a11y_check reads this repository's pages when it is given no root",
    async () => {
      const asked = [];
      await a11y.main({
        audit: (pages) => {
          asked.push(pages);
          return Promise.resolve([]);
        },
      });
      assert.ok(asked[0].length > 0);
    },
  );

  await t(
    "a11y_check's entry reads --page and audits everything without it",
    async () => {
      const root = tmp();
      write(path.join(root, "site", "index.html"), "<p></p>\n");
      write(path.join(root, "site", "notes", "a", "index.html"), "<p></p>\n");
      const asked = [];
      const audit = (pages) => {
        asked.push(pages);
        return Promise.resolve(
          pages.map((p) => ({
            file: "site/" + p,
            error: null,
            violations: [],
          })),
        );
      };
      const before = process.exitCode;
      try {
        assert.strictEqual(
          await a11y.entry(["--page", "index.html"], { root, audit }),
          0,
        );
        assert.deepStrictEqual(asked[0], ["index.html"]);
        assert.strictEqual(await a11y.entry([], { root, audit }), 0);
        assert.deepStrictEqual(asked[1], ["index.html", "notes/a/index.html"]);
      } finally {
        process.exitCode = before;
      }
    },
  );

  await t("a11y_check fails when there is no page at all", async () => {
    const root = tmp();
    const r = await a11y.main({ root });
    assert.strictEqual(r.pages, 0);
    assert.match(r.error, /found no page/);
    assert.strictEqual(a11y.report(r), 1);
  });

  await t("a11y_check's command line answers with an exit code", async () => {
    const root = tmp();
    write(path.join(root, "site", "index.html"), "<p></p>\n");
    const audit = () =>
      Promise.resolve([
        { file: "site/index.html", error: null, violations: [] },
      ]);
    const before = process.exitCode;
    try {
      const ok = await a11y.cli({ root, audit });
      assert.strictEqual(ok, 0);
      const bad = await a11y.cli({
        root,
        audit: () =>
          Promise.resolve([
            {
              file: "site/index.html",
              error: null,
              violations: [
                { id: "region", impact: "moderate", nodes: [], help: "x" },
              ],
            },
          ]),
      });
      assert.strictEqual(bad, 1);
      assert.strictEqual(process.exitCode, 1);
    } finally {
      process.exitCode = before;
    }
  });
}

// ---------------------------------------------------------------- bombadil_check.js

async function bombadilTests() {
  const http = require("http");
  const bombadil = require("./bombadil_check.js");

  /**
   * One state of a trace, in the shape `bombadil trace --json` prints it.
   * @param {number} index
   * @param {Object|string|null} action
   * @param {string|null} url
   * @param {{name: string}[]} [violations]
   */
  const traceState = (index, action, url, violations) => ({
    index,
    metadata: { action, state: { url }, violations: violations || [] },
    payload_bytes: 10,
  });

  /** @param {Object[]} states */
  const traceJson = (states) =>
    states.map((s) => JSON.stringify(s)).join("\n") + "\n";

  /**
   * An executable stand-in for the bombadil binary, so a test can choose what it answers.
   * @param {string} dir
   * @param {string} name
   * @param {string} body
   */
  function fakeBinary(dir, name, body) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, body);
    fs.chmodSync(file, 0o755);
    return file;
  }

  /**
   * One request to a server a test started, answered with its status, type and body.
   * @param {string} url
   */
  function fetchText(url) {
    return new Promise((resolve, reject) => {
      http
        .get(url, (res) => {
          /** @type {Buffer[]} */
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              type: String(res.headers["content-type"] || ""),
              body: Buffer.concat(chunks).toString("utf8"),
            }),
          );
        })
        .on("error", reject);
    });
  }

  /**
   * A root with a site/ directory, and everything main reaches outside node handed to it, so the
   * check's own logic runs without a browser and without the site.
   * @param {string} dir
   * @param {Object} [o]
   */
  function bombadilOpts(dir, o) {
    fs.mkdirSync(path.join(dir, "site"), { recursive: true });
    return Object.assign(
      {
        root: dir,
        seconds: 60,
        serve: async () => ({
          url: "http://127.0.0.1:4321/",
          close: async () => undefined,
        }),
        run: async () => ({ code: 0, output: "", timedOut: false }),
        readTrace: () => "",
      },
      o,
    );
  }

  await t(
    "bombadil_check names a file inside the site and refuses one outside it",
    async () => {
      assert.strictEqual(bombadil.fileFor("/s", "/"), "/s/index.html");
      assert.strictEqual(bombadil.fileFor("/s", "/page.js"), "/s/page.js");
      assert.strictEqual(bombadil.fileFor("/s", "/sub/"), "/s/sub/index.html");
      assert.strictEqual(bombadil.fileFor("/s", "/../etc/passwd"), null);
      assert.strictEqual(bombadil.fileFor("/s", "/%2e%2e/etc/passwd"), null);
      assert.strictEqual(bombadil.fileFor("/s", "/%zz"), null);
      assert.strictEqual(bombadil.fileFor("/s", "/."), null);
    },
  );

  await t(
    "bombadil_check serves the site's files, a 404 and a path it will not serve",
    async () => {
      const dir = tmp();
      write(path.join(dir, "index.html"), "<!doctype html>\n");
      write(path.join(dir, "page.js"), "//\n");
      write(path.join(dir, "thing.weird"), "bytes\n");
      const served = await bombadil.serve(dir);
      try {
        const page = await fetchText(served.url);
        assert.strictEqual(page.status, 200);
        assert.match(page.type, /text\/html/);
        assert.strictEqual(page.body, "<!doctype html>\n");
        const script = await fetchText(served.url + "page.js");
        assert.match(script.type, /text\/javascript/);
        const odd = await fetchText(served.url + "thing.weird");
        assert.strictEqual(odd.type, "application/octet-stream");
        const missing = await fetchText(served.url + "missing.html");
        assert.strictEqual(missing.status, 404);
        assert.match(missing.body, /not found: \/missing\.html/);
        const refused = await fetchText(served.url + "%zz");
        assert.strictEqual(refused.status, 400);
        const asked = await fetchText(served.url + "?realm=bali");
        assert.strictEqual(asked.status, 200);
      } finally {
        await served.close();
      }
    },
  );

  await t(
    "fetchText reads a response that carries no content type",
    async () => {
      // A server that answers without one is a real shape, so the empty fallback
      // is measured rather than assumed away.
      const bare = http.createServer((req, res) => res.end("x"));
      await new Promise((done) => bare.listen(0, "127.0.0.1", done));
      try {
        const { port } = /** @type {{port: number}} */ (bare.address());
        const got = await fetchText("http://127.0.0.1:" + port + "/");
        assert.strictEqual(got.type, "");
        assert.strictEqual(got.status, 200);
        assert.strictEqual(got.body, "x");
      } finally {
        await new Promise((done) => bare.close(done));
      }
    },
  );

  await t("bombadil_check refuses a port another server is on", async () => {
    const dir = tmp();
    const first = await bombadil.serve(dir);
    try {
      const port = Number(new URL(first.url).port);
      await assert.rejects(bombadil.serve(dir, { port }), /EADDRINUSE/);
    } finally {
      await first.close();
    }
  });

  await t(
    "bombadil_check hands bombadil the browser the box names",
    async () => {
      assert.strictEqual(
        bombadil.chromeEnv({ CHROME_PATH: "/usr/bin/google-chrome" }).CHROME,
        "/usr/bin/google-chrome",
      );
      assert.strictEqual(
        bombadil.chromeEnv({ CHROME: "/x", CHROME_PATH: "/y" }).CHROME,
        "/x",
      );
      assert.deepStrictEqual(bombadil.chromeEnv({}), {});
    },
  );

  await t(
    "bombadil_check passes the run's flags and reads the exit code",
    async () => {
      const dir = tmp();
      const bin = fakeBinary(
        dir,
        "bombadil",
        '#!/bin/sh\nprintf "%s\\n" "$@"\nexit 2\n',
      );
      const r = await bombadil.run({
        bin,
        url: "http://127.0.0.1:4321/",
        seconds: 5,
        trace: path.join(dir, "trace.bin"),
        cwd: dir,
        env: { PATH: String(process.env.PATH) },
      });
      assert.strictEqual(r.code, 2);
      assert.strictEqual(r.timedOut, false);
      assert.match(r.output, /^browser\ntest\n--headless\n--no-sandbox\n/);
      assert.match(r.output, /--exit-on-violation/);
      assert.match(r.output, /--time-limit\n5s/);
      assert.match(r.output, /--output-path-overwrite/);
      assert.match(r.output, /http:\/\/127\.0\.0\.1:4321\//);
    },
  );

  await t(
    "bombadil_check answers when the binary is not there at all",
    async () => {
      const dir = tmp();
      const r = await bombadil.run({
        bin: path.join(dir, "not-here"),
        url: "http://127.0.0.1:4321/",
        seconds: 1,
        trace: path.join(dir, "trace.bin"),
        cwd: dir,
      });
      assert.strictEqual(r.code, null);
      assert.strictEqual(r.timedOut, false);
      assert.match(r.output, /ENOENT/);
    },
  );

  await t(
    "bombadil_check stops waiting for a browser that never answers",
    async () => {
      const dir = tmp();
      const bin = fakeBinary(dir, "slow", "#!/bin/sh\nsleep 5\n");
      const r = await bombadil.run({
        bin,
        url: "http://127.0.0.1:4321/",
        seconds: 0,
        trace: path.join(dir, "trace.bin"),
        cwd: dir,
        grace: 0.001,
      });
      assert.strictEqual(r.timedOut, true);
    },
  );

  await t(
    "bombadil_check counts the states, actions and pages of a run",
    async () => {
      const json =
        "\n" +
        traceJson([
          traceState(0, null, "http://127.0.0.1:4321/"),
          traceState(1, { Click: {} }, "http://127.0.0.1:4321/"),
          traceState(2, { Scroll: {} }, "http://127.0.0.1:4321/details/"),
          traceState(3, { Click: {} }, null),
          traceState(4, "Reload", "http://127.0.0.1:4321/"),
        ]);
      assert.deepStrictEqual(bombadil.explored(json), {
        states: 5,
        actions: [
          ["Click", 2],
          ["Reload", 1],
          ["Scroll", 1],
        ],
        locations: ["http://127.0.0.1:4321/", "http://127.0.0.1:4321/details/"],
      });
    },
  );

  await t("bombadil_check reads the properties a trace records", async () => {
    const json = traceJson([
      traceState(0, null, "http://127.0.0.1:4321/"),
      traceState(1, null, "http://127.0.0.1:4321/details/", [
        { name: "noUncaughtExceptions" },
      ]),
      traceState(2, null, null, [{ name: "noConsoleErrors" }]),
      { index: 3, metadata: {} },
    ]);
    assert.deepStrictEqual(bombadil.violations(json), [
      {
        property: "noUncaughtExceptions",
        url: "http://127.0.0.1:4321/details/",
      },
      { property: "noConsoleErrors", url: "" },
    ]);
  });

  await t(
    "bombadil_check reads the number after a flag and falls back",
    async () => {
      assert.strictEqual(
        bombadil.flag(["--seconds", "20"], "--seconds", 60),
        20,
      );
      assert.strictEqual(bombadil.flag([], "--seconds", 60), 60);
      assert.strictEqual(
        bombadil.flag(["--seconds", "soon"], "--seconds", 60),
        60,
      );
      assert.strictEqual(
        bombadil.flag(["--seconds", "0"], "--seconds", 60),
        60,
      );
    },
  );

  await t("bombadil_check says what a run explored", async () => {
    assert.strictEqual(
      bombadil.summary(
        {
          states: 5,
          actions: [
            ["Click", 3],
            ["Wait", 1],
          ],
          locations: ["u"],
        },
        60,
      ),
      "5 states, 1 location (u), 3 Click, 1 Wait, in 60s",
    );
    assert.strictEqual(
      bombadil.summary({ states: 2, actions: [], locations: ["a", "b"] }, 5),
      "2 states, 2 locations (a, b), , in 5s",
    );
  });

  await t("bombadil_check drives every page in the fixed list", async () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "site", "notes", "one"), { recursive: true });
    fs.writeFileSync(path.join(dir, "site", "index.html"), "<html></html>");
    fs.writeFileSync(
      path.join(dir, "site", "notes", "one", "index.html"),
      "<html></html>",
    );
    fs.writeFileSync(path.join(dir, "site", "plain.html"), "<html></html>");
    assert.deepStrictEqual(bombadil.pageList(dir), [
      "/",
      "/notes/one/",
      "/plain.html",
    ]);
    const asked = [];
    const r = await bombadil.main(
      bombadilOpts(dir, {
        pages: bombadil.pageList(dir),
        run: async (o) => {
          asked.push(o.url);
          return { code: 0, output: "", timedOut: false };
        },
        readTrace: () =>
          traceJson([traceState(0, null, "http://127.0.0.1:4321/")]),
      }),
    );
    assert.strictEqual(r.status, "pages");
    assert.deepStrictEqual(asked, [
      "http://127.0.0.1:4321/",
      "http://127.0.0.1:4321/notes/one/",
      "http://127.0.0.1:4321/plain.html",
    ]);
  });

  await t("bombadil_check names a page it could not drive", async () => {
    const dir = tmp();
    const r = await bombadil.main(
      bombadilOpts(dir, {
        pages: ["/", "/gone/"],
        // Both runs exit cleanly and neither leaves a trace, which is what "drove nothing" looks
        // like: the run has to say so rather than count the page as fine.
        run: async () => ({ code: 0, output: "", timedOut: false }),
        readTrace: () => "",
      }),
    );
    assert.strictEqual(r.status, "unreached");
    // The list itself is asserted, not defaulted: a run that says it drove nothing and then
    // names no page is a broken answer, and `|| []` turned that into an empty list that compared
    // unequal only by luck. Here it fails at the line that says what went wrong.
    assert.ok(
      Array.isArray(r.unreached),
      "an unreached run did not name the pages it could not reach",
    );
    assert.deepStrictEqual(
      r.unreached.map((one) => one.page),
      ["/", "/gone/"],
    );
  });

  await t(
    "bombadil_check fails a crawl when one page's own run breaks",
    async () => {
      const dir = tmp();
      const trace = traceJson([
        traceState(0, null, "http://127.0.0.1:4321/"),
        traceState(1, { Click: {} }, "http://127.0.0.1:4321/notes/one/"),
      ]);
      // One page's browser exits 1 with a trace that records no property violation: the exit code
      // itself is the finding, and the report has to name that page rather than call the crawl fine.
      const r = await bombadil.main(
        bombadilOpts(dir, {
          pages: ["/", "/notes/one/"],
          run: async ({ url }) => ({
            code: url.endsWith("/notes/one/") ? 1 : 0,
            output: "",
            timedOut: false,
          }),
          readTrace: () => trace,
        }),
      );
      assert.strictEqual(r.status, "violation");
      assert.deepStrictEqual(r.violations, [
        {
          property: "bombadil exited 1",
          url: "http://127.0.0.1:4321/notes/one/",
        },
      ]);
      assert.deepStrictEqual(
        r.pages.map((one) => one.page),
        ["/", "/notes/one/"],
      );
      assert.strictEqual(r.seconds, 60);
      assert.ok(r.trace.endsWith(bombadil.TRACE), r.trace);
      assert.strictEqual(r.url, "http://127.0.0.1:4321/");
    },
  );

  await t(
    "bombadil_check reports every page it drove and the states it reached",
    async () => {
      const said = [];
      const log = console.log;
      console.log = (line) => said.push(line);
      let code;
      try {
        code = bombadil.report({
          status: "pages",
          seconds: 8,
          pages: [
            { page: "/", states: 4 },
            { page: "/notes/", states: 3 },
          ],
        });
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 0);
      assert.strictEqual(
        said.join("\n"),
        "bombadil check: 2 page(s) driven, 7 states, in 8s per page: /, /notes/",
      );
    },
  );

  await t(
    "bombadil_check names the pages it could not drive and fails the run",
    async () => {
      const said = [];
      const log = console.log;
      console.log = (line) => said.push(line);
      let code;
      try {
        code = bombadil.report({
          status: "unreached",
          unreached: [{ page: "/notes/" }, { page: "/map/" }],
        });
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said.join("\n"),
        "bombadil check: 2 page(s) could not be driven, so nothing was measured on them: /notes/, /map/",
      );
    },
  );

  await t(
    "bombadil_check says a repository with no site has nothing to drive",
    async () => {
      const dir = tmp();
      const opts = bombadilOpts(dir);
      fs.rmSync(path.join(dir, "site"), { recursive: true });
      const r = await bombadil.main(opts);
      assert.strictEqual(r.status, "skip");
      assert.match(String(r.reason), /no site\/ directory/);
    },
  );

  await t(
    "bombadil_check passes a clean run and says what it explored",
    async () => {
      const dir = tmp();
      const json = traceJson([
        traceState(0, null, "http://127.0.0.1:4321/"),
        traceState(1, { Click: {} }, "http://127.0.0.1:4321/"),
        traceState(2, { Scroll: {} }, "http://127.0.0.1:4321/details/"),
      ]);
      const r = await bombadil.main(
        bombadilOpts(dir, { seconds: 5, readTrace: () => json }),
      );
      assert.strictEqual(r.status, "pass");
      assert.strictEqual(r.states, 3);
      assert.strictEqual(r.seconds, 5);
      assert.deepStrictEqual(r.actions, [
        ["Click", 1],
        ["Scroll", 1],
      ]);
      assert.ok(fs.existsSync(path.join(dir, ".tools", "bombadil")));
    },
  );

  await t("bombadil_check fails a violation and keeps the trace", async () => {
    const dir = tmp();
    const json = traceJson([
      traceState(0, null, "http://127.0.0.1:4321/details/", [
        { name: "noUncaughtExceptions" },
      ]),
    ]);
    const r = await bombadil.main(
      bombadilOpts(dir, {
        run: async () => ({
          code: 2,
          output: "noUncaughtExceptions was violated",
          timedOut: false,
        }),
        readTrace: () => json,
      }),
    );
    assert.strictEqual(r.status, "violation");
    assert.deepStrictEqual(r.violations, [
      {
        property: "noUncaughtExceptions",
        url: "http://127.0.0.1:4321/details/",
      },
    ]);
    assert.match(String(r.output), /was violated/);
    assert.strictEqual(
      r.trace,
      path.join(dir, ".tools", "bombadil", "trace.bin"),
    );
  });

  await t(
    "bombadil_check fails a violation the exit code did not show, and one with no trace",
    async () => {
      const dir = tmp();
      const json = traceJson([
        traceState(0, null, "http://127.0.0.1:4321/", [
          { name: "noConsoleErrors" },
        ]),
      ]);
      const found = await bombadil.main(
        bombadilOpts(dir, { readTrace: () => json }),
      );
      assert.strictEqual(found.status, "violation");
      assert.deepStrictEqual(found.violations, [
        { property: "noConsoleErrors", url: "http://127.0.0.1:4321/" },
      ]);
      assert.strictEqual(found.states, 1);
      const empty = await bombadil.main(
        bombadilOpts(dir, {
          run: async () => ({ code: 2, output: "violated", timedOut: false }),
        }),
      );
      assert.strictEqual(empty.status, "violation");
      assert.deepStrictEqual(empty.violations, [
        {
          property: "a property bombadil checks",
          url: "http://127.0.0.1:4321/",
        },
      ]);
      assert.strictEqual(empty.states, 0);
    },
  );

  await t(
    "bombadil_check reports an exit code it did not expect, and a run that timed out",
    async () => {
      const dir = tmp();
      const broke = await bombadil.main(
        bombadilOpts(dir, {
          run: async () => ({
            code: 1,
            output: "chrome is not here",
            timedOut: false,
          }),
        }),
      );
      assert.strictEqual(broke.status, "error");
      assert.match(String(broke.reason), /bombadil exited 1/);
      assert.match(String(broke.output), /chrome is not here/);
      const stuck = await bombadil.main(
        bombadilOpts(dir, {
          run: async () => ({ code: null, output: "", timedOut: true }),
        }),
      );
      assert.strictEqual(stuck.status, "error");
      assert.match(String(stuck.reason), /did not finish within 180s/);
    },
  );

  await t("bombadil_check fails a run that explored nothing", async () => {
    const dir = tmp();
    const nothing = await bombadil.main(bombadilOpts(dir));
    assert.strictEqual(nothing.status, "error");
    assert.match(
      String(nothing.reason),
      /reached 0 states with 0 kinds of action/,
    );
    const still = await bombadil.main(
      bombadilOpts(dir, {
        readTrace: () =>
          traceJson([traceState(0, null, "http://127.0.0.1:4321/")]),
      }),
    );
    assert.strictEqual(still.status, "error");
    assert.match(
      String(still.reason),
      /reached 1 states with 0 kinds of action/,
    );
  });

  await t(
    "bombadil_check reads the trace bombadil wrote, and nothing when it cannot",
    async () => {
      const dir = tmp();
      const reads = fakeBinary(
        dir,
        "reads",
        '#!/bin/sh\nprintf "%s\\n" \'{"index":0}\'\n',
      );
      assert.strictEqual(bombadil.readTrace(dir, reads), '{"index":0}\n');
      const silent = fakeBinary(dir, "silent", "#!/bin/sh\nexit 0\n");
      assert.strictEqual(bombadil.readTrace(dir, silent), "");
      const refuses = fakeBinary(dir, "refuses", "#!/bin/sh\nexit 3\n");
      assert.strictEqual(bombadil.readTrace(dir, refuses), "");
    },
  );

  await t("bombadil_check prints what it found and sets the code", async () => {
    const old = console.log;
    /** @type {string[]} */
    const lines = [];
    console.log = (line) => lines.push(line);
    try {
      assert.strictEqual(
        bombadil.report({ status: "skip", reason: "no site/ directory" }),
        0,
      );
      assert.match(lines.join("\n"), /skipped: no site\/ directory/);
      lines.length = 0;
      assert.strictEqual(bombadil.report({ status: "pass" }), 0);
      assert.match(lines.join("\n"), /0 states, 0 locations, , in 0s/);
      lines.length = 0;
      assert.strictEqual(
        bombadil.report({
          status: "pass",
          states: 3,
          actions: [["Click", 2]],
          locations: ["u"],
          seconds: 60,
        }),
        0,
      );
      assert.match(
        lines.join("\n"),
        /3 states, 1 location \(u\), 2 Click, in 60s/,
      );
      lines.length = 0;
      assert.strictEqual(
        bombadil.report({ status: "error", reason: "bombadil exited 1" }),
        1,
      );
      assert.strictEqual(lines.join("\n"), "bombadil check: bombadil exited 1");
      lines.length = 0;
      assert.strictEqual(
        bombadil.report({
          status: "error",
          reason: "bombadil exited 1",
          output: "boom\n",
        }),
        1,
      );
      assert.match(lines.join("\n"), /bombadil exited 1\nboom/);
      lines.length = 0;
      assert.strictEqual(
        bombadil.report({
          status: "violation",
          violations: [
            { property: "noUncaughtExceptions", url: "http://127.0.0.1:4321/" },
            { property: "noConsoleErrors", url: "" },
          ],
          url: "http://127.0.0.1:4321/",
          states: 2,
          output: "noUncaughtExceptions was violated\n",
        }),
        1,
      );
      const printed = lines.join("\n");
      assert.match(
        printed,
        /http:\/\/127\.0\.0\.1:4321\/: noUncaughtExceptions/,
      );
      assert.match(printed, /http:\/\/127\.0\.0\.1:4321\/: noConsoleErrors/);
      assert.match(
        printed,
        /replay it: \.tools\/bin\/bombadil browser test 'http:\/\/127\.0\.0\.1:4321\/' --headless --no-sandbox --reproduce \.tools\/bombadil\/trace\.bin/,
      );
      assert.match(printed, /--serve --port 4321/);
      assert.match(
        printed,
        /--- bombadil said ---\nnoUncaughtExceptions was violated/,
      );
      assert.match(printed, /2 violations in 2 states/);
      lines.length = 0;
      assert.strictEqual(
        bombadil.report({
          status: "violation",
          violations: [
            { property: "noConsoleErrors", url: "http://127.0.0.1:1/" },
          ],
          url: "http://127.0.0.1:1/",
          states: 1,
        }),
        1,
      );
      assert.match(lines.join("\n"), /1 violation in 1 state/);
      lines.length = 0;
      assert.strictEqual(bombadil.report({ status: "violation" }), 1);
      assert.match(
        lines.join("\n"),
        /replay it: .* browser test 'http:\/\/127\.0\.0\.1\/' --headless/,
      );
      assert.match(lines.join("\n"), /0 violations in 0 states/);
    } finally {
      console.log = old;
    }
  });

  await t(
    "bombadil_check.serveOnly prints where the site is served, for a replay",
    async () => {
      const old = console.log;
      /** @type {string[]} */
      const lines = [];
      console.log = (line) => lines.push(line);
      /** @type {string[]} */
      const asked = [];
      try {
        const code = await bombadil.serveOnly(
          ["--serve", "--port", "4321"],
          "/repo",
          async (base, o) => {
            asked.push(base + " " + (o && o.port));
            return { url: "http://127.0.0.1:4321/" };
          },
        );
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(asked, ["/repo/site 4321"]);
        assert.match(
          lines.join("\n"),
          /serving site at http:\/\/127\.0\.0\.1:4321\//,
        );
      } finally {
        console.log = old;
      }
    },
  );

  await t(
    "a command line that prints nothing is killed and named, rather than waited on",
    async () => {
      const { spawn } = require("child_process");
      const silent = spawn(process.execPath, ["-e", ""], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      // The close is listened for before the wait: a child that prints nothing may already be gone
      // by the time the wait gives up, and a listener attached after that would wait for ever.
      const closed = new Promise((done) => silent.on("close", done));
      await assert.rejects(waitForLine(silent, "serving site at", 100), (e) =>
        /the command line printed nothing/.test(e.message),
      );
      await closed;
    },
  );

  await t(
    "bombadil_check's command line serves the site, and stops when told",
    async () => {
      const { spawn } = require("child_process");
      const root = path.join(__dirname, "..");
      const child = spawn(
        process.execPath,
        [
          path.join(root, "tools", "bombadil_check.js"),
          "--serve",
          "--port",
          "0",
        ],
        { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
      );
      const seen = await waitForLine(child, "serving site at", 20000);
      child.kill("SIGINT");
      await new Promise((done) => child.on("close", done));
      assert.match(String(seen), /serving site at http:\/\/127\.0\.0\.1:\d+\//);
    },
  );

  await t(
    "bombadil_check.entry serves when asked, and reports a run otherwise",
    async () => {
      const old = console.log;
      const quiet = () => undefined;
      console.log = quiet;
      try {
        const served = await bombadil.entry(["--serve"], {
          root: "/repo",
          serve: async () => ({ url: "http://127.0.0.1:4321/" }),
        });
        assert.strictEqual(served, 0);
        const dir = tmp();
        const opts = bombadilOpts(dir);
        fs.rmSync(path.join(dir, "site"), { recursive: true });
        assert.strictEqual(await bombadil.entry([], opts), 0);
      } finally {
        console.log = old;
      }
    },
  );

  await t(
    "bombadil_check reports a list that named no pages, and no time",
    async () => {
      const said = [];
      const log = console.log;
      console.log = (line) => said.push(line);
      let code;
      try {
        code = bombadil.report({ status: "pages" });
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 0);
      assert.strictEqual(
        said.join("\n"),
        "bombadil check: 0 page(s) driven, 0 states, in 0s per page: ",
      );
    },
  );

  await t(
    "bombadil_check names no page when the run reached none at all",
    async () => {
      const said = [];
      const log = console.log;
      console.log = (line) => said.push(line);
      let code;
      try {
        code = bombadil.report({ status: "unreached" });
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said.join("\n"),
        "bombadil check: 0 page(s) could not be driven, so nothing was measured on them: ",
      );
    },
  );

  await t(
    "bombadil_check fails a crawl on a property a page's trace records",
    async () => {
      const dir = tmp();
      const trace = traceJson([
        traceState(0, null, "http://127.0.0.1:4321/"),
        traceState(1, { Click: {} }, "http://127.0.0.1:4321/", [
          { name: "noUncaughtExceptions" },
        ]),
      ]);
      const r = await bombadil.main(
        bombadilOpts(dir, {
          pages: ["/"],
          run: async () => ({ code: 0, output: "", timedOut: false }),
          readTrace: () => trace,
        }),
      );
      assert.strictEqual(r.status, "violation");
      assert.deepStrictEqual(r.violations, [
        { property: "noUncaughtExceptions", url: "http://127.0.0.1:4321/" },
      ]);
    },
  );

  await t(
    "bombadil_check counts the locations a run reached past the first twelve",
    async () => {
      const locations = [];
      for (let i = 0; i < 14; i++)
        locations.push("http://127.0.0.1:4321/p" + i + "/");
      const line = bombadil.summary({
        states: 14,
        actions: [["Click", 13]],
        locations,
      });
      assert.match(line, /and 2 more/);
    },
  );

  await t(
    "bombadil_check reports a page row that named neither a page nor a state",
    async () => {
      const said = [];
      const log = console.log;
      console.log = (line) => said.push(line);
      let code;
      try {
        code = bombadil.report({ status: "pages", seconds: 0, pages: [{}] });
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 0);
      assert.strictEqual(
        said.join("\n"),
        "bombadil check: 1 page(s) driven, 0 states, in 0s per page: /",
      );
    },
  );

  await t(
    "bombadil_check names a page it could not drive even when the row says nothing",
    async () => {
      const said = [];
      const log = console.log;
      console.log = (line) => said.push(line);
      let code;
      try {
        code = bombadil.report({ status: "unreached", unreached: [{}] });
      } finally {
        console.log = log;
      }
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said.join("\n"),
        "bombadil check: 1 page(s) could not be driven, so nothing was measured on them: /",
      );
    },
  );

  await t(
    "bombadil_check.entry drives the fixed list unless the run asks for one origin",
    async () => {
      const old = console.log;
      console.log = () => undefined;
      try {
        const dir = tmp();
        const seen = [];
        const opts = bombadilOpts(dir, {
          run: async ({ url }) => {
            seen.push(url);
            return { code: 0, output: "", timedOut: false };
          },
          readTrace: () => "",
        });
        fs.writeFileSync(path.join(dir, "site", "index.html"), "<html></html>");
        fs.mkdirSync(path.join(dir, "site", "notes", "one"), {
          recursive: true,
        });
        fs.writeFileSync(
          path.join(dir, "site", "notes", "one", "index.html"),
          "<html></html>",
        );
        await bombadil.entry([], opts);
        assert.deepStrictEqual(seen, [
          "http://127.0.0.1:4321/",
          "http://127.0.0.1:4321/notes/one/",
        ]);
        seen.length = 0;
        await bombadil.entry(["--origin", "--seconds", "1"], opts);
        assert.deepStrictEqual(seen, ["http://127.0.0.1:4321/"]);
      } finally {
        console.log = old;
      }
    },
  );

  await t(
    "bootstrap reads a body, follows a redirect and rejects a bad status",
    async () => {
      const http = require("http");
      const server = http.createServer((req, res) => {
        if (req.url === "/redirect") {
          res.writeHead(302, { location: "/body" });
          return res.end();
        }
        if (req.url === "/body") return res.end("hello");
        res.writeHead(404);
        res.end("no");
      });
      await new Promise((r) =>
        server.listen(0, "127.0.0.1", () => r(undefined)),
      );
      const port = server.address().port;
      try {
        assert.strictEqual(
          (
            await bootstrap.get("http://127.0.0.1:" + port + "/body")
          ).toString(),
          "hello",
        );
        assert.strictEqual(
          (
            await bootstrap.get("http://127.0.0.1:" + port + "/redirect")
          ).toString(),
          "hello",
        );
        await assert.rejects(
          bootstrap.get("http://127.0.0.1:" + port + "/missing"),
          /404/,
        );
      } finally {
        server.closeAllConnections();
        server.close();
      }
      // The https side of the same function, answered by nothing: it has to fail, not hang.
      await assert.rejects(bootstrap.get("https://127.0.0.1:1/none"), /./);
    },
  );

  await t("bootstrap fetches bombadil once, pinned and checked", async () => {
    const root = tmp();
    const said = [];
    const o = {
      tools: path.join(root, ".tools"),
      say: (s) => said.push(s),
      get: () => Promise.resolve(Buffer.from("payload")),
    };
    const real = bootstrap.BOMBADIL.sha256;
    // The pinned digest is the real release's, so the test answers with what that digest is of.
    bootstrap.BOMBADIL.sha256 = bootstrap.sha256(Buffer.from("payload"));
    try {
      await bootstrap.ensureBombadil(o);
      const file = path.join(o.tools, "bin", "bombadil");
      assert.strictEqual(fs.readFileSync(file, "utf8"), "payload");
      assert.strictEqual(fs.statSync(file).mode & 0o777, 0o755);
      await bootstrap.ensureBombadil(o);
      assert.deepStrictEqual(said, ["fetched bombadil 0.9.0", "have bombadil"]);
      o.get = () => Promise.resolve(Buffer.from("tampered"));
      fs.rmSync(file);
      await assert.rejects(bootstrap.ensureBombadil(o), /checksum/);
      const was = Object.getOwnPropertyDescriptor(process, "platform");
      Object.defineProperty(process, "platform", {
        value: "darwin",
        configurable: true,
      });
      try {
        await assert.rejects(bootstrap.ensureBombadil(o), /linux-x64/);
      } finally {
        Object.defineProperty(process, "platform", was);
      }
    } finally {
      bootstrap.BOMBADIL.sha256 = real;
    }
  });
}

(async () => {
  // The runner's own failure path, run for real: a test that throws has to be counted and named,
  // or a check in this file that stopped working would look exactly like one that passed.
  {
    const log = console.log,
      said = [];
    console.log = (...a) => said.push(a.join(" "));
    const before = fail;
    await t("this failure is deliberate", () => {
      throw new Error("deliberate");
    });
    console.log = log;
    const named =
      fail === before + 1 &&
      said.some((l) => /^FAIL this failure is deliberate: deliberate$/.test(l));
    // The self check's own failure is counted without a branch: one when it was not named, none
    // when it was, so a green run never leaves the arm that fails this file to a coin toss.
    fail = before + Number(!named);
    console.log(
      "runner self check: a test that threw was counted and named: " + named,
    );
  }
  // ---------------------------------------------------------------- claim_reference_check.js

  /** A throwaway repository for the claim reference check: files written under one folder. */
  function claimRepo(files) {
    const dir = tmp("bendang-claim-");
    for (const [name, body] of Object.entries(files))
      write(path.join(dir, name), body);
    return dir;
  }
  const claimWhat = (findings) => findings.map((f) => f.what);
  /** A card that states everything, and one of each thing a card can stop saying. */
  const claimCard = (over) =>
    Object.assign(
      {
        head: "Claims (support 70 of 60):",
        key: "Make the case: -6 money, +8 support.",
        rows: [
          {
            label: "Press the claim on Medang",
            text: "Medang (Medang)needs strength 17, spends 6",
          },
        ],
        threshold: 60,
      },
      over || {},
    );
  const CLAIM_ONE = { name: "Medang", hold: 17, spend: 6 };
  const claimPress = (note) => ({ label: "Press the claim on Medang", note });
  const claimReader = (o) =>
    Object.assign(
      {
        read: () => claimCard(),
        claim: () => CLAIM_ONE,
        press: () =>
          claimPress(
            "Medang is held: the site joins the realm's towns (-6 strength, +1 town).",
          ),
      },
      o || {},
    );

  async function claimReferenceTests() {
    const claim = require("./claim_reference_check.js");

    await t(
      "claim_reference passes when the card and the press state all three",
      () => {
        assert.deepStrictEqual(claim.cardFrom(claimReader()), []);
      },
    );

    await t("claim_reference names a press card that did not open", () => {
      assert.deepStrictEqual(
        claimWhat(claim.cardFrom(claimReader({ read: () => null }))),
        ["card"],
      );
    });

    await t(
      "claim_reference names a card that drops the support needed",
      () => {
        const findings = claim.cardFrom(
          claimReader({ read: () => claimCard({ head: "Claims:" }) }),
        );
        assert.deepStrictEqual(claimWhat(findings), ["support"]);
        assert.match(findings[0].detail, /60/);
      },
    );

    await t("claim_reference names a modern era with no open claim", () => {
      assert.deepStrictEqual(
        claimWhat(claim.cardFrom(claimReader({ claim: () => null }))),
        ["claim"],
      );
    });

    await t("claim_reference names a row that drops the hold value", () => {
      const findings = claim.cardFrom(
        claimReader({
          read: () =>
            claimCard({ rows: [{ label: "Press", text: "Medang (Medang)" }] }),
        }),
      );
      assert.deepStrictEqual(claimWhat(findings), ["hold"]);
      assert.match(findings[0].detail, /hold value 17 for Medang/);
    });

    await t(
      "claim_reference names a row that states a strength other than the hold",
      () => {
        const findings = claim.cardFrom(
          claimReader({
            read: () =>
              claimCard({
                rows: [
                  { label: "Press", text: "Medang (Medang)needs strength 16" },
                ],
              }),
          }),
        );
        assert.deepStrictEqual(claimWhat(findings), ["hold"]);
        assert.match(findings[0].detail, /hold value 17 for Medang/);
      },
    );

    await t("claim_reference names a card with no press row at all", () => {
      const findings = claim.cardFrom(
        claimReader({ read: () => claimCard({ rows: [] }) }),
      );
      assert.deepStrictEqual(claimWhat(findings), ["hold"]);
      assert.match(findings[0].detail, /no row for it/);
    });

    await t(
      "claim_reference names a press that drops the strength spent",
      () => {
        const findings = claim.cardFrom(
          claimReader({
            press: () =>
              claimPress("Medang is held: the site joins the towns."),
          }),
        );
        assert.deepStrictEqual(claimWhat(findings), ["spend"]);
        assert.match(findings[0].detail, /6 strength it spends/);
      },
    );

    await t("claim_reference names a press that said nothing at all", () => {
      const findings = claim.cardFrom(claimReader({ press: () => null }));
      assert.deepStrictEqual(claimWhat(findings), ["spend"]);
      assert.match(findings[0].detail, /said nothing/);
    });

    await t("claim_reference puts the card half together and counts it", () => {
      const r = claim.main({
        card: () => claim.cardFrom(claimReader({ press: () => null })),
      });
      assert.strictEqual(r.error, null);
      assert.deepStrictEqual(claimWhat(r.findings), ["spend"]);
      assert.strictEqual(claim.report(r), 1);
    });

    await t("claim_reference answers clean when the card half holds", () => {
      const r = claim.main({ card: () => [] });
      assert.deepStrictEqual(r, { findings: [], error: null });
      assert.strictEqual(claim.report(r), 0);
    });

    await t("claim_reference reports a card half that threw", () => {
      const r = claim.main({
        card: () => {
          throw new Error("the page would not load");
        },
      });
      assert.match(
        r.error,
        /press card could not be opened: the page would not load/,
      );
      assert.strictEqual(claim.report(r), 1);
    });
  }

  async function borderRecordTests() {
    const border = require("./border_record_check.js");
    const root = path.join(__dirname, "..");
    const now = border.recordFrom(root);
    const clone = () => JSON.parse(JSON.stringify(now));
    await t(
      "border record recomputes the real map and catches a same-size move",
      () => {
        assert.deepStrictEqual(border.main({ root, now }).findings, []);
        const changed = clone();
        changed.years[400].withLayer.kutai[0] = -1;
        assert.match(border.figureFindings(changed, now)[0].detail, /400/);
        // And it names the realm that moved, not only the year: the reader should not have to run
        // the experiment the check has already run.
        assert.match(border.figureFindings(changed, now)[0].detail, /kutai/);
        delete changed.years[400];
        assert.match(border.figureFindings(changed, now)[0].detail, /400/);
      },
    );
    await t(
      "held ground closes the outside of exactly the recorded hexes",
      () => {
        const ctx = border.mapContext(root);
        ctx.recorded = now.years;
        const result = require("node:vm").runInContext(
          `(() => {
        let checked = 0;
        for (const {withLayer, withoutLayer} of Object.values(recorded)) {
          for (const held of [withLayer, withoutLayer]) for (const hexes of Object.values(held)) {
            const rings = heldOutline(hexes);
            let twiceArea = 0;
            const edges = new Set();
            for (const ring of rings) {
              if (ring[0].join() !== ring.at(-1).join()) throw new Error("open outline");
              for (let i = 1; i < ring.length; i++) {
                const [x,y] = ring[i-1], [u,v] = ring[i];
                const key = [ring[i-1].join(), ring[i].join()].sort().join(":");
                if (edges.has(key)) throw new Error("inside edge drawn");
                edges.add(key);
                twiceArea += x*v-y*u;
              }
            }
            if (twiceArea !== 12*hexes.length) throw new Error("area changed");
            if (edges.size < 6 || edges.size > 6*hexes.length) throw new Error("invalid perimeter");
            checked++;
          }
        }
        return checked;
      })()`,
          ctx,
        );
        assert.ok(result > 0);
      },
    );
    await t(
      "border record catches a changed yield and a changed holder rule",
      () => {
        const changed = clone();
        changed.game.trials[0].withLayer.townYield[0]++;
        assert.equal(border.figureFindings(changed, now)[0].what, "game");
        changed.game.trials[0].withLayer.townYield[0] =
          now.game.trials[0].withLayer.townYield[0];
        changed.game.values.holdCap++;
        assert.equal(border.figureFindings(changed, now)[0].what, "game");
      },
    );
    await t("border record reports drift in source and rules", () => {
      const changed = clone();
      changed.source.from = 600;
      changed.rules.capHops++;
      assert.deepStrictEqual(
        border.figureFindings(changed, now).map((f) => f.what),
        ["source", "rule"],
      );
      assert.equal(border.figureFindings(null, now)[0].what, "record");
    });
    await t(
      "border attribution cannot borrow the hash or release from another credit",
      () => {
        const dir = claimRepo({
          "site/details/index.html": `<li>${now.source.release} ${now.source.sha256}</li><li id="border-credit">600 to 2024</li>`,
          "docs/borders-notice.md": "600 to 2024",
        });
        assert.deepStrictEqual(
          border.attributionFindings(dir, now).map((f) => f.what),
          ["hash", "release", "span", "notice"],
        );
        assert.equal(
          border.attributionFindings(tmp("bendang-border-"), now)[0].what,
          "details",
        );
        assert.match(border.main({ root: dir }).error, /could not be read/);
      },
    );
    // The credit Details keeps and the figures the notice holds, in the shape the real pair has, so
    // the tests below can move one of them instead of moving the tree.
    const credit = `<table><li id="border-credit">Natural Earth ${now.source.release}, see docs/borders-notice.md</table>`;
    const notice = `${now.source.sha256}\n${now.source.from} to ${now.source.to}\n`;
    await t(
      "border record reads a record that is not there, or is not JSON",
      () => {
        assert.strictEqual(
          border.readRecord().source.release,
          now.source.release,
        );
        const dir = tmp("bendang-border-");
        assert.strictEqual(
          border.readRecord(path.join(dir, "absent.json")),
          null,
        );
        const bad = path.join(dir, "bad.json");
        write(bad, "{not json");
        assert.strictEqual(border.readRecord(bad), null);
        const good = path.join(dir, "good.json");
        write(good, JSON.stringify(now));
        // The figures come out of the map's own context, so they are compared as the text a record
        // carries rather than by the realm that made them.
        assert.strictEqual(
          JSON.stringify(border.readRecord(good)),
          JSON.stringify(now),
        );
      },
    );
    await t("border record compares a record that says nothing at all", () => {
      assert.deepStrictEqual(
        border.figureFindings({}, now).map((f) => f.what),
        [
          ...Array(4).fill("source"),
          ...Array(Object.keys(now.rules).length).fill("rule"),
          ...Array(Object.keys(now.years).length).fill("figure"),
          "game",
        ],
      );
    });
    await t(
      "border record holds a credit that names nothing to the notice",
      () => {
        const bare = claimRepo({
          "site/details/index.html": "<p>no credit here</p>",
          "docs/borders-notice.md": notice,
        });
        assert.deepStrictEqual(
          border.attributionFindings(bare, now).map((f) => f.what),
          ["release", "notice"],
        );
        const noNotice = claimRepo({ "site/details/index.html": credit });
        assert.deepStrictEqual(
          border.attributionFindings(noNotice, now).map((f) => f.what),
          ["hash", "span", "notice"],
        );
        const both = claimRepo({
          "site/details/index.html": credit,
          "docs/borders-notice.md": notice,
        });
        assert.deepStrictEqual(border.attributionFindings(both, now), []);
      },
    );
    await t("border record takes the record from the tree it is given", () => {
      const dir = claimRepo({
        "site/details/index.html": credit,
        "docs/borders-notice.md": notice,
        "tools/border_record.json": JSON.stringify(now),
      });
      assert.deepStrictEqual(border.main({ root: dir, now }), {
        findings: [],
        error: null,
      });
      write(path.join(dir, "tools/border_record.json"), "{not json");
      assert.deepStrictEqual(
        border.main({ root: dir, now }).findings.map((f) => f.what),
        ["record"],
      );
    });
    await t("border record reports a figure it cannot compare", () => {
      const r = border.main({
        root: tmp("bendang-border-"),
        now: {},
        record: {},
      });
      assert.match(r.error, /Cannot read/);
      assert.deepStrictEqual(r.findings, []);
    });
    await t("border record answers over this tree when given no root", () => {
      const rec = border.readRecord();
      assert.deepStrictEqual(border.main({ now: rec, record: rec }), {
        findings: [],
        error: null,
      });
    });
    await t("border record's report names each finding and exits one", () => {
      const said = [];
      const log = console.log,
        err = console.error;
      console.log = (m) => said.push(m);
      console.error = (m) => said.push(m);
      try {
        assert.strictEqual(
          border.report({
            findings: [{ what: "hash", detail: "the notice says nothing" }],
            error: null,
          }),
          1,
        );
        assert.deepStrictEqual(said, [
          "  hash: the notice says nothing",
          "1 figure(s) and attribution(s) disagree with the record",
        ]);
        said.length = 0;
        assert.strictEqual(border.report({ findings: [], error: null }), 0);
        assert.deepStrictEqual(said, [
          "the record matches the map, the source and the rules",
        ]);
        said.length = 0;
        assert.strictEqual(
          border.report({ findings: [], error: "the map would not load" }),
          1,
        );
        assert.deepStrictEqual(said, [
          "border record check: the map would not load",
        ]);
      } finally {
        console.log = log;
        console.error = err;
      }
    });
    await t("border record's command line sets its exit code", () => {
      const log = console.log,
        err = console.error;
      console.log = (l) => void l;
      console.error = (l) => void l;
      try {
        const rec = border.readRecord();
        assert.strictEqual(border.cli({ now: rec, record: rec }), 0);
        assert.strictEqual(border.cli({ root: tmp("bendang-border-") }), 1);
        assert.strictEqual(process.exitCode, 1);
      } finally {
        console.log = log;
        console.error = err;
        process.exitCode = 0;
      }
    });
    await t("border record writes the record the tree keeps", () => {
      const out = path.join(tmp("bendang-border-"), "written.json");
      assert.strictEqual(border.recordAt(["--record"]), border.RECORD);
      assert.strictEqual(border.recordAt(["--record", "--out", out]), out);
      const ran = spawnSync(
        process.execPath,
        [
          path.join(__dirname, "border_record_check.js"),
          "--record",
          "--out",
          out,
        ],
        { encoding: "utf8" },
      );
      assert.strictEqual(ran.status, 0, ran.stderr);
      assert.deepStrictEqual(
        JSON.parse(fs.readFileSync(out, "utf8")),
        border.readRecord(),
      );
      assert.match(ran.stdout, /written from the map, \d+ changes/);
    });
  }

  /**
   * The test groups, by the name --only takes. A group is one checker's tests, so a run of one
   * checker's tests costs its own seconds rather than every checker's: that is what makes it a
   * usable runner for the mutation check, which needs one quick run per planted fault.
   */
  // ---------------------------------------------------------------- module_map.js

  async function moduleMapTests() {
    const fixture = () => {
      const dir = tmp();
      write(
        path.join(dir, "a.js"),
        "const X = 1;\nfunction ax() { return X + Y + SHARED + Math.max(1, 2); }\n",
      );
      write(path.join(dir, "b.js"), "function Y() {}\nconst SHARED = 1;\n");
      write(
        path.join(dir, "c.js"),
        "const SHARED = 2;\nwindow.cGlob = 1;\nfunction readIt() { return cGlob; }\n",
      );
      write(path.join(dir, "d.js"), "var z = inlineName;\n");
      write(path.join(dir, "_skipped.js"), "function ignored() {}\n");
      write(path.join(dir, "notes.txt"), "not a script\n");
      write(
        path.join(dir, "index.html"),
        '<script src="a.js"></script><script>var inlineName = 1;</script>\n',
      );
      return dir;
    };

    await t(
      "module_map reads each script's own names and the names it takes",
      async () => {
        const map = moduleMap.build(fixture());
        assert.deepStrictEqual(Object.keys(map).sort(), [
          "a.js",
          "b.js",
          "c.js",
          "d.js",
        ]);
        assert.deepStrictEqual(map["a.js"].declares, ["X", "ax"]);
        assert.deepStrictEqual(map["a.js"].reads, {
          SHARED: ["b.js", "c.js"],
          Y: "b.js",
        });
        assert.deepStrictEqual(map["d.js"].reads, { inlineName: "index.html" });
      },
    );

    await t(
      "module_map lists two shared names in the order a reader expects",
      () => {
        // Two names shared by the same two files: the list is sorted by name, so a reader can find
        // the one they are looking for without reading both.
        const map = {
          "a.js": { declares: ["ZETA", "ALPHA", "MU"], reads: {} },
          "b.js": { declares: ["ALPHA", "ZETA", "MU"], reads: {} },
        };
        assert.deepStrictEqual(Object.keys(moduleMap.shared(map)), [
          "ALPHA",
          "MU",
          "ZETA",
        ]);
      },
    );

    await t(
      "module_map leaves a host global out and names the shared ones",
      async () => {
        const map = moduleMap.build(fixture());
        assert.strictEqual(map["a.js"].reads.Math, undefined);
        assert.deepStrictEqual(moduleMap.shared(map), {
          SHARED: ["b.js", "c.js"],
        });
        assert.deepStrictEqual(moduleMap.edges(map)["a.js"], ["b.js", "c.js"]);
        assert.deepStrictEqual(moduleMap.edges(map)["b.js"], []);
        assert.match(moduleMap.summary(map), /^4 scripts, 3 edges, 1 names/);
        assert.match(
          moduleMap.summary(map),
          /SHARED is declared by b\.js and c\.js/,
        );
      },
    );

    await t("module_map names every difference it can find", async () => {
      const committed = {
        "a.js": { declares: ["X"], reads: { Y: "b.js", Z: "c.js" } },
        "gone.js": { declares: [], reads: {} },
      };
      const computed = {
        "a.js": { declares: ["ax"], reads: { Y: "c.js", W: "d.js" } },
        "new.js": { declares: [], reads: {} },
      };
      const diffs = moduleMap.differences(committed, computed);
      assert.deepStrictEqual(diffs, [
        "a.js declares ax",
        "a.js no longer declares X",
        'a.js reads Y from "c.js", the map says "b.js"',
        "a.js reads W from d.js",
        "a.js no longer reads Z",
        "gone.js is gone",
        "new.js is new",
      ]);
    });

    await t(
      "module_map writes the map, then checks it, then refuses a stale one",
      async () => {
        const dir = fixture();
        const mapPath = path.join(dir, "module_map.json");
        const wrote = moduleMap.main({
          site: dir,
          map: mapPath,
          args: ["--write"],
        });
        assert.strictEqual(wrote.written, true);
        assert.match(wrote.text, /^wrote 4$/);
        const checked = moduleMap.main({
          site: dir,
          map: mapPath,
          args: ["--check"],
        });
        assert.deepStrictEqual(checked.diffs, []);
        assert.match(checked.text, /^the map matches 4 scripts$/);
        write(path.join(dir, "a.js"), "const X = 2;\n");
        const stale = moduleMap.main({
          args: ["--site", dir, "--map", mapPath, "--check"],
        });
        assert.ok(
          stale.diffs.includes("a.js no longer declares ax"),
          stale.diffs,
        );
        assert.match(stale.text, /^the map is out of date:/);
      },
    );

    await t(
      "module_map prints the summary when it is asked for nothing else",
      async () => {
        const said = moduleMap.main({
          site: fixture(),
          map: "/nonexistent.json",
        });
        assert.strictEqual(said.written, false);
        assert.match(said.text, /scripts, \d+ edges/);
      },
    );

    await t(
      "module_map sets the exit code from what the check found",
      async () => {
        const dir = fixture();
        const mapPath = path.join(dir, "module_map.json");
        const run = () =>
          spawnSync(
            process.execPath,
            [
              path.join(__dirname, "module_map.js"),
              "--check",
              "--site",
              dir,
              "--map",
              mapPath,
            ],
            { encoding: "utf8" },
          );
        assert.strictEqual(
          spawnSync(
            process.execPath,
            [
              path.join(__dirname, "module_map.js"),
              "--write",
              "--site",
              dir,
              "--map",
              mapPath,
            ],
            { encoding: "utf8" },
          ).status,
          0,
        );
        const good = run();
        assert.strictEqual(good.status, 0, good.stdout + good.stderr);
        assert.match(good.stdout, /the map matches 4 scripts/);
        write(path.join(dir, "b.js"), "function Y() {}\n");
        const bad = run();
        assert.strictEqual(bad.status, 1);
        assert.match(bad.stdout, /b\.js no longer declares SHARED/);
      },
    );
  }

  // ---------------------------------------------------------------- module_host.js

  async function moduleHostTests() {
    const { JSDOM } = require("jsdom");
    const site = () => {
      const dir = tmp();
      write(
        path.join(dir, "a.js"),
        "// a\nconst A = 1;\nlet counter = 0;\nfunction bump() {\n  counter++;\n}\nexport { A, counter, bump };\n",
      );
      write(
        path.join(dir, "b.js"),
        '// b\nimport { counter, bump } from "./a.js";\nfunction g() {\n  bump();\n  return counter;\n}\nexport { g };\n',
      );
      write(
        path.join(dir, "c.js"),
        '// c\nimport { d } from "./d.js";\nfunction c() {\n  return "c" + d();\n}\nexport { c };\n',
      );
      write(
        path.join(dir, "d.js"),
        '// d\nimport { c } from "./c.js";\nfunction d() {\n  return "d";\n}\nexport { d };\n',
      );
      write(path.join(dir, "side.js"), '// side\nimport "./a.js";\n');
      write(
        path.join(dir, "boom.js"),
        "// boom\nthrow new Error('boom');\nexport { };\n",
      );
      return dir;
    };
    const window = () => {
      const dom = new JSDOM("<!doctype html><html><body></body></html>", {
        runScripts: "dangerously",
      });
      return { dom, win: dom.window, ctx: dom.getInternalVMContext() };
    };

    await t(
      "module_host reads the import and export lines it is given",
      async () => {
        const code =
          '// x\nimport { a, b } from "./one.js";\nimport "./two.js";\nconst z = 1;\nexport { z, a };\n';
        assert.deepStrictEqual(moduleHost.importsOf(code), [
          { names: ["a", "b"], from: "one.js" },
          { names: [], from: "two.js" },
        ]);
        assert.deepStrictEqual(moduleHost.exportsOf(code), {
          line: 4,
          names: ["z", "a"],
        });
        assert.deepStrictEqual(moduleHost.exportsOf("const q = 1;\n"), {
          line: -1,
          names: [],
        });
        assert.deepStrictEqual(moduleHost.importsOf("const q = 1;\n"), []);
      },
    );

    await t(
      "module_host.source leaves a classic file alone and cleans a module",
      async () => {
        const dir = site();
        assert.match(
          moduleHost.source(path.join(dir, "boom.js")),
          /^\/\/ boom$/m,
        );
        assert.strictEqual(
          moduleHost.source(path.join(dir, "a.js")).split("\n").length,
          fs.readFileSync(path.join(dir, "a.js"), "utf8").split("\n").length,
        );
      },
    );

    await t("module_host rewrites one line for one line", async () => {
      const code = fs.readFileSync(path.join(site(), "b.js"), "utf8");
      const out = moduleHost.rewritten(code);
      assert.strictEqual(out.split("\n").length, code.split("\n").length);
      assert.match(out, /^\/\/ imports counter, bump from a\.js$/m);
      assert.match(out, /^\/\/ exports g$/m);
      const bare = moduleHost.rewritten('import "./a.js";\n');
      assert.strictEqual(bare, "// imports a.js\n");
    });

    await t(
      "module_host runs a graph in the order its imports give",
      async () => {
        const { win, ctx } = window();
        const errors = [];
        const r = moduleHost.host({
          win,
          ctx,
          site: site(),
          entries: ["b.js"],
          errors,
        });
        assert.deepStrictEqual(r.loaded, ["a.js", "b.js"]);
        assert.deepStrictEqual(errors, []);
        assert.strictEqual(win.g(), 1);
        assert.strictEqual(win.g(), 2);
      },
    );

    await t(
      "module_host survives a cycle, because both files share one scope",
      async () => {
        const { win, ctx } = window();
        const errors = [];
        moduleHost.host({ win, ctx, site: site(), entries: ["c.js"], errors });
        assert.strictEqual(win.c(), "cd");
        assert.deepStrictEqual(errors, []);
      },
    );

    await t(
      "module_host loads a bare import for its side effects",
      async () => {
        const { win, ctx } = window();
        const errors = [];
        const r = moduleHost.host({
          win,
          ctx,
          site: site(),
          entries: ["side.js"],
          errors,
        });
        assert.deepStrictEqual(r.loaded, ["a.js", "side.js"]);
      },
    );

    await t(
      "module_host records a throw and a missing file against the file",
      async () => {
        const { win, ctx } = window();
        const errors = [];
        const r = moduleHost.host({
          win,
          ctx,
          site: site(),
          entries: ["boom.js", "gone.js"],
          errors,
          where: "?check=x",
        });
        assert.deepStrictEqual(r.loaded, []);
        assert.strictEqual(errors.length, 2);
        assert.match(errors[0], /^\?check=x boom\.js: boom$/);
        assert.match(errors[1], /^\?check=x gone\.js: ENOENT/);
      },
    );

    await t(
      "module_host answers a page with no module tags with nothing loaded",
      async () => {
        const { win, ctx } = window();
        const r = moduleHost.host({ win, ctx, site: site(), entries: [] });
        assert.deepStrictEqual(r.loaded, []);
      },
    );
  }

  function groups() {
    return [
      ["bootstrap", bootstrapTests],
      ["lint_globals", lintGlobalsTests],
      ["script_order", scriptOrderTests],
      ["drift", driftTests],
      ["harness", harnessTests],
      ["budget", budgetTests],
      ["golden", goldenTests],
      ["card_audit", cardAuditTests],
      ["world_tiles", worldTilesTests],
      ["world_move", worldMoveTests],
      ["world_rules", worldRulesTests],
      ["module_map", moduleMapTests],
      ["module_host", moduleHostTests],
      ["core_sim", coreSimTests],
      ["fake_alarm", fakeAlarmTests],
      ["sweep", sweepTests],
      ["check_types", checkTypesTests],
      ["spell", spellCheckTests],
      ["licences", licenceCheckTests],
      ["dead_code", deadCodeTests],
      ["pii", piiTests],
      ["audit", auditTests],
      ["a11y", a11yTests],
      ["visual", visualTests],
      ["claim_reference", claimReferenceTests],
      ["border_record", borderRecordTests],
      ["page_weight", pageWeightTests],
      ["anchors", anchorTests],
      ["history_deps", historyDepTests],
      ["history_gate", historyGateTests],
      ["mutation", mutationTests],
      ["bombadil", bombadilTests],
    ];
  }

  /** The one group --only names, or nothing for a run of every group. */
  function onlyGroup() {
    const i = process.argv.indexOf("--only");
    return i === -1 ? null : process.argv[i + 1];
  }

  const only = onlyGroup();
  try {
    for (const [name, run] of groups()) if (!only || only === name) await run();
  } finally {
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(pass + " passed, " + fail + " failed");
  process.exitCode = Math.min(fail, 1);
})();
