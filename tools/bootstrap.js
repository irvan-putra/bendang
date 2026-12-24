#!/usr/bin/env node
// Builds the Python test venv the checks run in: .tools/venv, from requirements-dev.txt, using
// the python mise.toml pins. Safe to run every time; a venv that is already built is skipped.
//
// The check tools themselves (ruff, pyright, yamllint, actionlint, shellcheck, gitleaks, lychee)
// are not here: they come from mise.toml at the versions mise.lock records, so there is one list
// of them for a laptop and CI and it is the one with a lockfile. This file only adds what has to
// live inside the interpreter the tests run in: pytest, coverage and the libraries they import.
//
// tools/run.sh calls this before any check that needs a Python tool, so every check runs on its
// own from a clean clone with nothing installed by hand.
const fs = require("fs"),
  path = require("path"),
  cp = require("child_process");

// BENDANG_TOOLS_ROOT points the venv somewhere else; a test uses it to stay offline.
const ROOT = process.env.BENDANG_TOOLS_ROOT || path.join(__dirname, "..");

/**
 * @param {any} o
 */
function ensurePython(o) {
  const ready = path.join(o.venv, ".ready");
  if (fs.existsSync(ready)) return o.say("have the Python tools");
  o.say("installing the Python tools into .tools/venv");
  if (!fs.existsSync(o.venv)) o.run("python3", ["-m", "venv", o.venv]);
  o.run(path.join(o.venv, "bin", "pip"), [
    "install",
    "--quiet",
    "-r",
    path.join(o.root, "requirements-dev.txt"),
  ]);
  fs.writeFileSync(ready, "");
}

/**
 * @param {any} [opts]
 */
async function main(opts) {
  const o = Object.assign(
    {
      root: ROOT,
      tools: path.join(ROOT, ".tools"),
      venv: path.join(ROOT, ".tools", "venv"),
      quiet: false,
      run: cp.execFileSync,
      say: () => undefined,
    },
    opts,
  );
  if (!o.quiet) o.say = console.log;
  ensurePython(o);
  o.say("the Python check tools are ready in .tools/venv");
}

/**
 * @param {string[]} argv
 * @param {any} [opts]
 */
function cli(argv, opts) {
  const o = Object.assign({ quiet: argv.includes("--quiet") }, opts);
  return main(o).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}

if (require.main === module) cli(process.argv.slice(2));

module.exports = { ensurePython, main, cli };
