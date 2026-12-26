#!/usr/bin/env node
// The succession layout check's own tests: a caption on a caption, a box on a box, an arrow
// through a caption, an arrow ending on no box and an arrow between two boxes the data does not
// name, all handed in as a diagram rather than measured off a page. Run:
// node tools/succession_layout_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms } = require("./test_common.js");
const layout = require("./succession_layout_check.js");

const counts = { pass: 0, fail: 0 };
// One test's outcome: nothing when it held, or the reason it did not. A value rather than a branch
// inside the runner, so the runner's own failure line can be driven by a test that throws.
const why = async (fn) => {
  try {
    await fn();
    return "";
  } catch (e) {
    return (e && e.message) || "it threw";
  }
};
const t = async (name, fn) => {
  const reason = await why(fn);
  if (reason) {
    counts.fail++;
    console.log("FAIL " + name + ": " + reason);
  } else {
    counts.pass++;
    console.log("ok   " + name);
  }
};

const box = (label, x, y, w = 10, h = 10) => ({ label, x, y, w, h });
/** An arrow from one point to another, with the points sampled the way the page samples them. */
const arrow = (
  from,
  to,
  d = "M" + from.x + " " + from.y + "L" + to.x + " " + to.y,
) => ({
  d,
  from,
  to,
  pts: [from, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, to],
  arrow: true,
});
const at = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** A diagram with nothing wrong with it: two boxes, their names above them, and the arrow the data
 *  names between them. A name inside its box would be a caption the arrow crosses, which is the
 *  fault the check looks for. */
const clean = () => {
  const a = box("Alpha", 0, 0);
  const b = box("Beta", 100, 0);
  const texts = [
    { label: "Alpha", x: 0, y: -20, w: 10, h: 8 },
    { label: "Beta", x: 100, y: -20, w: 10, h: 8 },
  ];
  const paths = [arrow(at(a), at(b))];
  return {
    texts,
    rects: [
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 100, y: 0, w: 10, h: 10 },
    ],
    paths,
    arrows: paths.filter((p) => p.arrow),
    boxes: [a, b],
  };
};
const PAIRS = [["Alpha", "Beta"]];

