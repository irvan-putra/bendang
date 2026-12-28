#!/usr/bin/env node
// The walkthrough builder has one refusal nobody had ever read: a record that names a realm the
// realm data does not carry. It threw, but no run had ever given it one, so the gate read the file
// at 612 of 618 statements.
//
// BUILD_WALKTHROUGH_BREAK=realm renames the first run's realm, which is that refusal, and nothing
// else sets it. The second case runs the builder for real and then checks that the pages it wrote
// are the pages in the repository: a generator that rewrites its own output is only trustworthy if
// the rewrite is identical.
//
// Run: node tools/build_walkthrough_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const path = require("path");
const { spawnSync } = require("child_process");
const { runner } = require("./test_common.js");

const { t, finish } = runner();

const ROOT = path.join(__dirname, "..");

/** The builder, with a fault planted or with none. */
const build = (brk) => {
  const env = Object.assign({}, process.env);
  delete env.BUILD_WALKTHROUGH_BREAK;
  if (brk) env.BUILD_WALKTHROUGH_BREAK = brk;
  return spawnSync(
    process.execPath,
    [path.join(__dirname, "build_walkthrough.js")],
    { cwd: ROOT, encoding: "utf8", env, timeout: 120000 },
  );
};

(async () => {
  await t(
    "a record naming a realm the data lacks is refused, and says which",
    () => {
      const r = build("realm");
      assert.strictEqual(
        r.status,
        1,
        "the builder has to refuse an unknown realm",
      );
      assert.match(
        r.stderr,
        /the walkthrough record names a realm the realm data does not carry: Nowhere/,
      );
      assert.match(
        r.stderr,
        /the data has Aceh, Bali, Demak/,
        "and it says what the data does carry",
      );
    },
  );

  await t("a good record builds pages identical to the ones committed", () => {
    const r = build(null);
    assert.strictEqual(r.status, 0, r.stderr.slice(-600));
    assert.match(r.stdout, /wrote .*site\/walkthrough\//);
    const dirty = spawnSync(
      "git",
      ["status", "--porcelain", "site/walkthrough"],
      { cwd: ROOT, encoding: "utf8" },
    );
    assert.strictEqual(dirty.status, 0, dirty.stderr);
    assert.strictEqual(
      dirty.stdout.trim(),
      "",
      "the builder rewrote its own pages, so the record and the repository disagree",
    );
  });

  await t("the cells a played run fills in say what the run did", () => {
    // The file exports these so a test can hand them runs a real sweep does not produce. Requiring it
    // also builds the pages, which is why the case above checks the rewrite is identical first.
    const b = require("./build_walkthrough.js");
    const dated = {
      realm: "Srivijaya",
      entryCards: ["a"],
      warEntry: 1942.5,
      ending: "recognized",
      snap: { t: 2023 },
      steps: [],
    };
    assert.match(b.entryCell(dated), /entry\)$/, "a run with entry cards");
    assert.strictEqual(
      b.entryCell({ realm: "Nowhere", warEntry: 1942.5 }),
      "at 1942.50",
      "a realm with no documented entry date says the year alone",
    );
    assert.strictEqual(
      b.entryCell({ realm: "Nowhere" }),
      "no struggle card",
      "and a run with no struggle card and no documented entry says so",
    );
    assert.match(
      b.entryCell({ realm: "Srivijaya" }),
      /^no struggle card \(/,
      "while a realm whose entry the data dates names that entry",
    );
    assert.strictEqual(b.endCell(dated), "recognized");
    assert.strictEqual(
      b.endCell({ snap: { t: 2024 } }),
      "ran to 2023",
      "a run that ran past the last year says so",
    );
    assert.strictEqual(
      b.endCell({ snap: { t: 1900.4 } }),
      "stopped at 1900.4",
      "and one that stopped says where",
    );
    assert.match(
      b.followFor({ realm: "Srivijaya" }),
      /Srivijaya, 0 steps/,
      "a run that recorded no steps says it has none, rather than throwing",
    );
    assert.match(
      b.followFor({
        realm: "Srivijaya",
        steps: [
          {
            era: "early",
            year: 1942.5,
            card: "  a   card\n  quoted  ",
            pick: "Take it",
          },
        ],
      }),
      /<span class="q">a card quoted<\/span>/,
      "a card is quoted with its runs of whitespace closed up",
    );
  });

  finish();
})();
