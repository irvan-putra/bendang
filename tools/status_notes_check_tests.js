#!/usr/bin/env node
// The status notes check's own tests: a notes file that breaks each rule it guards is refused by
// name, a tree it cannot read is refused rather than crashed on, and both answers of the run are
// driven from a tree of the test's own instead of the file that ships.
// Run: node tools/status_notes_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { quiet, runner } = require("./test_common.js");
const notes = require("./status_notes_check.js");

const ROOT = path.join(__dirname, "..");
const TODAY = "2026-12-27";
const REAL = fs.readFileSync(
  path.join(ROOT, "site", "status-notes.js"),
  "utf8",
);

const { t, finish } = runner();

/**
 * A tree of the check's own: the window functions it loads, and the notes file it reads, written
 * when one is given. A tree with no notes file at all is a tree whose probe cannot answer.
 * @param {string|null} body the notes file's body, or null to leave the file out
 * @param {(dir: string) => Promise<any>} fn the test's own work
 */
async function tree(body, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-status-notes-"));
  fs.mkdirSync(path.join(dir, "site"), { recursive: true });
  fs.writeFileSync(path.join(dir, "site", "status-notes.js"), REAL);
  if (body !== null)
    fs.writeFileSync(path.join(dir, "site", "data-status-notes.js"), body);
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** A notes file holding one list, in the shape the page loads. */
const notesFile = (list) => "const STATUS_NOTES = " + list + ";\n";

/** The problems one notes file draws, in a tree of its own. */
const problemsOf = (list, today = TODAY) =>
  tree(notesFile(list), async (dir) => notes.report(dir, today));

(async () => {
  await t(
    "the notes file that ships is dated, ordered and inside the week",
    () => {
      assert.deepStrictEqual(notes.report(ROOT, TODAY), []);
    },
  );

  await t("a data file that declares no notes at all is refused", async () => {
    await tree("const SOMETHING_ELSE = [];\n", async (dir) => {
      assert.deepStrictEqual(notes.report(dir, TODAY), [
        "STATUS_NOTES is not a non-empty array of notes",
      ]);
    });
  });

  await t("each broken notes file is refused by name", async () => {
    const cases = [
      ["[{ text: 'a change' }]", "entry 1: no date this check can read ()"],
      [
        "[{ date: '2026-02-31', text: 'a change' }]",
        "entry 1: 2026-02-31 is not a day",
      ],
      [
        "[{ date: '2099-01-01', text: 'a change' }]",
        "entry 1: 2099-01-01 is in the future",
      ],
      ["[{ date: '2026-12-26', text: '  ' }]", "entry 1: no text"],
      [
        "[{ date: '2026-12-26', text: 'a change' }, { date: '2026-12-26', text: 'a change' }]",
        "entry 2: repeats 2026-12-26",
      ],
      [
        "[{ date: '2026-12-25', text: 'older' }, { date: '2026-12-26', text: 'newer' }]",
        "entry 2: 2026-12-26 follows 2026-12-25, and the list runs newest first",
      ],
      ["[]", "STATUS_NOTES is not a non-empty array of notes"],
    ];
    for (const [list, wanted] of cases)
      assert.deepStrictEqual(await problemsOf(list), [wanted], list);
  });

  await t(
    "a note from yesterday shows, one from eight days ago does not",
    async () => {
      const shown = await problemsOf(
        "[{ date: '2026-12-26', text: 'a change' }]",
      );
      assert.deepStrictEqual(shown, []);
      const late = await problemsOf(
        "[{ date: '2026-12-19', text: 'a change' }]",
      );
      assert.deepStrictEqual(late, []);
      const tomorrow = await problemsOf(
        "[{ date: '2026-12-28', text: 'a change' }]",
      );
      assert.deepStrictEqual(tomorrow, []);
    },
  );

  await t("a note whose text is not a string has no text", async () => {
    assert.deepStrictEqual(
      await problemsOf("[{ date: '2026-12-26', text: 5 }]"),
      ["entry 1: no text"],
    );
  });

  await t(
    "the window checks say what is wrong when the page answers wrongly",
    () => {
      const always = (list) => ({
        statusNotesWindow: () => list,
        statusNotesKey: () => "wrong",
        statusNoteDate: () => "wrong",
      });
      assert.deepStrictEqual(notes.windowProblems(always([0])), [
        "a note from eight days ago is still in the window",
        "an empty list shows something",
        "a note dated tomorrow is in the window",
        "a note with no readable date is in the window",
        "no list at all shows something",
        "the seen mark is not the newest date",
        "a note's date does not read as a day",
        "a date the panel cannot read does not come back as it went in",
      ]);
      const nothing = {
        statusNotesWindow: () => [],
        statusNotesKey: () => "2026-12-26",
        statusNoteDate: (iso) =>
          iso === "2026-12-26" ? "26 December 2026" : iso,
      };
      assert.deepStrictEqual(notes.windowProblems(nothing), [
        "a note from yesterday is not in the window",
      ]);
    },
  );

  await t(
    "a tree with no window file leaves the probe unable to answer",
    async () => {
      const bare = fs.mkdtempSync(
        path.join(os.tmpdir(), "bendang-status-bare-"),
      );
      try {
        const found = notes.timezoneProblems(bare);
        assert.strictEqual(found.length, 4);
        assert.match(found[0], /^00:30 in Jakarta is read as no answer \(/);
        assert.strictEqual(
          found[1],
          "a note dated today in Jakarta does not show at 00:30 local",
        );
        assert.ok(
          found[2].startsWith("the same moment is read as no answer ("),
          found[2],
        );
        assert.ok(found[2].endsWith(") in UTC, not the 27th"), found[2]);
        assert.strictEqual(
          found[3],
          "a note dated the 28th shows before the day has turned in UTC",
        );
      } finally {
        fs.rmSync(bare, { recursive: true, force: true });
      }
    },
  );

  await t(
    "a probe that said nothing on stderr reads as an empty answer",
    () => {
      assert.deepStrictEqual(notes.noAnswer({ stderr: "" }), {
        day: "no answer ()",
        shown: -1,
      });
      assert.deepStrictEqual(notes.noAnswer({ stderr: "boom" }), {
        day: "no answer (boom)",
        shown: -1,
      });
      assert.deepStrictEqual(notes.noAnswer({}), {
        day: "no answer ()",
        shown: -1,
      });
    },
  );

  await t("the player's own day is read, not UTC's", () => {
    assert.deepStrictEqual(notes.timezoneProblems(ROOT), []);
  });

  await t(
    "a tree with a broken note fails the run and names the entry",
    async () => {
      await tree(
        notesFile("[{ date: '2026-12-26', text: '  ' }]"),
        async (dir) => {
          const { code, said } = await quiet(() =>
            Promise.resolve(notes.main({ root: dir, today: TODAY })),
          );
          assert.strictEqual(code, 1);
          assert.deepStrictEqual(said, ["status notes: entry 1: no text"]);
        },
      );
    },
  );

  await t("a tree whose notes hold passes and says so", async () => {
    await tree(
      notesFile("[{ date: '2026-12-26', text: 'a change' }]"),
      async (dir) => {
        const { code, said } = await quiet(() =>
          Promise.resolve(notes.main({ root: dir, today: TODAY })),
        );
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(said, [
          "status notes: every entry is dated and the window holds",
        ]);
      },
    );
  });

  await t("the self test passes on its own fixtures", async () => {
    const { code, said } = await quiet(() => Promise.resolve(notes.selfTest()));
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "self test: every broken notes file was refused",
    ]);
  });

  await t("the self test fails when a case cannot be refused", async () => {
    const blind = [
      [
        "blind",
        "[{ date: '2026-12-26', text: 'a change' }]",
        "nothing prints this",
      ],
    ];
    const { code, said } = await quiet(() =>
      Promise.resolve(notes.selfTest(blind)),
    );
    assert.strictEqual(code, 1);
    assert.strictEqual(said.length, 1);
    assert.match(
      said[0],
      /^self test: blind: expected a problem saying nothing prints this, got \[\]$/,
    );
  });

  await t("the command line asks the tree it is pointed at", async () => {
    await tree(
      notesFile("[{ date: '2026-12-26', text: '  ' }]"),
      async (dir) => {
        const run = spawnSync(
          process.execPath,
          [path.join(__dirname, "status_notes_check.js"), "--root", dir],
          { encoding: "utf8" },
        );
        assert.strictEqual(run.status, 1, run.stderr);
        assert.match(run.stderr, /status notes: entry 1: no text/);
      },
    );
  });

  await t("the command line runs the self test when asked", () => {
    const run = spawnSync(
      process.execPath,
      [path.join(__dirname, "status_notes_check.js"), "--self-test"],
      { encoding: "utf8" },
    );
    assert.strictEqual(run.status, 0, run.stderr);
    assert.match(run.stdout, /every broken notes file was refused/);
  });

  finish();
})();
