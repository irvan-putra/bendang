#!/usr/bin/env node
// The two assertions that close bendang #58, in one place.
//
// The nine claim numbers live in the notes now, so a player can look the full table up, and the
// game keeps only what a press states at the moment of pressing. Both halves are checked here:
//
//   the page   site/notes/claim-numbers/index.html is there, the notes index links it, and the
//              shots list carries it with the boxes the visual check compares against. A page
//              nobody can reach is a page that fails, however good its table is.
//   the card   a claim's press card, opened in the page harness's own jsdom, still states the
//              support a clean press needs, the hold a claim's site carries, and the strength a
//              press spends. The card is not the place for the table, and it must not quietly
//              stop saying what a press needs either.
//
// The row states the hold in the card's own words, which moved on 22 December 2026 from "hold 17"
// to "needs strength 17, spends 6" (Irvan: the card says the strength it needs and the strength it
// spends). The check reads either wording, and still binds the number: a row that names a
// different strength fails.
//
// Run: node tools/claim_reference_check.js
// Exit code 1 when either half is missing.
const fs = require("fs"),
  path = require("path");
const common = require("./check_common.js"),
  refs = require("./check_page_refs.js"),
  visual = require("./visual_check.js");

const ROOT = path.join(__dirname, "..");
const PAGE = "notes/claim-numbers/index.html";
/**
 * The page half: it exists, the notes index links it, and the shots list carries it with a
 * picture. Answers with one finding per thing that is missing.
 * @param {string} root
 */
function pageFindings(root) {
  const findings = [];
  const page = path.join(root, "site", PAGE);
  if (!fs.existsSync(page))
    findings.push({
      what: "page",
      detail: "site/" + PAGE + " is not there",
    });
  const index = path.join(root, "site", "notes", "index.html");
  const linked =
    fs.existsSync(index) &&
    refs.refsOf(fs.readFileSync(index, "utf8")).some((raw) => {
      const r = refs.resolve(refs.BASE, "notes/index.html", raw);
      return r.kind === "site" && r.file === PAGE;
    });
  if (!linked)
    findings.push({
      what: "index",
      detail: "the notes index does not link to " + PAGE,
    });
  const list = path.join(root, "tools", "screenshots.json");
  const plan = fs.existsSync(list)
    ? JSON.parse(fs.readFileSync(list, "utf8"))
    : { pages: [] };
  if (!plan.pages.some((p) => p.name === PAGE))
    findings.push({
      what: "shots",
      detail: "the shots list does not carry " + PAGE,
    });
  else if (!fs.existsSync(visual.boxFile(root, PAGE)))
    findings.push({
      what: "boxes",
      detail: "no boxes are committed for " + PAGE,
    });
  return findings;
}

// The claims block in the game bar, as the page itself builds it: the div whose first child is
// the heading that names the support. Written once and used by both the reading and the pressing,
// so the two cannot look at different blocks.
const CLAIMS_BOX = [
  'var bar = document.getElementById("gamebar");',
  "var box = null;",
  'var all = bar.querySelectorAll("div");',
  "for (var i = 0; i < all.length; i++) {",
  "  var f = all[i].firstElementChild;",
  '  if (f && f.textContent.indexOf("Claims (support ") === 0) { box = all[i]; break; }',
  "}",
].join("\n");

/** What the card says, read from the page: its heading, its key line and one entry per press. */
const READ_CARD = `(function () {
  ${CLAIMS_BOX}
  if (!box) return null;
  var rows = [];
  var btns = box.querySelectorAll("button");
  for (var i = 0; i < btns.length; i++) {
    var a = btns[i].getAttribute("aria-label") || "";
    if (a.indexOf("Press the claim on ") !== 0) continue;
    rows.push({
      label: a,
      text: btns[i].parentElement.textContent.replace(/\\s+/g, " ").trim(),
    });
  }
  return {
    head: box.firstElementChild.textContent.trim(),
    key: box.children[1] ? box.children[1].textContent.trim() : "",
    rows: rows,
    threshold: CLAIM_THRESHOLD,
  };
})()`;

/** The first open claim, as the game's own rules measure it. */
const FIRST_CLAIM = `(function () {
  var open = claimList().filter(function (cl) { return !claimHeld(cl); });
  if (!open.length) return null;
  return {
    name: open[0].name,
    hold: claimHold(open[0]),
    spend: claimSpend(open[0]),
  };
})()`;

