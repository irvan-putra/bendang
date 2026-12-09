#!/usr/bin/env node
// Loads the debug harness pages' scripts (site/debug/*.js) headlessly: each in its own
// sandbox with DOM, canvas and timer mocks, timers firing a bounded number of times so the
// self-driving harnesses (tn7.js and friends) take their first steps. Display-only files;
// this checks they still load and run without throwing. Run: node tools/debug_load.js
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { loadFiles } = require("./core_sim.js");
const DIR = path.join(__dirname, "..", "site", "debug");
// The renderers read the game's data (HEXES, ELEV, ...), so the game scripts load first,
// exactly as the debug pages do it in the browser.
const GAME = [
  ...fs
    .readFileSync(path.join(__dirname, "..", "site", "index.html"), "utf8")
    .matchAll(/<script src="([a-z-]+\.js)"><\/script>/g),
]
  .map((m) => m[1])
  .filter((f) => !["permalink.js", "page.js"].includes(f));
function sandbox() {
  const el = new Proxy(
    { style: {}, dataset: {} },
    {
      get: (t, k) => (k in t ? t[k] : (t[k] = () => el)),
      set: (t, k, v) => ((t[k] = v), true),
    },
  );
  let fired = 0;
  const poke = (f) => {
    if (fired++ < 50)
      try {
        f();
      } catch (e) {
        /* a mock that cannot answer is fine; a load error is not */
      }
  };
  return vm.createContext({
    console,
    document: {
      getElementById: () => el,
      createElement: () => el,
      createElementNS: () => el,
      querySelector: () => el,
      querySelectorAll: () => [],
      addEventListener() {},
      body: el,
      documentElement: el,
    },
    window: {
      addEventListener() {},
      devicePixelRatio: 1,
      location: { href: "", hash: "" },
      innerWidth: 411,
      innerHeight: 700,
    },
    location: { hash: "", href: "" },
    navigator: { clipboard: { writeText: async () => {} } },
    requestAnimationFrame() {},
    setTimeout: (f) => (poke(f), 0),
    clearTimeout() {},
    setInterval: (f) => {
      for (let i = 0; i < 20; i++) poke(f);
      return 0;
    },
    clearInterval() {},
    performance: { now: () => 0 },
    Math,
    JSON,
    Map,
    Set,
    Int32Array,
    Uint8ClampedArray,
    Float32Array,
    Array,
    Date,
  });
}
let bad = 0;
for (const f of fs
  .readdirSync(DIR)
  .filter((x) => x.endsWith(".js"))
  .sort()) {
  const file = path.join(DIR, f);
  try {
    const ctx = sandbox();
    // mock_world.js is a standalone mock world (its page loads nothing else); the rest
    // run on top of the game scripts, as their pages do
    if (f !== "mock_world.js") loadFiles(ctx, GAME);
    new vm.Script(fs.readFileSync(file, "utf8"), {
      filename: file,
    }).runInContext(ctx);
    console.log("ok   " + f);
  } catch (e) {
    bad++;
    console.log("FAIL " + f + ": " + (e && e.message));
  }
}
process.exit(bad ? 1 : 0);
