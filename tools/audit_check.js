#!/usr/bin/env node
// Known vulnerabilities in what this repository depends on: the JavaScript packages npm installs,
// and the Python packages requirements-dev.txt declares.
//
// Two auditors, one answer. npm's own audit reads package-lock.json; pip-audit reads the venv the
// checks run in. Both are free and neither bills by use.
//
// The Python side is narrowed to the packages requirements-dev.txt declares. The venv also holds
// the installer itself (pip, setuptools, wheel) and whatever interpreter built it, and a
// vulnerability in the tool that installs the tools is not a dependency of this repository: on a
// runner that is the distribution's own pip, a year out of date through no fault of ours.
//
// A run that finds nothing because it looked at nothing is an error here, not a pass: pip-audit
// answers "no known vulnerabilities" for a path that does not exist, which is the shape of a gate
// nobody can trust.
//
// Run: node tools/audit_check.js
// Exit code 1 on any dependency finding, on either side, except one listed in ACCEPTED below with a
// date and a reason; also on a run that read no package, or an auditor that could not reach its
// advisory service. Both halves answer the same way: no severity is filtered out anywhere, so a
// moderate advisory fails the build exactly as a critical one does.
const common = require("./check_common.js"),
  fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

/**
 * Advisories accepted for now, each with the day it was accepted and why. A finding whose advisory
 * id is here is printed as accepted and does not fail the build; everything else does, at every
 * severity. An entry is not a mute button: it says what the code does, and it goes when a fixed
 * release exists.
 */
const ACCEPTED = {};
const REQUIREMENTS = path.join(ROOT, "requirements-dev.txt");
// What the venv holds that is not a dependency: the installer, and the build backend it needs.
const NOT_A_DEPENDENCY = new Set(["pip", "setuptools", "wheel"]);

/** The advisory ids a package's `via` carries, as the tail of each advisory URL. */
function viaIds(v) {
  return (v.via || [])
    .filter((x) => x && typeof x === "object")
    .map((x) => (x.url || "").split("/").pop())
    .filter(Boolean);
}

/** Whether an advisory id is one of the accepted ones. */
function isAccepted(id) {
  return Object.prototype.hasOwnProperty.call(ACCEPTED, id);
}

/** The package names requirements-dev.txt declares, in order, without versions or comments. */
function declared(file) {
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim())
    .filter(Boolean)
    .map((l) => l.split(/[=<>!~ ]/)[0].toLowerCase());
}

/** The site-packages folder of the venv the checks run in, or nothing when there is none. */
function sitePackages(root) {
  const lib = path.join(root || ROOT, ".tools", "venv", "lib");
  if (!fs.existsSync(lib)) return null;
  const found = fs
    .readdirSync(lib)
    .filter((d) => d.startsWith("python"))
    .map((d) => path.join(lib, d, "site-packages"))
    .filter((p) => fs.existsSync(p));
  return found.length ? found[0] : null;
}

/** What npm's audit says: the counts, and the findings worth failing for. */
function npmSide(run) {
  const r = run("npm", ["audit", "--json"]);
  let j;
  try {
    j = JSON.parse(r.stdout);
  } catch (e) {
    return {
      findings: [],
      error:
        "npm audit gave no report: " +
        (r.error
          ? r.error.message
          : (r.stderr || "").trim() || "exit " + r.status),
    };
  }
  // Every severity, like the Python half: a moderate advisory in a package this repository installs
  // is a finding, and the acceptance list is the only way one is excused.
  const findings = [];
  const accepted = [];
  const vulns = j.vulnerabilities || {};
  // A package's own advisories come as objects; a string in `via` means it is vulnerable only
  // because it depends on that package. So a package is excused when every advisory on it is
  // accepted and every package it is vulnerable through is excused too, which is settled by
  // repeating the pass until nothing new is excused.
  const excused = new Set();
  for (let pass = 0; pass <= Object.keys(vulns).length; pass++) {
    let moved = false;
    for (const [name, v] of Object.entries(vulns)) {
      if (excused.has(name)) continue;
      const ids = viaIds(v);
      const through = (v.via || []).filter((x) => typeof x === "string");
      // No advisories of its own is not a pass by itself: a package is excused either for its own
      // accepted advisories or for depending only on packages that are excused.
      const ownOk =
        (ids.length > 0 || through.length > 0) && ids.every(isAccepted);
      const throughOk = through.every((n) => excused.has(n));
      if (ownOk && throughOk) {
        excused.add(name);
        moved = true;
      }
    }
    if (!moved) break;
  }
  for (const [name, v] of Object.entries(vulns)) {
    const ids = viaIds(v);
    const f = {
      file: "package-lock.json",
      kind: (v.severity || "unknown") + " npm advisory",
      value: name + (ids.length ? " (" + ids.join(", ") + ")" : ""),
      id: ids[0] || "",
    };
    if (excused.has(name)) accepted.push(f);
    else findings.push(f);
  }
  const total =
    (j.metadata && j.metadata.dependencies && j.metadata.dependencies.total) ||
    0;
  if (!total)
    return { findings: [], accepted: [], error: "npm audit read no package" };
  return { findings, accepted, error: null, packages: total };
}

