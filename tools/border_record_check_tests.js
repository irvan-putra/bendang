#!/usr/bin/env node
// The border record check's own tests: a record and a set of figures handed to it, one thing moved
// at a time, so every disagreement it can report is seen, and a record that matches is seen passing.
// The figures are passed in rather than read from the map, which is the seam the check carries for
// exactly this: `main({root, record, now})` takes them.
// Run: node tools/border_record_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const process = require("process");
const { quiet, runner } = require("./test_common.js");
const border = require("./border_record_check.js");
const ROOT = path.join(__dirname, "..");

const { t, finish } = runner();

/** The figures a map would produce, as the check reads them. */
const now = {
  source: {
    release: "release-7",
    sha256: "abc123def456",
    from: 1000,
    to: 2000,
  },
  rules: { ringKm: 12, share: 0.5 },
  years: {
    1500: {
      withLayer: { kutai: [1, 2, 3], srivijaya: [4, 5] },
      withoutLayer: { kutai: [1, 2, 3], srivijaya: [4, 5] },
    },
  },
  game: { yield: 3, holders: 2 },
};

/** The record that matches those figures. */
const record = JSON.parse(JSON.stringify(now));

/**
 * A tree of the check's own: the Details page and the notice, or neither.
 * @param {{details?: string|null, notice?: string|null}} o the two files, written when given
 * @param {(root: string) => Promise<any>} fn the test's own work
 */
