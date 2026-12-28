#!/usr/bin/env node
// The history dependency check's own tests: trees of its own, doctored one rule at a time, so each
// refusal it can give is seen failing and a tree that keeps the rule is seen passing. The check
// reads cards out of site/*.js and the written list in tools/history_deps.json, so a tree is two
// files and a folder, not this repository.
// Run: node tools/history_dep_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const process = require("process");
const { quiet, runner } = require("./test_common.js");
const dep = require("./history_dep_check.js");

const { t, finish } = runner();

/**
 * A tree of the check's own, removed however the test ends.
 * @param {{site?: Object<string, string>, deps?: any}} o the site files by name, and the list
 * @param {(dir: string) => Promise<any>} fn the test's own work
 */
async function tree(o, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-histdeps-"));
  fs.mkdirSync(path.join(dir, "site"));
  fs.mkdirSync(path.join(dir, "tools"));
  for (const [name, body] of Object.entries(o.site || {}))
    fs.writeFileSync(path.join(dir, "site", name), body);
  if (o.deps !== undefined)
    fs.writeFileSync(
      path.join(dir, "tools", "history_deps.json"),
      JSON.stringify(o.deps),
    );
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** What the check said for one tree, and the exit code the command line would carry. */
async function said(dir) {
  const res = await quiet(() => Promise.resolve(dep.main({ root: dir })));
  return res.said;
}

/** One card, as the files carry them. */
const card = (id, extra = "") =>
  'const C = [{ id: "' + id + '", text: "a card"' + extra + " }];\n";

// A tree that keeps the rule: one card that presumes another, which exists, and a list that says
// the same thing as the code.
const clean = {
  site: {
    "a.js": card("aa0001"),
    "b.js": card("bb0002", ', needs: [{ cid: "aa0001", pick: "documented" }]'),
  },
  deps: [{ id: "bb0002", needs: [{ cid: "aa0001", pick: "documented" }] }],
};

(async () => {
  await t(
    "a tree that keeps the rule passes, and says what it read",
    async () => {
      await tree(clean, async (dir) => {
        const lines = await said(dir);
        assert.deepStrictEqual(lines, [
          "ok   2 card(s) in 2 file(s): every declared dependency names a card that exists",
        ]);
      });
    },
  );

  await t("a needs that names no card is refused, and says which", async () => {
    const doctored = {
      site: {
        "b.js": card(
          "bb0002",
          ', needs: [{ cid: "zz9999", pick: "documented" }]',
        ),
      },
    };
    await tree(doctored, async (dir) => {
      const lines = await said(dir);
      assert.strictEqual(lines.length, 1);
      assert.match(
        lines[0],
        /^FAIL b\.js: bb0002 declares needs: \{ cid: "zz9999" \}/,
      );
      assert.match(lines[0], /and no card has that id$/);
    });
  });

  await t("a reads that names no card is refused, and says which", async () => {
    const doctored = {
      site: { "b.js": card("bb0002", ', reads: ["zz9999"]') },
    };
    await tree(doctored, async (dir) => {
      const lines = await said(dir);
      assert.strictEqual(lines.length, 1);
      assert.match(
        lines[0],
        /^FAIL b\.js: bb0002 declares reads: \["zz9999"\]/,
      );
      assert.match(lines[0], /and no card has that id$/);
    });
  });

  await t(
    "a card that reads the picks and declares neither is refused",
    async () => {
      const doctored = {
        site: {
          "b.js": card("bb0002", ', text: "if (G.picks) draw()"'),
        },
      };
      await tree(doctored, async (dir) => {
        const lines = await said(dir);
        assert.strictEqual(lines.length, 1);
        assert.match(
          lines[0],
          /^FAIL b\.js: bb0002 reads G\.picks but says neither/,
        );
      });
    },
  );

  await t(
    "a card that declares needs by name, rather than a list, is accepted",
    async () => {
      const tree2 = {
        site: {
          "a.js": card("aa0001"),
          "b.js": card("bb0002", ', needs: "history"'),
        },
      };
      await tree(tree2, async (dir) => {
        const lines = await said(dir);
        assert.match(lines[0], /^ok\s{3}2 card\(s\) in 2 file\(s\)/);
      });
    },
  );

  await t("a file that is not JavaScript is not a card file", async () => {
    await tree(
      { site: { "a.js": card("aa0001"), "notes.md": 'id: "zz9999"' } },
      async (dir) => {
        assert.deepStrictEqual(dep.sourcesUnder(dir), ["a.js"]);
        const lines = await said(dir);
        assert.match(lines[0], /^ok\s{3}1 card\(s\) in 1 file\(s\)/);
      },
    );
  });

  await t(
    "a tree with no site files at all is read as one card, none",
    async () => {
      // The tree helper is handed no site files here: a run against an empty site is a run where
      // every id in the list is missing, and it has to say so rather than throw on the way past.
      await tree({ deps: [{ id: "zz9999" }] }, async (dir) => {
        const lines = await said(dir);
        assert.strictEqual(lines.length, 1);
        assert.match(
          lines[0],
          /^FAIL history_deps\.json names zz9999, and no card has that id$/,
        );
      });
    },
  );

  await t("the list naming a card no file has is refused", async () => {
    await tree(
      { site: { "a.js": card("aa0001") }, deps: [{ id: "zz9999" }] },
      async (dir) => {
        const lines = await said(dir);
        assert.strictEqual(lines.length, 1);
        assert.match(
          lines[0],
          /^FAIL history_deps\.json names zz9999, and no card has that id$/,
        );
      },
    );
  });

  await t(
    "the list saying a card presumes something it does not declare is refused",
    async () => {
      await tree(
        {
          site: { "a.js": card("aa0001") },
          deps: [
            { id: "aa0001", needs: [{ cid: "aa0001", pick: "documented" }] },
          ],
        },
        async (dir) => {
          const lines = await said(dir);
          assert.strictEqual(lines.length, 1);
          assert.match(lines[0], /^FAIL a\.js: aa0001 is listed as presuming/);
          assert.match(lines[0], /and declares no needs$/);
        },
      );
    },
  );

  await t(
    "the list and the card disagreeing about what is presumed is refused",
    async () => {
      await tree(
        {
          site: {
            "a.js": card("aa0001"),
            "b.js": card(
              "bb0002",
              ', needs: [{ cid: "aa0001", pick: "documented" }]',
            ),
          },
          deps: [{ id: "bb0002", needs: [{ cid: "aa0001", pick: "another" }] }],
        },
        async (dir) => {
          const lines = await said(dir);
          assert.strictEqual(lines.length, 1);
          assert.match(
            lines[0],
            /^FAIL b\.js: bb0002 declares .*and history_deps\.json says/,
          );
        },
      );
    },
  );

  await t("a tree with no list at all is not a failure", async () => {
    await tree({ site: { "a.js": card("aa0001") } }, async (dir) => {
      const lines = await said(dir);
      assert.match(lines[0], /^ok\s{3}1 card\(s\) in 1 file\(s\)/);
    });
  });

  await t("the command line carries the refusal as an exit code", async () => {
    const doctored = {
      site: {
        "b.js": card(
          "bb0002",
          ', needs: [{ cid: "zz9999", pick: "documented" }]',
        ),
      },
    };
    await tree(doctored, async (dir) => {
      const res = await quiet(() => Promise.resolve(dep.cli({ root: dir })));
      assert.strictEqual(res.code, 1);
      assert.strictEqual(process.exitCode, 1);
    });
    await tree(clean, async (dir) => {
      const res = await quiet(() => Promise.resolve(dep.cli({ root: dir })));
      assert.strictEqual(res.code, 0);
      assert.strictEqual(process.exitCode, 0);
    });
    process.exitCode = 0;
  });

  await t("a list entry that asks for nothing is left alone", async () => {
    await tree(
      { site: { "a.js": card("aa0001") }, deps: [{ id: "aa0001" }] },
      async (dir) => {
        const lines = await said(dir);
        assert.match(lines[0], /^ok\s{3}1 card\(s\) in 1 file\(s\)/);
      },
    );
  });

  await t("the tree this repository ships keeps the rule", async () => {
    const lines = await quiet(() => Promise.resolve(dep.main({})));
    assert.strictEqual(lines.said.length, 1);
    assert.match(lines.said[0], /^ok\s{3}\d+ card\(s\) in \d+ file\(s\)/);
  });

  finish();
})();
