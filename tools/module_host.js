#!/usr/bin/env node
// The module host: runs a page's module graph inside a jsdom window's context.
//
// Why this exists: the site's scripts are becoming modules (issue #92), and the page harness runs
// them with `new vm.Script(...).runInContext(jsdomWindow)`. That call throws on `import`/`export`
// ("Cannot use import statement outside a module"), and jsdom does not execute
// `<script type="module">` at all, so without this the page tests and the golden walk would drive a
// page with no game on it.
//
// What it does:
// - It reads each module's real file and runs its real source in the window's context, the way the
//   harness runs a classic script today, so the game behaves the same and c8 still attributes
//   coverage to the file's own lines.
// - It follows the module's own `import { a, b } from "./x.js";` lines, loading each provider first.
//   That is the one new behaviour: the order comes from the imports rather than from the page's
//   tags, which is what the module map describes and what check_script_order used to read off
//   index.html.
// - It replaces each import and export line with a comment. Nothing else changes, because every
//   module runs in the one context the page's scripts have always shared: a top-level `let` in one
//   file is the same binding another file reads, exactly as it is today, so the imports need no
//   accessors and no copying. One line in, one line out, so line numbers never move and a coverage
//   report still names the line a reader would open.
// - It is not a module loader for the tests. The vitest suite imports the same files as real ES
//   modules, which is what per-test selection needs; this host exists only for the jsdom page run.
//
// The import and export lines are one shape, and the conversion writes them: named imports from a
// relative path, and one trailing `export { ... };`. Anything else is left alone and shows up as a
// syntax error from the run rather than being guessed at.
const fs = require("fs"),
  path = require("path"),
  vm = require("vm");

const IMPORT = /^import\s*\{([^}]*)\}\s*from\s*"\.\/([\w.-]+)"\s*;?\s*$/;
const BARE_IMPORT = /^import\s*"\.\/([\w.-]+)"\s*;?\s*$/;
const EXPORT = /^export\s*\{([^}]*)\}\s*;?\s*$/;

const names = (list) =>
  list
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);

/** The `import` lines of a module: which names it takes, and the file it takes them from. */
function importsOf(code) {
  const out = [];
  for (const line of code.split("\n")) {
    const m = IMPORT.exec(line.trim());
    if (m) {
      out.push({ names: names(m[1]), from: m[2] });
      continue;
    }
    const bare = BARE_IMPORT.exec(line.trim());
    if (bare) out.push({ names: [], from: bare[1] });
  }
  return out;
}

/** The one trailing `export { ... };` line, and the names it carries. */
function exportsOf(code) {
  const lines = code.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = EXPORT.exec(lines[i].trim());
    if (m) return { line: i, names: names(m[1]) };
  }
  return { line: -1, names: [] };
}

/**
 * The module's source with its import and export lines turned into comments. One line in, one line
 * out, so nothing shifts: the bindings stay where the file puts them, in the context every page
 * script shares.
 */
function rewritten(code) {
  const lines = code.split("\n");
  const found = exportsOf(code);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m = IMPORT.exec(line);
    if (m) {
      lines[i] = "// imports " + names(m[1]).join(", ") + " from " + m[2];
      continue;
    }
    const bare = BARE_IMPORT.exec(line);
    if (bare) {
      lines[i] = "// imports " + bare[1];
      continue;
    }
    if (i === found.line) lines[i] = "// exports " + found.names.join(", ");
  }
  return lines.join("\n");
}

/** A site file's text, ready to run as a script: its import and export lines are comments. */
function source(file) {
  return rewritten(fs.readFileSync(file, "utf8"));
}

/**
 * Run a page's module graph in a jsdom window's context. `entries` are the file names the page's
 * module tags name, relative to `site`. A module that throws is recorded against its file in
 * `errors` instead of ending the run, the same way the harness treats a classic script.
 */
function host(o) {
  const site = o.site;
  const ctx = o.ctx;
  const errors = o.errors || [];
  const where = o.where || "page";
  const loaded = [];
  const loading = new Set();
  const load = (file) => {
    if (loaded.includes(file) || loading.has(file)) return;
    loading.add(file);
    const full = path.join(site, file);
    let code;
    try {
      code = fs.readFileSync(full, "utf8");
    } catch (e) {
      errors.push(where + " " + file + ": " + e.message);
      loading.delete(file);
      return;
    }
    for (const imp of importsOf(code)) load(imp.from);
    try {
      new vm.Script(rewritten(code), { filename: full }).runInContext(ctx);
      loaded.push(file);
    } catch (e) {
      errors.push(where + " " + file + ": " + e.message);
    }
    loading.delete(file);
  };
  for (const entry of o.entries) load(entry);
  return { loaded };
}

module.exports = { importsOf, exportsOf, rewritten, source, host };
