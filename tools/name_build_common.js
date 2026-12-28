const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Shared bits of the world name builders: reading a flag, and loading the site's data files into a
// context of their own. Kept in one place so the builders do not each grow their own copy.
const vm = require("vm"),
  path = require("path");
const ROOT = path.join(__dirname, "..");
function arg(k, d) {
  const i = process.argv.indexOf("--" + k);
  return i < 0
    ? d
    : process.argv[i + 1] === undefined
      ? true
      : process.argv[i + 1];
}
// A fresh context with the named site files run into it, and the globals they set.
function siteContext(files) {
  const c = { console };
  c.globalThis = c;
  strykerContext(c);
  for (const f of files)
    vm.runInContext(source(path.join(ROOT, "site", f)), c, {
      filename: f,
    });
  return c;
}
// Where the invented names go: the file the site loads when the caller names none.
const DEFAULT_OUT = path.join(ROOT, "site", "data-world-names-invented.js");
/**
 * Where the names go: the file the site loads when the caller names none. Its own default is
 * tested from tools/build_tools_tests.js, the way the other builders' destinations are.
 * @param {string} [given] the destination the caller named
 * @returns {string} the destination to write
 */
function outPath(given) {
  return given || DEFAULT_OUT;
}
module.exports = { ROOT, arg, outPath, siteContext };
