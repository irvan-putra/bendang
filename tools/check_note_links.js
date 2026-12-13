#!/usr/bin/env node
// Every page under site/debug has a line in the test pages note, and every link in that note
// points at a file that is there. Run: node tools/check_note_links.js
// Exit code 1 when a link is broken or a debug page is not listed.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const NOTE = path.join(ROOT, "site", "notes", "test-pages", "index.html");
const DEBUG = path.join(ROOT, "site", "debug");

/**
 * The failures in one note: links that do not resolve, and debug pages it does not list.
 * Takes its folders so a test can hand it a fixture tree instead of this repo.
 * @param {{root: string, note: string, debug: string}} o
 */
function main(o) {
  const html = fs.readFileSync(o.note, "utf8");
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const local = hrefs.filter((h) => !/^(https?:|#|mailto:)/.test(h));

  const broken = [];
  const linked = new Set();
  for (const h of local) {
    const bare = h.split("#")[0].split("?")[0];
    if (!bare) continue;
    const p = path.resolve(path.dirname(o.note), bare);
    linked.add(path.relative(o.root, p));
    if (!fs.existsSync(p)) broken.push(h);
  }

  const listed = path.relative(o.root, o.debug);
  const unlisted = fs
    .readdirSync(o.debug)
    .filter((f) => f.endsWith(".html"))
    .filter((f) => !linked.has(path.join(listed, f)))
    .sort();

  let bad = 0;
  for (const h of broken) {
    bad++;
    console.log("FAIL " + h + " does not resolve");
  }
  for (const f of unlisted) {
    bad++;
    console.log("FAIL " + listed + "/" + f + " has no line in the note");
  }
  if (!bad)
    console.log(
      "ok   " +
        local.length +
        " local links resolve, and all " +
        fs.readdirSync(o.debug).filter((f) => f.endsWith(".html")).length +
        " debug pages are listed",
    );
  return bad;
}

/** The exit code for a count of failures, so a test can ask for both answers. */
function cli(o) {
  const bad = main(o);
  process.exitCode = bad ? 1 : 0;
  return bad;
}

if (require.main === module) cli({ root: ROOT, note: NOTE, debug: DEBUG });

module.exports = { main, cli };
