#!/usr/bin/env node
// The succession check's own tests: a handover the page leaves out, one it dates wrongly, a box
// naming something the data does not have, a review arrow the data does not state, an arrow named
// on the wrong side, and the list drawn short, all handed in as a page and a data table. Run:
// node tools/succession_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, runner } = require("./test_common.js");
const succ = require("./succession_check.js");

const { counts, t, finish } = runner();

/** The last line a run printed, which is where its refusal lands. */
const saisa = (lines) => lines.length - 1;

// What a run printed, one recorder for the whole file: the checker's report and its refusals both
// land here, and each test clears it before it starts.
const said = [];
const log = (m) => said.push(m);
const err = (m) => said.push(m);
/** Run the checker over a page and a data table, and hand back what it said. */
const run = (o) => {
  said.length = 0;
  return succ.main(Object.assign({ log, err }, o));
};

/** A realm as the data carries it. */
const K = (over) =>
  Object.assign(
    { id: "perlak", name: "Perlak", pred: [], succ: [], joins: [] },
    over,
  );
/** The naming rule a test data table uses: a realm keeps its own name all the way through. */
const byName = (k) => k.name;
/** A data context: the realms, the naming rule and the list the page draws. */
const ctxOf = (kingdoms, lines) => ({
  KINGDOMS: kingdoms,
  realmNameAt: byName,
  realmMergesBy: () => lines || [],
});
/** A page: the diagram with Perlak in it, its labels, and the review list's arrows. */
const htmlOf = (labels, arrows) =>
  "<svg><text>Perlak</text>" +
  labels.map((l) => "<text>" + l + "</text>").join("") +
  "</svg><script>" +
  arrows.map((a, i) => '["id' + i + '", "' + a + '", 0]').join(",") +
  "</script>";

const ACEH = K({ pred: [{ as: "Aceh", y: 1524.5 }] });
const ACEH_REALM = { id: "aceh", name: "Aceh", pred: [], succ: [], joins: [] };
const LINE = { y: 1524, realm: "Perlak", into: "Aceh", join: false };
const LINE_1297 = {
  y: 1297,
  realm: "Perlak",
  into: "Samudera Pasai",
  join: false,
};
const ARROW = "Perlak \\u2192 Aceh (1524)";
// The date a handover is held to is printed on the arrow, so a page with an arrow to test carries
// the label too: 1524 sits on the map as the dated annotation the check reads past.
const clean = () => ({
  html: htmlOf(["Aceh", "1524"], [ARROW]),
  ctx: ctxOf([ACEH], [LINE]),
});

