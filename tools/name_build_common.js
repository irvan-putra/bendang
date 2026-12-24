// Shared bits of the world name builders: reading a flag, and loading the site's data files into a
// context of their own. Kept in one place so the builders do not each grow their own copy.
const fs = require("fs"),
  vm = require("vm"),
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
  vm.createContext(c);
  for (const f of files)
    vm.runInContext(fs.readFileSync(path.join(ROOT, "site", f), "utf8"), c, {
      filename: f,
    });
  return c;
}
module.exports = { ROOT, arg, siteContext };
