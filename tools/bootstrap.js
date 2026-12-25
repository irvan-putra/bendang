#!/usr/bin/env node
// Builds the Python test venv the checks run in: .tools/venv, from requirements-dev.txt, using
// the python mise.toml pins. Safe to run every time; a venv that is already built is skipped.
//
// The check tools themselves (ruff, pyright, yamllint, actionlint, shellcheck, gitleaks, lychee)
// are not here: they come from mise.toml at the versions mise.lock records, so there is one list
// of them for a laptop and CI and it is the one with a lockfile. This file only adds what has to
// live inside the interpreter the tests run in (pytest, coverage and the libraries they import),
// and the one binary mise does not carry: bombadil, fetched from its release at the version
// pinned below and checked against its sha256.
//
// tools/run.sh calls this before any check that needs a Python tool, so every check runs on its
// own from a clean clone with nothing installed by hand.
const crypto = require("crypto"),
  fs = require("fs"),
  http = require("http"),
  https = require("https"),
  path = require("path"),
  cp = require("child_process");

// BENDANG_TOOLS_ROOT points the venv somewhere else; a test uses it to stay offline.
const ROOT = process.env.BENDANG_TOOLS_ROOT || path.join(__dirname, "..");

// The binary this repository fetches for itself. A second one goes here with its version and the
// sha256 of the file it downloads; a release that publishes a tarball needs a member to extract.
const BOMBADIL = {
  name: "bombadil",
  version: "0.9.0",
  url: "https://github.com/antithesishq/bombadil/releases/download/v0.9.0/bombadil-x86_64-linux",
  sha256: "8c5d4a2963a2856931f3251630c5627b8b5e84cd1c5f02f0198f6db23c00b7a4",
};

/**
 * @param {Buffer} buf
 * @returns {string}
 */
function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * @param {string} url
 * @returns {Promise<Buffer>}
 */
function get(url) {
  const client = new URL(url).protocol === "http:" ? http : https;
  return new Promise((resolve, reject) => {
    client
      .get(url, { headers: { "user-agent": "bendang-bootstrap" } }, (res) => {
        const code = Number(res.statusCode);
        if (code >= 300 && code < 400 && res.headers.location)
          return resolve(get(new URL(res.headers.location, url).href));
        if (code !== 200) return reject(new Error(url + " answered " + code));
        /** @type {Buffer[]} */
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      })
      .on("error", reject);
  });
}

/**
 * The one binary the checks fetch for themselves, once, pinned and checked.
 * @param {any} o
 * @returns {Promise<void>}
 */
async function ensureBombadil(o) {
  const target = path.join(o.tools, "bin", BOMBADIL.name);
  if (fs.existsSync(target)) return o.say("have " + BOMBADIL.name);
  if (process.platform !== "linux" || process.arch !== "x64")
    throw new Error(
      BOMBADIL.name +
        " is pinned for linux-x64; put it on PATH on this platform",
    );
  const body = await o.get(BOMBADIL.url);
  const got = sha256(body);
  if (got !== BOMBADIL.sha256)
    throw new Error(
      BOMBADIL.name +
        " checksum mismatch: " +
        got +
        " is not " +
        BOMBADIL.sha256,
    );
  fs.mkdirSync(path.join(o.tools, "bin"), { recursive: true });
  fs.writeFileSync(target, body);
  fs.chmodSync(target, 0o755);
  o.say("fetched " + BOMBADIL.name + " " + BOMBADIL.version);
}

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
      get,
      say: () => undefined,
    },
    opts,
  );
  if (!o.quiet) o.say = console.log;
  ensurePython(o);
  o.say("the Python check tools are ready in .tools/venv");
  await ensureBombadil(o);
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

module.exports = {
  BOMBADIL,
  ensureBombadil,
  ensurePython,
  get,
  sha256,
  main,
  cli,
};
