#!/usr/bin/env node
// Every dependency's licence, against one written policy: the JavaScript tree npm installs, and
// the Python tools the tests run on.
//
// The game itself ships no dependencies; these are the check tools and the packages they pull in.
// A licence is accepted when every part of its expression is on the allowed list in
// tools/licences.json, and a licence that list does not carry is a finding rather than a guess.
// A package whose metadata does not state a licence the check can read (Python metadata often
// carries a copyright line, or the word UNKNOWN) is accepted only when tools/licences.json names
// it with the licence it really carries and why, so a new dependency or a version bump has to be
// looked at instead of slipping through under a name.
//
// Run: node tools/licence_check.js
// Exit code 1 on a licence that is not allowed, a package with no licence at all, a named
// exception that no longer matches what the package says, or a run that found no package.
const fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const POLICY = path.join(ROOT, "tools", "licences.json");

// What the Python side prints: one line per installed distribution, the fields the check reads,
// tab separated. It runs inside the venv tools/run.sh puts on PATH, so it sees the same packages
// the tests import.
const PYTHON_DUMP = `
import importlib.metadata as m, json
out = []
for d in m.distributions():
    md = d.metadata
    expr = md.get("License-Expression") or ""
    lic = md.get("License") or ""
    cls = [c.rsplit("::", 1)[-1].strip() for c in (md.get_all("Classifier") or []) if c.startswith("License ::")]
    out.append({"name": md["Name"], "version": d.version, "expression": expr, "licence": lic, "classifiers": cls})
print(json.dumps(out))
`;

/**
 * A licence expression reduced to what the policy compares: no trailing "License", no double
 * spaces, and the two spellings Python metadata uses for ids it means exactly.
 * @param {string} raw
 */
function normalize(raw) {
  let s = String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(/\s+License$/i, "");
  const aliases = {
    "Apache 2.0": "Apache-2.0",
    "Apache License 2.0": "Apache-2.0",
    "BSD 2-Clause": "BSD-2-Clause",
    "BSD 3-Clause": "BSD-3-Clause",
    "MIT License": "MIT",
  };
  return aliases[s] || s;
}

/** The parts of an SPDX expression, as groups that each have to hold: "A OR (B AND C)". */
function groups(expr) {
  return normalize(expr)
    .replace(/[()]/g, " ")
    .split(/\s+OR\s+/i)
    .map((g) =>
      g
        .split(/\s+AND\s+/i)
        .map((p) => normalize(p))
        .filter(Boolean),
    )
    .filter((g) => g.length);
}

/**
 * Whether a licence expression is covered by the allowed list: one OR group whose every part is
 * allowed. An empty expression is never covered: a package that says nothing has not said yes.
 * @param {string} expr
 * @param {string[]} allowed
 */
function covered(expr, allowed) {
  const set = new Set(allowed);
  return groups(expr).some((g) => g.every((p) => set.has(p)));
}

/** The licence a package states, from the fields npm and Python use, in that order. */
function stated(pkg) {
  if (pkg.expression) return normalize(pkg.expression);
  // A field carrying the whole licence text is not an id: numpy's is 46 kB of BSD-3-Clause with
  // the copyright line in front of it. It says nothing the check can compare, so it is treated
  // as unstated and has to be named in the policy like any other unstated licence.
  if (pkg.licence && pkg.licence.length <= 64) return normalize(pkg.licence);
  if (pkg.classifiers && pkg.classifiers.length)
    return normalize(pkg.classifiers[0]);
  return "";
}

