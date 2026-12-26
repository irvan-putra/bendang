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
const { JSDOM } = require("jsdom");
const ROOT = path.join(__dirname, "..");
// The review pages that carry choices, from #42.
const PAGES = [];
const CODE = /\b[A-Z]\d\b/g;
// The old name of the walkthrough, gone from the pages that carried it (Irvan, 22 Dec 2026: rename
// it to "The documented walkthrough"). A name that comes back is a code by another route: it says
// nothing about what the page is.
const OLD_NAME = /\bgolden[ -]path\b/gi;
const OLD_NAME_FILES = [
  "site/walkthrough/index.html",
  "site/details/index.html",
  "README.md",
];
const STAGE = /\bStage [A-E]\b/g;
const PART = /\bPart [1-5]\b/g;

/**
 * The readable text of a page, taken by a parser rather than by patterns.
 *
 * Stripping tags with regular expressions is what the analyser flags as a bad filter, and it is
 * right to: a pattern that spans the text it just removed can leave a half-taken tag behind. jsdom
 * is already a dependency of the harness, so the page is parsed and the text read off it, which is
 * also what a reader does.
 */
function readable(html) {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  for (const el of doc.querySelectorAll("script, style")) el.remove();
  const text = (doc.body && doc.body.textContent) || "";
  return text
    .replace(/"[^"]*"/g, " ")
    .replace(/\u201c[^\u201d]*\u201d/g, " ")
    .replace(/\s+/g, " ");
}

/** The label a reader picks, or nothing when the input is not wrapped in one. */
function labelled(html, at) {
  const before = html.slice(0, at);
  const open = before.lastIndexOf("<label");
  const close = before.lastIndexOf("</label>");
  return open > close ? html.slice(open, at + 400) : "";
}

/**
 * The check itself. The tree and the pages are parameters so a test can hand in a page of its own,
 * which is the only way the arms below run: the review pages that carried codes have none left.
 * @param {{root?: string, pages?: string[]}} [o]
 */
function check(o) {
  const root = (o && o.root) || ROOT;
  const pages = (o && o.pages) || PAGES;
  const found = [];
  for (const page of pages) {
    const file = path.join(root, "site/notes", page, "index.html");
    if (!fs.existsSync(file)) {
      found.push({ page, what: "the page is missing" });
      continue;
    }
    const html = fs.readFileSync(file, "utf8");
    const text = readable(html);
    // The answer the page copies is built by pick(): it has to read the label's words. A pick() that
    // returns the input's value is how a code reached the copied answer on the first-view page.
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
  for (const file of OLD_NAME_FILES) {
    const at = path.join(root, file);
    if (!fs.existsSync(at)) {
      found.push({ page: file, what: "the file is missing" });
      continue;
    }
    const html = fs.readFileSync(at, "utf8");
    const text = readable(html);
    for (const hit of new Set(text.match(OLD_NAME) || []))
      found.push({
        page: file,
        what: `"${hit}" is the old name of the walkthrough`,
      });
  }
  return found;
}

/** What the run prints, and the exit code it ends with. */
function report(found, pages) {
  for (const f of found) console.log(`${f.page}: ${f.what}`);
  console.log(
    found.length
      ? `${found.length} codes or labels in readable text: fix them`
      : `${pages.length} review pages: no code or stage label in readable text, ok`,
  );
  return found.length ? 1 : 0;
}

module.exports = { PAGES, OLD_NAME_FILES, readable, labelled, check, report };
if (require.main === module) process.exit(report(check(), PAGES));
