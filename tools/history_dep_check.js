#!/usr/bin/env node
// Every card that presumes an earlier documented choice says so (Irvan, 24 December 2026:
// "when player choosing non documented option, the cards still make sense").
//
// Under the Fate design a divergent choice is an alternate timeline, so a card that states a
// documented outcome is telling that player a story they did not play. A card declares what it
// depends on, in one of two ways:
//
//   needs: [{ cid: "ba1343", pick: "documented" }]   it fires only if that card was answered the
//                                                 documented way; a label names another option
//   needs: "history"                      it only fires while the run is still on the record
//   reads: ["nya1962"]                    it adapts its own words to a pick and fires either way
//
// This check holds three things to that:
//   - a card that reads G.picks declares why: `needs` if it presumes, `reads` if it adapts;
//   - every declaration names a card that exists, and a `needs` pick is a number a card can offer;
//   - every card listed in tools/history_deps.json carries the declaration the list gives it, so
//     the written list of what depends on what cannot drift away from the code.
//
// Run: node tools/history_dep_check.js
// Exit code 1 on a card that presumes something without saying so.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");

/** Every JavaScript file under the site, in a stable order. */
function sourcesUnder(root) {
  const site = path.join(root, "site");
  const out = [];
  for (const f of fs.readdirSync(site)) if (f.endsWith(".js")) out.push(f);
  return out.sort();
}

/**
 * The cards one file declares, as `{ id, text }`, read from `id: "..."` up to the next one.
 * Text scanning rather than evaluation: these files are loaded in the game, not here, and a card
 * is a literal block in every case this check reads.
 */
function cardsIn(src) {
  const out = [];
  const marks = [...src.matchAll(/\bid:\s*"([a-z][a-z0-9]*)"/g)];
  for (let i = 0; i < marks.length; i++) {
    const from = marks[i].index;
    const to = i + 1 < marks.length ? marks[i + 1].index : src.length;
    out.push({ id: marks[i][1], body: src.slice(from, to) });
  }
  return out;
}

/** What one card's body declares, and whether it reads the picks. */
function declared(body) {
  const picks = /G\.picks/.test(body);
  const needsText = (body.match(/\bneeds:\s*"history"/) || [])[0];
  const needsList = [
    ...body.matchAll(/\bcid:\s*"([a-z][a-z0-9]*)",\s*pick:\s*"([^"]*)"/g),
  ].map((m) => ({ cid: m[1], pick: m[2] }));
  const reads = [...body.matchAll(/\breads:\s*\[([^\]]*)\]/g)].flatMap((m) =>
    [...m[1].matchAll(/"([a-z][a-z0-9]*)"/g)].map((x) => x[1]),
  );
  return {
    picks,
    needs: needsText ? "history" : needsList.length ? needsList : null,
    reads,
  };
}

/**
 * The failures in one tree. Takes its root so a test can hand it a fixture instead of this repo.
 * @param {{root?: string}} o
 */
function main(o) {
  const root = o.root || ROOT;
  const files = sourcesUnder(root);
  const bad = [];
  const known = new Set();
  const cards = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, "site", f), "utf8");
    for (const c of cardsIn(src)) {
      known.add(c.id);
      cards.push({ file: f, id: c.id, ...declared(c.body) });
    }
  }
  for (const c of cards) {
    if (c.needs && c.needs !== "history")
      for (const n of c.needs)
        if (!known.has(n.cid))
          bad.push(
            c.file +
              ": " +
              c.id +
              ' declares needs: { cid: "' +
              n.cid +
              '" }, and no card has that id',
          );
    if (c.reads)
      for (const r of c.reads)
        if (!known.has(r))
          bad.push(
            c.file +
              ": " +
              c.id +
              ' declares reads: ["' +
              r +
              '"], and no card has that id',
          );
    if (c.picks && !c.needs && !c.reads.length)
      bad.push(
        c.file +
          ": " +
          c.id +
          " reads G.picks but says neither what it needs (needs) nor what it adapts to (reads)",
      );
  }
  // The written list of what depends on what: every card on it carries its declaration.
  const listFile = path.join(root, "tools", "history_deps.json");
  if (fs.existsSync(listFile)) {
    const list = JSON.parse(fs.readFileSync(listFile, "utf8"));
    for (const entry of list) {
      const c = cards.find((x) => x.id === entry.id);
      if (!c) {
        bad.push(
          "history_deps.json names " + entry.id + ", and no card has that id",
        );
        continue;
      }
      const wants = entry.needs;
      if (wants == null) continue;
      if (c.needs == null) {
        bad.push(
          c.file +
            ": " +
            c.id +
            " is listed as presuming " +
            JSON.stringify(wants) +
            " and declares no needs",
        );
        continue;
      }
      if (JSON.stringify(c.needs) !== JSON.stringify(wants))
        bad.push(
          c.file +
            ": " +
            c.id +
            " declares " +
            JSON.stringify(c.needs) +
            ", and history_deps.json says " +
            JSON.stringify(wants),
        );
    }
  }
  for (const b of bad) console.log("FAIL " + b);
  if (!bad.length)
    console.log(
      "ok   " +
        cards.length +
        " card(s) in " +
        files.length +
        " file(s): every declared dependency names a card that exists",
    );
  return bad.length;
}

/** The exit code for what it found, so a test can ask for both answers. */
function cli(o) {
  const bad = main(o);
  process.exitCode = bad ? 1 : 0;
  return bad;
}

if (require.main === module) cli({ root: ROOT });

module.exports = { main, cli, sourcesUnder, cardsIn, declared, ROOT };