/** Every package under a node_modules folder, scoped ones included. */
function jsPackages(root) {
  const out = [];
  const dir = path.join(root, "node_modules");
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith(".")) continue;
    const names = e.name.startsWith("@")
      ? fs
          .readdirSync(path.join(dir, e.name))
          .map((n) => [e.name + "/" + n, path.join(dir, e.name, n)])
      : [[e.name, path.join(dir, e.name)]];
    for (const [name, where] of names) {
      let j;
      try {
        j = JSON.parse(
          fs.readFileSync(path.join(where, "package.json"), "utf8"),
        );
      } catch (err) {
        continue;
      }
      const licence = Array.isArray(j.licenses)
        ? j.licenses.map((l) => l.type).join(" OR ")
        : typeof j.license === "string"
          ? j.license
          : "";
      out.push({
        name: j.name || name,
        version: j.version || "",
        licence,
        where: "js",
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** The venv's own interpreter when the repository has one, and python3 when it does not. */
function venvPython(root) {
  const venv = path.join(root || ROOT, ".tools", "venv", "bin", "python");
  return fs.existsSync(venv) ? venv : "python3";
}

/** The Python packages the venv holds, as the same shape, read by the venv's own interpreter. */
function pythonPackages(run, python) {
  const r = run(python || "python3", ["-c", PYTHON_DUMP]);
  if (r.error || r.status !== 0) {
    const why = r.error
      ? r.error.message
      : "exit " + r.status + ": " + r.stderr;
    return {
      packages: [],
      error: "the Python packages could not be read: " + why.trim(),
    };
  }
  let rows;
  try {
    rows = JSON.parse(r.stdout);
  } catch (e) {
    return {
      packages: [],
      error: "the Python packages could not be read: " + e.message,
    };
  }
  const packages = rows
    .map((d) => ({
      name: d.name,
      version: d.version,
      licence: stated(d),
      where: "python",
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { packages, error: null };
}

/**
 * What the policy says about one package: a finding when its licence is not allowed and it is not
 * a named exception, and a finding when it is a named exception that no longer says what the
 * policy recorded, so a version bump that changed a licence cannot hide behind the old name.
 * @param {{name: string, version: string, licence: string, where: string}} pkg
 * @param {{allowed: Object, exceptions: Object}} policy
 */
function judge(pkg, policy) {
  const key = pkg.where + ":" + pkg.name;
  const allowed = Object.keys(policy.allowed || {});
  const exception = (policy.exceptions || {})[key];
  const licence = pkg.licence;
  if (covered(licence, allowed)) {
    return exception
      ? {
          kind: "stale exception",
          package: key,
          licence,
          detail:
            "the policy now allows " +
            licence +
            "; remove the exception (" +
            exception.why +
            ")",
        }
      : null;
  }
  if (exception && exception.states && licence === normalize(exception.states))
    return null;
  if (!licence) {
    return {
      kind: "no licence",
      package: key,
      licence: "",
      detail: exception
        ? "the exception records " +
          (exception.states || "nothing") +
          ", the package now says nothing"
        : "states no licence",
    };
  }
  return {
    kind: exception ? "exception mismatch" : "not allowed",
    package: key,
    licence,
    detail: exception
      ? "the exception records " +
        exception.states +
        " (" +
        exception.licence +
        ")"
      : "not on the allowed list",
  };
}

/**
 * Run the check. Everything outside is passed in, so a test can hand it fixture folders and its
 * own process runner instead of this repository and its venv.
 * @param {{root?: string, policy?: Object, run?: Function, python?: string}} o
 */
function main(o) {
  const policy =
    o.policy || JSON.parse(fs.readFileSync(o.policyFile || POLICY, "utf8"));
  const js = jsPackages(o.root);
  // The Python side is the venv the checks run in, not whatever interpreter happens to be first
  // on PATH: on a runner that is the distribution's own Python, whose packages are not ours.
  // --js-only is for a job that has no venv at all, and it says so in what it prints.
  const python = o.python || venvPython(o.root);
  const py = o.jsOnly
    ? { packages: [], error: null }
    : pythonPackages(
        o.run || ((c, a) => spawnSync(c, a, { encoding: "utf8" })),
        python,
      );
  if (py.error) return { count: 0, findings: [], error: py.error };
  const packages = js.concat(py.packages);
  if (!packages.length)
    return {
      count: 0,
      findings: [],
      error: "the licence check found no package",
    };
  const findings = packages.map((p) => judge(p, policy)).filter(Boolean);
  return { count: packages.length, findings, error: null };
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  if (r.error) {
    console.log("licence check: " + r.error);
    return 1;
  }
  for (const f of r.findings) {
    console.log(
      `${f.package} ${f.licence || "(none)"}: ${f.kind}, ${f.detail}`,
    );
  }
  console.log(
    r.findings.length +
      " licence " +
      (r.findings.length === 1 ? "finding" : "findings") +
      " in " +
      r.count +
      " packages",
  );
  return r.findings.length ? 1 : 0;
}

/** The command line entry: the same check, over this repository. */
function cli(o) {
  const code = report(main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module)
  cli({ jsOnly: process.argv.includes("--js-only") });

module.exports = {
  main,
  cli,
  report,
  judge,
  covered,
  groups,
  normalize,
  stated,
  jsPackages,
  pythonPackages,
  venvPython,
  PYTHON_DUMP,
};