(async () => {
  await t("a page that agrees with the data has nothing to say", () => {
    const f = clean();
    assert.deepStrictEqual(succ.check(f.html, f.ctx.KINGDOMS, f.ctx), []);
  });

  await t("a handover the page leaves out is named", () => {
    const f = clean();
    f.html = htmlOf([], []);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /Perlak's pred entry into Aceh \(1524\) is not on the page/,
    );
  });

  await t("a handover on the page without its date is named", () => {
    const f = clean();
    f.html = htmlOf(["Aceh"], []);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /is on the page but its date \(1524\) is not/,
    );
  });

  await t(
    "a realm that keeps its own name through the change is not held to it",
    () => {
      const same = K({ pred: [{ as: "Perlak", y: 1300.5 }] });
      const f = {
        html: htmlOf([], []),
        ctx: ctxOf(
          [same],
          [{ y: 1300, realm: "Perlak", into: "Perlak", join: false }],
        ),
      };
      assert.deepStrictEqual(succ.check(f.html, f.ctx.KINGDOMS, f.ctx), []);
    },
  );

  await t("a box naming something the data does not have is named", () => {
    const f = clean();
    f.html = htmlOf(["Aceh", "Atlantis"], [ARROW]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /the map names Atlantis, which is no realm and no handover in the data/,
    );
  });

  await t("a dated annotation on the map is not a name to hold", () => {
    const f = clean();
    f.html = htmlOf(["Aceh", "1297"], [ARROW]);
    assert.deepStrictEqual(succ.check(f.html, f.ctx.KINGDOMS, f.ctx), []);
  });

  await t("a review arrow with no from, to and year is named", () => {
    const f = clean();
    f.html = htmlOf(["Aceh", "1524"], ["just some words"]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /carries an arrow with no from, to and year: just some words/,
    );
  });

  await t("a review arrow the data does not state is named", () => {
    const f = clean();
    f.html = htmlOf(["Aceh", "1524"], ["Perlak \\u2192 Aceh (1700)"]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /draws Perlak → Aceh \(1700\), which the data does not state/,
    );
  });

  await t("a review arrow dated in words carries no year to match", () => {
    const f = clean();
    f.html = htmlOf(["Aceh", "1524"], ["Perlak \\u2192 Aceh (when it fell)"]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /draws Perlak → Aceh \(when it fell\), which the data does not state/,
    );
  });

  await t("a review arrow named from the wrong side is named", () => {
    const f = clean();
    f.html = htmlOf(["Aceh", "1524"], ["Samudera Pasai \\u2192 Aceh (1524)"]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /but the data names that realm Perlak in 1524/,
    );
  });

  await t("a review arrow whose successor is named wrongly is named", () => {
    // The realm the arrow points at is in the data under its full name; the arrow uses the short
    // one, which the game's own naming rule does not use at that year.
    const f = clean();
    f.ctx = {
      KINGDOMS: [ACEH, ACEH_REALM],
      realmNameAt: (k) => (k.id === "aceh" ? "Aceh Sultanate" : k.name),
      realmMergesBy: () => [
        { y: 1524, realm: "Perlak", into: "Aceh Sultanate", join: false },
      ],
    };
    f.html = htmlOf(["Aceh", "1524"], ["Perlak \\u2192 Aceh (1524)"]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /but the data names the successor Aceh Sultanate in 1524/,
    );
  });

  await t("a handover the realms-over-time list leaves out is named", () => {
    const f = clean();
    f.ctx = ctxOf([ACEH]);
    assert.match(
      succ.check(f.html, f.ctx.KINGDOMS, f.ctx)[0],
      /the realms-over-time list does not show Perlak → Aceh \(1524\)/,
    );
  });

  await t("a join is drawn from the polity that came in", () => {
    const withJoin = K({
      joins: [{ name: "Melayu", y: 680.5, when: "the 680s" }],
    });
    const f = {
      html: htmlOf(["the 680s"], []),
      ctx: ctxOf(
        [withJoin],
        [{ y: 680, realm: "Melayu", into: "Perlak", join: true }],
      ),
    };
    assert.deepStrictEqual(succ.check(f.html, f.ctx.KINGDOMS, f.ctx), []);
  });

  await t("a realm with no handovers at all states none", () => {
    assert.deepStrictEqual(succ.handovers([{ id: "x", name: "X" }]), []);
  });

  await t("the data the page is checked against is the game's own", () => {
    const all = succ.realms();
    assert.ok(all.length > 0);
    assert.strictEqual(all.length, succ.realmContext().KINGDOMS.length);
    assert.ok(all.every((k) => typeof k.id === "string" && k.id));
  });

  await t(
    "a handover the naming table cannot place is named as its data names it",
    () => {
      // The page's data and the table the names are read from are two arguments, and a test can hand
      // in a table that has the realm's handover but not the realm: both sides then fall back to the
      // names the handover itself carries.
      const f = {
        html: htmlOf(
          ["Aceh", "1524", "the 680s"],
          ["Perlak \\u2192 Aceh (1524)", "Melayu \\u2192 Perlak (680)"],
        ),
        ctx: ctxOf([], []),
      };
      const both = K({
        pred: [{ as: "Aceh", y: 1524.5 }],
        joins: [{ name: "Melayu", y: 680.5, when: "the 680s" }],
      });
      assert.deepStrictEqual(succ.check(f.html, [both], f.ctx), []);
    },
  );

  await t("a box label is read back from the entities the page writes", () => {
    assert.strictEqual(succ.decode("Ternate &amp; Tidore"), "Ternate & Tidore");
    assert.strictEqual(succ.decode("&amp;lt;"), "&lt;");
  });

  await t("a year is the calendar year the record means", () => {
    assert.strictEqual(succ.yearOf(1946.98), 1946);
    assert.strictEqual(succ.yearOf(1524), 1524);
  });

  // The report's lines are found by what they say rather than by where they sit: the two arms
  // added on 28 December 2026 (#99, #101) print their own line beside the map's.
  const lineOf = (start) => said.find((l) => l.startsWith(start)) || "";

  await t("a line the report never printed reads as nothing", () => {
    assert.strictEqual(lineOf("no line starts like this"), "");
  });

  await t("the run says how much it compared and exits zero", () => {
    const f = clean();
    const code = run({ html: f.html, ctx: f.ctx });
    assert.strictEqual(code, 0);
    assert.match(
      lineOf("succession map"),
      /^succession map: 1 handover\(s\) in the data/,
    );
    assert.match(lineOf("succession map"), /all agree$/);
    assert.match(
      lineOf("handovers played"),
      /every playable realm's handover is played/,
    );
  });

  await t("the run names each disagreement and exits one", () => {
    const f = clean();
    f.html = htmlOf(["Atlantis"], []);
    const code = run({ html: f.html, ctx: f.ctx });
    assert.strictEqual(code, 1);
    assert.match(said[0], /^FAIL /);
    assert.match(lineOf("succession map"), /disagree$/);
  });

  /** A page and data the self test can run against, with the strings it plants on. */
  const PAS = K({
    pred: [
      { as: "Samudera Pasai", y: 1297.5 },
      { as: "Aceh", y: 1524.5 },
    ],
  });
  const planted = () => ({
    html: htmlOf(
      ["Aceh", "Samudera Pasai", "1297", "1524"],
      ["Samudera Pasai \\u2192 Aceh (1524)"],
    ),
    // The naming rule the real data has: Perlak is named Samudera Pasai from the 1297 handover on,
    // which is what makes the old "Perlak -> Aceh" arrow a wrong pair rather than a right one.
    ctx: {
      KINGDOMS: [PAS, ACEH_REALM],
      realmNameAt: (k, y) =>
        k.id === "perlak" && y >= 1297 ? "Samudera Pasai" : k.name,
      realmMergesBy: () => [
        LINE_1297,
        { y: 1524, realm: "Samudera Pasai", into: "Aceh", join: false },
      ],
    },
    // The list drawn from data with the 1297 handover taken out of it: its own realms, so clearing
    // one here cannot reach the page's data and leave the next test with nothing to find.
    short: {
      KINGDOMS: [
        K({
          pred: [
            { as: "Samudera Pasai", y: 1297.5 },
            { as: "Aceh", y: 1524.5 },
          ],
        }),
        ACEH_REALM,
      ],
      realmNameAt: byName,
      realmMergesBy: () => [
        { y: 1524, realm: "Samudera Pasai", into: "Aceh", join: false },
      ],
    },
  });

  await t(
    "a fixture whose Perlak has no handover to read the join year from is refused",
    () => {
      // The self test reads the join year off the data it is comparing against. A fixture with no
      // handover there leaves it with nothing to read, and that is a fault in the fixture rather
      // than a finding about the page, so the run says so and exits 1.
      const f = planted();
      f.short = {
        KINGDOMS: [K({ pred: [] }), ACEH_REALM],
        realmNameAt: byName,
        realmMergesBy: () => [],
      };
      assert.strictEqual(run(Object.assign(f, { selfTest: true })), 1);
      assert.match(said[0], /a list without the NaN join was not reported$/);
    },
  );

  await t("a run with nothing to disagree with says so in its summary", () => {
    const html = htmlOf([], []);
    // The realm-history note's index names an id the data does not have, which is a line to skip
    // rather than a problem to report.
    run({
      html,
      ctx: ctxOf([], []),
      history: '<ul><li><a href="#nowhere">Nowhere</a></li></ul>',
    });
    assert.ok(
      said.some((l) =>
        l.includes("the six realms nobody starts are named by the rule"),
      ),
      said.join(" | "),
    );
  });

  await t("a run that disagrees about a name counts it in the summary", () => {
    // A realm nobody starts, called in the data something the naming rule does not call it: the
    // summary has to say how many disagree rather than claim they all agree.
    const demak = {
      id: "demak",
      name: "Demak Sultanate",
      year: 1478,
      nostart: true,
      succ: [],
      joins: [],
    };
    const ctx = {
      KINGDOMS: [demak],
      realmNameAt: () => "Demak",
      realmMergesBy: () => [],
    };
    run({ html: htmlOf([], []), ctx });
    assert.ok(
      said.some((l) => /\d+ of the six names disagree/.test(l)),
      said.join(" | "),
    );
  });

  await t("the self test catches all three faults it plants", () => {
    const code = run(Object.assign(planted(), { selfTest: true }));
    assert.strictEqual(code, 0);
    assert.match(
      said[0],
      /^succession self-test: the Perlak fault is caught, the wrong pair on an arrow is caught, the missing 1297 join is caught, \d+ problem\(s\) across the three$/,
    );
  });

  await t(
    "the self test says so when the page has no Pasai handover to remove",
    () => {
      const f = clean();
      assert.strictEqual(run(Object.assign(f, { selfTest: true })), 1);
      assert.deepStrictEqual(said, [
        "succession self-test: the page names no Samudera Pasai to remove",
      ]);
    },
  );

  await t(
    "the self test fails when removing the Pasai handover is not reported",
    () => {
      // A page whose Pasai name is only on the arrow, over data with no such handover: taking the
      // name out leaves the arrow broken, which is a different problem from a lost handover.
      const f = {
        html: htmlOf(["Aceh", "1524"], ["Samudera Pasai \\u2192 Aceh (1524)"]),
        ctx: ctxOf([ACEH, ACEH_REALM], [LINE]),
      };
      assert.strictEqual(run(Object.assign(f, { selfTest: true })), 1);
      assert.deepStrictEqual(said, [
        "succession self-test: removing the Pasai handover was not reported",
      ]);
    },
  );

  await t(
    "the self test says so when there is no Pasai arrow to misname",
    () => {
      const f = planted();
      f.html = htmlOf(["Aceh", "Samudera Pasai", "1297", "1524"], []);
      assert.strictEqual(run(Object.assign(f, { selfTest: true })), 1);
      assert.deepStrictEqual(said, [
        "succession self-test: the page carries no Samudera Pasai arrow to misname",
      ]);
    },
  );

  await t("the self test fails when the misnamed arrow is not reported", () => {
    // A data table that keeps the realm's own name at 1524 makes the old wrong label right again.
    const f = planted();
    f.ctx = ctxOf([PAS, ACEH_REALM], [LINE_1297, LINE]);
    assert.strictEqual(run(Object.assign(f, { selfTest: true })), 1);
    assert.deepStrictEqual(said, [
      "succession self-test: the old wrong label on the 1524 arrow was not reported",
    ]);
  });

  await t("the self test fails when the list is not short", () => {
    // A list that still carries the 1297 line over data that has the handover: nothing is missing,
    // so the third fault the self test plants was not caught.
    const f = planted();
    f.short = {
      KINGDOMS: [PAS, ACEH_REALM],
      realmNameAt: byName,
      realmMergesBy: () => [
        LINE_1297,
        { y: 1524, realm: "Samudera Pasai", into: "Aceh", join: false },
      ],
    };
    assert.strictEqual(run(Object.assign(f, { selfTest: true })), 1);
    assert.deepStrictEqual(said, [
      "succession self-test: a list without the 1297 join was not reported",
    ]);
  });

  // The realm-history note: a heading that names a realm as it was before its handover is the
  // drift the succession map had, and it has to be reported with the realm, the year and the name
  // the game uses.
  const NOTE = (id, name) =>
    '<section id="' +
    id +
    '"><h2>Realm history: ' +
    name +
    "<button>#</button></h2></section>";

  await t("a realm-history heading named past its handover is reported", () => {
    const note = NOTE("perlak", "Samudera Pasai");
    const perlak = K({ year: 840 });
    const problems = succ.historyProblems(note, ctxOf([perlak], []));
    assert.deepStrictEqual(problems, [
      'the realm-history note calls Perlak "Samudera Pasai" at 840, but the game names it "Perlak" there',
    ]);
  });

  await t(
    "a heading that agrees, and the one ampersand written as a word, say nothing",
    () => {
      const kingdoms = [
        K({ id: "ternate-tidore", name: "Ternate & Tidore", year: 1257 }),
      ];
      assert.deepStrictEqual(
        succ.historyProblems(
          NOTE("ternate-tidore", "Ternate and Tidore"),
          ctxOf(kingdoms, []),
        ),
        [],
      );
    },
  );

  // A realm that took its own name partway through: the section is headed by that later name,
  // and what it has to do is say what the realm was called before. A section that stays silent
  // about the earlier name leaves the reader with a history that starts at the handover.
  const NOTE_BODY = (id, name, body) =>
    '<section id="' +
    id +
    '"><h2>Realm history: ' +
    name +
    "<button>#</button></h2><p>" +
    body +
    "</p></section>";
  const PAJAJARAN = () =>
    K({
      id: "pajajaran",
      name: "Pajajaran",
      year: 1482,
      early: { name: "Sunda", y: 1482 },
    });

  await t(
    "a section headed by a realm's later name has to say what it was called before",
    () => {
      const note = NOTE_BODY(
        "pajajaran",
        "Pajajaran",
        "The kingdom held the highlands from 1482.",
      );
      assert.deepStrictEqual(
        succ.historyProblems(note, ctxOf([PAJAJARAN()], [])),
        [
          "the realm-history note's pajajaran section is headed Pajajaran, but the game calls the realm Sunda before 1482 and the section never says so",
        ],
      );
    },
  );

  await t("and a section that says the earlier name is left alone", () => {
    const note = NOTE_BODY(
      "pajajaran",
      "Pajajaran",
      "The Sunda kingdom took the name in 1482.",
    );
    assert.deepStrictEqual(
      succ.historyProblems(note, ctxOf([PAJAJARAN()], [])),
      [],
    );
  });

  await t("a section for a realm the data does not carry is named", () => {
    const problems = succ.historyProblems(
      NOTE("atlantis", "Atlantis"),
      ctxOf([ACEH], []),
    );
    assert.deepStrictEqual(problems, [
      "the realm-history note carries a section for atlantis, which is no realm in the data",
    ]);
  });

  await t("a section with no heading of its own is named", () => {
    const note =
      '<section id="perlak"><h2>Where Pasai is<button>#</button></h2></section>';
    assert.deepStrictEqual(succ.historyProblems(note, ctxOf([ACEH], [])), [
      'the realm-history note\'s perlak section carries no "Realm history:" heading',
    ]);
  });

  await t(
    "a realm with no section is held to the naming rule on its own",
    () => {
      // Aceh is one of the six realms nobody starts and has no section: a rule that renames it at its
      // own start year has to be reported, because the note would have nothing to show the reader.
      const aceh = {
        id: "aceh",
        name: "Aceh",
        year: 1514,
        nostart: true,
        pred: [],
        succ: [],
      };
      // One realm in this fixture, so the name is the game's answer for it: the case with two
      // realms, where the answer depends on which realm is asked, has its own test.
      const renamed = () => "Aceh Sultanate";
      const ctx = {
        KINGDOMS: [aceh],
        realmNameAt: renamed,
      };
      assert.deepStrictEqual(succ.historyProblems("", ctx), [
        'the realm-history note has no section for Aceh, and the game names it "Aceh Sultanate" at 1514 where the data calls it "Aceh"',
      ]);
    },
  );

  await t("two realms renamed by the game are both named", () => {
    const perlak = {
      id: "perlak",
      name: "Perlak",
      year: 1200,
      nostart: true,
      pred: [],
      succ: [],
    };
    const ctx = {
      KINGDOMS: [
        {
          id: "aceh",
          name: "Aceh",
          year: 1514,
          nostart: true,
          pred: [],
          succ: [],
        },
        perlak,
      ],
      realmNameAt: (k) =>
        k.id === "aceh" ? "Aceh Sultanate" : "Perlak Sultanate",
    };
    assert.deepStrictEqual(succ.historyProblems("", ctx), [
      'the realm-history note has no section for Aceh, and the game names it "Aceh Sultanate" at 1514 where the data calls it "Aceh"',
      'the realm-history note has no section for Perlak, and the game names it "Perlak Sultanate" at 1200 where the data calls it "Perlak"',
    ]);
  });

  await t("the self test fails when the note names no realm to rename", () => {
    assert.strictEqual(
      run({ selfTest: true, history: "<p>no headings here</p>" }),
      1,
    );
    assert.deepStrictEqual(said, [
      "succession self-test: the realm-history note names no Perlak to rename",
    ]);
  });

  await t(
    "the self test renames the note's heading and passes once the rename is caught",
    () => {
      // A note of this test's own, so the arm is driven without the repository's page: the heading
      // is renamed and the renamed page is what the check has to report.
      const note = NOTE("perlak", "Perlak");
      assert.strictEqual(run({ selfTest: true, history: note }), 0);
    },
  );

  // The handover table: the note states a handover, and the realm data has to play it.
  const NOTE_ONE = (id, sentence) =>
    '<section id="' +
    id +
    '">' +
    "<h2>Realm history: " +
    id +
    "<button>#</button></h2>" +
    "<p>" +
    sentence +
    "</p></section>";

  /**
   * The note the table expects: a section per row, each carrying its row's sentence, with Perlak's
   * replaced by the sentence a case hands in. The other rows are there because the check reports a
   * section with no row and a row with no section, so a note with one section would be reported
   * eleven times over.
   */
  const FULL_NOTE = (perlak) =>
    succ.HANDOVERS_IN_NOTE.map((r) =>
      NOTE_ONE(r.id, r.id === "perlak" ? perlak : r.sentence),
    ).join("");

  /** Every realm the table names, so the only disagreement a case reads is the one it made. */
  const allRealms = () =>
    succ.HANDOVERS_IN_NOTE.map((r) => ({
      id: r.id,
      name: r.id,
      year: 1,
      succ: [{ y: 0, name: r.id }],
      pred: [],
      joins: [],
    }));

  await t("a handover the note states and the data plays says nothing", () => {
    const realms = allRealms();
    const perlak = realms.find((k) => k.id === "perlak");
    perlak.name = "Perlak";
    perlak.succ = [{ y: 1524, name: "Aceh" }];
    const note = FULL_NOTE(
      "In 1524, Aceh takes Pasai and the line of rulers carries on under Aceh.",
    );
    const said = succ
      .handoverProblems(note, ctxOf(realms, []))
      .filter((x) => x.includes("Perlak"));
    assert.deepStrictEqual(said, []);
  });

  await t(
    "a handover the note states and the data does not play is named",
    () => {
      const realms = allRealms();
      const perlak = realms.find((k) => k.id === "perlak");
      perlak.name = "Perlak";
      perlak.succ = [];
      const note = FULL_NOTE(
        "In 1524, Aceh takes Pasai and the line of rulers carries on under Aceh.",
      );
      const said = succ
        .handoverProblems(note, ctxOf(realms, []))
        .filter((x) => x.includes("Perlak"));
      assert.deepStrictEqual(said, [
        'the record says Perlak\'s line carried on as Aceh in 1524 ("Aceh takes Pasai and the line of rulers carries on under Aceh"), but the realm data plays no handover to Aceh in 1524',
      ]);
    },
  );

  await t("a handover the data dates to another year is named", () => {
    const realms = allRealms();
    const perlak = realms.find((k) => k.id === "perlak");
    perlak.name = "Perlak";
    perlak.succ = [{ y: 1297, name: "Aceh" }];
    const note = FULL_NOTE(
      "Aceh takes Pasai and the line of rulers carries on under Aceh.",
    );
    const said = succ
      .handoverProblems(note, ctxOf(realms, []))
      .filter((x) => x.includes("Perlak"));
    assert.strictEqual(said.length, 1, said.join("; "));
    assert.ok(said[0].includes("in 1524"), said[0]);
  });

  await t("a section with neither a row nor a reason is named", () => {
    const note = NOTE_ONE("atlantis", "the line carries on as somewhere");
    const said = succ.handoverProblems(note, ctxOf([ACEH], []));
    assert.ok(
      said.some(
        (p) => p.includes("atlantis") && p.includes("neither a handover row"),
      ),
      said.join("; "),
    );
  });

  await t("a row whose sentence the note no longer carries is named", () => {
    const perlak = K({
      id: "perlak",
      name: "Perlak",
      year: 840,
      succ: [{ y: 1524, name: "Aceh" }],
    });
    const note = NOTE_ONE("perlak", "Aceh takes Pasai in 1524.");
    const said = succ.handoverProblems(note, ctxOf([perlak], []));
    assert.ok(
      said.some((p) => p.includes("no longer says") && p.includes("perlak")),
      said.join("; "),
    );
  });

  await t("a row for a realm the data does not carry is named", () => {
    const note = NOTE_ONE(
      "perlak",
      "Aceh takes Pasai and the line of rulers carries on under Aceh.",
    );
    const said = succ.handoverProblems(note, ctxOf([ACEH_REALM], []));
    assert.ok(
      said.some((p) => p.includes("the handover table names perlak")),
      said.join("; "),
    );
  });

  await t("a row with no section in the note is named", () => {
    const said = succ.handoverProblems("", ctxOf([ACEH], []));
    assert.ok(
      said.some((p) =>
        p.includes("the handover table carries a row for perlak"),
      ),
      said.join("; "),
    );
  });

  await t("the self test passes on this repository's own page", () => {
    assert.strictEqual(run({ selfTest: true }), 0);
    assert.match(said[0], /^succession self-test: the Perlak fault is caught/);
  });

  await t(
    "the self test says so when the note names no Perlak to rename",
    () => {
      const code = run({ selfTest: true, history: "Realm history: Aceh\n" });
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said[saisa(said)],
        "succession self-test: the realm-history note names no Perlak to rename",
      );
    },
  );

  await t(
    "the self test says so when a renamed heading is not reported",
    () => {
      // The note carries the heading the self test renames, but nothing that makes the note's
      // own check name Perlak once it is renamed, so the self test's own guard has to fire.
      const code = run({
        selfTest: true,
        history: "<h2>Realm history: Perlak</h2>",
      });
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said[saisa(said)],
        "succession self-test: a realm-history heading renamed past its handover was not reported",
      );
    },
  );

  await t(
    "a note that disagrees both ways is counted in both halves of the report",
    () => {
      // The page agrees with the data; the note does not. So the report's two halves both have
      // something to count, and the sentence a row quotes is the one the note no longer says.
      const code = run({
        html: "<svg><text>Perlak</text></svg>",
        ctx: ctxOf([K({ succ: [{ name: "Aceh", y: 1524 }] })], []),
        history:
          '<section id="perlak"><h2>Realm history: Wrong</h2><button>b</button>nothing here</section>',
      });
      assert.strictEqual(code, 1);
      assert.match(
        said.find((l) => l.startsWith("realm history: ")),
        /^realm history: 1 heading\(s\) disagree, \d+ handover\(s\) disagree$/,
      );
    },
  );

  await t(
    "a note that stops saying the sentence its row quotes is named",
    () => {
      const note =
        '<section id="perlak"><h2>Realm history: Perlak</h2><button>b</button>nothing here</section>';
      const problems = succ.handoverProblems(
        note,
        ctxOf([K({ succ: [{ name: "Aceh", y: 1524 }] })], []),
      );
      assert.ok(
        problems.some(
          (p) =>
            p.includes("no longer says") &&
            p.includes(
              "Aceh takes Pasai and the line of rulers carries on under Aceh",
            ),
        ),
        problems.join("; "),
      );
    },
  );

  await t(
    "a note that says its row's sentence, against data that plays it, is clean",
    () => {
      const note =
        '<section id="perlak"><h2>Realm history: Perlak</h2><button>b</button>' +
        "Aceh takes Pasai and the line of rulers carries on under Aceh</section>";
      // The rows for the note's other realms have no section here, which is a finding of its own;
      // what this asks is that Perlak's row says nothing about the sentence or the handover.
      assert.deepStrictEqual(
        succ
          .handoverProblems(
            note,
            ctxOf([K({ succ: [{ name: "Aceh", y: 1524 }] })], []),
          )
          .filter((x) => x.includes("perlak")),
        [],
      );
    },
  );

  await t(
    "a handover to the right successor in another year, or to another successor, is not played",
    () => {
      const note =
        '<section id="perlak"><h2>Realm history: Perlak</h2><button>b</button>' +
        "Aceh takes Pasai and the line of rulers carries on under Aceh</section>";
      for (const succs of [
        [{ name: "Aceh", y: 1600 }],
        [{ name: "Pasai", y: 1524 }],
        // A realm the data carries with no successor entry at all.
        undefined,
      ]) {
        const problems = succ.handoverProblems(
          note,
          ctxOf([K({ succ: succs })], []),
        );
        assert.ok(
          problems.some((p) => p.includes("plays no handover to Aceh in 1524")),
          problems.join("; "),
        );
      }
    },
  );

  await t("a realm whose data carries no handovers has nothing to play", () => {
    // A realm with no succ key at all - not an empty list, the key absent - is a realm that made
    // no handover in this data. It has nothing unplayed, and asking must not throw.
    const none = { id: "lamuri", name: "Lamuri", year: 1100 };
    assert.deepStrictEqual(succ.playedProblems({ KINGDOMS: [none] }), []);
  });

  await t(
    "a handover nothing plays is named, and each of the four that can play one is not",
    () => {
      const realm = (over) =>
        K(Object.assign({ id: "srivijaya", name: "Srivijaya" }, over));
      // The shape #99 asked about: the successor is in the data and nothing shows it. A successor
      // dated after the realm's end is a later handover, which the end card deliberately leaves to
      // its own year, so something has to play it.
      const unplayed = realm({
        end: { y: 1546 },
        succ: [{ name: "Pajang", y: 1568 }],
      });
      assert.deepStrictEqual(succ.playedProblems({ KINGDOMS: [unplayed] }), [
        "Srivijaya's handover to Pajang in 1568 is in the data and nothing plays it: " +
          "no status row names it, the realm-end card does not take it, and it carries no mid entry",
      ]);
      // And the four that do play one: a status row naming it, a vassal card taking the first, the
      // end card taking the first when the record dates it on or before the end, and a mid entry
      // the turn loop says at its own year.
      const played = [
        realm({
          end: { y: 1546 },
          succ: [{ name: "Pajang", y: 1568 }],
          status: [{ id: "x", y: 1568, succ: 0 }],
        }),
        realm({
          end: { y: 1546 },
          succ: [{ name: "Pajang", y: 1568 }],
          vassal: {},
        }),
        realm({ end: { y: 1568 }, succ: [{ name: "Pajang", y: 1568 }] }),
        realm({
          end: { y: 1546 },
          succ: [{ name: "Pajang", y: 1568, mid: true }],
        }),
      ];
      for (const k of played)
        assert.deepStrictEqual(
          succ.playedProblems({ KINGDOMS: [k] }),
          [],
          k.name,
        );
      // A realm nobody starts is out of scope: a card there would play to nobody.
      assert.deepStrictEqual(
        succ.playedProblems({
          KINGDOMS: [
            realm({
              nostart: true,
              end: { y: 1546 },
              succ: [{ name: "Pajang", y: 1568 }],
            }),
          ],
        }),
        [],
      );
    },
  );

  await t("the six realms nobody starts are held to the naming rule", () => {
    const demak = {
      id: "demak",
      name: "Demak",
      year: 1478,
      nostart: true,
      succ: [{ name: "Pajang", y: 1568 }],
    };
    const pajang = { id: "pajang", name: "Pajang", year: 1568, nostart: true };
    // The rule the real data has: Demak is Demak at its own year, and a realm it hands to is named
    // as the rule names it at the handover's year.
    const ctx = {
      KINGDOMS: [demak, pajang],
      realmNameAt: (k, y) =>
        k.id === "demak" && y >= 1500 ? "Demak Sultanate" : k.name,
    };
    // Demak's own year is before the rule's rename, so the file and the rule agree there; its
    // handover to Pajang is fine; what the arms catch is a file called one thing and named another.
    // The rule's own two answers, asked directly: the fixture only says something about the check
    // if it renames Demak after 1500 and leaves it alone before, which is what the real data does.
    assert.strictEqual(ctx.realmNameAt(demak, 1478), "Demak");
    assert.strictEqual(ctx.realmNameAt(demak, 1568), "Demak Sultanate");
    assert.deepStrictEqual(succ.nostartProblems(ctx), []);
    const renamed = {
      KINGDOMS: [demak, pajang],
      realmNameAt: () => "Demak Sultanate",
    };
    assert.match(
      succ.nostartProblems(renamed)[0],
      /the realm data calls Demak that in its own file, and the naming rule calls it "Demak Sultanate" at 1478/,
    );
    const chain = {
      KINGDOMS: [
        demak,
        pajang,
        {
          id: "mataram",
          name: "Mataram",
          year: 1584,
          succ: [{ name: "Pajang", y: 1600 }],
        },
      ],
      realmNameAt: (k, y) =>
        k.id === "pajang" && y >= 1600 ? "Mataram Sultanate" : k.name,
    };
    assert.match(
      succ.nostartProblems(chain)[0],
      /Mataram's handover names Pajang in 1600, and the naming rule calls that realm "Mataram Sultanate" there/,
    );
  });

  await t("the realm-history note's index is held to the naming rule", () => {
    const note =
      '<ul><li><a href="#perlak">Perlak</a></li><li><a href="#pajajaran">Pajajaran</a></li></ul>' +
      '<section id="perlak"><h2>Realm history: Perlak</h2><button>b</button>prose</section>' +
      '<section id="pajajaran"><h2>Realm history: Pajajaran</h2><button>b</button>' +
      "it was Sunda until 1482</section>";
    const perlak = K({ id: "perlak", name: "Perlak", year: 840 });
    const pajajaran = {
      id: "pajajaran",
      name: "Pajajaran",
      year: 932,
      early: { y: 1482, name: "Sunda" },
    };
    // Pajajaran's index entry keeps the realm's own name, which its section then explains; Perlak's
    // agrees. Nothing to say.
    assert.deepStrictEqual(
      succ.historyProblems(note, {
        KINGDOMS: [perlak, pajajaran],
        realmNameAt: (k, y) =>
          k.id === "pajajaran" && y < 1482 ? "Sunda" : k.name,
      }),
      [],
    );
    // The index naming Perlak as the realm it became: the drift #100 is about.
    const drifted = note.replace(
      '<a href="#perlak">Perlak</a>',
      '<a href="#perlak">Samudera Pasai</a>',
    );
    assert.match(
      succ.historyProblems(drifted, {
        KINGDOMS: [perlak, pajajaran],
        realmNameAt: (k) => k.name,
      })[0],
      /the realm-history note's index calls Perlak "Samudera Pasai", and the game names it "Perlak" at 840/,
    );
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
