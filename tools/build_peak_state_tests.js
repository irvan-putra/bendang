#!/usr/bin/env node
// The peak state builder's own tests: the walk driven by a game that answers for itself, the file
// it writes, and the rebuild of the data file that ships compared with itself. Run:
// node tools/build_peak_state_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { failureArms, runner } = require("./test_common.js");
const peaks = require("./build_peak_state.js");

const { counts, t, finish } = runner();

// The JSON source the build writes beside the script (bendang #86): the data object, where it goes,
// and a run that writes both files into a temporary tree.
t("the first-view JSON is the same table the script carries", () => {
  const entry = {
    id: "srivijaya",
    year: 1000,
    source: "the record",
    card: "c1",
    got: { year: 1000, state: "{}" },
  };
  const doc = JSON.parse(peaks.jsonOf([entry]));
  assert.deepStrictEqual(Object.keys(doc.realms), ["srivijaya"]);
  assert.strictEqual(doc.realms.srivijaya.peak, 1000);
  assert.strictEqual(doc.realms.srivijaya.year, 1000);
  assert.strictEqual(doc.realms.srivijaya.state, "{}");
  assert.strictEqual(
    peaks.jsonPath(peaks.OUT).split("/").pop(),
    "data-first-view.json",
  );
  assert.strictEqual(peaks.jsonPath("/tmp/x.js"), null);
  assert.strictEqual(
    peaks.jsonPath("/tmp/x.js", { BENDANG_BUILD_JSON: "/tmp/x.json" }),
    "/tmp/x.json",
  );
});

// What a run printed, one recorder for the whole file.
const said = [];
const log = (...a) => said.push(a.join(" "));
const err = (...a) => said.push(a.join(" "));

/** A card: the options the player may pick, and which of them the record marks. */
const card = (open, hist, opts, cid) => ({
  open,
  hist,
  opts: opts || open.map((i) => ["option " + i]),
  cid: cid === undefined ? "card-" + hist : cid,
});

/**
 * A game that answers the walk's own questions, so the walk can be driven without playing one. The
 * state is the game's, the answers are the expressions the walk asks the rules core for.
 */
const game = (o) => {
  const s = Object.assign(
    {
      t: 900,
      era: "early",
      cities: 3,
      gold: 42,
      towns: ["Palembang", "Jambi"],
      // A real save is indented JSON (site/save-text.js), and the peak strips the arc from it, so
      // the fixture is JSON too: a placeholder that is not JSON would only prove the walk never
      // reads it.
      state: JSON.stringify({ on: true, gold: 42, arc: { step: 10 } }, null, 2),
      cards: [],
      shock: null,
      loss: null,
      expedition: false,
      picked: [],
      asked: [],
      unexpected: [],
    },
    o,
  );
  const run = (src) => {
    s.asked.push(src);
    if (src.startsWith("FOCUS.push")) return 1;
    if (src === "G.t") return s.t;
    if (src === "!!G.pending") return Boolean(s.pending);
    if (src.includes("G.pending.opts.map")) return s.pending.open.slice();
    if (src.includes("G.pending.hist")) return s.pending.hist;
    if (src.startsWith("choose(")) {
      const i = Number(src.slice("choose(".length, -1));
      s.picked.push(i);
      s.pending = null;
      return i;
    }
    if (src.includes("G.era === 'early'")) return s.era === "early";
    if (src === "openExpedition()") {
      // One expedition card, the way a realm meets one: opened once, then never again.
      if (!s.expedition) return false;
      s.expedition = false;
      s.pending = card([0], -1, [["Sail on"]], "expedition");
      return true;
    }
    if (
      src ===
      "G.__ev = rollEvent(); if (G.__ev && G.__ev.choice) G.pending = withReturn(G.__ev.choice);"
    )
      return null;
    if (
      src === "if (G.__ev && G.__ev.note) G.note = G.__ev.note; G.__ev = null;"
    )
      return null;
    if (src === "endTurn()") {
      s.t += 1;
      if (s.cards.length) s.pending = s.cards.shift();
      return true;
    }
    if (src === "!!G.shockCard") return Boolean(s.shock);
    if (src === "!!G.lossCard") return Boolean(s.loss);
    if (src.startsWith("G.pending = G.shockCard")) {
      s.pending = s.shock;
      s.shock = null;
      return true;
    }
    if (src.startsWith("G.pending = G.lossCard")) {
      s.pending = s.loss;
      s.loss = null;
      return true;
    }
    if (src === "+G.t.toFixed(1)") return Math.round(s.t * 10) / 10;
    if (src.startsWith("G.pending.cid")) return s.pending.cid || "expedition";
    if (src.startsWith("G.pending.opts[")) {
      const at = Number(src.match(/opts\[(\d+)\]/)[1]);
      const o = s.pending.opts && s.pending.opts[at];
      return o ? o[0] : "";
    }
    if (src === "G.cities.length") return s.cities;
    if (src.startsWith("G.cities.map")) return s.towns;
    if (src === "Math.round(G.gold)") return Math.round(s.gold);
    if (src.startsWith("saveText(")) return s.state;
    // Anything else is a question this game does not answer: kept rather than thrown, so a test
    // can say the walk asked nothing the game of a realm would not be asked.
    s.unexpected.push(src);
    return undefined;
  };
  return { run, s };
};

