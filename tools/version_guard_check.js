#!/usr/bin/env node
// The version guard: a commit that changes the game has to move the version line.
//
// Why: site/page.js holds one VERSION string, and the game header, the self-test
// report and the diagnostics download all read it. Between 12 and 21 December
// 2026 it stayed at v1.3.406 through 608 commits, so the header stopped meaning
// anything and the status page had nothing to number its entries with. Nothing
// in the repo noticed, because nothing read the line.
//
// What counts as "the game": the files the game page itself loads. site/index.html
// names its scripts and its stylesheet, and the scripts name the data files they
// read; those files, the page and the stylesheet are the game. A page under
// site/notes/, the status page, Details, the walkthrough, the tools and the docs
// are not, so work on them needs no bump.
//
// How it knows where the version was: tools/version_record.json keeps the version
// and the commit it was last set at. The check diffs that commit against HEAD over
// the game files; if any of them moved and the version line did not, it fails.
// After a bump, `node tools/version_guard_check.js --record` moves the record on.
//
// A record written on a branch names a branch commit, and a squash merge rewrites
// the branch's commits into one new commit on main. The record then names a commit
// that is not in main's history, the guard cannot read the version it carries, and
// it fails the run, which skips the deploy (this happened on 23 December 2026 with
// the press card, 22eee6c). So: after a squash merge that carries a version bump,
// run `--record` on main and commit the record in a follow-up commit on main. The
// guard is right to fail here; a guard that cannot tell is a guard that passes.
//
// Run: node tools/version_guard_check.js            check the record against HEAD
//      node tools/version_guard_check.js --record    record the current version and HEAD
//      node tools/version_guard_check.js --self-test prove both ways in a temp repo
// Exit code 1 when the game changed and the version did not, or when the record is
// missing or unreadable: a guard that cannot tell is a guard that passes.
const fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(__dirname, "version_record.json");
const SCRIPT = path.join(ROOT, "site", "page.js");

/** The version string site/page.js sets, or null. */
function versionIn(file) {
  const src = fs.readFileSync(file, "utf8");
  const m = src.match(/const VERSION = "(v[0-9.]+)";/);
  return m ? m[1] : null;
}