/** Press the first claim the card offers, and answer with what the press said it spent. */
const PRESS_FIRST = `(function () {
  ${CLAIMS_BOX}
  if (!box) return null;
  var btns = box.querySelectorAll("button");
  for (var i = 0; i < btns.length; i++) {
    var a = btns[i].getAttribute("aria-label") || "";
    if (a.indexOf("Press the claim on ") !== 0) continue;
    btns[i].click();
    return { label: a, note: G.exNote };
  }
  return null;
})()`;

/** The three questions the card half asks of a page, as one object. */
function readerFor(g) {
  return {
    read: () => g.run(READ_CARD),
    claim: () => g.run(FIRST_CLAIM),
    press: () => g.run(PRESS_FIRST),
  };
}

/**
 * The card half, asked of a reader rather than of a page: what the card says, the first open
 * claim, and what the press said it spent. Answers with one finding per thing the card no longer
 * states.
 * @param {{read: Function, claim: Function, press: Function}} r
 */
function cardFrom(r) {
  const findings = [];
  const card = r.read();
  if (!card)
    return [{ what: "card", detail: "a claim's press card did not open" }];
  if (!card.head.includes("of " + card.threshold))
    findings.push({
      what: "support",
      detail:
        "the card does not state the support a clean press needs (" +
        card.threshold +
        '): "' +
        card.head +
        '"',
    });
  const claim = r.claim();
  if (!claim)
    return findings.concat({
      what: "claim",
      detail: "the modern era offers no open claim to press",
    });
  const row = card.rows[0];
  const statesHold =
    !!row &&
    new RegExp("\\b(?:hold|needs strength) " + claim.hold + "\\b").test(
      row.text,
    );
  if (!statesHold)
    findings.push({
      what: "hold",
      detail:
        "the card does not state the hold value " +
        claim.hold +
        " for " +
        claim.name +
        ": " +
        (row ? '"' + row.text + '"' : "no row for it"),
    });
  const press = r.press();
  const note = press && press.note ? String(press.note) : "";
  if (!note.includes("(-" + claim.spend + " strength"))
    findings.push({
      what: "spend",
      detail:
        "the press does not state the " +
        claim.spend +
        " strength it spends: " +
        (note ? '"' + note + '"' : "it said nothing"),
    });
  return findings;
}

/**
 * The card half over a real page: a started game in the modern era with claims open, the card
 * read, and the first claim pressed so the press says what it spent.
 * @param {Function} boot the page harness's own jsdom boot
 */
function cardFindings(boot) {
  const g = boot("");
  try {
    g.run("startGame(0)");
    // Enough strength to hold a site and enough support for a clean press, so the press succeeds
    // and says what it spent rather than stalling.
    g.run(
      'G.era = "modern"; G.ended = false; G.t = 2005; G.str = 100; G.support = 70; gameBar()',
    );
    return cardFrom(readerFor(g));
  } finally {
    g.dom.window.close();
  }
}

/**
 * Run the check. The boot and the card half are passed in, so a test can hand it a fixture tree
 * and a page of its own instead of loading one.
 * @param {{root?: string, boot?: Function, card?: Function}} o
 */
function main(o) {
  const root = o.root || ROOT;
  let findings;
  try {
    findings = pageFindings(root);
  } catch (e) {
    return { findings: [], error: e.message };
  }
  let card = o.card;
  if (!card) {
    let boot = o.boot;
    if (!boot) boot = require("./page_harness.js").boot;
    card = () => cardFindings(boot);
  }
  try {
    findings = findings.concat(card());
  } catch (e) {
    return {
      findings,
      error: "the press card could not be opened: " + e.message,
    };
  }
  return { findings, error: null };
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  return common.finish({
    name: "claim reference check",
    result: r,
    line: (f) => f.what + ": " + f.detail,
    summary: (x) =>
      x.findings.length + " missing of the claim reference's two halves",
  });
}

/** The command line entry: the same check, over this repository. */
function cli(o) {
  const code = report(main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module) cli({});

module.exports = {
  main,
  report,
  cli,
  pageFindings,
  cardFrom,
  cardFindings,
  PAGE,
};
