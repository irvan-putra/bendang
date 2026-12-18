#!/usr/bin/env node
// The body of the weekly mutation run's tracking issue, built from Stryker's own JSON report.
//
// Stryker says which mutants survived; this says what they mean. A list of mutant ids and
// columns is a thing nobody reads twice, so the survivors are grouped by the mistake each one
// stands for, and each group says in a sentence what a test is missing. Two kinds of survivor
// are worth telling apart and the issue separates them:
//
//   - a test that does not pin the rule, which is a gap somebody should close;
//   - an equivalent mutant, where nothing a save can carry tells the mutant from the real line,
//     so no test can catch it and the score cannot reach 100. They are named one by one rather
//     than hidden, because a number nobody can explain is a number nobody trusts.
//
// The equivalents are keyed by file and line: when the code moves they stop matching, the
// mutants they covered show up as gaps again, and a person looks. That is the safe direction to
// be wrong in.
//
// Run: node tools/mutation_report.js
//      node tools/mutation_report.js --report reports/mutation/mutation.json --out /tmp/body.md
const fs = require("fs"),
  path = require("path");

/** What each kind of survivor says about the tests, in the order the issue lists the groups. */
const GROUPS = [
  {
    mutators: ["ConditionalExpression", "LogicalOperator"],
    title: "A test that would pass whatever the rule says",
    means:
      "A condition was replaced by a fixed true or false, or an and became an or, and no test " +
      "noticed: nothing pins the case where the condition decides something.",
  },
  {
    mutators: ["EqualityOperator", "ArithmeticOperator"],
    title: "A boundary nothing tests",
    means:
      "A comparison moved by one, and no test sits on the value where the two answers differ, " +
      "so the edge of the rule is untested.",
  },
  {
    mutators: ["StringLiteral", "TemplateLiteral"],
    title: "Words nothing reads",
    means:
      "A message was replaced by an empty one and no test failed, so the test does not check " +
      "what the player is told.",
  },
  {
    mutators: ["BlockStatement", "StatementBlock", "BooleanLiteral"],
    title: "A line that could be deleted",
    means:
      "A statement or a value was removed and everything still passed, so nothing depends on " +
      "what that line does.",
  },
];

/** What the module is, for a reader who has never opened it. */
const MODULE_NOTES = {
  "site/save-text.js":
    "a saved game as text, and the shape check an uploaded save has to pass before it replaces " +
    "the running game",
};

/**
 * The mutants no test can catch, one sentence each on why. A save is what JSON.parse gives
 * back, so the value kinds JSON cannot carry (a function with a property, a boxed number) are
 * the only ones that would tell these apart.
 */
const EQUIVALENT = [
  {
    file: "site/save-text.js",
    line: 10,
    why:
      "a value from JSON that is not an object has no $s list to join, so the two checks after " +
      "this one answer the same way whether it is there or not",
  },
  {
    file: "site/save-text.js",
    line: 37,
    why:
      "a hidden state from JSON that is not an object has no grievance number either, so it " +
      "fails the finite check with the same phrase",
  },
  {
    file: "site/save-text.js",
    line: 44,
    why:
      "buildings from JSON that are not an object have no granary number either, so they fail " +
      "the finite check with the same phrase",
  },
];

/** One file's mutants, counted. */
function count(mutants) {
  const out = {
    total: mutants.length,
    killed: 0,
    survived: 0,
    timeout: 0,
    other: 0,
  };
  for (const m of mutants) {
    if (m.status === "Killed") out.killed++;
    else if (m.status === "Survived") out.survived++;
    else if (m.status === "Timeout") out.timeout++;
    else out.other++;
  }
  out.caught = out.killed + out.timeout;
  out.score = out.total ? (100 * out.caught) / out.total : 100;
  return out;
}

/** The survivors of one file, split into the ones a test can catch and the equivalents. */
function survivors(mutants, file) {
  const gaps = [],
    same = [];
  for (const m of mutants) {
    if (m.status !== "Survived") continue;
    const at = m.location.start;
    const found = EQUIVALENT.find((e) => e.file === file && e.line === at.line);
    const one = {
      line: at.line,
      column: at.column,
      mutator: m.mutatorName,
      replacement: m.replacement,
    };
    if (found) same.push(Object.assign(one, { why: found.why }));
    else gaps.push(one);
  }
  return { gaps, same };
}

/** Which group a survivor belongs to: its mutator's, or the catch-all. */
function groupOf(mutator) {
  return (
    GROUPS.find((g) => g.mutators.includes(mutator)) || {
      title: "A mutant in a kind of code this list has not named yet",
      means:
        "The mutation run has a kind of mutant with no group yet, so this one is listed on its " +
        "own rather than filed under a heading that would say the wrong thing.",
    }
  );
}

