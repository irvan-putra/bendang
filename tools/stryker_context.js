// Stryker's instrumented code decides whether a mutant is active by reading a namespace off the
// global object of the code it instrumented:
//
//   var g = ... globalThis ...; var ns = g.__stryker__ || (g.__stryker__ = {});
//   if (ns.activeMutant === id) { /* the mutant */ } else { /* the original */ }
//
// The site's scripts are evaluated in vm contexts here, not in the worker's own realm, so each
// context has to carry that namespace. Without it the switch never finds an active mutant: it runs
// the original code, the suite passes, and Stryker records a survivor for a mutant nothing ever
// tested. Every mutant in a site file read as a survivor for that reason (bendang #89).
//
// Outside a mutation run globalThis.__stryker__ is undefined, so this sets an undefined property
// and changes nothing.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Contextify ctx with Stryker's namespace on it. Returns the same object, contextified, so a caller
// that keeps building the context before handing it over still works.
function strykerContext(ctx = {}) {
  ctx.__stryker__ = globalThis.__stryker__;
  return vm.createContext(ctx);
}

/** The realm data, loaded the way the game loads it: dateT from data-map.js, then every realm file.
 *  `extra` names files a caller also needs in the context. Shared, so the two tools that read it do
 *  not each keep a copy: the copy that lived in two places had drifted once already. */
function realmContext(dir, extra = []) {
  const c = strykerContext({ KINGDOMS: [] });
  vm.runInContext(fs.readFileSync(path.join(dir, "data-map.js"), "utf8"), c);
  for (const f of fs.readdirSync(dir))
    if (/^data-realm-.*\.js$/.test(f))
      vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), c);
  for (const f of extra)
    vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), c);
  return c;
}

module.exports = { strykerContext, realmContext };
