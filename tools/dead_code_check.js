#!/usr/bin/env node
// Code nothing uses: a top-level function in a page's script that nothing calls, and an export in
// a tool that nothing requires.
//
// The pages share one global scope, so a function is reachable from every script on the page and
// from the page itself; a name that appears nowhere but its own declaration is dead whatever the
// page does. The tools are modules, so an export is dead when no other file names it.
//
// What this cannot see is a name built at run time (an object key read from data, a function
// looked up by a string). Those are rare here and the rule is deliberately conservative: it says
// dead only when the name is written nowhere else, so a finding is a name to delete or to wire up,
// never a guess.
//
// Run: node tools/dead_code_check.js
// Exit code 1 when a name is dead, or when the check read no file at all.
const fs = require("fs"),
  path = require("path"),
  espree = require("espree");

const ROOT = path.join(__dirname, "..");
const SKIP = new Set([
  "node_modules",
  ".git",
  ".tools",
  "coverage",
  ".lighthouseci",
]);
const TEXT = /\.(js|html)$/;
const SCRIPT = /\.js$/;

/** Every file a name could be written in, as paths relative to the root, in a stable order. */
function filesUnder(root) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const next = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(path.join(dir, e.name), next);
      } else if (TEXT.test(e.name) && !e.name.endsWith(".test.js"))
        out.push(next);
    }
  };
  walk(root, "");
  return out;
}

/** The names a script declares at its top level, as functions a page or another script could call. */
function declared(src) {
  let ast;
  try {
    ast = espree.parse(src, {
      ecmaVersion: 2022,
      sourceType: "script",
      range: true,
    });
  } catch (e) {
    return [];
  }
  const names = [];
  for (const n of ast.body) {
    if (n.type === "FunctionDeclaration" && n.id) names.push(n.id.name);
    if (n.type === "VariableDeclaration") {
      for (const d of n.declarations) {
        if (
          d.id.type === "Identifier" &&
          d.init &&
          (d.init.type === "FunctionExpression" ||
            d.init.type === "ArrowFunctionExpression")
        )
          names.push(d.id.name);
      }
    }
  }
  return names;
}

/** The names a tool exports, however it exports them: an object literal, or one at a time. */
function exported(src) {
  let ast;
  try {
    ast = espree.parse(src, {
      ecmaVersion: 2022,
      sourceType: "script",
      range: true,
    });
  } catch (e) {
    return [];
  }
  const names = [];
  for (const n of ast.body) {
    if (
      n.type === "ExpressionStatement" &&
      n.expression.type === "AssignmentExpression" &&
      n.expression.left.type === "MemberExpression"
    ) {
      const left = n.expression.left;
      const obj = left.object;
      const wholeModule =
        obj.type === "Identifier" && obj.name === "module" && !left.computed;
      const isExports =
        obj.type === "Identifier" && obj.name === "exports" && !left.computed;
      if (wholeModule && left.property.name === "exports") {
        const right = n.expression.right;
        if (right.type === "ObjectExpression") {
          for (const p of right.properties) {
            if (p.key && (p.key.name || p.key.value))
              names.push(p.key.name || String(p.key.value));
          }
        }
      } else if (isExports && left.property.name) {
        names.push(left.property.name);
      }
    }
  }
  return names;
}

/** How many times a name is written in the text of the other files. */
function mentions(files, name, except) {
  const word = new RegExp(
    "\\b" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b",
  );
  let count = 0;
  for (const f of files) {
    if (f.rel === except) continue;
    const m = f.text.match(new RegExp(word.source, "g"));
    if (m) count += m.length;
  }
  return count;
}

/**
 * Run the check over a tree: every page script's top-level functions, and every tool's exports.
 * Takes its root so a test can hand it a fixture tree instead of this repository.
 * @param {{root?: string}} o
 */
function main(o) {
  const root = o.root;
  const files = filesUnder(root).map((rel) => ({
    rel,
    text: fs.readFileSync(path.join(root, rel), "utf8"),
  }));
  if (!files.length)
    return {
      files: 0,
      findings: [],
      error: "the dead code check found no file",
    };
  const findings = [];
  for (const f of files) {
    if (!SCRIPT.test(f.rel)) continue;
    const names = f.rel.startsWith("tools/")
      ? exported(f.text).map((name) => ["export", name])
      : f.rel.startsWith("site/")
        ? declared(f.text).map((name) => ["function", name])
        : [];
    for (const [kind, name] of names) {
      const everywhere = mentions(files, name, f.rel);
      // A declaration alone is one mention; anything more is a use inside the same file, which
      // is the page's own code calling it.
      const inside = f.text.match(new RegExp("\\b" + name + "\\b", "g")).length;
      if (everywhere === 0 && (kind === "export" || inside <= 1))
        findings.push({ file: f.rel, kind, name });
    }
  }
  return { files: files.length, findings, error: null };
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  if (r.error) {
    console.log("dead code check: " + r.error);
    return 1;
  }
  for (const f of r.findings)
    console.log(`${f.file}: ${f.kind} ${f.name} is named nowhere else`);
  console.log(
    r.findings.length +
      " dead " +
      (r.findings.length === 1 ? "name" : "names") +
      " in " +
      r.files +
      " files",
  );
  return r.findings.length ? 1 : 0;
}

/** The command line entry: the same check, over this repository. */
function cli(o) {
  const code = report(main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module) cli({});

module.exports = {
  main,
  cli,
  report,
  filesUnder,
  declared,
  exported,
  mentions,
};
