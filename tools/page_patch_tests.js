#!/usr/bin/env node
// The two window patches the page makes, tested where they can be watched on any machine: gameBar,
// which view-3d.js wraps so a refresh redraws the 3D view, and saveGame, which page.js replaces
// with a no-op while it runs a check case.
//
// Why they are here rather than in page_edges_tests.js: that file aborts with SIGABRT on a small
// machine, so a patch test added there is a test nobody can run before pushing it.
//
// Run: node tools/page_patch_tests.js
//      node tools/page_patch_tests.js --self-test   one check that fails, counted; exits 0
// Exit code 1 if a patch stops taking effect.
const assert = require("assert");
const harness = require("./page_harness.js");

let failed = 0;
const t = (name, fn) => {
  try {
    fn();
    console.log("ok   " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + ": " + e.message);
  }
};

// The self test: a check that fails has to be counted and named, or this file's own failure path is
// never run and nobody has seen it work. The exit code is the distance from one failure, so it is 0
// exactly when the failure was counted.
if (process.argv.includes("--self-test")) {
  t("a check that fails is counted and named", () => {
    assert.strictEqual(1, 2, "deliberate");
  });
}

if (!process.argv.includes("--self-test")) {
  t("the game bar's wrapper redraws the 3D view", () => {
    const g = harness.boot("");
    try {
      assert.strictEqual(typeof g.win.gameBar, "function");
      const before = g.win.bendangView.draws;
      g.win.gameBar();
      assert.strictEqual(g.win.bendangView.draws, before + 1);
    } finally {
      g.dom.window.close();
    }
  });

  t("a check case replaces saveGame, so nothing is written", () => {
    const g = harness.boot("?check=oldsave");
    try {
      g.win.localStorage.setItem("bendang-save", "sentinel");
      g.win.saveGame();
      assert.strictEqual(
        g.win.localStorage.getItem("bendang-save"),
        "sentinel",
      );
    } finally {
      g.dom.window.close();
    }
  });
}

console.log(failed + " failed");
process.exitCode = process.argv.includes("--self-test")
  ? Math.abs(failed - 1)
  : Math.min(failed, 1);
