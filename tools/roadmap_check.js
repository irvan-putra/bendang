#!/usr/bin/env node
// Roadmap consistency check for README.md. Three times on 10 December 2026 a roadmap line named
// work that was not there: a "no date" item with a booked review, a date nothing else supported,
// and a dependency on a rewrite that had no item of its own. Each was caught by Irvan, not by a
// check, so this is the check.
//   node tools/roadmap_check.js          exit 1 and list what is wrong
//   node tools/roadmap_check.js --list   print every dependency line and how it resolves
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
// Words that mark a line as leaning on something else: a dependency, a precondition or a
// comparison. A line with one of these must resolve through tools/roadmap_links.json.
const DEP =
  /\b(after|before|once|until|waits|rides|built on|depends on|goes through|comes first|below|above)\b/i;

function items(readme) {
  const body = readme.split("## Roadmap")[1].split("\n## ")[0];
  return body
    .split(/^- \*\*/m)
    .slice(1)
    .map((chunk) => {
      const n = Number((chunk.match(/^(\d+)\./) || [])[1]);
      return {
        n,
        marker: (chunk.split("\n")[0] || "").trim(),
        text: chunk.replace(/\s+/g, " ").trim(),
      };
    })
    .filter((it) => it.n);
}

// Every date the marker carries: "5 January 2027", "January 2027", "2027".
function markerDates(marker) {
  const dates = [];
  const full = marker.match(
    /\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g,
  );
  if (full) dates.push(...full);
  const monthYear = marker.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g,
  );
  if (monthYear) dates.push(...monthYear);
  const year = marker.match(/\b(20\d\d)\b/g);
  if (year) dates.push(...year);
  return [...new Set(dates)];
}

function check(readme, links, status) {
  const errors = [];
  const list = items(readme);
  if (!list.length) errors.push("no roadmap items found");

  // 1. The numbers run 1..N in order.
  list.forEach((it, i) => {
    if (it.n !== i + 1)
      errors.push(
        "item " +
          it.n +
          " is in position " +
          (i + 1) +
          "; the numbers must run 1..N",
      );
  });

  const body = readme.split("## Roadmap")[1].split("\n## ")[0];

  // 2. Every "item N" mention points at an item that exists.
  for (const m of body.matchAll(/\bitems? (\d+)(?: (?:to|and) (\d+))?/g)) {
    for (const n of [m[1], m[2]].filter(Boolean))
      if (Number(n) < 1 || Number(n) > list.length)
        errors.push(
          "a line points at item " +
            n +
            ", but the roadmap has " +
            list.length +
            " items",
        );
  }

  // 3. Every dependency line resolves, and every recorded link is still in the roadmap. A block is
  // one roadmap item or one paragraph, joined, because a sentence wraps across source lines.
  const phrases = (links.links || []).map((l) => l.phrase);
  const exempt = (links.exempt || []).map((e) => e.text);
  const flat = (t) => t.replace(/\s+/g, " ").trim();
  for (const block of body.split(/\n\s*\n/)) {
    const t = flat(block);
    if (!DEP.test(t)) continue;
    if (phrases.some((p) => t.includes(p))) continue;
    if (exempt.some((e) => t.includes(e))) continue;
    errors.push("unresolved dependency: " + t.slice(0, 140));
  }
  for (const l of links.links || []) {
    if (!flat(body).includes(l.phrase))
      errors.push("stale link, not in the roadmap: " + l.phrase);
    if (l.item != null && (l.item < 1 || l.item > list.length))
      errors.push(
        "link " +
          JSON.stringify(l.phrase) +
          " names item " +
          l.item +
          ", which does not exist",
      );
  }

  // 4. A date the item's body carries belongs in its marker: a booked review in the body while the
  // marker says "no date" is exactly the error Irvan caught on 10 December.
  for (const it of list)
    for (const d of markerDates(it.text))
      if (!markerDates(it.marker).includes(d))
        errors.push(
          "item " +
            it.n +
            " carries the date " +
            d +
            " in its body, but its marker does not",
        );

  // 5. Every open item has its own issue: the roadmap is the overview, the issue holds the detail,
  // the discussion and the status (Irvan, 10 December 2026).
  const seenIssue = new Map();
  for (const it of list) {
    const m = it.text.match(/github\.com\/irvan-putra\/bendang\/issues\/(\d+)/);
    if (!m) {
      errors.push("item " + it.n + " has no issue link");
      continue;
    }
    const num = Number(m[1]);
    if (seenIssue.has(num))
      errors.push(
        "items " + seenIssue.get(num) + " and " + it.n + " share issue " + num,
      );
    else seenIssue.set(num, it.n);
  }

  // 6. A date in an item's marker must be backed by the Status page.
  const statusFlat = status.replace(/\s+/g, " ");
  for (const it of list)
    for (const d of markerDates(it.marker))
      if (!statusFlat.includes(d))
        errors.push(
          "item " +
            it.n +
            " carries the date " +
            d +
            ", which the Status page never mentions",
        );

  return { errors, count: list.length, list };
}

function main() {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  const links = JSON.parse(
    fs.readFileSync(path.join(__dirname, "roadmap_links.json"), "utf8"),
  );
  const status = fs.readFileSync(
    path.join(ROOT, "site", "status", "index.html"),
    "utf8",
  );
  if (process.argv.includes("--list")) {
    const body = readme.split("## Roadmap")[1].split("\n## ")[0];
    for (const block of body.split(/\n\s*\n/)) {
      const t = block.replace(/\s+/g, " ").trim();
      if (!DEP.test(t)) continue;
      const hit = (links.links || []).find((l) => t.includes(l.phrase));
      const ex = (links.exempt || []).find((e) => t.includes(e.text));
      console.log(
        (hit
          ? "link " + (hit.item != null ? "item " + hit.item : hit.recorded)
          : ex
            ? "exempt: " + ex.why
            : "UNRESOLVED") +
          "  |  " +
          t.slice(0, 120),
      );
    }
    return;
  }
  const { errors, count } = check(readme, links, status);
  for (const e of errors) console.log("FAIL " + e);
  console.log(count + " roadmap items, " + errors.length + " problems");
  process.exit(errors.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { check, items, markerDates };
