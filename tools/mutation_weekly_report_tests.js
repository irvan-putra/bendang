#!/usr/bin/env node
// The weekly mutation report's own tests: the body it builds from Stryker's report, the clock it
// puts above the score when the workflow hands it times, and the two answers the posting step
// gives. The report is a file the test writes, and `gh` is a shell script it writes too, so
// nothing here reaches GitHub.
// Run: node tools/mutation_weekly_report_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { runner } = require("./test_common.js");

const SCRIPT = path.join(__dirname, "mutation_weekly_report.mjs");
const { t, finish } = runner();

/** A mutant with the one field the report reads. */
const mutant = (status) => ({ status: status, id: "m1", mutatorName: "M" });

/** A Stryker report holding one file per entry. */
const report = (files) => ({ files: files });

/** A tree holding the report, a Stryker log and a `gh` of the test's own. */
async function tree(o, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-weekly-"));
  const file = path.join(dir, "weekly.json");
  fs.writeFileSync(
    file,
    JSON.stringify(o.report === undefined ? report({}) : o.report),
  );
  const log = path.join(dir, "stryker.log");
  if (o.log !== undefined) fs.writeFileSync(log, o.log);
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  const gh = path.join(bin, "gh");
  fs.writeFileSync(gh, o.gh === undefined ? "#!/bin/sh\nexit 0\n" : o.gh);
  fs.chmodSync(gh, 0o755);
  try {
    return await fn({ dir, file, log, bin });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The script, run as the workflow runs it, with the test's own tree and `gh` on the path. */
const run = (o, args, env) =>
  spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: o.dir,
    encoding: "utf8",
    env: Object.assign(
      {},
      process.env,
      {
        PATH: o.bin + ":" + (process.env.PATH || ""),
        GITHUB_REPOSITORY: "irvan-putra/bendang",
      },
      env,
    ),
  });