/** A tree on disk holding one file, for the run itself. */
const treeOf = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "peak-state-"));
  return { dir, file: path.join(dir, "data-first-view.js") };
};

(async () => {
  await t(
    "a question this game does not answer is kept rather than answered",
    () => {
      // The double answers the walk's own questions; anything else is recorded, so a test that says
      // the walk asked nothing else is a real check rather than a hope.
      const g = game();
      assert.strictEqual(g.run("G.somethingNew()"), undefined);
      assert.deepStrictEqual(g.s.unexpected, ["G.somethingNew()"]);
    },
  );

  await t(
    "a walk that plays the documented option lands on its peak and keeps the state",
    () => {
      const g = game({ cards: [card([0, 1], 1)] });
      const got = peaks.walk(g.run, 902, "Srivijaya");
      assert.strictEqual(got.year, 902);
      assert.strictEqual(got.cities, 3);
      assert.deepStrictEqual(got.towns, ["Palembang", "Jambi"]);
      assert.strictEqual(got.gold, 42);
      assert.strictEqual(got.documented, 1);
      assert.deepStrictEqual(got.misses, []);
      assert.deepStrictEqual(JSON.parse(got.state), { on: true, gold: 42 });
      assert.deepStrictEqual(g.s.picked, [1]);
    },
  );

  await t(
    "a documented option the card does not offer is a miss, not a fallback",
    () => {
      const g = game({
        cards: [
          card([1], 0, [["Recorded"], ["Offered"]]),
          card([0], 3, [["Only"]], ""),
        ],
      });
      const got = peaks.walk(g.run, 903, "Srivajaya");
      assert.strictEqual(got.documented, 0);
      assert.deepStrictEqual(got.misses, [
        {
          t: 901,
          card: "card-0",
          documented: 0,
          open: [1],
          label: "Recorded",
        },
        {
          t: 902,
          card: "expedition",
          documented: 3,
          open: [0],
          label: "",
        },
      ]);
      assert.deepStrictEqual(g.s.picked, [1, 0]);
      assert.deepStrictEqual(g.s.unexpected, []);
    },
  );

  await t("a card with nothing the player may pick stops the walk", () => {
    const g = game({ cards: [card([], -1)] });
    assert.throws(
      () => peaks.walk(g.run, 902, "Gowa"),
      /stuck before the peak year: Gowa/,
    );
  });

  await t(
    "an expedition card opened in the early era is served and answered",
    () => {
      const g = game({ cards: [], expedition: true });
      const got = peaks.walk(g.run, 902, "Srivijaya");
      assert.strictEqual(got.year, 902);
      assert.deepStrictEqual(g.s.picked, [0]);
    },
  );

  await t("a realm the walk never reaches the year for is refused", () => {
    // A game whose clock never moves: the walk gives up after its own guard and says where it
    // stopped rather than recording a state that is not on the peak year.
    const g = game({ t: 900, era: "medieval" });
    assert.throws(
      () => peaks.walk(g.run, 20000, "Srivijaya"),
      /Srivijaya never reached 20000: stopped at 12900/,
    );
  });

  await t(
    "a card still open on the peak turn is answered without moving the clock",
    () => {
      const g = game({ t: 900, shock: card([0], -1, [["Take it"]]) });
      const got = peaks.walk(g.run, 900, "Srivijaya");
      assert.strictEqual(got.year, 900);
      assert.deepStrictEqual(g.s.picked, [0]);
    },
  );

  await t(
    "a card still open on the peak turn whose recorded option is offered takes it",
    () => {
      const g = game({
        t: 900,
        shock: card([0, 1], 0, [["Recorded"], ["Other"]]),
      });
      const got = peaks.walk(g.run, 900, "Srivijaya");
      assert.strictEqual(got.year, 900);
      assert.deepStrictEqual(g.s.picked, [0]);
      assert.deepStrictEqual(g.s.unexpected, []);
    },
  );

  await t(
    "a loss card still open on the peak turn is answered, not left hanging",
    () => {
      // A town going its own way sits in its own slot rather than the pending one, so the walk
      // serves it and answers it the way a player standing on that year would.
      const g = game({ t: 900, loss: card([0], -1, [["Let it go"]]) });
      const got = peaks.walk(g.run, 900, "Srivijaya");
      assert.strictEqual(got.year, 900);
      assert.deepStrictEqual(g.s.picked, [0]);
      assert.deepStrictEqual(g.s.unexpected, []);
    },
  );

  await t(
    "a card with nothing to pick is left open rather than looping",
    () => {
      const g = game({ t: 900, shock: card([], -1) });
      const got = peaks.walk(g.run, 900, "Srivijaya");
      assert.strictEqual(got.year, 900);
      assert.deepStrictEqual(g.s.picked, []);
    },
  );

  await t(
    "the file carries every entry's peak, year, source, card and state",
    () => {
      const text = peaks.render([
        {
          id: "srivijaya",
          year: 1000,
          source: "a source",
          card: "a card",
          got: {
            year: 1000.1,
            cities: 7,
            towns: ["a"],
            gold: 1,
            state: "SAVE",
          },
        },
      ]);
      assert.match(text, /^\/\/ bendang rules core: the peak state/);
      assert.match(text, /const FIRST_VIEW = \{/);
      assert.match(text, /"srivijaya": \{/);
      assert.match(text, /peak: 1000,/);
      assert.match(text, /year: 1000\.1,/);
      assert.match(text, /source: "a source",/);
      assert.match(text, /card: "a card",/);
      assert.match(text, /state: "SAVE",/);
    },
  );

  await t(
    "the run writes one entry per realm and says what it played",
    async () => {
      said.length = 0;
      const { dir, file } = treeOf();
      try {
        const code = await peaks.main({
          peaks: [
            { id: "a", realm: "A", year: 1000, source: "s", card: "c" },
            { id: "b", realm: "B", year: 1100, source: "s", card: "c" },
          ],
          out: file,
          walk: () => ({
            year: 1000.1,
            cities: 7,
            towns: ["a"],
            gold: 12,
            documented: 0,
            misses: [],
            state: "SAVE",
          }),
          log,
          err,
        });
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(said, [
          "a peak 1000.1 towns 7 gold 12 bytes 4",
          "b peak 1000.1 towns 7 gold 12 bytes 4",
        ]);
        const text = fs.readFileSync(file, "utf8");
        assert.match(text, /\ba: \{/);
        assert.match(text, /\bb: \{/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t("a run given a JSON path writes the same table as data", async () => {
    said.length = 0;
    const { dir, file } = treeOf();
    const json = path.join(dir, "data-first-view.json");
    try {
      const code = await peaks.main({
        peaks: [{ id: "a", realm: "A", year: 1000, source: "s", card: "c" }],
        out: file,
        env: { BENDANG_BUILD_JSON: json },
        walk: () => ({
          year: 1000.1,
          cities: 7,
          towns: ["a"],
          gold: 12,
          documented: 0,
          misses: [],
          state: "SAVE",
        }),
        log,
        err,
      });
      assert.strictEqual(code, 0);
      const doc = JSON.parse(fs.readFileSync(json, "utf8"));
      assert.deepStrictEqual(Object.keys(doc.realms), ["a"]);
      assert.strictEqual(doc.realms.a.peak, 1000);
      assert.strictEqual(doc.realms.a.state, "SAVE");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t(
    "the run names what went wrong when a realm cannot be played",
    async () => {
      said.length = 0;
      const { dir, file } = treeOf();
      try {
        const code = await peaks.main({
          peaks: [
            { id: "a", realm: "Nowhere", year: 1000, source: "s", card: "c" },
          ],
          out: file,
          walk: () => {
            throw new Error("no realm Nowhere");
          },
          log,
          err,
        });
        assert.strictEqual(code, 1);
        assert.deepStrictEqual(said, ["peak state: no realm Nowhere"]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t(
    "the run names a failure that carries no message of its own",
    async () => {
      said.length = 0;
      const { dir, file } = treeOf();
      try {
        const code = await peaks.main({
          peaks: [{ id: "a", realm: "A", year: 1000, source: "s", card: "c" }],
          out: file,
          walk: () => {
            // eslint-disable-next-line no-throw-literal
            throw "the clock stopped";
          },
          log,
          err,
        });
        assert.strictEqual(code, 1);
        assert.deepStrictEqual(said, ["peak state: the clock stopped"]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t("a realm the rules core does not know is refused by name", () => {
    assert.throws(() => peaks.peakState("nowhere", 1000), /no realm nowhere/);
  });

  await t(
    "rebuilding the data file that ships writes the data file that ships",
    async () => {
      // The real realms, played through the rules core: what comes out has to be the file the site
      // loads, or the first views are replaying a state normal play no longer produces.
      said.length = 0;
      const committed = fs.readFileSync(peaks.OUT, "utf8");
      const { dir, file } = treeOf();
      try {
        const code = await peaks.main({ out: file, log, err });
        assert.strictEqual(code, 0);
        assert.strictEqual(said.length, peaks.PEAKS.length);
        assert.strictEqual(
          fs.readFileSync(file, "utf8"),
          committed,
          "the rebuild differs from the data file that ships",
        );
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
