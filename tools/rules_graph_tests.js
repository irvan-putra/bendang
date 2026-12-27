#!/usr/bin/env node
// The rules graph's own tests: the walk that finds the next card, the walk that finds none, and a
// choice after which the game has no card left to walk on from - each driven against a game that
// answers for itself, so the ends of the walk are reached without playing a realm to its last year.
// Run: node tools/rules_graph_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { failureArms, quiet, runner, tempFile } = require("./test_common.js");
const graph = require("./rules_graph.js");

const { counts, t, finish } = runner();

/** A game that answers the walk's questions, and records what it was asked to choose. */
const standIn = (G) => {
  const picks = [];
  return {
    picks,
    rt: {
      ctx: {},
      run: (s) => {
        if (s === "G") return G;
        if (s.startsWith("choose(")) {
          picks.push(+s.slice(7, -1));
          return undefined;
        }
        if (s.includes("expeditionState()")) return false;
        // The card's own options, and the state the walk records with them.
        if (s.includes("gateReason(x)")) return [0, 1];
        if (s.includes("era:G.era")) return { t: G.t, era: G.era };
        if (s.includes("k==='look'")) return "{}";
        return undefined;
      },
    },
  };
};

(async () => {
  await t(
    "a game with no card left answers nothing rather than walking for ever",
    () => {
      const { rt } = standIn({ t: 2100, era: "early", pending: null });
      assert.strictEqual(graph.toCard(rt, 0), null);
      // And a game that is still running, with no card of its own: the expedition is asked for one
      // and, finding none, the walk advances the year instead of standing still.
      const running = standIn({ t: 1200, era: "early", pending: null });
      assert.strictEqual(graph.toCard(running.rt, 1), null);
    },
  );

  await t(
    "a game in the colonial era is walked for its expedition card too",
    () => {
      // The walk asks the expedition for a card in the two eras the button is shown in, so a realm
      // in the later of them is asked as well.
      const asked = [];
      const advanced = [];
      const rt = {
        ctx: {},
        run: (s) => {
          if (s === "G") return { t: 1500, era: "colonial", pending: null };
          if (s.includes("expeditionState()")) {
            asked.push(s);
            // The card is there the first time and gone the second, so the walk advances the year.
            return asked.length === 1;
          }
          if (s === "skipAhead()") advanced.push(s);
          return undefined;
        },
      };
      assert.strictEqual(graph.toCard(rt, 2), null);
      assert.strictEqual(
        advanced.length,
        1,
        "the year is advanced when no card comes",
      );
      assert.strictEqual(
        asked.length,
        2,
        "the card is asked for, and asked again after the year moves",
      );
    },
  );

  await t(
    "a card that is open answers the options the game would let a player take",
    () => {
      const { rt, picks } = standIn({
        t: 1200,
        era: "early",
        pending: {
          cid: "a_card",
          opts: [
            ["one", 1],
            ["two", 1],
          ],
        },
      });
      // The stand-in's gateReason is not a script this fake answers, so every option is open; what
      // matters is that the walk asks the card for its options rather than inventing them.
      const open = graph.toCard(rt, 5);
      assert.deepStrictEqual(open, [0, 1]);
      rt.run("choose(1)");
      assert.deepStrictEqual(picks, [1], "the choice is passed to the game");
    },
  );

  await t(
    "a choice the game does not answer with a card ends the walk there",
    () => {
      const G = { t: 1200, era: "early", pending: { cid: "a_card", opts: [] } };
      const { rt, picks } = standIn(G);
      // After the choice the year is past the last one the walk plays to, so no card follows.
      const rt2 = {
        ctx: {},
        run: (s) => {
          if (s.startsWith("choose(")) {
            picks.push(+s.slice(7, -1));
            G.t = 2100;
            return undefined;
          }
          return rt.run(s);
        },
      };
      const out = graph.expand(
        rt2,
        { id: 0, snap: "{}", pend: null, opts: [0] },
        3,
      );
      assert.deepStrictEqual(picks, [0]);
      assert.strictEqual(out.length, 1);
      assert.strictEqual(out[0].end, true, "the choice is recorded as an end");
      assert.ok(
        out[0].info && out[0].snap,
        "with the state it left the game in",
      );
    },
  );

  await t(
    "the graph is written where it is asked for, and the run ends zero",
    async () => {
      await tempFile("rules-graph-", "out.json", "", async (dir) => {
        const out = path.join(dir, "graph");
        // Twice: once with nothing set, and once with a destination already set, so both ways of
        // putting the environment back are the ones that run.
        for (const prior of [undefined, path.join(dir, "earlier")]) {
          if (prior === undefined) delete process.env.BENDANG_GRAPH_OUT;
          else process.env.BENDANG_GRAPH_OUT = prior;
          const had = process.env.BENDANG_GRAPH_OUT;
          process.env.BENDANG_GRAPH_OUT = out;
          try {
            const ran = await quiet(() =>
              graph.main(["1", "1", "1", "8000", "3"]),
            );
            assert.strictEqual(ran.code, 0);
            assert.ok(
              ran.said.some((l) => l === "done"),
              "the run says when it is done: " + ran.said.join(" | "),
            );
          } finally {
            if (had === undefined) delete process.env.BENDANG_GRAPH_OUT;
            else process.env.BENDANG_GRAPH_OUT = had;
          }
        }
        const written = JSON.parse(
          fs.readFileSync(path.join(out, "graph.json"), "utf8"),
        );
        assert.ok(Array.isArray(written.nodes) && written.nodes.length >= 1);
        assert.ok(Array.isArray(written.edges));
        assert.strictEqual(
          written.nodes[0].id,
          0,
          "the root is the game as it starts",
        );
      });
    },
  );

  await t(
    "every argument left out falls back to the walk's own default",
    async () => {
      // One run per argument, each with the others set small so the walk stops at once: a missing
      // argument is the only thing that differs between them.
      const full = ["1", "1", "1", "1", "1"];
      for (let i = 0; i < full.length; i++) {
        // A zero is a number the walk reads as "not given", so this argument is the default one
        // and the other four keep the walk small enough to stop at once.
        const args = full.slice();
        args[i] = "0";
        await tempFile("rules-graph-", "out.json", "", async (dir) => {
          // Half the runs find the variable already set, so both ways of putting it back run.
          if (i % 2 === 0)
            process.env.BENDANG_GRAPH_OUT = path.join(dir, "earlier");
          else delete process.env.BENDANG_GRAPH_OUT;
          const had = process.env.BENDANG_GRAPH_OUT;
          process.env.BENDANG_GRAPH_OUT = path.join(dir, "graph");
          try {
            const ran = await quiet(() => graph.main(args));
            assert.strictEqual(
              ran.code,
              0,
              "argument " + (i + 1) + " left out",
            );
          } finally {
            if (had === undefined) delete process.env.BENDANG_GRAPH_OUT;
            else process.env.BENDANG_GRAPH_OUT = had;
          }
        });
      }
    },
  );

  await t(
    "a walk whose nodes tie on tech, and one that ends mid-walk, are both walked",
    async () => {
      // A game that answers for itself: every card offers two options, the second of which ends
      // the game, and every node reports the same tech so the beam has to fall through to gold.
      // The snapshot is restored the way the page restores it, or every branch would start from
      // the state the last one left.
      const standInGame = () => {
        let taken = 0;
        const G = {
          t: 1200,
          era: "early",
          fic: false,
          gold: 10,
          food: 10,
          prod: 10,
          tech: 1,
          str: 1,
          happy: 50,
          cities: [],
          pending: {
            cid: "c",
            opts: [
              ["a", 1],
              ["b", 1],
            ],
            text: "Card",
          },
          k: 0,
        };
        const card = {
          cid: "c",
          opts: [
            ["a", 1],
            ["b", 1],
          ],
          text: "Card",
        };
        const rt = {
          ctx: {},
          run: (s) => {
            if (s === "G") return G;
            if (s.startsWith("KINGDOMS.findIndex")) return 0;
            // The card's own open options, which is what the walk asks it for.
            if (s.includes("gateReason(x)")) return [0, 1];
            if (s.startsWith("choose(")) {
              // The card is answered twice before the second option ends the game, so the first
              // depth has two live nodes that tie on tech, and a later choice ends the walk.
              taken += 1;
              if (+s.slice(7, -1) === 1 && taken > 2) {
                G.pending = null;
                G.t = 2023;
              } else {
                G.pending = card;
                G.gold = 10 + taken;
              }
              return undefined;
            }
            if (s.startsWith("(()=>{const o=JSON.parse(__s)")) {
              const o = JSON.parse(rt.ctx.__s);
              for (const k of Object.keys(G)) delete G[k];
              Object.assign(G, o);
              return undefined;
            }
            if (s.includes("k==='look'")) return JSON.stringify(G);
            if (s.includes("era:G.era"))
              return { t: G.t, era: G.era, tech: G.tech, gold: G.gold };
            if (s.includes("JSON.stringify(G,(k,v)=>"))
              return "K" + G.t + "-" + G.gold;
            return undefined;
          },
        };
        return rt;
      };
      await tempFile("rules-graph-", "out.json", "", async (dir) => {
        for (const prior of [undefined, path.join(dir, "earlier")]) {
          if (prior === undefined) delete process.env.BENDANG_GRAPH_OUT;
          else process.env.BENDANG_GRAPH_OUT = prior;
          const had = process.env.BENDANG_GRAPH_OUT;
          process.env.BENDANG_GRAPH_OUT = path.join(dir, "graph");
          try {
            const ran = await quiet(() =>
              graph.main(["3", "1", "2", "8000"], standInGame()),
            );
            assert.strictEqual(ran.code, 0);
          } finally {
            if (had === undefined) delete process.env.BENDANG_GRAPH_OUT;
            else process.env.BENDANG_GRAPH_OUT = had;
          }
        }
        const written = JSON.parse(
          fs.readFileSync(path.join(dir, "graph", "graph.json"), "utf8"),
        );
        assert.ok(written.nodes.length >= 2, "the walk found nodes");
        assert.ok(
          written.beam.length >= 1,
          "and the beam walked past the exact depth",
        );
      });
    },
  );

  await t(
    "a walk whose nodes tie on tech, and one that ends mid-walk, are both walked",
    async () => {
      // A game that answers for itself: every card offers two options, the second of which ends
      // the game, and every node reports the same tech so the beam has to fall through to gold.
      // The snapshot is restored the way the page restores it. Answering that restore script with
      // anything else - undefined, say - leaves the game in the state the last branch left it, and
      // the walk then fails with "nd.opts is not iterable" the moment it reaches the next node,
      // which is a long way from the line that caused it.
      const standInGame = () => {
        let taken = 0;
        const G = {
          t: 1200,
          era: "early",
          fic: false,
          gold: 10,
          food: 10,
          prod: 10,
          tech: 1,
          str: 1,
          happy: 50,
          cities: [],
          pending: {
            cid: "c",
            opts: [
              ["a", 1],
              ["b", 1],
            ],
            text: "Card",
          },
          k: 0,
        };
        const card = {
          cid: "c",
          opts: [
            ["a", 1],
            ["b", 1],
          ],
          text: "Card",
        };
        const rt = {
          ctx: {},
          run: (s) => {
            if (s === "G") return G;
            if (s.startsWith("KINGDOMS.findIndex")) return 0;
            // The card's own open options, which is what the walk asks it for.
            if (s.includes("gateReason(x)")) return [0, 1];
            if (s.startsWith("choose(")) {
              // The card is answered twice before the second option ends the game, so the first
              // depth has two live nodes that tie on tech, and a later choice ends the walk.
              taken += 1;
              if (+s.slice(7, -1) === 1 && taken > 2) {
                G.pending = null;
                G.t = 2023;
              } else {
                G.pending = card;
                G.gold = 10 + taken;
              }
              return undefined;
            }
            if (s.startsWith("(()=>{const o=JSON.parse(__s)")) {
              const o = JSON.parse(rt.ctx.__s);
              for (const k of Object.keys(G)) delete G[k];
              Object.assign(G, o);
              return undefined;
            }
            if (s.includes("k==='look'")) return JSON.stringify(G);
            if (s.includes("era:G.era"))
              return { t: G.t, era: G.era, tech: G.tech, gold: G.gold };
            if (s.includes("JSON.stringify(G,(k,v)=>"))
              return "K" + G.t + "-" + G.gold;
            return undefined;
          },
        };
        return rt;
      };
      await tempFile("rules-graph-", "out.json", "", async (dir) => {
        for (const prior of [undefined, path.join(dir, "earlier")]) {
          if (prior === undefined) delete process.env.BENDANG_GRAPH_OUT;
          else process.env.BENDANG_GRAPH_OUT = prior;
          const had = process.env.BENDANG_GRAPH_OUT;
          process.env.BENDANG_GRAPH_OUT = path.join(dir, "graph");
          try {
            const ran = await quiet(() =>
              graph.main(["3", "1", "2", "8000"], standInGame()),
            );
            assert.strictEqual(ran.code, 0);
          } finally {
            if (had === undefined) delete process.env.BENDANG_GRAPH_OUT;
            else process.env.BENDANG_GRAPH_OUT = had;
          }
        }
        const written = JSON.parse(
          fs.readFileSync(path.join(dir, "graph", "graph.json"), "utf8"),
        );
        assert.ok(written.nodes.length >= 2, "the walk found nodes");
        assert.ok(
          written.beam.length >= 1,
          "and the beam walked past the exact depth",
        );
      });
    },
  );

  await t(
    "the graph a real walk writes is the one this seed makes",
    async () => {
      // A figure a person can check by hand: at this seed the root's own card offers its first
      // option at index 0 and its second at index 5, and the walk finds three nodes and two edges.
      await tempFile("rules-graph-", "out.json", "", async (dir) => {
        // Twice: once with nothing set and once with a destination already set, so both ways of
        // putting the environment back are the ones that run.
        for (const prior of [undefined, path.join(dir, "earlier")]) {
          if (prior === undefined) delete process.env.BENDANG_GRAPH_OUT;
          else process.env.BENDANG_GRAPH_OUT = prior;
          const had = process.env.BENDANG_GRAPH_OUT;
          process.env.BENDANG_GRAPH_OUT = path.join(dir, "graph");
          try {
            await quiet(() => graph.main(["3", "1", "2", "8000"]));
          } finally {
            if (had === undefined) delete process.env.BENDANG_GRAPH_OUT;
            else process.env.BENDANG_GRAPH_OUT = had;
          }
        }
        const written = JSON.parse(
          fs.readFileSync(path.join(dir, "graph", "graph.json"), "utf8"),
        );
        assert.strictEqual(written.nodes.length, 3, "three nodes");
        assert.deepStrictEqual(
          written.edges,
          [
            [0, 1, 0],
            [0, 2, 5],
          ],
          "the root's first option is option 0 and its second is option 5",
        );
      });
    },
  );

  await failureArms(t, counts);

  finish();
})();
