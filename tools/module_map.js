#!/usr/bin/env node
// The module map: what each script the page loads defines, and what it reads from another script.
//
// Why: the site's scripts are classic scripts sharing one global scope, and converting them to
// modules means every one of those shared reads becomes an import. This tool writes down the fact
// the conversion needs, which name each file takes from which other file, so the conversion is
// checked against a map rather than against someone's memory of the order in index.html.
//
// It is also the answer to "what does this file need from the rest of the page", asked one file at
// a time, which is the question a module boundary has to answer before anything can move.
//
//   node tools/module_map.js            print the summary: files, edges, names provided twice
//   node tools/module_map.js --write    write tools/module_map.json
//   node tools/module_map.js --check    fail when the committed map no longer matches the scripts
//
// A name a script reads that no script declares is a host global (Math, document, Intl), not an
// edge, so it is left out. A name two files declare is kept as a list, because a duplicate global
// is exactly the kind of thing a module boundary refuses and someone has to settle by hand.
const fs = require("fs"),
  path = require("path");
const { Linter } = require("eslint");
const { names } = require("./lint_globals.js");

const SITE = path.join(__dirname, "..", "site");
const MAP = path.join(__dirname, "module_map.json");

/**
 * The names a script reads without declaring them, sorted and without repeats. ESLint's own scope
 * analysis answers this: every reference that resolves to no binding in the file is a read of the
 * page's shared scope.
 */
function freeNames(code) {
  const out = [];
  const rule = {
    create(ctx) {
      return {
        Program(node) {
          for (const ref of ctx.sourceCode.getScope(node).through)
            out.push(ref.identifier.name);
        },
      };
    },
  };
  new Linter().verify(code, {
    languageOptions: { ecmaVersion: 2022, sourceType: "script" },
    plugins: { map: { rules: { refs: rule } } },
    rules: { "map/refs": "error" },
  });
  return [...new Set(out)].sort();
}

/** The names a script declares at the top level, the way the page's shared scope sees them. */
function declares(code) {
  const into = {};
  names(code, into, "");
  return Object.keys(into).sort();
}

/** The inline scripts of a page, which declare names too and are read as one script. */
function inlineScripts(html) {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .join("\n");
}

/**
 * The map for one site directory: each script's own names, and the name-to-file edges it reads.
 * Takes the directory so a test can hand it a fixture tree instead of this repository.
 */
function build(dir) {
  const files = fs
    .readdirSync(dir)
    .filter(
      (f) =>
        f.endsWith(".js") && !f.startsWith("_") && f !== "version-label.js",
    )
    .sort();
  const source = {};
  for (const f of files) source[f] = fs.readFileSync(path.join(dir, f), "utf8");
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const provides = {};
  const own = {};
  const add = (name, file) => {
    if (!provides[name]) provides[name] = [];
    provides[name].push(file);
  };
  for (const f of files) {
    own[f] = declares(source[f]);
    for (const n of own[f]) add(n, f);
  }
  for (const n of declares(inlineScripts(html))) add(n, "index.html");
  const map = {};
  for (const f of files) {
    const mine = new Set(own[f]);
    const reads = {};
    for (const n of freeNames(source[f])) {
      if (mine.has(n) || !provides[n]) continue;
      reads[n] =
        provides[n].length === 1 ? provides[n][0] : provides[n].slice();
    }
    map[f] = { declares: own[f], reads };
  }
  return map;
}

/** The names more than one script declares, which a module boundary has to settle by hand. */
function shared(map) {
  const out = {};
  for (const [file, entry] of Object.entries(map))
    for (const n of entry.declares) (out[n] = out[n] || []).push(file);
  return Object.fromEntries(
    Object.entries(out)
      .filter(([, files]) => files.length > 1)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

/** The files each file reads from, the edge list the conversion works through. */
function edges(map) {
  const out = {};
  for (const [file, entry] of Object.entries(map)) {
    const targets = new Set();
    for (const provider of Object.values(entry.reads))
      for (const t of Array.isArray(provider) ? provider : [provider])
        targets.add(t);
    out[file] = [...targets].sort();
  }
  return out;
}

/** What a person reads: how many files, how many edges, and the duplicates to settle first. */
function summary(map) {
  const e = edges(map);
  const count = Object.values(e).reduce((n, t) => n + t.length, 0);
  const dup = shared(map);
  const lines = [
    Object.keys(map).length +
      " scripts, " +
      count +
      " edges, " +
      Object.keys(dup).length +
      " names declared by more than one script",
  ];
  for (const [n, files] of Object.entries(dup))
    lines.push("  " + n + " is declared by " + files.join(" and "));
  return lines.join("\n");
}

/** Every difference between the committed map and the scripts, one line each. */
function differences(committed, computed) {
  const out = [];
  const files = [
    ...new Set([...Object.keys(committed), ...Object.keys(computed)]),
  ].sort();
  for (const f of files) {
    const a = committed[f],
      b = computed[f];
    if (!a) {
      out.push(f + " is new");
      continue;
    }
    if (!b) {
      out.push(f + " is gone");
      continue;
    }
    for (const n of b.declares)
      if (!a.declares.includes(n)) out.push(f + " declares " + n);
    for (const n of a.declares)
      if (!b.declares.includes(n)) out.push(f + " no longer declares " + n);
    for (const [n, provider] of Object.entries(b.reads)) {
      const had = a.reads[n];
      if (had === undefined) out.push(f + " reads " + n + " from " + provider);
      else if (JSON.stringify(had) !== JSON.stringify(provider))
        out.push(
          f +
            " reads " +
            n +
            " from " +
            JSON.stringify(provider) +
            ", the map says " +
            JSON.stringify(had),
        );
    }
    for (const n of Object.keys(a.reads))
      if (b.reads[n] === undefined) out.push(f + " no longer reads " + n);
  }
  return out;
}

/**
 * The command line: print, write, or check. Takes its paths and arguments so a test can drive all
 * three answers against a fixture tree.
 */
function main(o) {
  const args = o.args || [];
  const option = (name, fallback) => {
    const i = args.indexOf("--" + name);
    return i === -1 ? fallback : args[i + 1];
  };
  const dir = option("site", o.site || SITE);
  const mapPath = option("map", o.map || MAP);
  const computed = build(dir);
  if (args.includes("--write")) {
    fs.writeFileSync(
      mapPath,
      JSON.stringify({ files: computed }, null, 2) + "\n",
    );
    return { written: true, text: "wrote " + Object.keys(computed).length };
  }
  if (args.includes("--check")) {
    const committed = JSON.parse(fs.readFileSync(mapPath, "utf8")).files;
    const diffs = differences(committed, computed);
    return {
      written: false,
      diffs,
      text: diffs.length
        ? "the map is out of date:\n" + diffs.join("\n")
        : "the map matches " + Object.keys(computed).length + " scripts",
    };
  }
  return { written: false, text: summary(computed) };
}

if (require.main === module) {
  const r = main({ args: process.argv.slice(2) });
  console.log(r.text);
  if (r.diffs && r.diffs.length) process.exitCode = 1;
}

module.exports = {
  build,
  shared,
  edges,
  summary,
  differences,
  freeNames,
  declares,
  main,
  MAP,
};
