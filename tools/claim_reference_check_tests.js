#!/usr/bin/env node
// The claim reference check's own tests: a reader that answers for a card, handed to the check in
// place of a page, so each thing the card can stop saying is seen reported and a card that still
// says everything is seen passing. The check takes its reader as an argument for exactly this.
// Run: node tools/claim_reference_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const process = require("process");
const { quiet, runner } = require("./test_common.js");
const claims = require("./claim_reference_check.js");

const { t, finish } = runner();

/** A card that states the support and the hold, and a press that states what it spent. */
const card = () => ({
  head: "Claims (support 70 of 70)",
  threshold: 70,
  rows: [{ text: "Melayu: hold 17" }],
});

/** The first open claim a card would carry. */
const claim = () => ({ name: "Melayu", hold: 17, spend: 6 });

/** A press that says what it spent. */
const press = () => ({ note: "Melayu pressed (-6 strength)" });

/** A reader over one card, one claim and one press. */
const reader = (o = {}) => ({
  read: () => ("read" in o ? o.read() : card()),
  claim: () => ("claim" in o ? o.claim() : claim()),
  press: () => ("press" in o ? o.press() : press()),
});

/** The `what` of each finding, which is what a reader scans first. */
const whats = (fs_) => fs_.map((f) => f.what);

