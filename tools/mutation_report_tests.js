#!/usr/bin/env node
// The tests for tools/mutation_report.js, which turns the weekly mutation run's report into the
// tracking issue. It is the step that decides whether a reader is told the truth about a score,
// so each of its answers is asked for here: a clean run, a run with a gap, a survivor on a line
// that the first weekly run explained away as equivalent, and a mutant kind the groups have
// never seen.
//
// Run: node tools/mutation_report_tests.js
const assert = require("assert"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawnSync } = require("child_process"),
  {
    buildBody,
    summary,
    count,
    survivors,
    groupOf,
  } = require("./mutation_report.js");

let pass = 0,
  fail = 0;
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

/** A mutant as Stryker writes one. */
const mutant = (line, mutatorName, replacement, status) => ({
  mutatorName,
  replacement,
  status,
  location: { start: { line, column: 5 }, end: { line, column: 9 } },
});
/** A report with one file in it. */
const report = (mutants) => ({ files: { "site/save-text.js": { mutants } } });

t("a run that caught everything says so, and counts nothing as a gap", () => {
  const r = report([
    mutant(1, "EqualityOperator", "a <= b", "Killed"),
    mutant(2, "StringLiteral", '""', "Killed"),
  ]);
  assert.deepStrictEqual(count(r.files["site/save-text.js"].mutants), {
    total: 2,
    killed: 2,
    survived: 0,
    timeout: 0,
    other: 0,
    caught: 2,
    score: 100,
  });
  const { body, gaps } = buildBody(r, { date: "2026-12-21" });
  assert.strictEqual(gaps, 0, "a caught mutant was counted as a gap");
  assert.ok(
    body.includes("Nothing survived this week"),
    "a clean run did not say it was clean",
  );
  assert.ok(body.includes("100.00%"), "a clean run did not show its score");
});

t(
  "a survivor nobody explained is a gap, filed under what its mutator means",
  () => {
    const r = report([
      mutant(31, "EqualityOperator", "c.hex <= 0", "Survived"),
      mutant(56, "StringLiteral", '""', "Survived"),
    ]);
    const { body, gaps } = buildBody(r, { date: "2026-12-21" });
    assert.strictEqual(
      gaps,
      2,
      "the two survivors were not both counted as gaps",
    );
    assert.ok(
      body.includes("#### A boundary nothing tests (1)"),
      "the comparison survivor was not filed as a boundary",
    );
    assert.ok(
      body.includes("#### Words nothing reads (1)"),
      "the message survivor was not filed as words",
    );
    assert.ok(
      body.includes("`site/save-text.js:31`"),
      "the issue does not say where the survivor is",
    );
  },
);

t("every survivor is a gap, with no list of exceptions to hide behind", () => {
  const r = report([
    mutant(10, "ConditionalExpression", "true", "Survived"),
    mutant(37, "ConditionalExpression", "false", "Survived"),
  ]);
  const { body, gaps } = buildBody(r, { date: "2026-12-21" });
  assert.strictEqual(
    gaps,
    2,
    "a survivor was filed as something other than a gap",
  );
  assert.ok(
    body.includes("#### A test that would pass whatever the rule says (2)"),
    "the survivors were not filed under what their mutator means",
  );
  assert.ok(
    !body.includes("Known equivalent mutants"),
    "the issue still offers an equivalent-mutant heading",
  );
});

t("survivors are listed with where they are and what they became", () => {
  const s = survivors([
    mutant(37, "LogicalOperator", "a && b", "Survived"),
    mutant(38, "LogicalOperator", "a || b", "Killed"),
  ]);
  assert.deepStrictEqual(s, [
    { line: 37, column: 5, mutator: "LogicalOperator", replacement: "a && b" },
  ]);
});

t(
  "a mutant kind the groups have not named is listed rather than misfiled",
  () => {
    const g = groupOf("RegexLiteral");
    assert.ok(
      g.title.includes("has not named yet"),
      "an unknown mutator was filed under a heading that would say the wrong thing",
    );
  },
);

t(
  "a run that could not finish is counted apart from one that caught something",
  () => {
    const r = report([
      mutant(1, "EqualityOperator", "a < b", "Timeout"),
      mutant(2, "EqualityOperator", "a > b", "RuntimeError"),
    ]);
    const c = count(r.files["site/save-text.js"].mutants);
    assert.strictEqual(c.caught, 1, "a timeout was not counted as caught");
    assert.strictEqual(
      c.other,
      1,
      "a mutant that could not run was counted as caught",
    );
    assert.strictEqual(
      c.score,
      50,
      "the score counted a mutant that never ran",
    );
  },
);

t(
  "the one line the workflow log carries names the file, its score and its counts",
  () => {
    const r = report([
      mutant(1, "EqualityOperator", "a < b", "Killed"),
      mutant(2, "StringLiteral", '""', "Survived"),
    ]);
    assert.strictEqual(
      summary(r),
      "site/save-text.js: 50.00% (1/2 caught)",
      "the summary line does not say what the run found",
    );
  },
);

t("an empty report scores nothing rather than dividing by zero", () => {
  const c = count([]);
  assert.strictEqual(
    c.score,
    100,
    "an empty run scored something other than 100",
  );
  assert.strictEqual(c.total, 0, "an empty run counted mutants");
});

t("a body built with no meta dates itself and names no run", () => {
  const body = buildBody(
    report([mutant(1, "BooleanLiteral", "true", "Survived")]),
  );
  assert.ok(
    /^## Mutation run, \d{4}-\d{2}-\d{2}$/m.test(body.body),
    "a body with no meta does not carry today's date",
  );
  assert.ok(!/Workflow run/.test(body.body), "a body with no run names one");
});

t("a body for a file the notes do not describe, and one with a run url", () => {
  const other = { files: { "site/other.js": { mutants: [] } } };
  const body = buildBody(other, {
    date: "2026-12-27",
    runUrl: "https://example.test/run/1",
  });
  assert.ok(
    body.body.includes("- Module: `site/other.js`\n"),
    "a file with no note does not fall back to its path alone",
  );
  assert.ok(
    body.body.includes("- Workflow run: https://example.test/run/1"),
    "the run url is not in the body",
  );
});

t(
  "the tool writes the body where it is told, and refuses a report that is not there",
  () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-report-"));
    const from = path.join(dir, "mutation.json");
    const out = path.join(dir, "issue.md");
    fs.writeFileSync(
      from,
      JSON.stringify(report([mutant(1, "BooleanLiteral", "true", "Survived")])),
    );
    const ran = spawnSync(
      process.execPath,
      [
        path.join(__dirname, "mutation_report.js"),
        "--report",
        from,
        "--out",
        out,
      ],
      { encoding: "utf8" },
    );
    assert.strictEqual(ran.status, 0, "the run failed: " + ran.stderr);
    assert.ok(
      fs.readFileSync(out, "utf8").includes("## Mutation run,"),
      "the body was not written where it was told",
    );
    assert.ok(
      /% \(\d+\/\d+ caught\)/.test(ran.stdout),
      "the run printed no summary",
    );
    const missing = spawnSync(
      process.execPath,
      [
        path.join(__dirname, "mutation_report.js"),
        "--report",
        path.join(dir, "gone.json"),
        "--out",
        out,
      ],
      { encoding: "utf8" },
    );
    assert.strictEqual(
      missing.status,
      1,
      "a report that is not there did not fail",
    );
    fs.rmSync(dir, { recursive: true, force: true });
  },
);

console.log(pass + " passed, " + fail + " failed");
process.exit(Math.min(fail, 1));
