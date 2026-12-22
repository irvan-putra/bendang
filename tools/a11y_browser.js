// The browser half of the accessibility check: launch headless Chrome, drive it over the DevTools
// protocol with node's own WebSocket, and run axe-core in each page. Its own file because it is
// the part that cannot be unit-tested without a browser; tools/a11y_check.js holds the part that
// can, and the coverage gate names that one.
const fs = require("fs"),
  path = require("path");
const pageBrowser = require("./page_browser.js");

const AXE = path.join(
  __dirname,
  "..",
  "node_modules",
  "axe-core",
  "axe.min.js",
);
const CHROME = pageBrowser.CHROME;
const { devtoolsUrl, cleanup } = pageBrowser;

/**
 * One page's audit, from what the browser answered: its violations, or the reason it could not
 * be read. Its own function so both answers run without a browser.
 * @param {{page: string, value: any, error: ?string}} r
 */
function auditResult(r) {
  if (r.error)
    return { file: "site/" + r.page, violations: [], error: r.error };
  const value = r.value;
  if (!value || !Array.isArray(value.violations))
    return {
      file: "site/" + r.page,
      violations: [],
      error: "axe answered with nothing",
    };
  return { file: "site/" + r.page, violations: value.violations, error: null };
}

/**
 * One browser for every page: launch it, attach a tab per page, run axe, close it. Answers with a
 * list of `{file, violations}` and one `error` per page that could not be read.
 */
async function auditAll(o) {
  const results = await pageBrowser.inPages({
    chrome: o.chrome,
    pages: o.pages,
    url: (rel) => "file://" + path.join(o.root, "site", rel),
    script:
      fs.readFileSync(AXE, "utf8") +
      "\n;axe.run(document, {resultTypes:['violations']})",
    rm: o.rm,
  });
  return results.map(auditResult);
}

module.exports = { auditAll, auditResult, cleanup, devtoolsUrl, CHROME };
