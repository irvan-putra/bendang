#!/usr/bin/env node
// Accessibility of every page, measured in a real browser: axe-core, run in the headless Chrome
// the deploy and the page checks already use.
//
// Why a browser and not the jsdom harness: half of what axe checks is layout. A label that is
// present but clipped, a button with no accessible name because its text is a background image, a
// colour that fails contrast: none of that exists in a DOM without a renderer, and a check that
// cannot see it would pass a page a screen reader cannot read.
//
// The browser is driven over the DevTools protocol with no client library: node's own WebSocket
// and the browser's own port. axe-core is the one dependency, pinned, MPL-2.0, and it is
// injected into the page rather than installed into it.
//
// Run: node tools/a11y_check.js            every page
//      node tools/a11y_check.js --page index.html
// Exit code 1 on a violation, or when no page could be read at all.
const common = require("./check_common.js"),
  browser = require("./a11y_browser.js"),
  fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const SKIP = new Set([
  "node_modules",
  ".git",
  ".tools",
  "coverage",
  ".lighthouseci",
]);

/** Every page the site serves, as paths relative to the site root, in a stable order. */
function pagesUnder(root) {
  const site = path.join(root, "site");
  if (!fs.existsSync(site)) return [];
  const out = common.walk(site, {
    skip: SKIP,
    accept: (name) => name.endsWith(".html"),
  });
  return out.sort();
}

/**
 * Run the check. The audit is passed in, so a test can hand it a fixture instead of a browser.
 * @param {{root?: string, pages?: string[], audit?: Function, chrome?: string}} o
 */
function main(o) {
  const root = o.root || ROOT;
  const pages = o.pages || pagesUnder(root);
  if (!pages.length)
    return {
      pages: 0,
      findings: [],
      error: "the accessibility check found no page",
    };
  const audit =
    o.audit || ((x) => browser.auditAll({ root, pages: x, chrome: o.chrome }));
  return audit(pages).then((results) => {
    const findings = [];
    const errors = [];
    for (const r of results) {
      if (r.error) {
        errors.push(r.file + ": " + r.error);
        continue;
      }
      for (const v of r.violations)
        findings.push({
          file: r.file,
          rule: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          help: v.help,
        });
    }
    if (errors.length)
      return { pages: results.length, findings, error: errors.join("; ") };
    return { pages: results.length, findings, error: null };
  });
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  return common.finish({
    name: "accessibility check",
    result: r,
    line: (f) => `${f.file}: ${f.rule} (${f.impact}) x${f.nodes}: ${f.help}`,
    summary: (x) =>
      x.findings.length +
      " accessibility " +
      (x.findings.length === 1 ? "violation" : "violations") +
      " across " +
      x.pages +
      " pages",
  });
}

/** The command line entry: the same check, over this repository. Awaits the browser. */
async function cli(o) {
  const code = report(await main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

/** The command line as written: `--page <one>` audits one page, nothing audits them all. */
function entry(argv, o) {
  const at = argv.indexOf("--page");
  const only = at > -1 ? [argv[at + 1]] : null;
  return cli(Object.assign(only ? { pages: only } : {}, o));
}

if (require.main === module) entry(process.argv);

module.exports = { main, report, cli, entry, pagesUnder };