/** Every file the game page loads, as paths relative to the repo root. */
function gameFiles(root) {
  const page = path.join(root, "site", "index.html");
  const html = fs.readFileSync(page, "utf8");
  const files = new Set(["site/index.html"]);
  for (const m of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    files.add(path.posix.join("site", m[1].replace(/^\.\//, "")));
  }
  for (const m of html.matchAll(/<link[^>]*\shref="([^"]+)"/g)) {
    if (m[0].includes("stylesheet"))
      files.add(path.posix.join("site", m[1].replace(/^\.\//, "")));
  }
  // The scripts name the data files they read; a change to one of those is a
  // change to the game even when no script moved.
  const out = new Set();
  for (const rel of files) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    out.add(rel);
    if (!rel.endsWith(".js")) continue;
    const src = fs.readFileSync(p, "utf8");
    for (const m of src.matchAll(
      /"((?:data|horizon|events|world)[\w-]*\.js)"/g,
    )) {
      out.add("site/" + m[1]);
    }
    // A script the page loads by setting .src is as much part of the game as one
    // index.html names directly.
    for (const m of src.matchAll(/\.src\s*=\s*"([\w./-]+\.js)"/g)) {
      out.add(path.posix.join("site", m[1].replace(/^\.\//, "")));
    }
  }
  return [...out].sort();
}

function git(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (r.status !== 0)
    throw new Error(`git ${args.join(" ")}: ${r.stderr.trim()}`);
  return r.stdout.trim();
}

function gitMaybe(root, args) {
  const r = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return r.status === 0 ? r.stdout : null;
}

/**
 * A file's content with its comments and blank lines taken out. A comment that
 * names where a decision came from is not the game, so editing one does not
 * need a version of its own.
 */
function codeOnly(text, file) {
  let s = text;
  // Stripped until nothing changes: one pass of a pattern that spans the text it just removed can
  // leave a comment half-taken, and a comment that reads as code is a change the guard would miss.
  for (;;) {
    const before = s;
    if (file.endsWith(".html")) {
      s = s.replace(/<!--[\s\S]*?-->/g, "");
    } else {
      s = s.replace(/\/\*[\s\S]*?\*\//g, "");
      s = s.replace(/^\s*\/\/.*$/gm, "");
    }
    if (s === before) break;
  }
  return s
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l)
    .join("\n");
}

/**
 * The version the Details page states, since that page shows the game's version
 * to a player and a written string goes stale on the next bump.
 *
 * null when the page states none, undefined when there is no such page: a repo
 * without the page has nothing to keep in step, but a page without a version is
 * a page that has lost the line it is supposed to carry.
 */
function detailsVersion(root) {
  const p = path.join(root, "site", "details", "index.html");
  if (!fs.existsSync(p)) return undefined;
  const m = fs.readFileSync(p, "utf8").match(/bendang\s*<b>(v[0-9.]+)<\/b>/);
  return m ? m[1] : null;
}

function readRecord() {
  if (!fs.existsSync(RECORD)) return null;
  try {
    const r = JSON.parse(fs.readFileSync(RECORD, "utf8"));
    if (!r.version || !r.commit) return null;
    return r;
  } catch (e) {
    return null;
  }
}

/** What changed under the game files since the recorded commit. */
function gameChanges(root, record) {
  const out = new Set();
  for (const f of gameFiles(root)) {
    const before = gitMaybe(root, ["show", `${record.commit}:${f}`]);
    const p = path.join(root, f);
    const after = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
    if (before === null || after === null) {
      if (before !== after) out.add(f);
      continue;
    }
    if (codeOnly(before, f) !== codeOnly(after, f)) out.add(f);
  }
  return [...out].sort();
}

function check(root, head) {
  const record = readRecord();
  if (!record) {
    console.error(
      "version guard: tools/version_record.json is missing or unreadable; run --record once",
    );
    return 1;
  }
  const now = versionIn(SCRIPT);
  if (!now) {
    console.error(
      'version guard: site/page.js has no `const VERSION = "v..."` line',
    );
    return 1;
  }
  const shown = detailsVersion(root);
  if (shown !== undefined && shown !== now) {
    console.error(
      "version guard: the Details page states " +
        (shown === null ? "no version" : shown) +
        " and the game reads " +
        now,
    );
    console.error(
      "  site/details/index.html states the version the game carries",
    );
    return 1;
  }
  let changes;
  try {
    changes = gameChanges(root, record);
  } catch (e) {
    console.error(
      "version guard: cannot read the recorded commit " +
        record.commit +
        ": " +
        e.message,
    );
    return 1;
  }
  if (!changes.length) {
    console.log(
      `version guard: no game file changed since ${record.version} at ${record.commit.slice(0, 7)}`,
    );
    return 0;
  }
  // The recorded commit has to be readable before its version line can be
  // compared, and a shallow clone or a history rewrite can leave it out. Saying
  // so is the only honest answer: the guard cannot tell whether the version
  // moved, and a guard that cannot tell is a guard that passes.
  const recorded = gitMaybe(root, ["show", `${record.commit}:site/page.js`]);
  if (recorded === null) {
    console.error(
      "version guard: the recorded commit " +
        record.commit.slice(0, 7) +
        " is not in this checkout, so the version it carries cannot be read",
    );
    console.error("version guard: run --record on a commit that is here");
    return 1;
  }
  const before = recorded.match(/const VERSION = "(v[0-9.]+)";/);
  if (before && before[1] !== now) {
    console.log(
      `version guard: the game changed and the version moved ${before[1]} -> ${now}, over ${changes.length} file(s)`,
    );
    console.log("version guard: run --record to move the record on");
    return 0;
  }
  console.error(
    "version guard: the game changed and site/page.js still reads " + now,
  );
  for (const f of changes.slice(0, 20)) console.error("  " + f);
  console.error("  bump the version line, then run --record");
  return 1;
}

function record(root) {
  const version = versionIn(SCRIPT);
  if (!version) throw new Error("site/page.js has no VERSION line");
  const commit = git(root, ["rev-parse", "HEAD"]);
  // The label first, and never a record on top of a game change this commit does not carry: the
  // record names the commit it was written at, so a label written after it reads as a game change
  // with no version move, and the next run fails in CI instead of here. It happened on 24 December
  // 2026, when v1.3.512's label landed in its own record commit and the run went red.
  writeVersionLabel(version);
  const late = gameChanges(root, { commit: commit, version: version });
  if (late.length) {
    console.error(
      "version guard: " +
        late.join(", ") +
        " moved with this record; commit it with the bump, then run --record again",
    );
    return 1;
  }
  fs.writeFileSync(
    RECORD,
    JSON.stringify(
      { version, commit, date: new Date().toISOString().slice(0, 10) },
      null,
      2,
    ) + "\n",
  );
  console.log(`version guard: recorded ${version} at ${commit.slice(0, 7)}`);
  return 0;
}

/**
 * The version label every page under site/ carries, written from the same VERSION line the game
 * header reads so there is one place to bump (Irvan, 24 December 2026: the version must stay
 * visible while scrolling on every bendang page). The label is a small sticky row at the top of
 * the page: it never covers a card or a button, because it takes a row of its own in the flow
 * rather than lying over the text. It is a <header>, so it is a landmark: a bare div outside every
 * landmark is an accessibility violation on all 68 pages (the a11y check found it, 24 December 2026).
 */
function writeVersionLabel(version) {
  const file = path.join(ROOT, "site", "version-label.js");
  fs.writeFileSync(
    file,
    `// Written by tools/version_guard_check.js --record from the VERSION line in site/page.js.
// Do not edit by hand: bump the version in site/page.js, then run --record.
(function () {
  // realms.html loads this file, and tools/border_record_check.js runs the map's scripts in a
  // context with no page in it: a label that reached for the document at load would stop the
  // check from reading the map at all (it did, 24 December 2026).
  if (typeof document === "undefined") return;
  var VERSION = "${version}";
  function draw() {
    if (!document.body || document.querySelector(".version-bar")) return;
    // The game page carries its own sticky header, which already shows the version.
    if (document.getElementById("maptop")) return;
    var bar = document.createElement("header");
    bar.className = "version-bar";
    var name = document.createElement("span");
    name.className = "version-bar-name";
    name.textContent = (document.title || "bendang").split(":")[0].trim();
    var ver = document.createElement("span");
    ver.className = "version-bar-ver";
    ver.textContent = VERSION;
    bar.appendChild(name);
    bar.appendChild(ver);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", draw);
  else draw();
})();
`,
  );
}

function selfTest() {
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-guard-"));
  const run = (args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  fs.mkdirSync(path.join(dir, "site"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tools"), { recursive: true });
  fs.copyFileSync(
    __filename,
    path.join(dir, "tools", "version_guard_check.js"),
  );
  fs.copyFileSync(
    path.join(__dirname, "check_common.js"),
    path.join(dir, "tools", "check_common.js"),
  );
  fs.writeFileSync(
    path.join(dir, "site", "index.html"),
    '<html><head><link rel="stylesheet" href="bendang.css" /></head><body><script src="page.js"></script></body></html>\n',
  );
  fs.writeFileSync(path.join(dir, "site", "bendang.css"), "body{color:#000}\n");
  fs.writeFileSync(
    path.join(dir, "site", "page.js"),
    'const VERSION = "v1.0.0";\nconst DATA = "data-map.js";\n',
  );
  fs.writeFileSync(path.join(dir, "site", "data-map.js"), "// map\n");
  fs.mkdirSync(path.join(dir, "site", "notes"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "site", "notes", "index.html"),
    "<html>notes</html>\n",
  );
  run(["init", "-q"]);
  run(["config", "user.email", "guard-test"]);
  run(["config", "user.name", "t"]);
  run(["add", "-A"]);
  run(["commit", "-qm", "first"]);

  const guard = (args) =>
    spawnSync(
      process.execPath,
      [path.join(dir, "tools", "version_guard_check.js"), ...args],
      {
        cwd: dir,
        encoding: "utf8",
      },
    );

  let failures = 0;
  const expect = (label, args, want) => {
    const r = guard(args);
    const ok = r.status === want;
    console.log(
      `${ok ? "ok  " : "FAIL"} ${label} (exit ${r.status}, wanted ${want})`,
    );
    if (!ok) failures++;
    return r;
  };

  expect("record the first version", ["--record"], 0);
  expect("nothing changed", [], 0);

  // A notes-only commit must not need a bump.
  fs.appendFileSync(
    path.join(dir, "site", "notes", "index.html"),
    "<p>more</p>\n",
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "notes only"]);
  expect("notes changed, version still", [], 0);

  // A comment-only change in a game file must not need a bump.
  fs.appendFileSync(
    path.join(dir, "site", "page.js"),
    "// a comment that cites a note\n",
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "comment only"]);
  expect("comments changed, version still", [], 0);

  // A game change without a bump must fail.
  fs.appendFileSync(path.join(dir, "site", "page.js"), "const EXTRA = 1;\n");
  run(["add", "-A"]);
  run(["commit", "-qm", "game change, no bump"]);
  const r = expect("game changed, version still", [], 1);
  if (r.status === 1 && !/still reads v1\.0\.0/.test(r.stderr)) {
    console.log("FAIL the failure did not name the version it found");
    failures++;
  }

  // The same change with the bump must pass.
  fs.writeFileSync(
    path.join(dir, "site", "page.js"),
    'const VERSION = "v1.0.1";\nconst DATA = "data-map.js";\n// a comment that cites a note\nconst EXTRA = 1;\n',
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "bump"]);
  expect("game changed with a bump", [], 0);
  expect("record the new version", ["--record"], 0);
  expect("nothing changed after recording", [], 0);

  // The Details page states the game's version, and the guard holds the two
  // together: a bump in page.js alone fails, naming both strings.
  fs.mkdirSync(path.join(dir, "site", "details"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "site", "details", "index.html"),
    "<p>bendang <b>v1.0.1</b></p>\n",
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "details states the version"]);
  expect("details states the current version", [], 0);

  fs.writeFileSync(
    path.join(dir, "site", "page.js"),
    'const VERSION = "v1.0.2";\nconst DATA = "data-map.js";\n// a comment that cites a note\nconst EXTRA = 1;\n',
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "the version moves, details does not"]);
  const stale = expect("version moved, details still", [], 1);
  if (
    stale.status === 1 &&
    !/states v1\.0\.1 and the game reads v1\.0\.2/.test(stale.stderr)
  ) {
    console.log("FAIL the failure did not name both versions");
    failures++;
  }

  fs.writeFileSync(
    path.join(dir, "site", "details", "index.html"),
    "<p>bendang <b>v1.0.2</b></p>\n",
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "details follows"]);
  expect("version moved, details follows", [], 0);
  expect("record the newer version", ["--record"], 0);

  // A missing record must fail rather than pass.
  fs.unlinkSync(path.join(dir, "tools", "version_record.json"));
  expect("no record at all", [], 1);

  fs.rmSync(dir, { recursive: true, force: true });
  if (failures) {
    console.error(`version guard self-test: ${failures} case(s) failed`);
    return 1;
  }
  console.log("version guard self-test: all cases passed");
  return 0;
}

if (require.main === module) {
  if (process.argv.includes("--self-test")) process.exit(selfTest());
  if (process.argv.includes("--record")) process.exit(record(ROOT));
  process.exit(check(ROOT, "HEAD"));
}

module.exports = { versionIn, gameFiles };
