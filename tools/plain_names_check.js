#!/usr/bin/env node
// No stage label and no option code in a review page's readable text (bendang #42).
//
// The review pages used to name their choices with codes (Z1, S2, C3, W1 and the rest) in headings,
// prose, table rows and the labels a reader clicks, and the code also reached the answer the page
// copies back. Irvan, 21 Dec 2026: the codes "are not something he can read as a decision". The
// codes stay as the pages' stored values, because a saved answer is keyed by them, but nothing a
// reader sees or copies may carry one.
//
// So this checks the readable text, not the markup: script and style bodies, tag attributes (which
// is where the values live) and his own verbatim answers in quotes are removed first, and what is
// left is searched for a bare code or a stage label.
//
// Run: node tools/plain_names_check.js
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
// The review pages that carry choices, from #42.
const PAGES = [
  "far-settlement-rules",
  "far-settlement-names",
  "rebalance-proposal",
  "settling-outside",
  "randomness-review",
  "first-view-review",
  "first-view-srivijaya",
  "button-colors",
  "districts-wonders",
  "wonder-landmarks",
  "fate-time-and-eras",
  "six-open-items",
  "golden-border-money",
  "expeditions-voyages",
];
const CODE = /\b[A-Z]\d\b/g;
const STAGE = /\bStage [A-E]\b/g;
const PART = /\bPart [1-5]\b/g;

/** The text a reader sees, with the places a code is allowed to stay taken out. */
function readable(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/"[^"]*"/g, " ")
    .replace(/\u201c[^\u201d]*\u201d/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ");
}

/** The label a reader picks, or nothing when the input is not wrapped in one. */
function labelled(html, at) {
  const before = html.slice(0, at);
  const open = before.lastIndexOf("<label");
  const close = before.lastIndexOf("</label>");
  return open > close ? html.slice(open, at + 400) : "";
}

function check() {
  const found = [];
  for (const page of PAGES) {
    const file = path.join(ROOT, "site/notes", page, "index.html");
    if (!fs.existsSync(file)) {
      found.push({ page, what: "the page is missing" });
      continue;
    }
    const html = fs.readFileSync(file, "utf8");
    const text = readable(html);
    // The answer the page copies is built by pick(): it has to read the label's words. A pick() that
    // returns the input's value is how a code reached the copied answer on first-view-srivijaya.
    const pick = (html.match(/function pick\(\)[\s\S]*?\n {6}\}/) || [""])[0];
    const valueAt = pick.search(/\.value/),
      labelAt = pick.search(/label/);
    if (valueAt >= 0 && (labelAt < 0 || valueAt < labelAt))
      found.push({
        page,
        what: "the copied answer reads the code, not the label",
      });
    // A code may stay as a stored value, but only where a label carries the words beside it.
    const re = /value="([A-Z]\d)"/g;
    let m;
    while ((m = re.exec(html))) {
      const label = labelled(html, m.index);
      const words = readable(label).trim();
      if (words.split(/\s+/).filter((w) => w.length > 2).length < 3)
        found.push({ page, what: `${m[1]} has no plain words on its label` });
    }
    for (const re of [CODE, STAGE, PART]) {
      const hits = text.match(re) || [];
      for (const hit of new Set(hits))
        found.push({ page, what: hit, at: text.indexOf(hit) });
    }
  }
  return found;
}

if (require.main === module) {
  const found = check();
  for (const f of found) console.log(`${f.page}: ${f.what}`);
  console.log(
    found.length
      ? `${found.length} codes or labels in readable text: fix them`
      : `${PAGES.length} review pages: no code or stage label in readable text, ok`,
  );
  process.exit(found.length ? 1 : 0);
}
module.exports = { check, readable, PAGES };
