#!/usr/bin/env node
// No page carries its own copy of the site's stylesheet (bendang #41).
//
// The pages used to each hold their own copy of the site CSS, 487 KB of it across 55 pages, and the
// copies had drifted. The shared rules live in site/bendang.css now; a page keeps a <style> block
// only for a component it owns, or for a rule that genuinely differs from the shared one. A rule
// that is the same rule as one in the sheet is a copy, and a copy is what drifts.
//
// The game page is not a page of the site: it is the app, it links no sheet, and it keeps every
// rule it has.
//
// Run: node tools/shared_css_check.js
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const { pages } = require("./table_labels.js");
const SHEET = path.join(ROOT, "site/bendang.css");

/** `selector {declarations}` pairs, with one level of @media kept as part of the key. */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const walk = (src, at) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf("{", i);
      if (open < 0) break;
      const head = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}") depth--;
        j++;
      }
      const body = src.slice(open + 1, j - 1);
      if (/^@media/.test(head)) walk(body, head.replace(/\s+/g, " "));
      else if (head)
        out.push({
          key:
            (at ? at + " | " : "") +
            head
              .split(",")
              .map((s) => s.trim().replace(/\s+/g, " "))
              .sort()
              .join(","),
          decls: body
            .split(";")
            .map((d) => d.trim().replace(/\s+/g, " "))
            .filter(Boolean)
            .sort()
            .join(";"),
        });
      i = j;
    }
  };
  walk(text, "");
  return out;
}

/**
 * The copies in the pages.
 * @param {{sheet?: string, pages?: string[]}} [o] the sheet's text and the pages to read, both
 *   defaulting to this repository's, so a test can hand it a fixture instead
 * @returns {{page: string, what: string}[]} one finding per copied rule
 */
function check(o = {}) {
  const sheet = new Set(
    rules(o.sheet === undefined ? fs.readFileSync(SHEET, "utf8") : o.sheet).map(
      (r) => r.key + "{" + r.decls,
    ),
  );
  const found = [];
  for (const file of o.pages || pages()) {
    const html = fs.readFileSync(file, "utf8");
    if (!/<link[^>]+bendang\.css/.test(html)) continue;
    for (const block of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
      const rs = rules(block[1]);
      rs.forEach((r, i) => {
        const sig = r.key + "{" + r.decls;
        if (!sheet.has(sig)) return;
        // A copy that a later rule for the same selector overrides is doing cascade work, not
        // duplicating the sheet: removing it would change what the page looks like, so it stays.
        if (
          rs
            .slice(i + 1)
            .some((x) => x.key === r.key && !sheet.has(x.key + "{" + x.decls))
        )
          return;
        found.push({
          page: path.relative(ROOT, file),
          what: r.key.split(" | ").pop(),
        });
      });
    }
  }
  return found;
}

/**
 * Print what was found and say whether the run failed.
 * @param {{page: string, what: string}[]} found the copies
 * @param {Function} log where to print
 * @returns {number} the exit code
 */
function report(found, log = console.log) {
  for (const f of found)
    log(`${f.page}: "${f.what}" is the sheet's own rule, kept as a copy here`);
  log(
    found.length
      ? `${found.length} copied rules in the pages: delete them, the sheet has them`
      : `pages carry no copy of the site stylesheet, ok`,
  );
  return found.length ? 1 : 0;
}

if (require.main === module) process.exit(report(check()));
module.exports = { check, rules, report };