async function tree(o, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-brecord-"));
  if (o.details !== null) {
    fs.mkdirSync(path.join(root, "site", "details"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "site", "details", "index.html"),
      o.details === undefined ? detailsPage() : o.details,
    );
  }
  if (o.notice !== null) {
    fs.mkdirSync(path.join(root, "docs"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "docs", "borders-notice.md"),
      o.notice === undefined ? noticePage() : o.notice,
    );
  }
  try {
    return await fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** A Details page that states the release and links the notice. */
const detailsPage = (release = "release-7", link = true) =>
  '<table><li id="border-credit">borders: ' +
  release +
  (link ? ' (<a href="docs/borders-notice.md">notice</a>)' : "") +
  "</li></table>";

/** A notice that states the hash and the span. */
const noticePage = (sha = "abc123def456", span = "1000 to 2000") =>
  "# Borders\n\nsha256 " + sha + ", " + span + "\n";

/** The findings for one tree, with the record and the figures handed in. */
const findings = async (root, rec, figs = now) =>
  border.main({ root, record: rec, now: figs }).findings;

/** The `what` of each finding, which is what a reader scans first. */
const whats = (fs_) => fs_.map((f) => f.what).sort();

(async () => {
  await t("a record that matches passes, with nothing to report", async () => {
    await tree({}, async (root) => {
      assert.deepStrictEqual(await findings(root, record), []);
      const r = border.main({ root, record, now });
      assert.strictEqual(r.error, null);
    });
  });

  await t("a missing record is reported once, and only that", async () => {
    await tree({}, async (root) => {
      const f = await findings(root, null);
      assert.deepStrictEqual(f, [
        { what: "record", detail: "tools/border_record.json is not there" },
      ]);
    });
  });

  await t("a source figure that moved is reported by name", async () => {
    const moved = JSON.parse(JSON.stringify(record));
    moved.source.release = "release-6";
    await tree({}, async (root) => {
      const f = await findings(root, moved);
      assert.strictEqual(f.length, 1);
      assert.strictEqual(f[0].what, "source");
      assert.match(
        f[0].detail,
        /reads release-7 and the record says release-6$/,
      );
    });
  });

  await t("a rule that moved is reported by name", async () => {
    const moved = JSON.parse(JSON.stringify(record));
    moved.rules.ringKm = 11;
    await tree({}, async (root) => {
      const f = await findings(root, moved);
      assert.strictEqual(f.length, 1);
      assert.strictEqual(f[0].what, "rule");
      assert.match(
        f[0].detail,
        /^the rule ringKm reads 12 and the record says 11$/,
      );
    });
  });

  await t(
    "a year the record carries and the map does not, and the other way round",
    async () => {
      const fewer = JSON.parse(JSON.stringify(record));
      delete fewer.years["1500"];
      await tree({}, async (root) => {
        const f = await findings(root, fewer);
        assert.deepStrictEqual(whats(f), ["figure"]);
        assert.match(f[0].detail, /held ground at change point 1500/);
      });
      const more = JSON.parse(JSON.stringify(record));
      more.years["1600"] = {
        withLayer: { kutai: [9] },
        withoutLayer: { kutai: [9] },
      };
      await tree({}, async (root) => {
        const f = await findings(root, more);
        assert.deepStrictEqual(whats(f), ["figure"]);
      });
    },
  );

  await t(
    "a figure that moved names the realm that moved and the reading it moved in",
    async () => {
      const moved = JSON.parse(JSON.stringify(now));
      moved.years["1500"].withLayer.kutai[0] = -1;
      await tree({}, async (root) => {
        const f = await findings(root, record, moved);
        assert.strictEqual(f.length, 1);
        assert.strictEqual(
          f[0].detail,
          "held ground at change point 1500 no longer matches the record: " +
            "kutai (with the layer)",
        );
      });
    },
  );

  await t(
    "the reading that moved is named, and both are named when both moved",
    async () => {
      const one = JSON.parse(JSON.stringify(now));
      one.years["1500"].withoutLayer.srivijaya = [4, 6];
      await tree({}, async (root) => {
        const f = await findings(root, record, one);
        assert.strictEqual(
          f[0].detail,
          "held ground at change point 1500 no longer matches the record: " +
            "srivijaya (without the layer)",
        );
      });
      const both = JSON.parse(JSON.stringify(now));
      both.years["1500"].withLayer.kutai[0] = -1;
      both.years["1500"].withoutLayer.srivijaya = [4, 6];
      await tree({}, async (root) => {
        const f = await findings(root, record, both);
        assert.strictEqual(
          f[0].detail,
          "held ground at change point 1500 no longer matches the record: " +
            "kutai (with the layer); srivijaya (without the layer)",
        );
      });
      const ordered = JSON.parse(JSON.stringify(now));
      ordered.years["1500"].withoutLayer = {
        srivijaya: [4, 6],
        kutai: [1, 2, -1],
      };
      await tree({}, async (root) => {
        const f = await findings(root, record, ordered);
        assert.strictEqual(
          f[0].detail,
          "held ground at change point 1500 no longer matches the record: " +
            "kutai, srivijaya (without the layer)",
        );
      });
    },
  );

  await t(
    "a realm the record carries and the map does not is named by the reading it left",
    async () => {
      const moved = JSON.parse(JSON.stringify(now));
      delete moved.years["1500"].withoutLayer.kutai;
      await tree({}, async (root) => {
        const f = await findings(root, record, moved);
        assert.strictEqual(
          f[0].detail,
          "held ground at change point 1500 no longer matches the record: " +
            "kutai (without the layer)",
        );
      });
    },
  );

  await t(
    "a year that moved for a reason that is not a realm says only the year",
    async () => {
      const moved = JSON.parse(JSON.stringify(now));
      moved.years["1500"].note = "re-recorded";
      await tree({}, async (root) => {
        const f = await findings(root, record, moved);
        assert.strictEqual(f.length, 1);
        assert.strictEqual(
          f[0].detail,
          "held ground at change point 1500 no longer matches the record",
        );
      });
    },
  );

  await t(
    "with no record handed in, it reads the one the tree keeps",
    async () => {
      await tree({}, async (root) => {
        fs.mkdirSync(path.join(root, "tools"), { recursive: true });
        fs.writeFileSync(
          path.join(root, "tools", "border_record.json"),
          JSON.stringify(record),
        );
        const r = border.main({ root, now });
        assert.strictEqual(r.error, null);
        assert.deepStrictEqual(r.findings, []);
      });
    },
  );

  await t(
    "run with no arguments it checks this repository and says its answer",
    () => {
      const run = require("child_process").spawnSync(
        process.execPath,
        [path.join(__dirname, "border_record_check.js")],
        { encoding: "utf8" },
      );
      assert.strictEqual(run.status, 0, run.stderr);
      assert.strictEqual(
        run.stdout.trim(),
        "the record matches the map, the source and the rules",
      );
    },
  );

  await t("a game figure that moved is reported once", async () => {
    const moved = JSON.parse(JSON.stringify(record));
    moved.game.holders = 3;
    await tree({}, async (root) => {
      const f = await findings(root, moved);
      assert.deepStrictEqual(f, [
        {
          what: "game",
          detail: "the yield and holder trials no longer match the record",
        },
      ]);
    });
  });

  await t("a tree with no Details page is reported as such", async () => {
    await tree({ details: null }, async (root) => {
      const f = await findings(root, record);
      assert.deepStrictEqual(f, [
        { what: "details", detail: "site/details/index.html is not there" },
      ]);
    });
  });

  await t(
    "a tree with no notice is reported, along with what it cannot say",
    async () => {
      await tree({ notice: null }, async (root) => {
        const f = await findings(root, record);
        assert.deepStrictEqual(whats(f), ["hash", "notice", "span"]);
        const notice = f.find((x) => x.what === "notice");
        assert.match(notice.detail, /docs\/borders-notice\.md is not there$/);
      });
    },
  );

  await t(
    "a notice that drops the hash, or the span, is reported",
    async () => {
      await tree({ notice: noticePage("other-hash") }, async (root) => {
        assert.deepStrictEqual(whats(await findings(root, record)), ["hash"]);
      });
      await tree(
        { notice: noticePage("abc123def456", "999 to 2000") },
        async (root) => {
          assert.deepStrictEqual(whats(await findings(root, record)), ["span"]);
        },
      );
    },
  );

  await t(
    "a Details page that drops the release, or the link, is reported",
    async () => {
      await tree({ details: detailsPage("release-6") }, async (root) => {
        const f = await findings(root, record);
        assert.deepStrictEqual(whats(f), ["release"]);
        assert.match(
          f[0].detail,
          /Details does not state the release release-7$/,
        );
      });
      await tree({ details: detailsPage("release-7", false) }, async (root) => {
        const f = await findings(root, record);
        assert.deepStrictEqual(whats(f), ["notice"]);
        assert.match(
          f[0].detail,
          /^Details does not link docs\/borders-notice\.md$/,
        );
      });
    },
  );

  await t(
    "a map the check cannot read is an error rather than a finding",
    async () => {
      await tree({}, async (root) => {
        const r = border.main({ root, record });
        assert.deepStrictEqual(r.findings, []);
        assert.match(r.error, /^the map's own code could not be read: /);
      });
    },
  );

  await t("the report prints the count and carries the exit code", async () => {
    const bad = await quiet(() =>
      Promise.resolve(
        border.report({
          findings: [
            { what: "source", detail: "a" },
            { what: "rule", detail: "b" },
          ],
          error: null,
        }),
      ),
    );
    assert.strictEqual(bad.code, 1);
    assert.deepStrictEqual(bad.said, [
      "  source: a",
      "  rule: b",
      "2 figure(s) and attribution(s) disagree with the record",
    ]);
    const good = await quiet(() =>
      Promise.resolve(border.report({ findings: [], error: null })),
    );
    assert.strictEqual(good.code, 0);
    assert.deepStrictEqual(good.said, [
      "the record matches the map, the source and the rules",
    ]);
    const broke = await quiet(() =>
      Promise.resolve(
        border.report({ findings: [], error: "nothing to read" }),
      ),
    );
    assert.strictEqual(broke.code, 1);
    assert.deepStrictEqual(broke.said, [
      "border record check: nothing to read",
    ]);
  });

  await t(
    "a record's destination is the file after --out, or this repository's",
    () => {
      assert.strictEqual(border.recordAt(["--record"]), border.RECORD);
      assert.strictEqual(
        border.recordAt(["--record", "--out", "/tmp/somewhere.json"]),
        "/tmp/somewhere.json",
      );
    },
  );

  await t(
    "a record file that is not JSON, or not there, reads as no record",
    async () => {
      await tree({}, async (root) => {
        assert.strictEqual(
          border.readRecord(path.join(root, "gone.json")),
          null,
        );
        const broken = path.join(root, "broken.json");
        fs.writeFileSync(broken, "not json");
        assert.strictEqual(border.readRecord(broken), null);
        const good = path.join(root, "good.json");
        fs.writeFileSync(good, JSON.stringify({ a: 1 }));
        assert.deepStrictEqual(border.readRecord(good), { a: 1 });
      });
    },
  );

  await t(
    "the command line asks the same question and carries its answer",
    async () => {
      await tree({}, async (root) => {
        const res = await quiet(() =>
          Promise.resolve(border.cli({ root, record, now })),
        );
        assert.strictEqual(res.code, 0);
        const bad = await quiet(() =>
          Promise.resolve(border.cli({ root, record: null, now })),
        );
        assert.strictEqual(bad.code, 1);
        assert.strictEqual(process.exitCode, 1);
      });
      process.exitCode = 0;
    },
  );

  await t(
    "figures it cannot read are an error rather than a finding",
    async () => {
      await tree({}, async (root) => {
        const r = border.main({ root, record, now: {} });
        assert.deepStrictEqual(r.findings, []);
        assert.match(r.error, /Cannot read properties of undefined/);
      });
    },
  );

  await t("the record is written from the map, and reads back", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-brecord-w-"));
    try {
      const file = path.join(dir, "record.json");
      const res = await quiet(() =>
        Promise.resolve(border.writeRecord(ROOT, file)),
      );
      assert.strictEqual(res.code, 0);
      assert.match(
        res.said[0],
        /^border record: written from the map, \d+ changes$/,
      );
      const written = JSON.parse(fs.readFileSync(file, "utf8"));
      assert.deepStrictEqual(Object.keys(written).sort(), [
        "game",
        "rules",
        "source",
        "years",
      ]);
      assert.ok(Object.keys(written.years).length > 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t(
    "a record that carries none of the four sections is reported, not crashed on",
    async () => {
      await tree({}, async (root) => {
        const f = await findings(root, {});
        assert.deepStrictEqual(whats(f), [
          "figure",
          "game",
          "rule",
          "rule",
          "source",
          "source",
          "source",
          "source",
        ]);
      });
    },
  );

  await t(
    "a Details page with no credit block has nothing to credit",
    async () => {
      await tree(
        { details: "<table><tr><td>no credit here</td></tr></table>" },
        async (root) => {
          assert.deepStrictEqual(whats(await findings(root, record)), [
            "notice",
            "release",
          ]);
        },
      );
    },
  );

  await t(
    "the record this repository keeps is read when no file is named",
    () => {
      const rec = border.readRecord();
      assert.ok(rec && typeof rec === "object");
      assert.ok(rec.source && rec.source.release);
    },
  );

  await t(
    "asked for no root, it reads this repository's own pages",
    async () => {
      const res = border.main({ record: null, now });
      assert.strictEqual(res.error, null);
      assert.ok(res.findings.some((f) => f.what === "record"));
    },
  );

  await t(
    "the recording command line writes the record it is given a path for",
    async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-brecord-c-"));
      try {
        const file = path.join(dir, "record.json");
        const run = require("child_process").spawnSync(
          process.execPath,
          [
            path.join(__dirname, "border_record_check.js"),
            "--record",
            "--out",
            file,
          ],
          { encoding: "utf8" },
        );
        assert.strictEqual(run.status, 0, run.stderr);
        assert.match(
          run.stdout.trim(),
          /^border record: written from the map, \d+ changes$/,
        );
        assert.ok(JSON.parse(fs.readFileSync(file, "utf8")).source.release);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  finish();
})();