/**
 * The issue body: the score, the survivors grouped, and what a reader is meant to do with them.
 * @param {object} report Stryker's JSON report
 * @param {{date?: string, runUrl?: string}} meta
 */
function buildBody(report, meta) {
  const date = (meta && meta.date) || new Date().toISOString().slice(0, 10);
  const lines = [
    "<!-- The weekly mutation run keeps this issue up to date. Do not edit it by hand: the next run replaces it. -->",
    "## Mutation run, " + date,
    "",
  ];
  let gaps = 0,
    same = 0;
  for (const [file, data] of Object.entries(report.files)) {
    const c = count(data.mutants);
    const s = survivors(data.mutants, file);
    gaps += s.gaps.length;
    same += s.same.length;
    lines.push(
      "`" +
        file +
        "` scored **" +
        c.score.toFixed(2) +
        "%**: " +
        c.caught +
        " of " +
        c.total +
        " mutants were caught, " +
        c.survived +
        " survived.",
      "",
      "- Module: `" +
        file +
        "`" +
        (MODULE_NOTES[file] ? ", " + MODULE_NOTES[file] : ""),
      "- Runner: Stryker's command runner over `node tools/save_text_tests.js`",
      "- How this issue appears: the workflow opens it, or replaces this body, on every run, and closes it when a run finds nothing",
    );
    if (meta && meta.runUrl) lines.push("- Workflow run: " + meta.runUrl);
    lines.push("");
    if (!c.survived) {
      lines.push(
        "Nothing survived this week: every mutant was caught by the tests.",
      );
      lines.push("");
      continue;
    }
    lines.push("### " + c.survived + " survivors");
    lines.push("");
    const byGroup = new Map();
    for (const g of s.gaps) {
      const key = groupOf(g.mutator);
      if (!byGroup.has(key.title))
        byGroup.set(key.title, { group: key, list: [] });
      byGroup.get(key.title).list.push(g);
    }
    for (const { group, list } of byGroup.values()) {
      lines.push("#### " + group.title + " (" + list.length + ")");
      lines.push("");
      lines.push(group.means);
      lines.push("");
      for (const g of list)
        lines.push(
          "- `" +
            file +
            ":" +
            g.line +
            "` `" +
            g.mutator +
            "`: the line became `" +
            String(g.replacement).replace(/\s+/g, " ").slice(0, 120) +
            "`",
        );
      lines.push("");
    }
    if (s.same.length) {
      lines.push("#### Known equivalent mutants (" + s.same.length + ")");
      lines.push("");
      lines.push(
        "Nothing a save can carry tells these apart from the real line, so no test can catch " +
          "them and the score cannot reach 100. They are named rather than excluded, so the " +
          "number above has an explanation.",
      );
      lines.push("");
      for (const g of s.same)
        lines.push(
          "- `" + file + ":" + g.line + "` `" + g.mutator + "`: " + g.why,
        );
      lines.push("");
    }
  }
  lines.push("### What to do with a survivor");
  lines.push("");
  lines.push(
    "- A survivor under a gap heading is a test that does not pin the rule. Write the test that " +
      "fails while the mutant lives; the next run stops listing it.",
  );
  lines.push(
    "- A survivor under the equivalent heading needs no test. If the code moves, its entry " +
      "stops matching and it comes back as a gap, which is when to look at it again.",
  );
  lines.push("");
  lines.push(
    "Survivors are not a build failure: this issue is the signal, and the workflow itself is " +
      "red only when the run could not be carried out.",
  );
  return { body: lines.join("\n") + "\n", gaps, same };
}

/** The one line the workflow log and its job summary carry. */
function summary(report) {
  const parts = [];
  for (const [file, data] of Object.entries(report.files)) {
    const c = count(data.mutants);
    parts.push(
      file +
        ": " +
        c.score.toFixed(2) +
        "% (" +
        c.caught +
        "/" +
        c.total +
        " caught)",
    );
  }
  return parts.join("; ");
}

module.exports = {
  buildBody,
  summary,
  count,
  survivors,
  groupOf,
  GROUPS,
  EQUIVALENT,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (name, fallback) => {
    const i = args.indexOf("--" + name);
    return i < 0 ? fallback : args[i + 1];
  };
  const from = get("report", path.join("reports", "mutation", "mutation.json"));
  const out = get("out", path.join("reports", "mutation", "issue.md"));
  if (!fs.existsSync(from)) {
    console.error(
      "mutation report: " +
        from +
        " is not there, so the run produced nothing to read",
    );
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(from, "utf8"));
  const { body, gaps } = buildBody(report, {
    date: get("date", undefined),
    runUrl: process.env.RUN_URL || "",
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, body);
  console.log(summary(report));
  console.log(gaps + " survivor(s) a test could catch; body written to " + out);
}
