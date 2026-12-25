#!/usr/bin/env node
// Spelling for the docs and the text a player reads, in one word list: typos over every
// Markdown file, every page, and the prose inside the game's scripts.
//
// Scripts are read with espree first and masked down to their string literals, template text
// and comments, so a variable called `nd` or `pn` is not read as a misspelling of `and` or `on`.
// What is left is the card titles, the button labels and the comments: the text a player reads
// and the text the next person reads. A masked copy keeps every line and column where it was,
// so a finding names the line of the real file.
//
// Run: node tools/spell_check.js
// Exit code 1 when a word is misspelled, when the check found no text at all, or when the
// spell checker itself is not installed: a check that checks nothing is an error here too.
const common = require("./check_common.js"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  espree = require("espree"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const CONFIG = path.join(ROOT, "typos.toml");
const SKIP = new Set([
  "node_modules",
  ".git",
  ".tools",
  "coverage",
  ".lighthouseci",
]);
// The two datasets that are not text: a base64 blob per row, where a window is not a word. Every
// other data file is read, because the card text a player reads lives in them. The secret scan
// reads the Hyde blob on its own terms; a spelling check has nothing to say about either.
const DATASETS = new Set([
  "site/data-hyde.js",
  "site/data-world-yields.js",
  // 24,000 place names from GeoNames: names, not prose, and every one of them a spelling the
  // dictionary does not carry. Their shape is checked by tools/world_names_check.js.
  "site/data-world-names.js",
  // The invented names, which since 21 December 2026 borrow from the nearest documented place and
  // so carry the same kind of real place names as the table above: names, not prose, and their
  // shape is checked by tools/world_names_check.js.
  "site/data-world-names-invented.js",
  // the derived peoples table: people names the source writes, checked for shape by tools/far_holders_check.js
  "site/data-far-holders.js",
  // The rule, so this list stays consistent rather than special: a data file of external proper
  // nouns is not spell-checked, because the names are the source's spelling and a dictionary would
  // only flag correct names; the data tests hold its shape, its licence line and its counts
  // instead. site/data-world-names.js is here for the same reason.
  // River names from OpenStreetMap, held by tools/data_tests.js on shape, licence and counts.
  "site/data-rivers-osm.js",
]);
const PROSE = /\.(md|html)$/;
const SCRIPT = /\.js$/;

/** Every file the check reads: pages and Markdown anywhere, scripts under site/. */
function filesUnder(root) {
  return common.walk(root, {
    skip: SKIP,
    accept: (name, rel) =>
      !DATASETS.has(rel) &&
      (PROSE.test(name) || (SCRIPT.test(name) && rel.startsWith("site/"))),
  });
}

/**
 * One script with everything but its prose blanked out: string literals, template text and
 * comments keep their characters and their place; every other character becomes a space and
 * every newline stays. A source that will not parse is returned as it is, so a broken script is
 * spelled as written rather than silently skipped.
 * @param {string} src
 */
function maskScript(src) {
  let ast;
  try {
    ast = espree.parse(src, {
      ecmaVersion: 2022,
      sourceType: "script",
      range: true,
      comment: true,
      tokens: true,
    });
  } catch (e) {
    return src;
  }
  const keep = new Uint8Array(src.length);
  const mark = (start, end) => {
    for (let i = start; i < end && i < src.length; i++) keep[i] = 1;
  };
  for (const c of ast.comments) mark(c.range[0], c.range[1]);
  for (const t of ast.tokens) {
    if (t.type === "String" || t.type === "Template")
      mark(t.range[0], t.range[1]);
  }
  let out = "";
  for (let i = 0; i < src.length; i++) {
    out += keep[i] || src[i] === "\n" ? src[i] : " ";
  }
  return out;
}

/**
 * The text to hand typos, and where each piece came from: prose files as they are, scripts as a
 * masked copy in the scratch directory. Paths handed to typos are mapped back to the real file.
 * @param {{root: string, tmp: string}} o
 */
function plan(o) {
  const scans = [];
  for (const rel of filesUnder(o.root)) {
    if (PROSE.test(rel)) {
      scans.push({ real: rel, scanned: path.join(o.root, rel) });
    } else {
      const scanned = path.join(o.tmp, rel);
      fs.mkdirSync(path.dirname(scanned), { recursive: true });
      fs.writeFileSync(
        scanned,
        maskScript(fs.readFileSync(path.join(o.root, rel), "utf8")),
      );
      scans.push({ real: rel, scanned });
    }
  }
  return scans;
}

/** The findings in typos' JSON-lines output, named by the file they came from. */
function parse(out, scans) {
  const byScan = new Map(scans.map((s) => [path.resolve(s.scanned), s.real]));
  const found = [];
  for (const line of String(out || "").split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    let j;
    try {
      j = JSON.parse(line);
    } catch (e) {
      continue;
    }
    if (j.type !== "typo") continue;
    found.push({
      file: byScan.get(path.resolve(j.path)) || j.path,
      line: j.line_num,
      word: j.typo,
      corrections: j.corrections || [],
    });
  }
  return found;
}

/**
 * Run the check. Everything it needs from outside is passed in, so a test can hand it a fixture
 * tree and its own process runner instead of this repository.
 * @param {{root?: string, tmp?: string, command?: string, config?: string, run?: Function}} o
 */
function main(o) {
  const command = o.command || "typos";
  const tmp = o.tmp || fs.mkdtempSync(path.join(os.tmpdir(), "bendang-spell-"));
  const scans = plan({ root: o.root, tmp });
  if (!scans.length) {
    return {
      files: 0,
      findings: [],
      error: "the spell check found no text to read",
    };
  }
  const run = o.run || ((c, args) => spawnSync(c, args, { encoding: "utf8" }));
  const r = run(command, [
    "--config",
    o.config || CONFIG,
    "--format",
    "json",
    ...scans.map((s) => s.scanned),
  ]);
  if (r.error || (r.status !== 0 && r.status !== 2)) {
    const why = r.error
      ? r.error.message
      : "exit " + r.status + ": " + r.stderr;
    return {
      files: scans.length,
      findings: [],
      error: "the spell checker could not run: " + why.trim(),
    };
  }
  return {
    files: scans.length,
    findings: parse(r.stdout, scans),
    error: null,
  };
}

/** The report and the command line entry, in the shape every check of this kind prints. */
const { report, cli } = common.reportAndCli({
  name: "spell check",
  root: ROOT,
  main,
  line: (f) =>
    `${f.file}:${f.line}: ${f.word} -> ${f.corrections.join(", ") || "no suggestion"}`,
  summary: (x) =>
    x.findings.length +
    " misspelled " +
    (x.findings.length === 1 ? "word" : "words") +
    " in " +
    x.files +
    " files",
});

if (require.main === module) cli({});

module.exports = { main, cli, report, plan, parse, maskScript, filesUnder };
