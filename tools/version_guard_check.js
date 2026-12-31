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
// The record keeps the version, the commit it was written at, and one hash per
// game file, so it describes the game's content rather than a point in history. An
// amend, a rebase or a squash merge rewrites commits and used to leave the record
// naming one that no longer existed, which failed the run and needed a second commit
// to repair (v1.3.566 and v1.3.568 on 27 December 2026; the press card on 23
// December, 22eee6c). None of those move a file's content, so none of them can
// invalidate the record now. The commit stays as provenance and is reported as
// reachable or not, but the guard no longer reads through it.
//
// Run: node tools/version_guard_check.js            check the record against HEAD
//      node tools/version_guard_check.js --record    record the current version and HEAD
//      node tools/version_guard_check.js --self-test prove both ways in a temp repo
// Exit code 1 when the game changed and the version did not, or when the record is
// missing or unreadable: a guard that cannot tell is a guard that passes.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
// The two files the guard reads and writes, as functions of the tree: the self test drives them
// against a tree of its own, so every answer they give runs in this process rather than in a copy
// of this file, where the coverage run could not see it.
const recordPath = (root) => path.join(root, "tools", "version_record.json");
const scriptPath = (root) => path.join(root, "site", "page.js");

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
    // The version label is generated from the VERSION line by the Pages run and by
    // tools/write_version_label.js, and it is not committed (Irvan, 25 December 2026). It cannot
    // be a game file: a check that writes it would then report the version as unmoved.
    if (m[1] === "version-label.js") continue;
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
    // Every file the page names is a game file, including one that is not in the tree: a deleted
    // script or stylesheet is a change to the game, and a list built only from what exists cannot
    // see it (found 26 December 2026, while covering the guard).
    out.add(rel);
    const p = path.join(root, rel);
    if (!fs.existsSync(p) || !rel.endsWith(".js")) continue;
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

function readRecord(root) {
  const file = recordPath(root);
  if (!fs.existsSync(file)) return null;
  try {
    const r = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!r.version || !r.commit) return null;
    return r;
  } catch (e) {
    return null;
  }
}

/**
 * Whether a commit is in the history the tree has, asked of git rather than assumed.
 * @param {string} root the tree
 * @param {string} sha the commit to look for
 * @returns {boolean} true when HEAD's history contains it
 */
function inHistory(root, sha) {
  return (
    spawnSync("git", ["merge-base", "--is-ancestor", sha, "HEAD"], {
      cwd: root,
    }).status === 0
  );
}

/** The game files' code, one hash each: what the record keeps instead of a point in history. */
function gameHashes(root) {
  const out = {};
  for (const f of gameFiles(root)) {
    const p = path.join(root, f);
    out[f] = fs.existsSync(p)
      ? crypto
          .createHash("sha256")
          .update(codeOnly(fs.readFileSync(p, "utf8"), f))
          .digest("hex")
          .slice(0, 16)
      : null;
  }
  return out;
}

/**
 * What changed under the game files since the record was written.
 *
 * A record with hashes is compared against the tree, so an amend, a rebase or a squash merge -
 * which rewrite commits and move no file's content - cannot change the answer. A record from
 * before the hashes existed is compared against the commit it names, as the guard always did.
 */
