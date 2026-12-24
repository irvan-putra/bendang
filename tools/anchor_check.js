#!/usr/bin/env node
// Every link that names a page and a fragment lands on something in that page.
//
// The local half of the link gate. `check:links` is lychee, and lychee's binary needs a glibc
// newer than the check machine has, so it only runs in CI; this runs everywhere and covers the
// fragment half of the same question. Both stay: lychee also checks external addresses and the
// files outside site/, this checks that `page#anchor` resolves to an id the page actually carries.
//
// The shape that got past everything else, 24 December 2026: 41 pointers written as
// `../far-settlement-rules/#decisions`. The id was in the page, the page was there, and lychee
// still called it broken, because a folder is not a document and its fragments cannot be read.
// So a relative link must name the page it lands on: `../far-settlement-rules/index.html#decisions`.
// A full address (`https://vanipy.com/bendang/notes/x/#id`) is left as it is: the site serves the
// folder's index.html and lychee treats a full address as somebody else's to check, so the folder
// is resolved to its index.html here and the fragment read from that page.
//
// Run: node tools/anchor_check.js
// Exit code 1 when a link does not land, or when the run found no link to check at all.
const fs = require("fs"),
  path = require("path"),
  { pagesUnder, refsOf } = require("./check_page_refs.js");

const ROOT = path.join(__dirname, "..");
const SITE = path.join(ROOT, "site");
const BASE = "https://vanipy.com/bendang/";

/** The ids a page carries, so a fragment can be looked for among them. */
function idsOf(html) {
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
}

/**
 * Where one reference's fragment should land, or why it cannot.
 *
 * `kind` is "check" when this check owns the reference, and "skip" for anything it does not: an
 * external address, a file that is not a page, a reference with no fragment at all.
 * @param {{page: string, raw: string, site: string, base: string, ids: Set<string>}} o
 */
function target(o) {
  const raw = o.raw;
  if (/^(mailto:|tel:|data:|javascript:)/i.test(raw)) return { kind: "skip" };
  const hash = raw.indexOf("#");
  if (hash === -1) return { kind: "skip" };
  const fragment = decodeURIComponent(raw.slice(hash + 1));
  const bare = raw.slice(0, hash).split("?")[0];
  if (!fragment) return { kind: "skip" };
  if (/^(https?:)?\/\//i.test(bare)) {
    if (!bare.startsWith(o.base)) return { kind: "skip" };
    return fromSitePath(o, bare.slice(o.base.length), fragment, raw, false);
  }
  if (!bare) return { kind: "check", file: o.page, fragment, raw };
  if (bare.startsWith("/")) return { kind: "skip" };
  return fromSitePath(
    o,
    path.posix.join(path.posix.dirname(o.page), bare),
    fragment,
    raw,
    true,
  );
}

/**
 * A path inside the site, as written, turned into the page its fragment must be read from.
 * `relative` says the link was written beside its page, which is the shape the link check cannot
 * read when it ends in a folder.
 */
function fromSitePath(o, rel, fragment, raw, relative) {
  const clean = path.posix.normalize(rel);
  if (clean.startsWith("..")) return { kind: "skip" };
  if (rel.endsWith("/") || rel === "")
    return relative
      ? { kind: "folder", file: clean, fragment, raw }
      : {
          kind: "check",
          file: path.posix.join(clean, "index.html"),
          fragment,
          raw,
        };
  if (!clean.endsWith(".html")) return { kind: "skip" };
  return { kind: "check", file: clean, fragment, raw };
}

/**
 * The failures in one site tree.
 * Takes its folder and base so a test can hand it a fixture instead of this repo.
 * @param {{site: string, base: string}} o
 */
function main(o) {
  const site = o.site;
  const base = o.base || BASE;
  const pages = pagesUnder(site);
  const ids = new Map();
  for (const page of pages)
    ids.set(page, idsOf(fs.readFileSync(path.join(site, page), "utf8")));
  let checked = 0;
  const bad = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(site, page), "utf8");
    for (const raw of refsOf(html)) {
      const t = target({ page, raw, site, base, ids: ids.get(page) });
      if (t.kind === "skip") continue;
      checked++;
      const where = path.join("site", page);
      if (t.kind === "folder") {
        bad.push(
          where +
            ": " +
            raw +
            " names a folder, so its fragment cannot be read: write " +
            path.posix.join(t.file, "index.html") +
            "#" +
            t.fragment,
        );
        continue;
      }
      if (!ids.has(t.file)) {
        bad.push(
          where +
            ": " +
            raw +
            ": " +
            path.join("site", t.file) +
            " is not a page",
        );
        continue;
      }
      if (!ids.get(t.file).has(t.fragment))
        bad.push(
          where +
            ": " +
            raw +
            ': no id "' +
            t.fragment +
            '" in ' +
            path.join("site", t.file),
        );
    }
  }
  for (const b of bad) console.log("FAIL " + b);
  if (!checked)
    console.log(
      "FAIL no page-and-fragment link was checked at all: the site has " +
        pages.length +
        " pages",
    );
  if (!bad.length && checked)
    console.log(
      "ok   " +
        checked +
        " page-and-fragment links in " +
        pages.length +
        " pages resolve",
    );
  return bad.length || (checked ? 0 : 1);
}

/** The exit code for what it found, so a test can ask for both answers. */
function cli(o) {
  const bad = main(o);
  process.exitCode = bad ? 1 : 0;
  return bad;
}

if (require.main === module) cli({ site: SITE, base: BASE });

module.exports = { main, cli, idsOf, target, BASE, SITE };
