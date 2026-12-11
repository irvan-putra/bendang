#!/usr/bin/env node
// Every page under site/debug has a line in the test pages note, and every link in that note
// points at a file that is there. Run: node tools/check_note_links.js
// Exit code 1 when a link is broken or a debug page is not listed.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const NOTE = path.join(ROOT, "site", "notes", "test-pages", "index.html");
const DEBUG = path.join(ROOT, "site", "debug");

const html = fs.readFileSync(NOTE, "utf8");
const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
// A link to another site, an anchor on this page or a mail address is not a file here.
const local = hrefs.filter((h) => !/^(https?:|#|mailto:)/.test(h));

const broken = [];
const linked = new Set();
for (const h of local) {
  const bare = h.split("#")[0].split("?")[0];
  if (!bare) continue;
  const p = path.resolve(path.dirname(NOTE), bare);
  linked.add(path.relative(ROOT, p));
  if (!fs.existsSync(p)) broken.push(h);
}

const unlisted = fs
  .readdirSync(DEBUG)
  .filter((f) => f.endsWith(".html"))
  .filter((f) => !linked.has(path.join("site", "debug", f)))
  .sort();

let bad = 0;
for (const h of broken) {
  bad++;
  console.log("FAIL " + h + " does not resolve");
}
for (const f of unlisted) {
  bad++;
  console.log("FAIL site/debug/" + f + " has no line in the note");
}
if (!bad)
  console.log(
    "ok   " +
      local.length +
      " local links resolve, and all " +
      fs.readdirSync(DEBUG).filter((f) => f.endsWith(".html")).length +
      " debug pages are listed",
  );
process.exit(bad ? 1 : 0);