function changedSince(root, record) {
  if (!record.files) return gameChanges(root, record);
  const now = gameHashes(root);
  const out = [];
  for (const f of new Set([...Object.keys(record.files), ...Object.keys(now)]))
    if (record.files[f] !== now[f]) out.push(f);
  return out.sort();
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

/**
 * What a recorded version and the list of changed game files come to: 0 when the version moved,
 * which is the bump the guard asks for, and 1 when it did not. Both ways of knowing the recorded
 * version reach this, one through the record's hashes and one through the commit diff, so the
 * answer cannot differ between them.
 */
function verdict(recorded, now, changes) {
  if (recorded !== now) {
    console.log(
      `version guard: the game changed and the version moved ${recorded} -> ${now}, over ${changes.length} file(s)`,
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

function check(root, head) {
  const record = readRecord(root);
  if (!record) {
    console.error(
      "version guard: tools/version_record.json is missing or unreadable; run --record once",
    );
    return 1;
  }
  const now = versionIn(scriptPath(root));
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
  // gameChanges reads the recorded commit through gitMaybe and the files through existsSync, so it
  // has no answer that throws: a try/catch here would guard nothing.
  // changedSince reads the recorded commit through gitMaybe and the files through existsSync, so it
  // has no answer that throws: a try/catch here would guard nothing.
  const changes = changedSince(root, record);
  if (!changes.length) {
    console.log(
      `version guard: no game file changed since ${record.version} at ${record.commit.slice(0, 7)}`,
    );
    return 0;
  }
  // A record with hashes carries the version it was written at, so nothing has to be read out of
  // history to compare it. A record from before the hashes names only a commit, which has to be
  // readable before its version line can be compared, and a shallow clone or a history rewrite can
  // leave it out. Saying so is the only honest answer there: the guard cannot tell whether the
  // version moved, and a guard that cannot tell is a guard that passes.
  if (record.files) {
    // The record's hashes answer the question the guard asks, so a commit that a rewrite moved is
    // provenance and not a claim about content. Say which one is not there rather than print it as
    // though it were.
    if (!inHistory(root, record.commit))
      console.log(
        `version guard: the recorded commit ${record.commit.slice(0, 7)} is not in this history;` +
          " the record is content-hashed and still holds",
      );
    return verdict(record.version, now, changes);
  }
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
  // No VERSION line in the recorded commit reads the same as one that still says the current
  // version: the game changed and nothing moved, which is the failure.
  return verdict(before ? before[1] : now, now, changes);
}

function record(root) {
  const version = versionIn(scriptPath(root));
  if (!version) throw new Error("site/page.js has no VERSION line");
  const commit = git(root, ["rev-parse", "HEAD"]);
  // Never a record on top of a game change this commit does not carry: the record names the
  // commit it was written at, so a game change after it reads as a version that did not move, and
  // the next run fails in CI instead of here. It happened on 24 December 2026, when v1.3.512's
  // label landed in its own record commit and the run went red. The label itself is no longer
  // written here: the Pages workflow generates it from the tree it publishes (Irvan, 25 December
  // 2026).
  const late = gameChanges(root, { commit: commit, version: version });
  if (late.length) {
    console.error(
      "version guard: " +
        late.join(", ") +
        " moved with this record; commit it with the bump, then run --record again",
    );
    return 1;
  }
  // The record describes the game's content, so an amend, a rebase or a squash merge - which
  // rewrite commits and move no file - cannot leave it naming something that is gone. The commit
  // is kept as provenance and reported as reachable or not, because a reader who trusts a sha that
  // is not there is worse off than a reader who is told where it stands.
  fs.writeFileSync(
    recordPath(root),
    JSON.stringify(
      {
        version,
        commit,
        date: new Date().toISOString().slice(0, 10),
        files: gameHashes(root),
      },
      null,
      2,
    ) + "\n",
  );
  // No reachability claim here: this function has just written the record for HEAD, so the commit
  // it names is in this history by construction and the other arm could never print. The claim
  // belongs where it can be false - check(), when a rewrite has moved a commit an older record
  // still names - and it is said there.
  console.log(`version guard: recorded ${version} at ${commit.slice(0, 7)}`);
  return 0;
}

function selfTest() {
  const os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-guard-"));
  const run = (args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  fs.mkdirSync(path.join(dir, "site"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tools"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "site", "index.html"),
    '<html><head><link rel="stylesheet" href="bendang.css" /></head><body><script src="page.js"></script></body></html>\n',
  );
  fs.writeFileSync(path.join(dir, "site", "bendang.css"), "body{color:#000}\n");
  fs.writeFileSync(
    path.join(dir, "site", "page.js"),
    'const VERSION = "v1.0.0";\nconst DATA = "data-map.js";\n' +
      'document.createElement("script").src = "data-extra.js";\n',
  );
  fs.writeFileSync(path.join(dir, "site", "data-map.js"), "// map\n");
  fs.writeFileSync(path.join(dir, "site", "data-extra.js"), "// extra\n");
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

  // The guard runs in this process against the tree built above, so both of its answers are
  // measured here rather than in a copy of this file under a path the coverage run never sees.
  const guard = (args, root = dir) => {
    const out = [],
      err = [];
    const log = console.log,
      logErr = console.error;
    console.log = (...a) => out.push(a.join(" "));
    console.error = (...a) => err.push(a.join(" "));
    let status;
    try {
      status = args.includes("--record") ? record(root) : check(root, "HEAD");
    } finally {
      console.log = log;
      console.error = logErr;
    }
    return { status, stdout: out.join("\n"), stderr: err.join("\n") };
  };

  let failures = 0;
  const caseOk = (name, cond) => {
    if (cond) return true;
    console.log("FAIL " + name);
    failures++;
    return false;
  };
  const checkSays = (r, re, why) => {
    if (r.status === 1 && re.test(r.stderr)) return true;
    console.log("FAIL " + why);
    failures++;
    return false;
  };
  const expect = (label, args, want) => {
    const r = guard(args);
    const ok = r.status === want;
    console.log(
      `${ok ? "ok  " : "FAIL"} ${label} (exit ${r.status}, wanted ${want})`,
    );
    if (!ok) failures++;
    return r;
  };

  // A script the page loads by setting .src is a game file, like the ones index.html names.
  caseOk(
    "a script loaded by .src is a game file",
    gameFiles(dir).includes("site/data-extra.js"),
  );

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
  checkSays(
    r,
    /still reads v1\.0\.0/,
    "the failure did not name the version it found",
  );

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
  checkSays(
    stale,
    /states v1\.0\.1 and the game reads v1\.0\.2/,
    "the failure did not name both versions",
  );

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

  // A record that is not JSON at all is unreadable, and says so.
  fs.writeFileSync(
    path.join(dir, "tools", "version_record.json"),
    "not json\n",
  );
  checkSays(
    expect("a record that is not JSON", [], 1),
    /missing or unreadable/,
    "an unreadable record was not named",
  );

  // A record naming a commit this checkout does not have cannot be checked, so it fails.
  fs.writeFileSync(
    path.join(dir, "tools", "version_record.json"),
    JSON.stringify({ version: "v1.0.2", commit: "0123456789abcdef" }) + "\n",
  );
  checkSays(
    expect("a record naming a commit that is not here", [], 1),
    /is not in this checkout/,
    "a record from another checkout was not named",
  );

  // A page with no VERSION line is not a game the guard can read.
  expect("record again", ["--record"], 0);
  fs.writeFileSync(path.join(dir, "site", "page.js"), "const OTHER = 1;\n");
  checkSays(
    expect("a page with no VERSION line", [], 1),
    /has no .*VERSION/,
    "a page with no version line was not named",
  );
  run(["checkout", "--", "site/page.js"]);

  // A game file deleted since the record was written is a game change like any other: the file is
  // in the commit and not in the tree, which is the arm a comparison of two contents cannot see.
  const del = fs.mkdtempSync(path.join(os.tmpdir(), "version-guard-del-"));
  fs.mkdirSync(path.join(del, "site"), { recursive: true });
  fs.writeFileSync(
    path.join(del, "site", "index.html"),
    '<html><head><link rel="stylesheet" href="bendang.css" /></head><body><script src="page.js"></script></body></html>\n',
  );
  fs.writeFileSync(path.join(del, "site", "bendang.css"), "body{color:#000}\n");
  fs.writeFileSync(
    path.join(del, "site", "page.js"),
    'const VERSION = "v2.0.0";\n',
  );
  const runDel = (a) => spawnSync("git", a, { cwd: del, encoding: "utf8" });
  runDel(["init", "-q"]);
  runDel(["config", "user.email", "guard-test"]);
  runDel(["config", "user.name", "t"]);
  runDel(["add", "-A"]);
  runDel(["commit", "-qm", "first"]);
  const first = runDel(["rev-parse", "HEAD"]).stdout.trim();
  fs.unlinkSync(path.join(del, "site", "bendang.css"));
  const gone = gameChanges(del, { commit: first, version: "v2.0.0" });
  caseOk(
    "a game file deleted since the record is a change",
    JSON.stringify(gone) === JSON.stringify(["site/bendang.css"]),
  );
  fs.rmSync(del, { recursive: true, force: true });

  // A record written over an uncommitted game change is refused: the record names the commit it
  // was written at, so a change after it would read as a version that never moved.
  fs.appendFileSync(path.join(dir, "site", "page.js"), "const LATE = 1;\n");
  checkSays(
    expect(
      "a record over a game change that is not committed",
      ["--record"],
      1,
    ),
    /moved with this record/,
    "a record over an uncommitted game change was not refused",
  );
  run(["checkout", "--", "site/page.js"]);

  // A details page that states no version at all is a failure, and says which side is missing.
  fs.mkdirSync(path.join(dir, "site", "details"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "site", "details", "index.html"),
    "<p>bendang, no version here</p>\n",
  );
  checkSays(
    expect("details states no version", [], 1),
    /states no version/,
    "a details page with no version was not named",
  );
  fs.rmSync(path.join(dir, "site", "details"), {
    recursive: true,
    force: true,
  });

  // A record with a commit but no version is unreadable like any other.
  fs.writeFileSync(
    path.join(dir, "tools", "version_record.json"),
    JSON.stringify({ commit: "0123456789abcdef" }) + "\n",
  );
  checkSays(
    expect("a record with no version", [], 1),
    /missing or unreadable/,
    "a record with no version was not named",
  );

  // Recording from a tree with no VERSION line, and from a tree that is not a checkout, both throw
  // rather than write a record that cannot be checked.
  fs.writeFileSync(path.join(dir, "site", "page.js"), "const OTHER = 1;\n");
  let recordThrew = "";
  try {
    cli(["--record"], dir);
  } catch (e) {
    recordThrew = e.message;
  }
  caseOk(
    "recording with no version line says so",
    /no VERSION line/.test(recordThrew),
  );
  run(["checkout", "--", "site/page.js"]);
  const noGit = fs.mkdtempSync(path.join(os.tmpdir(), "version-guard-nogit-"));
  fs.mkdirSync(path.join(noGit, "site"), { recursive: true });
  fs.writeFileSync(
    path.join(noGit, "site", "page.js"),
    'const VERSION = "v1.0.0";\n',
  );
  let gitThrew = "";
  try {
    cli(["--record"], noGit);
  } catch (e) {
    gitThrew = e.message;
  }
  caseOk(
    "recording outside a checkout says what git said",
    /^git /.test(gitThrew),
  );
  fs.rmSync(noGit, { recursive: true, force: true });

  // A case asked for an answer it does not get: the runner's own failure line runs, and the failure
  // is taken back out of the count so this file's total is not the deliberate one.
  const wrong = console.log;
  const wrongSaid = [];
  console.log = (...a) => wrongSaid.push(a.join(" "));
  expect("a case asked for the wrong answer", [], 7);
  console.log = wrong;
  failures--;
  caseOk(
    "a case that does not get the answer it asked for is named",
    /^FAIL a case asked for the wrong answer \(exit [01], wanted 7\)$/.test(
      String(wrongSaid[0]),
    ),
  );

  // The self test's own failure line has to be able to say a case failed, so it is asked once with
  // an answer that does not match, with its complaint kept out of the output, and the failure is
  // taken back out of the count.
  const said = console.log;
  const complaints = [];
  console.log = (...a) => complaints.push(a.join(" "));
  const missed = checkSays(
    { status: 0, stderr: "" },
    /never there/,
    "a case that does not match",
  );
  console.log = said;
  failures--;
  caseOk(
    "the self test can say that an answer did not match",
    !missed && /^FAIL a case that does not match$/.test(String(complaints[0])),
  );
  // And the same for a case that does not hold, so both failure lines are seen to work.
  const quiet = console.log;
  const held = [];
  console.log = (...a) => held.push(a.join(" "));
  const didCount = caseOk("a case that does not hold", false);
  console.log = quiet;
  failures--;
  caseOk(
    "the self test can count a case that does not hold",
    !didCount && /^FAIL a case that does not hold$/.test(String(held[0])),
  );

  // The class this guard used to have: an amend or a rebase rewrites the commit the record names,
  // and the record then pointed at something that was not there. The record keeps the game files'
  // hashes now, so a rewritten commit moves nothing it reads.
  expect("restore the record", ["--record"], 0);
  run(["add", "-A"]);
  run(["commit", "-qm", "the record, restored"]);
  fs.writeFileSync(
    path.join(dir, "site", "page.js"),
    'const VERSION = "v1.0.3";\nconst DATA = "data-map.js";\n// a comment that cites a note\nconst EXTRA = 1;\n',
  );
  fs.mkdirSync(path.join(dir, "site", "details"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "site", "details", "index.html"),
    "<p>bendang <b>v1.0.3</b></p>\n",
  );
  run(["add", "-A"]);
  run(["commit", "-qm", "the version moves again"]);
  expect("the version moves again", [], 0);
  expect("record it", ["--record"], 0);
  run(["add", "-A"]);
  run(["commit", "-qm", "the record"]);
  expect("the record is committed", [], 0);
  const beforeAmend = run(["rev-parse", "HEAD"]).stdout.trim();
  run(["commit", "--amend", "-qm", "the record, amended"]);
  const afterAmend = run(["rev-parse", "HEAD"]).stdout.trim();
  caseOk("the amend moved the commit", beforeAmend !== afterAmend);
  expect("an amended record still holds", [], 0);
  // ...and the game change it guards is still caught after the amend.
  fs.appendFileSync(path.join(dir, "site", "page.js"), "const LATE2 = 2;\n");
  run(["add", "-A"]);
  run(["commit", "-qm", "a game change after an amend, no bump"]);
  const afterAmendChange = expect(
    "a game change after an amend, no bump",
    [],
    1,
  );
  checkSays(
    afterAmendChange,
    /still reads v1\.0\.3/,
    "the failure after an amend did not name the version it found",
  );
  run(["checkout", "--", "site/page.js"]);

  fs.rmSync(dir, { recursive: true, force: true });
  return reportSelfTest(failures);
}

/**
 * Say how the self test ended.
 * @param {number} failures how many of its cases failed
 * @returns {number} the exit code
 */
function reportSelfTest(failures) {
  if (failures) {
    console.error(`version guard self-test: ${failures} case(s) failed`);
    return 1;
  }
  console.log("version guard self-test: all cases passed");
  return 0;
}

/**
 * What the command line does, as a function of its arguments and the tree.
 * @param {string[]} argv the arguments after the script's name
 * @param {string} root the tree to guard
 * @returns {number} the exit code
 */
function cli(argv, root) {
  if (argv.includes("--self-test")) return selfTest();
  if (argv.includes("--record")) return record(root);
  return check(root, "HEAD");
}

if (require.main === module) {
  process.exit(cli(process.argv.slice(2), ROOT));
}

module.exports = {
  cli,
  versionIn,
  gameFiles,
  check,
  record,
  reportSelfTest,
  readRecord,
};
