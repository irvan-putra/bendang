#!/usr/bin/env node
// Every page under site/ that the repository carries must reference files that are there: its
// scripts, its stylesheets, its images and the pages it links to, written either as a path beside
// it or as a full https://vanipy.com/bendang/... address.
//
// The shape that got past the other checks, twice: a link written as a full address across two
// lines, with the closing tag split. It is read here as an attribute rather than as an anchor, so
// how the tag is laid out cannot hide it. A directory address resolves to its index.html.
// Run: node tools/check_page_refs.js
// Exit code 1 when a reference does not resolve.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE = path.join(ROOT, "site");
const BASE = "https://vanipy.com/bendang/";

/** Every page under the site, as paths relative to it, in a stable order. */
function pagesUnder(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".html")) out.push(path.relative(dir, p));
    }
  };
  walk(dir);
  return out.sort();
}

/** The references one page makes, in document order. */
function refsOf(html) {
  return [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
}

/**
 * Where a reference points: a file under the site, or nothing this check can follow.
 * @param {string} base the site's own address, ending in a slash
 * @param {string} page the page making the reference, relative to the site
 * @param {string} raw the reference as written
 */
function resolve(base, page, raw) {
  const bare = raw.split("#")[0].split("?")[0];
  if (!bare) return { kind: "self" };
  if (raw.startsWith("//")) return { kind: "external" };
  if (/^(https?:|mailto:|tel:|data:|javascript:)/i.test(raw)) {
    if (!raw.startsWith(base)) return { kind: "external" };
    const rest = bare.slice(base.length);
    if (!rest) return { kind: "self" };
    const file = rest.endsWith("/") ? rest + "index.html" : rest;
    return { kind: "site", file: path.posix.normalize(file) };
  }
  if (bare.startsWith("/")) return { kind: "external" };
  const file = path.posix.normalize(
    path.posix.join(
      path.posix.dirname(page),
      bare,
      bare.endsWith("/") ? "index.html" : "",
    ),
  );
  // A path that climbs above the site root is not a file this site serves.
  if (file.startsWith("..")) return { kind: "external" };
  return { kind: "site", file };
}

/**
 * The failures in one site tree: references that point at a file the tree does not have.
 * Takes its folders so a test can hand it a fixture tree instead of this repo.
 * @param {{site: string, base: string}} o
 */
function main(o) {
  const pages = pagesUnder(o.site);
  const known = new Set(pages);
  // The version label is generated, not committed: the Pages workflow writes it into the tree it
  // publishes, and tools/write_version_label.js writes it locally (Irvan, 25 December 2026). The
  // reference still has to be in the page, which the check below asserts; only the file's presence
  // in a working tree is not something to fail on.
  known.add("version-label.js");
  let refs = 0;
  const bad = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(o.site, page), "utf8");
    // Every page carries the version label, so the version is on screen wherever a player is
    // (Irvan, 24 December 2026). A new page that forgets it fails here rather than going quiet.
    if (o.requireLabel && !html.includes("version-label.js"))
      bad.push({ page, file: "version-label.js", raw: "the version label" });
    for (const raw of refsOf(html)) {
      const r = resolve(o.base, page, raw);
      if (r.kind !== "site") continue;
      refs++;
      if (known.has(r.file) || fs.existsSync(path.join(o.site, r.file)))
        continue;
      bad.push({ page, file: r.file, raw });
    }
  }
  for (const b of bad)
    console.log(
      b.raw === "the version label"
        ? "FAIL " + path.join("site", b.page) + ": no version label"
        : "FAIL " +
            path.join("site", b.page) +
            ": " +
            b.file +
            " does not exist",
    );
  if (!bad.length)
    console.log(
      "ok   " + refs + " references in " + pages.length + " pages resolve",
    );
  return bad.length;
}

/** The exit code for what it found, so a test can ask for both answers. */
function cli(o) {
  const bad = main({ requireLabel: true, ...o });
  process.exitCode = bad ? 1 : 0;
  return bad;
}

if (require.main === module) cli({ site: SITE, base: BASE });

module.exports = { main, cli, pagesUnder, refsOf, resolve, BASE, SITE };
