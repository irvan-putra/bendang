#!/usr/bin/env node
// Link check in two parts, split because one of them contacts other people's sites.
// The local part is offline: every tracked page and README, its paths and its fragments. It is
// what CI runs on every push, and it never fetches anything over the network.
// The web part fetches the links in files that are new or changed since their links last passed,
// and is manual only: the Link sweep workflow, run by hand. It is never on push and never on a
// schedule (Irvan, 10 and 11 December 2026).
//   LINKS_LOCAL=1 node tools/link_check.js  local paths and fragments only, offline, no record
//   node tools/link_check.js          the web check for changed files, update link_record.json
//   LINKS_FULL=1 node tools/link_check.js   re-fetch every link
// tools/link_record.json holds, per file: the sha256 of the file when its links last passed,
// and each link in it with the date it last passed. A file with any failing link is not
// recorded, so it is fetched again next time.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  { execFileSync, spawnSync } = require("child_process");

// The repo and the record it writes can be pointed somewhere else, which is how the tests run
// this script against a throwaway repo instead of the real one.
const ROOT = process.env.LINKS_ROOT || path.join(__dirname, "..");
const RECORD =
  process.env.LINKS_RECORD || path.join(__dirname, "link_record.json");
const FULL = process.env.LINKS_FULL === "1";
const LOCAL = process.env.LINKS_LOCAL === "1";
const today = new Date().toISOString().slice(0, 10);
const lychee = (args, opts = {}) => {
  const r = spawnSync(
    "lychee",
    ["--include-fragments", "--config", "lychee.toml", ...args],
    {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 1 << 28,
      ...opts,
    },
  );
  // Without the checker installed the run used to die on an empty stream; say what is missing.
  if (r.error) {
    console.error("The link checker could not be run: " + r.error.message);
    process.exit(1);
  }
  return r;
};

const files = execFileSync("git", ["ls-files", "*.html", "*.md"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
const sha = (f) =>
  crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(ROOT, f)))
    .digest("hex");
const record = fs.existsSync(RECORD)
  ? JSON.parse(fs.readFileSync(RECORD, "utf8"))
  : { files: {} };

// 1. Local links and fragments, every run. The network is blocked for this pass.
// The report is read, not just the exit code: a run that checked nothing is an error here, the
// rule tools/have_files.sh applies to an empty file list. lychee --offline excludes every
// remote URL, so a page whose links are all external would otherwise pass having looked at
// nothing at all.
const off = lychee([
  "--offline",
  "--no-progress",
  "--format",
  "json",
  ...files,
]);
let local;
try {
  local = JSON.parse(off.stdout);
} catch {
  process.stdout.write(off.stdout + off.stderr);
  console.error("Local link check: the link checker did not produce a report.");
  process.exit(1);
}
if (off.status !== 0 || local.errors > 0) {
  for (const map of [local.error_map, local.timeout_map])
    for (const [f, items] of Object.entries(map || {}))
      for (const l of items || [])
        console.error("broken: " + l.url + " in " + f);
  console.error(
    "Local link check failed: " + local.errors + " broken link(s).",
  );
  process.exit(1);
}
if (!local.successful) {
  console.error(
    "Local link check: the check looked at nothing. " +
      (local.total || 0) +
      " link(s) found, all " +
      (local.excludes || 0) +
      " excluded, 0 checked. A check that checks nothing is an error here: add a link that resolves.",
  );
  process.exit(1);
}

// Local only: no network, and nothing written. The record belongs to the web pass.
if (LOCAL) {
  console.log(
    `Local link check: ${local.successful} link(s) checked in ${files.length} files, ` +
      `${local.excludes || 0} excluded, nothing fetched.`,
  );
  process.exit(0);
}

// 2. Which files need their web links fetched.
const hashes = Object.fromEntries(files.map((f) => [f, sha(f)]));
const changed = files.filter(
  (f) => FULL || !record.files[f] || record.files[f].sha !== hashes[f],
);
const unchanged = files.filter((f) => !changed.includes(f));
const urlsOf = (f) =>
  [
    ...new Set(
      lychee(["--dump", "--no-progress", f])
        .stdout.split("\n")
        .filter((u) => /^https?:\/\//.test(u)),
    ),
  ].sort();

const skipped = unchanged.reduce(
  (n, f) => n + Object.keys(record.files[f].links).length,
  0,
);
let fetched = 0;
let failed = 0;
const next = { files: {} };
for (const f of unchanged) next.files[f] = record.files[f];

if (changed.length) {
  const run = lychee(["--no-progress", "--format", "json", ...changed]);
  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    process.stdout.write(run.stdout + run.stderr);
    console.error("The link checker did not produce a report.");
    process.exit(1);
  }
  const bad = new Set();
  for (const map of [report.error_map, report.timeout_map]) {
    for (const [f, items] of Object.entries(map || {})) {
      if (!items.length) continue;
      bad.add(f);
      for (const it of items) {
        failed++;
        console.log(
          `[FAIL] ${f}: ${it.url} | ${(it.status && it.status.text) || ""}`.slice(
            0,
            400,
          ),
        );
      }
    }
  }
  for (const f of changed) {
    const urls = urlsOf(f);
    fetched += urls.length;
    if (bad.has(f)) continue;
    next.files[f] = {
      sha: hashes[f],
      links: Object.fromEntries(urls.map((u) => [u, today])),
    };
  }
}

const sorted = {
  files: Object.fromEntries(
    Object.entries(next.files).sort(([a], [b]) => (a < b ? -1 : 1)),
  ),
};
fs.writeFileSync(RECORD, JSON.stringify(sorted, null, 2) + "\n");
console.log(
  `Link check (${FULL ? "full re-check" : "changed files only"}): ${changed.length} of ${files.length} files fetched ` +
    `${fetched} web links, ${unchanged.length} unchanged files skipped ${skipped} links already verified, ` +
    `${failed} failed.`,
);
process.exit(failed ? 1 : 0);
