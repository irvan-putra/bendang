#!/usr/bin/env node
// Every link in the Credits section of Details points outward: to an external site, to a markdown
// file under docs/ in the repository, or to the issue that carries the work (bendang #5, Irvan 24 December 2026: the border
// credit was too long and repeated what docs/borders-notice.md already held, so the section keeps
// one line per source and the detail lives in a notice).
//
// A credit that pointed at another page of this site, or at an anchor inside Details, would be
// repeating what that page already says and would drift the moment either side moved. So this
// check fails on either, and names the href so the fix is the line to change.
//
// Run: node tools/credits_link_check.js
//      node tools/credits_link_check.js --self-test   (a relative link must fail)
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DETAILS = path.join("site", "details", "index.html");

/** The Credits section's own text: from its heading to the next one. */
function creditsSection(html) {
  const at = html.indexOf('<h2 id="credits"');
  if (at < 0) return "";
  const rest = html.slice(at);
  const next = rest.indexOf("<h2 ", 1);
  return next < 0 ? rest : rest.slice(0, next);
}

/** Every href the section carries, in the order a reader meets them. */
function hrefs(section) {
  return Array.from(section.matchAll(/href="([^"]+)"/g), (m) => m[1]);
}

/**
 * What is wrong with one href, or null when it is allowed. A docs link is read through GitHub's
 * blob path as well as as a plain relative path, so both spellings of the same file are allowed.
 */
function hrefProblem(href) {
  const h = href.trim();
  if (!h) return "an empty link";
  if (h.startsWith("#")) return "points at an anchor inside Details";
  if (/^[a-z]+:/i.test(h) && !/^https?:/i.test(h)) return "is not a web link";
  const isDocs = /(^|\/)docs\/[A-Za-z0-9._-]+\.md(#.*)?$/.test(h);
  if (/^https?:/i.test(h)) {
    if (isDocs) return null;
    if (/^https?:\/\/(www\.)?vanipy\.com\//i.test(h))
      return "points at a page of this site";
    // The queue is allowed: an issue or a pull request is where the work on a credit lives, not a
    // copy of it. A link into the repository at anything else, such as a source file or a note,
    // repeats what that file says and drifts when it moves.
    if (
      /^https?:\/\/github\.com\/irvan-putra\/bendang\/(issues|pull)\/\d+(#[A-Za-z0-9_-]+)?$/i.test(
        h,
      )
    )
      return null;
    if (/^https?:\/\/github\.com\/irvan-putra\/bendang\//i.test(h))
      return "points into the repository at something other than a docs markdown file";
    return null;
  }
  if (isDocs) return null;
  return "points at another page of the site";
}

/** Every problem the page's Credits section shows. */
function problems(html) {
  const section = creditsSection(html);
  if (!section) return ["Details carries no Credits section"];
  return hrefs(section)
    .map((h) => [h, hrefProblem(h)])
    .filter(([, p]) => p)
    .map(([h, p]) => `the credit link "${h}" ${p}`);
}

function main() {
  const page = path.join(ROOT, DETAILS);
  const html = fs.existsSync(page) ? fs.readFileSync(page, "utf8") : "";
  if (!html) {
    console.error("credits links: " + DETAILS + " is not there");
    process.exit(1);
  }
  const found = problems(html);
  if (process.argv.includes("--self-test")) {
    // The failure path, both shapes: a relative page link and an in-page anchor.
    const planted = html.replace('<h2 id="credits"', '<h2 id="credits"');
    const section = creditsSection(html);
    const withLink = html.replace(
      section,
      section.replace(
        "</li>",
        '<a href="../notes/regency-province-data/index.html#big-2026">x</a></li>',
      ),
    );
    const withAnchor = html.replace(
      section,
      section.replace("</li>", '<a href="#border-credit">x</a></li>'),
    );
    const a = problems(withLink);
    const b = problems(withAnchor);
    if (!a.some((p) => p.includes("another page of the site"))) {
      console.error(
        "credits links self-test: a relative page link was not reported",
      );
      process.exit(1);
    }
    if (!b.some((p) => p.includes("anchor inside Details"))) {
      console.error("credits links self-test: an anchor was not reported");
      process.exit(1);
    }
    console.log(
      "credits links self-test: a page link and an anchor are both caught",
    );
    void planted;
  }
  for (const p of found) console.error("FAIL " + p);
  console.log(
    "credits links: " +
      hrefs(creditsSection(html)).length +
      " links in the Credits section, " +
      (found.length
        ? found.length + " problem(s)"
        : "all of them point outward"),
  );
  process.exit(found.length ? 1 : 0);
}

if (require.main === module) main();

module.exports = { problems, hrefProblem, creditsSection, hrefs };
