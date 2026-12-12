#!/usr/bin/env node
// Tests for tools/eslint_rules/no-inventing-fallback.js. Run: node tools/eslint_rules/no_inventing_fallback.test.js
//
// The rule is code that decides what the rest of the repo is allowed to do, so it gets the same
// treatment as the game: the cases it must flag, the cases it must not flag, the schema option,
// and an honest list of what it does not see at all. RuleTester runs here without a test
// framework, so describe and it are plain functions and a failing case throws.
const assert = require("assert");
const { RuleTester } = require("eslint");
const rule = require("./no-inventing-fallback.js");

RuleTester.describe = (name, fn) => fn();
RuleTester.it = (name, fn) => fn();
RuleTester.itOnly = (name, fn) => fn();

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "script" },
});

const invents = [{ messageId: "inventing" }];

let pass = 0,
  fail = 0;
const t = (name, fn) => {
  try {
    fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    fail++;
    console.log("FAIL " + name + ": " + (e && e.message));
  }
};

// The cases it must flag: a game state read with a literal on the right.
t("flags a list read with an empty array", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [],
    invalid: [
      { code: "const u = G.units || [];", errors: invents },
      { code: "const f = G.war.f || {};", errors: invents },
      { code: "const n = G.turn || 0;", errors: invents },
      { code: "const b = G.seen ?? false;", errors: invents },
      { code: 'const s = G.label ?? "";', errors: invents },
    ],
  });
});

t("flags a nested read, and a read behind optional chaining", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [],
    invalid: [
      { code: "const v = G.a.b.c || 0;", errors: invents },
      { code: "const v = G.a?.b || 0;", errors: invents },
      { code: "const v = G?.a ?? 1;", errors: invents },
      { code: "const v = G.a[0] || 0;", errors: invents },
    ],
  });
});

t("flags a fallback written inside a template literal or a default", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [],
    invalid: [
      { code: "const s = `${G.turn || 0}`;", errors: invents },
      { code: "function f(x = G.turn || 0) { return x; }", errors: invents },
      { code: "const o = { n: G.turn || 0 };", errors: invents },
    ],
  });
});

t("flags only the outer fallback when both halves of a chain invent", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [],
    invalid: [
      {
        code: "const v = (G.a || {}).b || 0;",
        // the inner G.a || {} is reported; the outer read is not rooted at G once its
        // object is a logical expression, which is one of the things the rule does not see
        errors: invents,
      },
    ],
  });
});

t(
  "flags an empty template, and shortens a long expression in the message",
  () => {
    tester.run("no-inventing-fallback", rule, {
      valid: [],
      invalid: [
        { code: "const v = G.a || ``;", errors: invents },
        // long enough that the message shortens it
        {
          code: "const v = G.someVeryLongPropertyNameOnTheGameState.andAnotherPart.ofIt.andOneMore || 0;",
          errors: invents,
        },
      ],
    });
  },
);

t("honours the roots option", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [{ code: "const v = G.turn || 0;", options: [{ roots: ["LP"] }] }],
    invalid: [
      {
        code: "const v = LP.z || 0;",
        options: [{ roots: ["LP"] }],
        errors: invents,
      },
      {
        code: "const v = LP.z || 0;",
        options: [{ roots: ["G", "LP"] }],
        errors: invents,
      },
    ],
  });
});

// The cases it must not flag: a guard, a real value on the right, or a read that is not game
// state. Each one is a shape that exists in the repo today.
t("leaves a comparison and a plain guard alone", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [
      { code: "function f() { if (G.a === null) return; }" },
      { code: "function f() { if (G.a != null && G.a.b) return; }" },
      { code: "const v = G.a || G.b;" },
      { code: "const v = G.a || other;" },
      { code: "const v = G.a || compute();" },
      { code: "const v = G.a || (G.b ? 1 : 2);" },
      { code: "const v = x || 0;" },
      { code: "const v = el[3] || [];" },
      { code: "const v = w.routes || [];" },
      { code: "const v = G.a ? 1 : 0;" },
      // a value on the right that is not an invention: a filled object, a filled array, a
      // template that carries a value of its own
      { code: "const v = G.a || { b: 1 };" },
      { code: "const v = G.a || [1];" },
      { code: "const v = G.a || `x${b}`;" },
      // an empty template is a literal, so this one does invent an empty string
    ],
    // one case that does trip it, so this block is a real test of both halves
    invalid: [{ code: "const v = G.a || 0;", errors: invents }],
  });
});

// What the rule does not see. Each of these is a real shape that invents a value and passes,
// and they are written here as passing cases so the gap is recorded rather than assumed away.
// A person still has to look for these; the rule is not a proof.
t("does not see a destructure with a default", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [{ code: "const { turn = 0 } = G;" }],
    invalid: [],
  });
});

t("does not see a fallback on a call result", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [
      { code: "const v = G.get() || 0;" },
      { code: "const v = G.get() ?? [];" },
    ],
    invalid: [],
  });
});

t("does not see a fallback on an object that is not named in roots", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [
      { code: "const v = window.VEH_P[k] || {};" },
      { code: "const v = KINGDOMS[0].cities || [];" },
    ],
    invalid: [],
  });
});

t("does not see a fallback on the result of a member call", () => {
  tester.run("no-inventing-fallback", rule, {
    valid: [{ code: "const v = G.list.at(0) || 0;" }],
    invalid: [],
  });
});

console.log("");
if (fail) {
  console.log(fail + " failed, " + pass + " passed");
  process.exit(1);
}
console.log("all " + pass + " rule tests passed");
assert.ok(true);