/** How many by-file survivor lines a body carries. */
const survivorLines = (body) =>
  (body.match(/^- `site\/[^`]+`: \d+ of \d+$/gm) || []).length;

/** A `gh` that answers the queue wait with two times and comments successfully. */
const GH_OK =
  "#!/bin/sh\n" +
  'if [ "$1" = "api" ]; then\n' +
  "  printf '2026-12-27T00:00:00Z\\t2026-12-27T00:02:30Z\\n'\n" +
  "fi\n" +
  "exit 0\n";

(async () => {
  await t(
    "a run with survivors says the score and groups them by file",
    async () => {
      await tree(
        {
          report: report({
            "site/save-text.js": {
              mutants: [mutant("Killed"), mutant("Survived")],
            },
            "tools/core.js": {
              mutants: [mutant("Survived"), mutant("Timeout")],
            },
          }),
        },
        async (o) => {
          const r = run(o, ["--dry-run", "--report", o.file]);
          assert.strictEqual(r.status, 0, r.stderr);
          const body = r.stdout;
          assert.match(body, /^- Files mutated: 2, mutants: 4$/m);
          assert.match(body, /^- Score: \*\*50\.00%\*\* \(2 caught of 4\)$/m);
          assert.match(body, /^- Survived: 2, no coverage: 0, errors: 0$/m);
          assert.match(body, /^### Survivors by file$/m);
          assert.match(body, /^- `site\/save-text\.js`: 1 of 2$/m);
          assert.match(body, /^- `tools\/core\.js`: 1 of 2$/m);
          assert.match(body, /A survivor is a test that does not pin the rule/);
        },
      );
    },
  );

  await t("a run that caught everything says so", async () => {
    await tree(
      {
        report: report({
          "site/save-text.js": {
            mutants: [mutant("Killed"), mutant("Killed")],
          },
        }),
      },
      async (o) => {
        const r = run(o, ["--dry-run", "--report", o.file]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(
          r.stdout,
          /^- Score: \*\*100\.00%\*\* \(2 caught of 2\)$/m,
        );
        assert.match(
          r.stdout,
          /^Nothing survived this run: every mutant was caught by the tests\.$/m,
        );
        assert.ok(!/### Survivors by file/.test(r.stdout));
        assert.strictEqual(
          survivorLines(r.stdout),
          0,
          "no survivor lines at all",
        );
      },
    );
  });

  await t("a report with no files at all is a clean run", async () => {
    await tree({ report: {} }, async (o) => {
      const r = run(o, ["--dry-run", "--report", o.file]);
      assert.strictEqual(r.status, 0, r.stderr);
      assert.match(r.stdout, /^- Files mutated: 0, mutants: 0$/m);
      assert.match(r.stdout, /^- Score: \*\*100\.00%\*\* \(0 caught of 0\)$/m);
    });
  });

  await t("a file with no mutants in it counts as nothing", async () => {
    await tree(
      {
        report: report({
          "site/save-text.js": {},
          "site/other.js": { mutants: [mutant("Killed")] },
        }),
      },
      async (o) => {
        const r = run(o, ["--dry-run", "--report", o.file]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stdout, /^- Files mutated: 2, mutants: 1$/m);
      },
    );
  });

  await t(
    "more than twenty files with survivors are counted, not listed",
    async () => {
      const files = {};
      for (let i = 0; i < 22; i++)
        files["site/f" + i + ".js"] = { mutants: [mutant("Survived")] };
      await tree({ report: report(files) }, async (o) => {
        const r = run(o, ["--dry-run", "--report", o.file]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.strictEqual(survivorLines(r.stdout), 20, "twenty are listed");
        assert.match(r.stdout, /^- and 2 more files$/m);
      });
    },
  );

  await t(
    "the arguments the workflow passes are the ones the body repeats",
    async () => {
      await tree({ report: report({}) }, async (o) => {
        const r = run(o, [
          "--dry-run",
          "--report",
          o.file,
          "--issue",
          "89",
          "--run-url",
          "https://github.com/irvan-putra/bendang/actions/runs/52127377901",
          "--started-by",
          "schedule",
          "--scope",
          "site/save-text.js",
          "--job-start",
          String(Math.round(Date.now() / 1000) - 90),
          "--stryker-log",
          o.log,
        ]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(
          r.stdout,
          /^- Started: schedule \(https:\/\/github\.com\/irvan-putra\/bendang\/actions\/runs\/52127377901\)$/m,
        );
        assert.match(
          r.stdout,
          /^- Scope: site\/save-text\.js \(this dispatch only, not the curated list\)$/m,
        );
      });
    },
  );

  // A line that describes a run has to read the run: the sentence that stood here said a dispatch
  // over one file is not the five-file list, and it was printed on the five-file run too (run
  // 52220365729, 28 December 2026).
  await t("a dispatch says it is a dispatch, in its own numbers", async () => {
    await tree(
      {
        report: report({
          "site/save-text.js": { mutants: [mutant("Killed")] },
        }),
      },
      async (o) => {
        const r = run(o, [
          "--dry-run",
          "--report",
          o.file,
          "--scope",
          "site/save-text.js",
        ]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(
          r.stdout,
          /^## Mutation run over 1 file named by this dispatch$/m,
        );
        assert.match(
          r.stdout,
          /^ {2}This dispatch mutated 1 file instead of the curated list, so it proves the mechanism rather than the weekly figure\.$/m,
        );
        assert.ok(
          !/curated list's own run/.test(r.stdout),
          "a dispatch does not claim to be the curated run",
        );
      },
    );
  });

  await t(
    "a run over the curated list says that, in its own numbers",
    async () => {
      const files = {};
      for (const name of ["site/a.js", "site/b.js", "tools/c.js"])
        files[name] = { mutants: [mutant("Killed"), mutant("Survived")] };
      await tree({ report: report(files) }, async (o) => {
        const r = run(o, ["--dry-run", "--report", o.file]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(
          r.stdout,
          /^## Weekly mutation run over the curated list$/m,
        );
        assert.match(
          r.stdout,
          /^ {2}This is the curated list's own run: 3 files and 6 mutants, so it is the one that says whether the list fits the 180-minute window\.$/m,
        );
        assert.ok(
          !/This dispatch mutated/.test(r.stdout),
          "a curated run does not call itself a dispatch",
        );
      });
    },
  );

  // A fixed job start, so the clock line is a formatting assertion rather than a
  // race against the wall clock.
  const jobStartFixed = 1766960000;
  await t(
    "the clock line carries the job, the queue wait and Stryker's own times",
    async () => {
      await tree(
        {
          report: report({
            "site/a.js": { mutants: [mutant("Killed"), mutant("Killed")] },
          }),
          log:
            "  95-second initial run over 412 tests\n" +
            "Stryker done in 1m30s\n",
          gh: GH_OK,
        },
        async (o) => {
          const r = run(o, [
            "--dry-run",
            "--report",
            o.file,
            "--run-url",
            "https://github.com/irvan-putra/bendang/actions/runs/52127377901",
            "--job-start",
            String(jobStartFixed),
            // The clock the elapsed time is measured against, fixed here: the line
            // under test is the formatting, and a wall clock made it fail by a
            // second whenever the run crossed a second boundary.
            "--now",
            String(jobStartFixed + 90),
            "--stryker-log",
            o.log,
          ]);
          assert.strictEqual(r.status, 0, r.stderr);
          assert.match(
            r.stdout,
            /^- Time: the job took 1m30s after a queue wait of 2m30s\.$/m,
          );
          assert.match(
            r.stdout,
            /Stryker itself 1m30s, of which the first pass over 412 tests was 1m35s, for 2 mutants over 1 file\./,
          );
          assert.match(
            r.stdout,
            /The queue wait is not part of the run's cost\./,
          );
          assert.match(r.stdout, /Here that is about 0 seconds a mutant\./);
          assert.match(
            r.stdout,
            /This is the curated list's own run: 1 file and 2 mutants/,
          );
        },
      );
    },
  );

  await t("a log with no first pass leaves that clause out", async () => {
    await tree(
      {
        report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
        log: "Stryker done in 45s\n",
        gh: GH_OK,
      },
      async (o) => {
        const r = run(o, [
          "--dry-run",
          "--report",
          o.file,
          "--run-url",
          "https://github.com/irvan-putra/bendang/actions/runs/1",
          "--stryker-log",
          o.log,
        ]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stdout, /Stryker itself 45s/);
        assert.ok(!/first pass/.test(r.stdout), "no first pass in the log");
      },
    );
    await tree({ report: report({}) }, async (o) => {
      const r = run(o, [
        "--dry-run",
        "--report",
        o.file,
        "--stryker-log",
        path.join(o.dir, "gone.log"),
      ]);
      assert.strictEqual(r.status, 0, r.stderr);
      assert.ok(!/^- Time:/m.test(r.stdout), "no times, no clock line");
    });
  });

  await t("a Stryker time it cannot read leaves that clause out", async () => {
    await tree(
      {
        report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
        log: "  95-second initial run over 412 tests\nStryker done in 1m 30s\n",
      },
      async (o) => {
        const r = run(o, [
          "--dry-run",
          "--report",
          o.file,
          "--stryker-log",
          o.log,
        ]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.ok(
          !/Stryker itself/.test(r.stdout),
          "a time it cannot read is no time",
        );
        assert.match(r.stdout, /the first pass over 412 tests was 1m35s/);
      },
    );
  });

  await t(
    "a log with no finished line keeps the first pass and drops the total",
    async () => {
      await tree(
        {
          report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
          log: "  95-second initial run over 412 tests\n",
        },
        async (o) => {
          const r = run(o, [
            "--dry-run",
            "--report",
            o.file,
            "--stryker-log",
            o.log,
          ]);
          assert.strictEqual(r.status, 0, r.stderr);
          assert.ok(!/Stryker itself/.test(r.stdout));
          assert.match(r.stdout, /the first pass over 412 tests was 1m35s/);
        },
      );
    },
  );

  await t("two files in the run are said in the plural", async () => {
    await tree(
      {
        report: report({
          "site/a.js": { mutants: [mutant("Killed")] },
          "site/b.js": { mutants: [mutant("Killed")] },
        }),
        log: "Stryker done in 45s\n",
      },
      async (o) => {
        const r = run(o, [
          "--dry-run",
          "--report",
          o.file,
          "--stryker-log",
          o.log,
        ]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stdout, /for 2 mutants over 2 files\./);
      },
    );
  });

  await t(
    "the queue wait is asked of this repository when the run does not name one",
    async () => {
      await tree({ report: report({}), gh: GH_OK }, async (o) => {
        const r = run(
          o,
          [
            "--dry-run",
            "--report",
            o.file,
            "--run-url",
            "https://github.com/irvan-putra/bendang/actions/runs/1",
          ],
          { GITHUB_REPOSITORY: undefined },
        );
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stdout, /after a queue wait of 2m30s/);
      });
    },
  );

  await t("a queue wait it cannot read is left out", async () => {
    const cases = [
      ["#!/bin/sh\nexit 1\n", "the wait failed"],
      ["#!/bin/sh\nprintf 'only-one-field\\n'\nexit 0\n", "one field"],
      [
        "#!/bin/sh\nprintf '2026-12-27T00:02:30Z\\t2026-12-27T00:00:00Z\\n'\nexit 0\n",
        "a wait that runs backwards",
      ],
    ];
    for (const [gh, why] of cases)
      await tree({ report: report({}) }, async (o) => {
        fs.writeFileSync(path.join(o.bin, "gh"), gh);
        fs.chmodSync(path.join(o.bin, "gh"), 0o755);
        const r = run(o, [
          "--dry-run",
          "--report",
          o.file,
          "--run-url",
          "https://github.com/irvan-putra/bendang/actions/runs/1",
        ]);
        assert.strictEqual(r.status, 0, why + ": " + r.stderr);
        assert.ok(!/queue wait/.test(r.stdout), why);
      });
  });

  await t(
    "a run with no run url asks nothing of gh for a queue wait",
    async () => {
      await tree({ report: report({}) }, async (o) => {
        const r = run(o, ["--dry-run", "--report", o.file]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.ok(!/queue wait/.test(r.stdout));
      });
    },
  );

  await t("the comment is posted, and the run says where", async () => {
    await tree(
      {
        report: report({
          "site/a.js": { mutants: [mutant("Killed"), mutant("Survived")] },
        }),
        gh: GH_OK,
      },
      async (o) => {
        const r = run(o, ["--report", o.file, "--issue", "89"]);
        assert.strictEqual(r.status, 0, r.stderr);
        assert.strictEqual(
          r.stdout.trim(),
          "the figure is on issue 89: 50.00% of 2 mutants",
        );
      },
    );
  });

  await t(
    "a comment that could not be posted fails the run and says why",
    async () => {
      await tree(
        {
          report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
          gh: "#!/bin/sh\necho 'gh: not logged in' >&2\nexit 1\n",
        },
        async (o) => {
          const r = run(o, ["--report", o.file, "--issue", "89"]);
          assert.strictEqual(r.status, 1);
          assert.match(r.stderr, /gh: not logged in/);
          assert.match(
            r.stderr,
            /the run happened but its figure could not be written to issue 89/,
          );
        },
      );
    },
  );

  await t(
    "a Stryker time with no minutes, and one with no seconds",
    async () => {
      for (const [done, wanted] of [
        ["30s", "Stryker itself 30s"],
        ["2m", "Stryker itself 2m00s"],
      ])
        await tree(
          {
            report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
            log: "Stryker done in " + done + "\n",
          },
          async (o) => {
            const r = run(o, [
              "--dry-run",
              "--report",
              o.file,
              "--stryker-log",
              o.log,
            ]);
            assert.strictEqual(r.status, 0, r.stderr);
            assert.match(r.stdout, new RegExp(wanted), done);
          },
        );
    },
  );

  await t(
    "a comment that fails without a word still names the issue",
    async () => {
      await tree(
        {
          report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
          gh: "#!/bin/sh\nexit 1\n",
        },
        async (o) => {
          const r = run(o, ["--report", o.file, "--issue", "89"]);
          assert.strictEqual(r.status, 1);
          assert.match(
            r.stderr,
            /the run happened but its figure could not be written to issue 89/,
          );
        },
      );
    },
  );

  await t("a tree with no report in it is a report with no files", async () => {
    await tree({}, async (o) => {
      const r = run(o, ["--dry-run", "--report", o.file]);
      assert.strictEqual(r.status, 0, r.stderr);
      assert.match(r.stdout, /^- Files mutated: 0, mutants: 0$/m);
    });
  });

  await t("with no PATH at all the run still writes its body", async () => {
    // The queue wait is asked of `gh`, which is not on a path that does not exist: the run says
    // nothing about a wait and still writes the body, which is what a runner without gh sees.
    await tree({ report: report({}) }, async (o) => {
      const was = process.env.PATH;
      delete process.env.PATH;
      const r = run(
        o,
        [
          "--dry-run",
          "--report",
          o.file,
          "--run-url",
          "https://github.com/irvan-putra/bendang/actions/runs/1",
        ],
        { PATH: undefined },
      );
      process.env.PATH = was;
      assert.strictEqual(r.status, 0, r.stderr);
      assert.ok(!/queue wait/.test(r.stdout), "no gh, no wait");
    });
  });

  // The rounding rule itself, pinned apart from the clock line: seconds under a
  // minute are seconds, a minute is m+ss with the seconds padded, and rounding is
  // to the nearest second. This is the case that keeps the rule from drifting when
  // the formatting test injects a fixed clock.
  await t("the elapsed time is spelled by the rounding rule", async () => {
    const cases = [
      [0, "0s"],
      [59, "59s"],
      [60, "1m00s"],
      [90, "1m30s"],
      [3599, "59m59s"],
    ];
    for (const [elapsed, wanted] of cases) {
      await tree(
        {
          report: report({ "site/a.js": { mutants: [mutant("Killed")] } }),
          log: "Stryker done in 1m00s\n",
          gh: GH_OK,
        },
        async (o) => {
          const r = run(o, [
            "--dry-run",
            "--report",
            o.file,
            "--job-start",
            String(jobStartFixed),
            "--now",
            String(jobStartFixed + elapsed),
          ]);
          assert.strictEqual(r.status, 0, r.stderr);
          assert.match(
            r.stdout,
            new RegExp("^- Time: the job took " + wanted + "\\.$", "m"),
            `${elapsed} seconds should read ${wanted}`,
          );
        },
      );
    }
  });

  finish();
})();