(async () => {
  await t("a diagram whose arrows follow the record has nothing to say", () => {
    assert.deepStrictEqual(layout.problems(clean(), PAIRS), []);
  });

  await t("an arrow that ends on no box is named", () => {
    const m = clean();
    m.arrows[0].to = { x: 900, y: 900 };
    assert.match(
      layout.problems(m, PAIRS)[0],
      /ends on no box \(Alpha to nothing\)/,
    );
  });

  await t("an arrow between two boxes the data does not name is named", () => {
    const m = clean();
    m.boxes.push(box("Gamma", 200, 0));
    m.arrows[0].to = at(m.boxes[2]);
    assert.match(
      layout.problems(m, PAIRS)[0],
      /the arrow from "Alpha" to "Gamma" is not a handover the data names/,
    );
  });

  await t("with no record to hold them to, the arrows are left alone", () => {
    const m = clean();
    m.arrows[0].to = { x: 900, y: 900 };
    assert.deepStrictEqual(layout.problems(m), []);
  });

  await t("two captions on each other are named", () => {
    const m = clean();
    m.texts.push({ label: "on top", x: 0, y: -19, w: 10, h: 8 });
    assert.match(
      layout.problems(m, PAIRS)[0],
      /caption "Alpha" overlaps "on top"/,
    );
  });

  await t("two boxes on each other are named", () => {
    const m = clean();
    m.rects.push({ x: 2, y: 2, w: 5, h: 5 });
    assert.ok(layout.problems(m, PAIRS).includes("two boxes overlap"));
  });

  await t("an arrow that passes through a caption is named", () => {
    const m = clean();
    m.texts.push({ label: "in the way", x: 50, y: 0, w: 10, h: 10 });
    assert.match(layout.problems(m, PAIRS)[0], /passes through "in the way"/);
  });

  await t("a box is found by the point on it, or not at all", () => {
    const boxes = [box("A", 0, 0)];
    assert.strictEqual(layout.boxAt(boxes, { x: 5, y: 5 }).label, "A");
    assert.strictEqual(layout.boxAt(boxes, { x: 500, y: 500 }), null);
  });

  await t("the run says what the diagram holds and exits zero", async () => {
    const said = [];
    const say = (x) => said.push(x);
    const code = await layout.main({
      open: async () => ({
        session: null,
        async send() {
          return { result: { result: { value: JSON.stringify(clean()) } } };
        },
        close: async () => undefined,
      }),
      pairs: PAIRS,
      log: say,
      err: say,
    });
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "succession layout: 2 captions, 2 boxes, 1 arrows, 1 handovers in the data, every arrow ends where the data says",
    ]);
  });

  await t("the run names a caption on an arrow and exits one", async () => {
    const m = clean();
    m.texts.push({ label: "in the way", x: 50, y: 0, w: 10, h: 10 });
    const said = [];
    const say = (x) => said.push(x);
    const code = await layout.main({
      open: async () => ({
        session: null,
        async send() {
          return { result: { result: { value: JSON.stringify(m) } } };
        },
        close: async () => undefined,
      }),
      pairs: PAIRS,
      log: say,
      err: say,
    });
    assert.strictEqual(code, 1);
    assert.match(
      said[0],
      /^FAIL the arrow "M5 5L105 5" passes through "in the way"/,
    );
    assert.match(said[1], /1 problem\(s\)/);
  });

  await t("a page with no diagram is an error, not a pass", async () => {
    const said = [];
    const say = (x) => said.push(x);
    const code = await layout.main({
      open: async () => ({
        session: null,
        async send() {
          return {
            result: {
              result: { value: JSON.stringify({ error: "no diagram" }) },
            },
          };
        },
        close: async () => undefined,
      }),
      log: say,
      err: say,
    });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, ["succession layout: no diagram"]);
  });

  await t("a page that will not open says so instead of throwing", async () => {
    const said = [];
    const say = (x) => said.push(x);
    const code = await layout.main({
      open: async () => {
        throw new Error("no browser here");
      },
      log: say,
      err: say,
    });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "succession layout: could not measure: no browser here",
    ]);
  });

  /** A page that answers with the diagram given. */
  const pageOf = (m) => async () => ({
    session: null,
    async send() {
      return { result: { result: { value: JSON.stringify(m) } } };
    },
    close: async () => undefined,
  });

  await t("the self test catches both faults it plants", async () => {
    const said = [];
    const say = (x) => said.push(x);
    const m = clean();
    m.texts.push({ label: "The 1568 handover", x: 0, y: -20, w: 20, h: 8 });
    // The arrow the second plant moves is the one the record names, so the boxes are named for it.
    m.boxes = [
      box("Srivijaya", 0, 0),
      box("Majapahit", 100, 0),
      box("Demak", 200, 0),
    ];
    m.arrows[0].from = at(m.boxes[0]);
    m.arrows[0].to = at(m.boxes[1]);
    m.paths[0] = m.arrows[0];
    const code = await layout.main({
      selfTest: true,
      open: pageOf(m),
      log: say,
      err: say,
    });
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "succession layout self-test: a caption moved onto an arrow is caught",
      "succession layout self-test: an arrow ending on a box the data does not name is caught",
    ]);
  });

  await t("the self test says so when there is nothing to move", async () => {
    const said = [];
    const say = (x) => said.push(x);
    const code = await layout.main({
      selfTest: true,
      open: pageOf(clean()),
      log: say,
      err: say,
    });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "succession layout self-test: nothing to move",
    ]);
  });

  await t("the self test says so when there is no arrow to move", async () => {
    // A caption to move and an arrow to move it onto, but no arrow the record names between the
    // two boxes the second plant looks for.
    const m = clean();
    m.texts.push({ label: "The 1568 handover", x: 0, y: -20, w: 20, h: 8 });
    const said = [];
    const say = (x) => said.push(x);
    const code = await layout.main({
      selfTest: true,
      open: pageOf(m),
      log: say,
      err: say,
    });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "succession layout self-test: a caption moved onto an arrow is caught",
      "succession layout self-test: no Srivijaya arrow to move, or no box to move it to",
    ]);
  });

  await t("a diagram with nothing measured has nothing to hold", () => {
    // No arrows at all, and an arrow with no boxes to sit on: both read as nothing, not as a fault.
    assert.deepStrictEqual(
      layout.problems({ texts: [], rects: [], paths: [] }, PAIRS),
      [],
    );
    assert.match(
      layout.problems(
        {
          texts: [],
          rects: [],
          paths: [],
          arrows: [{ d: "M0 0L1 1", from: { x: 0, y: 0 }, to: { x: 1, y: 1 } }],
        },
        PAIRS,
      )[0],
      /ends on no box \(nothing to nothing\)/,
    );
  });

  await t("an arrow that starts on no box is named too", () => {
    const m = clean();
    m.arrows[0].from = { x: 900, y: 900 };
    assert.match(
      layout.problems(m, PAIRS)[0],
      /ends on no box \(nothing to Beta\)/,
    );
  });

  await t(
    "the self test says so when the diagram has no boxes at all",
    async () => {
      const m = clean();
      m.texts.push({ label: "The 1568 handover", x: 0, y: -20, w: 20, h: 8 });
      delete m.boxes;
      const said = [];
      const say = (x) => said.push(x);
      const code = await layout.main({
        selfTest: true,
        open: pageOf(m),
        log: say,
        err: say,
      });
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "succession layout self-test: a caption moved onto an arrow is caught",
        "succession layout self-test: no Srivijaya arrow to move, or no box to move it to",
      ]);
    },
  );

  await t(
    "the self test fails when the caption it moved is not reported",
    async () => {
      // A caption with no measured size cannot be caught on an arrow, so the plant is missed.
      const m = clean();
      m.texts.push({ label: "The 1568 handover" });
      const said = [];
      const say = (x) => said.push(x);
      const code = await layout.main({
        selfTest: true,
        open: pageOf(m),
        log: say,
        err: say,
      });
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "succession layout self-test: a caption on an arrow was not reported",
      ]);
    },
  );

  await t(
    "the self test fails when the arrow it moved is still a named handover",
    async () => {
      // The record here names the move the plant makes, so nothing is caught and the self test says
      // so rather than passing on a check that has stopped looking.
      const m = clean();
      m.texts.push({ label: "The 1568 handover", x: 0, y: -20, w: 20, h: 8 });
      m.boxes = [
        box("Srivijaya", 0, 0),
        box("Majapahit", 100, 0),
        box("Demak", 200, 0),
      ];
      m.arrows[0].from = at(m.boxes[0]);
      m.arrows[0].to = at(m.boxes[1]);
      m.paths[0] = m.arrows[0];
      const said = [];
      const say = (x) => said.push(x);
      const code = await layout.main({
        selfTest: true,
        open: pageOf(m),
        pairs: [
          ["Srivijaya", "Majapahit"],
          ["Srivijaya", "Demak"],
        ],
        log: say,
        err: say,
      });
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "succession layout self-test: a caption moved onto an arrow is caught",
        "succession layout self-test: an arrow onto the wrong box was not reported",
      ]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
