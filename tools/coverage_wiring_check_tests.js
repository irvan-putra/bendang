#!/usr/bin/env node
// The coverage wiring check's own tests: the loop forms both scripts use, the flags that do not
// change what runs, the commands that measure nothing, and a command that is in one script and not
// the other. Run: node tools/coverage_wiring_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { failureArms, quiet, runner } = require("./test_common.js");
const wiring = require("./coverage_wiring_check.js");

const { counts, t, finish } = runner();

/** The two scripts a case is about, written into a folder of their own. */
const pair = async (local, shards, fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coverage-wiring-"));
  try {
    const l = path.join(dir, "coverage.sh");
    const s = path.join(dir, "coverage_part.sh");
    fs.writeFileSync(l, local);
    fs.writeFileSync(s, shards);
    return await fn({ local: l, shards: s });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

(async () => {
  await t("this repository's two scripts agree", () => {
    assert.deepStrictEqual(wiring.main().findings, []);
  });

  await t(
    "a command the shards do not run is named, with its line",
    async () => {
      const r = await pair(
        "node tools/one.js\n# a comment\nnode tools/two.js\n",
        "node tools/one.js\n",
        (o) => wiring.main(o),
      );
      assert.deepStrictEqual(r.findings, [
        {
          file: "tools/coverage.sh",
          line: 3,
          kind: "not in the shards",
          value: "node tools/two.js",
        },
      ]);
    },
  );

  await t("a slice may run more than the laptop run", async () => {
    const r = await pair(
      "node tools/one.js\n",
      "node tools/one.js\nnode tools/extra.js\n",
      (o) => wiring.main(o),
    );
    assert.deepStrictEqual(r.findings, []);
  });

  await t(
    "a loop is compared one run at a time, so one name can be missing",
    async () => {
      const r = await pair(
        'for tool in one two; do\n  node "tools/$tool.js"\n  node "tools/$tool.js" --self-test\ndone\n',
        'for tool in one two; do\n  node "tools/$tool.js"\ndone\n',
        (o) => wiring.main(o),
      );
      assert.deepStrictEqual(
        r.findings.map((f) => f.value),
        ['node "tools/one.js" --self-test', 'node "tools/two.js" --self-test'],
      );
    },
  );

  await t("a loop written on one line is compared the same way", async () => {
    const r = await pair(
      "for group in main page; do node tools/page_harness.js --only=$group; done\n",
      "node tools/page_harness.js --only=main\n",
      (o) => wiring.main(o),
    );
    assert.deepStrictEqual(
      r.findings.map((f) => f.value),
      ["node tools/page_harness.js --only=page"],
    );
  });

  await t(
    "a continuation line is one command, on the line it starts",
    async () => {
      const r = await pair("node tools/one.js \\\n  --flag\n", "", (o) =>
        wiring.main(o),
      );
      assert.deepStrictEqual(r.findings, [
        {
          file: "tools/coverage.sh",
          line: 1,
          kind: "not in the shards",
          value: "node tools/one.js --flag",
        },
      ]);
    },
  );

  await t(
    "a script that ends on a continuation still has its last command",
    () => {
      assert.deepStrictEqual(wiring.commands("node tools/one.js \\\n"), [
        { line: 1, text: "node tools/one.js" },
      ]);
    },
  );

  await t("the flags that do not change what runs are taken off", () => {
    for (const same of [
      "node --expose-gc tools/playthrough_check.js",
      "node --max-old-space-size=4096 tools/page_harness.js --only=main",
      "node tools/page_smoke_check.js --list > /dev/null",
      "sh tools/run.sh node tools/visual_check.js",
      "if node tools/property_tests.js --self-test-blind; then",
      "harness-main) node tools/page_harness.js --only=main ;;",
    ])
      assert.strictEqual(
        wiring.normal(same).replace(/ --only=main$/, ""),
        same.includes("page_harness")
          ? "node tools/page_harness.js"
          : wiring.normal(same),
        same,
      );
    assert.strictEqual(
      wiring.normal("node --expose-gc tools/playthrough_check.js"),
      "node tools/playthrough_check.js",
    );
    assert.strictEqual(
      wiring.normal("node --max-old-space-size=4096 tools/page_harness.js"),
      "node tools/page_harness.js",
    );
    assert.strictEqual(
      wiring.normal("node tools/page_smoke_check.js --list > /dev/null"),
      "node tools/page_smoke_check.js --list",
    );
    assert.strictEqual(
      wiring.normal("sh tools/run.sh node tools/visual_check.js"),
      "node tools/visual_check.js",
    );
    assert.strictEqual(
      wiring.normal("if node tools/property_tests.js --self-test-blind; then"),
      "node tools/property_tests.js --self-test-blind",
    );
    assert.strictEqual(
      wiring.normal("harness-main) node tools/page_harness.js --only=main ;;"),
      "node tools/page_harness.js --only=main",
    );
  });

  await t("what measures nothing is not compared", async () => {
    const r = await pair(
      "export COVER=1 NODE_V8_COVERAGE=coverage/tmp\nrm -rf coverage/tmp\nc8 report --reporter=text\nbash tools/coverage_gate.sh\n",
      "",
      (o) => wiring.main(o),
    );
    assert.deepStrictEqual(r.findings, []);
  });

  await t("a script that cannot be read is a failure, not a pass", async () => {
    assert.throws(
      () =>
        wiring.main({ local: "/tmp/no-such-coverage.sh", shards: "/tmp/x.sh" }),
      /ENOENT/,
    );
  });

  await t("the report names the command, and fails the run", async () => {
    const found = await pair("node tools/two.js\n", "", (o) => wiring.main(o));
    const { code, said } = await quiet(async () => wiring.report(found));
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said.slice(0, 1), [
      "tools/coverage.sh:1: not in the shards: node tools/two.js",
    ]);
    assert.match(
      said[1],
      /^1 command the shards do not run, of [0-9]+ in tools\/coverage\.sh$/,
    );
  });

  await t("a clean run says how many commands were compared", async () => {
    const { code, said } = await quiet(async () =>
      wiring.report({ files: 2, findings: [], error: null }),
    );
    assert.strictEqual(code, 0);
    assert.match(
      said[0],
      /^0 commands the shards do not run, of [0-9]+ in tools\/coverage\.sh$/,
    );
  });

  await t(
    "a script that could not be read is reported, not passed",
    async () => {
      const { code, said } = await quiet(async () =>
        wiring.report({
          files: 0,
          findings: [],
          error: "tools/coverage.sh could not be read",
        }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "coverage wiring: tools/coverage.sh could not be read",
      ]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  // The command that loads tools/unit_tests.vitest.mjs. It starts with npx, and while this check
  // could not see that shape it reported no drift at all while the file read 0 of 43 in CI
  // (28 December 2026). These two cases fail if the matcher loses it again.
  await t("a runner command the shards do not run is named", async () => {
    const r = await pair(
      "npx vitest run --config vitest.config.mjs\n",
      "",
      (o) => wiring.main(o),
    );
    assert.deepStrictEqual(r.findings, [
      {
        file: "tools/coverage.sh",
        line: 1,
        kind: "not in the shards",
        value: "npx vitest run --config vitest.config.mjs",
      },
    ]);
  });

  await t("a runner command in both scripts agrees", async () => {
    const r = await pair(
      "npx vitest run --config vitest.config.mjs\n",
      "npx vitest run --config vitest.config.mjs\n",
      (o) => wiring.main(o),
    );
    assert.deepStrictEqual(r.findings, []);
  });

  // The check as a program: its command-line entry is the line the gate read at 97 per cent of
  // branches, because nothing ran the file the way CI runs it (28 December 2026).
  await t(
    "the check answers on the command line when it is run as a program",
    () => {
      const run = spawnSync(
        process.execPath,
        ["tools/coverage_wiring_check.js"],
        {
          cwd: path.join(__dirname, ".."),
          encoding: "utf8",
        },
      );
      assert.strictEqual(run.status, 0, run.stdout + run.stderr);
      assert.match(
        run.stdout,
        /commands? the shards do not run, of [0-9]+ in tools\/coverage\.sh/,
      );
    },
  );

  await failureArms(t, counts);

  finish();
})();