(async () => {
  await t("a card that says everything passes, with nothing to report", () => {
    assert.deepStrictEqual(claims.cardFrom(reader()), []);
  });

  await t("the older wording for the hold is read as the hold", () => {
    const old = card();
    old.rows = [{ text: "Melayu: needs strength 17, spends 6" }];
    assert.deepStrictEqual(claims.cardFrom(reader({ read: () => old })), []);
  });

  await t("a card that does not open is reported once, and only that", () => {
    assert.deepStrictEqual(claims.cardFrom(reader({ read: () => null })), [
      { what: "card", detail: "a claim's press card did not open" },
    ]);
  });

  await t(
    "a card that stops stating the support is reported, quoting itself",
    () => {
      const bad = card();
      bad.head = "Claims (support 55)";
      const f = claims.cardFrom(reader({ read: () => bad }));
      assert.deepStrictEqual(whats(f), ["support"]);
      assert.match(
        f[0].detail,
        /does not state the support a clean press needs \(70\)/,
      );
      assert.match(f[0].detail, /"Claims \(support 55\)"$/);
    },
  );

  await t("a modern era with no open claim is reported", () => {
    const f = claims.cardFrom(reader({ claim: () => null }));
    assert.deepStrictEqual(whats(f), ["claim"]);
    assert.match(f[0].detail, /the modern era offers no open claim to press$/);
  });

  await t(
    "a card that stops stating the hold is reported with the row it read",
    () => {
      const bad = card();
      bad.rows = [{ text: "Melayu: a site" }];
      const f = claims.cardFrom(reader({ read: () => bad }));
      assert.deepStrictEqual(whats(f), ["hold"]);
      assert.match(f[0].detail, /does not state the hold value 17 for Melayu/);
      assert.match(f[0].detail, /"Melayu: a site"$/);
    },
  );

  await t("a card with no row at all says there is no row", () => {
    const bad = card();
    bad.rows = [];
    const f = claims.cardFrom(reader({ read: () => bad }));
    assert.deepStrictEqual(whats(f), ["hold"]);
    assert.match(f[0].detail, /: no row for it$/);
  });

  await t("a hold for a different strength is not the hold", () => {
    const bad = card();
    bad.rows = [{ text: "Melayu: hold 12" }];
    assert.deepStrictEqual(
      whats(claims.cardFrom(reader({ read: () => bad }))),
      ["hold"],
    );
  });

  await t(
    "a press that says nothing, and one that states another spend",
    () => {
      const silent = claims.cardFrom(reader({ press: () => null }));
      assert.deepStrictEqual(whats(silent), ["spend"]);
      assert.match(silent[0].detail, /: it said nothing$/);
      const other = claims.cardFrom(
        reader({ press: () => ({ note: "pressed (-3 strength)" }) }),
      );
      assert.deepStrictEqual(whats(other), ["spend"]);
      assert.match(other[0].detail, /"pressed \(-3 strength\)"$/);
    },
  );

  await t(
    "the card is asked before the claim, so a broken card says only that",
    () => {
      const f = claims.cardFrom(reader({ read: () => null }));
      assert.deepStrictEqual(whats(f), ["card"]);
    },
  );

  await t(
    "a card with no claim open, and a press that says nothing, are both named",
    () => {
      const noClaim = claims.cardFrom(reader({ claim: () => null }));
      assert.deepStrictEqual(noClaim, [
        {
          what: "claim",
          detail: "the modern era offers no open claim to press",
        },
      ]);
      const noPress = claims.cardFrom(reader({ press: () => null }));
      assert.deepStrictEqual(noPress, [
        {
          what: "spend",
          detail:
            "the press does not state the 6 strength it spends: it said nothing",
        },
      ]);
    },
  );

  await t("the check asks the card half it is handed", () => {
    const r = claims.main({ card: () => [{ what: "support", detail: "x" }] });
    assert.deepStrictEqual(r.findings, [{ what: "support", detail: "x" }]);
    assert.strictEqual(r.error, null);
  });

  await t("a card half that throws is an error, not a finding", () => {
    const r = claims.main({
      card: () => {
        throw new Error("no jsdom here");
      },
    });
    assert.deepStrictEqual(r.findings, []);
    assert.strictEqual(
      r.error,
      "the press card could not be opened: no jsdom here",
    );
  });

  await t(
    "the report prints the findings and carries the exit code",
    async () => {
      const bad = await quiet(() =>
        Promise.resolve(
          claims.report({
            findings: [
              { what: "support", detail: "a" },
              { what: "hold", detail: "b" },
            ],
            error: null,
          }),
        ),
      );
      assert.strictEqual(bad.code, 1);
      assert.deepStrictEqual(bad.said, [
        "support: a",
        "hold: b",
        "2 missing of the claim reference's two halves",
      ]);
      const good = await quiet(() =>
        Promise.resolve(claims.report({ findings: [], error: null })),
      );
      assert.strictEqual(good.code, 0);
      assert.deepStrictEqual(good.said, [
        "0 missing of the claim reference's two halves",
      ]);
      const broke = await quiet(() =>
        Promise.resolve(
          claims.report({ findings: [], error: "nothing to read" }),
        ),
      );
      assert.strictEqual(broke.code, 1);
      assert.deepStrictEqual(broke.said, [
        "claim reference check: nothing to read",
      ]);
    },
  );

  await t(
    "the command line asks the same question and carries its answer",
    async () => {
      const good = await quiet(() =>
        Promise.resolve(claims.cli({ card: () => [] })),
      );
      assert.strictEqual(good.code, 0);
      const bad = await quiet(() =>
        Promise.resolve(
          claims.cli({ card: () => [{ what: "card", detail: "x" }] }),
        ),
      );
      assert.strictEqual(bad.code, 1);
      assert.strictEqual(process.exitCode, 1);
      process.exitCode = 0;
    },
  );

  await t(
    "the card half over a booted page reads, claims and presses it",
    () => {
      // A boot that answers the three questions the card half asks, in the order it asks them, and
      // counts the page it was told to start and the window it was told to close.
      const ran = [];
      let closed = 0;
      const boot = () => ({
        run: (script) => {
          if (script === "startGame(0)") return undefined;
          if (script.startsWith("G.era")) return undefined;
          // Both scripts that carry box.querySelectorAll - the card read and the press - also
          // carry "Press the claim on ", so one condition answers both and the second could
          // never be reached.
          if (script.includes("Press the claim on ")) return card();
          // The claim itself: the first open claim the card carries.
          if (script.includes("claimList()")) return claim();
          // A question this boot does not know is refused, not answered with a claim: a fake that
          // guesses lets a new question read as covered when nothing has answered it.
          throw new Error("this boot does not answer: " + script);
        },
        dom: {
          window: {
            close: () => {
              closed++;
            },
          },
        },
      });
      const f = claims.cardFindings((page) => {
        ran.push(page);
        return boot();
      });
      assert.deepStrictEqual(ran, [""]);
      assert.strictEqual(closed, 1);
      assert.ok(Array.isArray(f));
      assert.throws(
        () => boot().run("G.gold"),
        /this boot does not answer: G.gold/,
        "a question the boot does not know is refused",
      );
    },
  );

  await t(
    "a page that will not boot closes nothing and reports the failure",
    () => {
      const r = claims.main({
        boot: () => {
          throw new Error("the page did not load");
        },
      });
      assert.deepStrictEqual(r.findings, []);
      assert.match(r.error, /^the press card could not be opened: /);
    },
  );

  finish();
})();