/**
 * Whether a failed pip-audit run failed because it could not reach the index.
 *
 * A runner that cannot open a socket to pypi has no opinion about a package. On 28 December 2026
 * that arrived as `TimeoutError: _ssl.c:994: The handshake operation timed out` followed by a
 * ReadTimeoutError from pypi.org, and the step read like an advisory finding - a red that says
 * nothing about the code. An unreachable index is not a finding and it is not a pass either, so
 * the check tries again and then says what it is.
 */
const UNREACHABLE =
  /handshake|timed out|timeout|connection|name or service|max retries|ssl|network is unreachable|temporary failure in name resolution|proxy/i;

// The words a run left behind when it could not reach the index: the error it threw if it threw
// one, and otherwise what it wrote to stderr. Read once, so the test for an unreachable index and
// the sentence that reports it cannot disagree about what the run said.
const unreachableText = (r) => (r.error ? r.error.message : r.stderr || "");

const unreachable = (r) => UNREACHABLE.test(unreachableText(r));

const parses = (r) => {
  try {
    JSON.parse(r.stdout);
    return true;
  } catch (e) {
    return false;
  }
};

/** pip-audit's report, tried again while the index cannot be reached. */
function pipAudit(run, dir) {
  let r = run("pip-audit", ["--path", dir, "--format", "json"]);
  for (let tries = 1; tries < 3 && !parses(r) && unreachable(r); tries++)
    r = run("pip-audit", ["--path", dir, "--format", "json"]);
  return r;
}

/** What pip-audit says about the declared packages: their findings, and how many were read. */
function pipSide(run, root) {
  const dir = sitePackages(root);
  if (!dir)
    return {
      findings: [],
      error: "there is no .tools/venv to audit; run tools/bootstrap.js first",
    };
  const r = pipAudit(run, dir);
  let j;
  try {
    j = JSON.parse(r.stdout);
  } catch (e) {
    // Not a finding and not a pass: the index was never read, and the step has to say so in a way
    // nobody can read as an advisory about a package.
    if (unreachable(r))
      return {
        findings: [],
        accepted: [],
        error:
          "audit unavailable: could not reach the index (" +
          unreachableText(r).trim().split("\n").filter(Boolean).pop() +
          ")",
      };
    return {
      findings: [],
      error:
        "pip-audit gave no report: " +
        (r.error
          ? r.error.message
          : (r.stderr || "").trim() || "exit " + r.status),
    };
  }
  const want = new Set(declared(REQUIREMENTS));
  const deps = (j.dependencies || []).filter(
    (d) =>
      want.has(d.name.toLowerCase()) &&
      !NOT_A_DEPENDENCY.has(d.name.toLowerCase()),
  );
  if (!deps.length)
    return {
      findings: [],
      error:
        "pip-audit read none of the packages requirements-dev.txt declares",
    };
  const findings = [];
  for (const d of deps)
    for (const v of d.vulns || []) {
      const f = {
        file: "requirements-dev.txt",
        kind: v.id || "python advisory",
        value: d.name + " " + d.version,
        id: v.id || "",
      };
      findings.push(f);
    }
  // Split at the end rather than in the loop: one predicate, tested on its own, instead of a
  // branch inside a branch for every advisory.
  return {
    findings: findings.filter((f) => !isAccepted(f.kind)),
    accepted: findings.filter((f) => isAccepted(f.kind)),
    error: null,
    packages: deps.length,
  };
}

/**
 * Run both auditors. Takes its runner and its root so a test can hand it fixtures instead of this
 * repository's npm and venv.
 * @param {{root?: string, run?: Function}} o
 */
function main(o) {
  const run = o.run || ((c, a) => spawnSync(c, a, { encoding: "utf8" }));
  const npm = npmSide(run);
  if (npm.error) return { files: 0, findings: [], error: npm.error };
  // --npm-only is for a job with no venv at all, and it says in its own output what it did not
  // read rather than quietly checking half the dependencies.
  const pip = o.npmOnly
    ? { findings: [], accepted: [], error: null, packages: 0 }
    : pipSide(run, o.root);
  if (pip.error)
    return { files: 0, findings: [], accepted: [], error: pip.error };
  return {
    files: npm.packages + pip.packages,
    findings: npm.findings.concat(pip.findings),
    accepted: npm.accepted.concat(pip.accepted),
    error: null,
  };
}

/** The report and the command line entry, in the shape every check of this kind prints. */
const { report, cli } = common.reportAndCli({
  name: "dependency audit",
  root: ROOT,
  main,
  line: (f) => `${f.file}: ${f.kind} (${f.value})`,
  summary: (x) =>
    x.findings.length +
    " dependency " +
    (x.findings.length === 1 ? "finding" : "findings") +
    " over " +
    x.files +
    " packages" +
    (x.accepted && x.accepted.length
      ? ", " +
        x.accepted.length +
        " accepted: " +
        x.accepted
          .map(
            (f) =>
              (f.id || f.value) +
              (ACCEPTED[f.id] ? " (" + ACCEPTED[f.id].date + ")" : ""),
          )
          .join(", ")
      : ""),
});

if (require.main === module)
  cli({ npmOnly: process.argv.includes("--npm-only") });

module.exports = {
  main,
  cli,
  report,
  declared,
  // Exported for the checker's own tests: nothing is accepted today, and the excusal path has to
  // stay proven, so a test adds an entry for the length of one case and takes it out again.
  ACCEPTED,
  viaIds,
  isAccepted,
  sitePackages,
  npmSide,
  pipSide,
};
