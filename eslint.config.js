// Lint for the game's scripts. They share one global scope, so the shared names come from
// tools/lint_globals.js.
// CI only; see .github/workflows/code-checks.yml. Nothing here changes the game.
const js = require("@eslint/js"),
  globals = require("globals");
const noInventingFallback = require("./tools/eslint_rules/no-inventing-fallback.js");
const shared = Object.fromEntries(
  Object.keys(require("./tools/lint_globals.js").collect()).map((k) => [
    k,
    "writable",
  ]),
);
module.exports = [
  {
    files: ["site/**/*.js"],
    languageOptions: {
      sourceType: "script",
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...shared },
    },
    plugins: {
      local: { rules: { "no-inventing-fallback": noInventingFallback } },
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-redeclare": ["error", { builtinGlobals: false }],
      // An empty catch swallows the failure. If it can be handled, handle it; if it
      // cannot, let it propagate. Where a catch has to exist it says what failed.
      "no-empty": ["error", { allowEmptyCatch: false }],
      "no-useless-catch": "error",
      "no-throw-literal": "error",
      "no-empty-function": "error",
      // ours: a literal fallback on a game state read invents a value. It is a warning
      // until the sites it finds are swept: switching it to error now would put 116 failures
      // in front of every push, which is the failing tree the no-empty change was careful to
      // avoid. Flip it to "error" when the count reaches zero.
      "local/no-inventing-fallback": "warn",
      "no-unused-vars": [
        "error",
        { vars: "local", args: "none", caughtErrors: "none" },
      ],
    },
  },
  {
    // The checker scripts in tools and the rules beside them are code too, and nothing was
    // linting them: they were outside the site glob, so `eslint site` never saw them.
    files: ["tools/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      ecmaVersion: 2022,
      globals: { ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-empty": ["error", { allowEmptyCatch: false }],
      "no-useless-catch": "error",
      "no-throw-literal": "error",
      "no-empty-function": "error",
      "no-unused-vars": [
        "error",
        { vars: "local", args: "none", caughtErrors: "none" },
      ],
    },
  },
  {
    // The three files that build a fake DOM for the checkers are full of stubs by design: an
    // empty canvas method, an event listener that listens to nothing, a clipboard that accepts
    // and drops. The empty body is the honest one there. Named file by file, and only the kinds
    // those stubs are written as, rather than turning the rule off for all of tools.
    files: [
      "tools/page_harness.js",
      "tools/page_smoke_check.js",
      "tools/debug_load.js",
    ],
    rules: {
      "no-empty-function": [
        "error",
        {
          allow: [
            "functions",
            "arrowFunctions",
            "methods",
            "asyncFunctions",
            "asyncMethods",
          ],
        },
      ],
    },
  },
  {
    // the rules-graph prototype is a node script that lives next to its page
    files: ["site/notes/rules-graph/**"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node },
    },
  },
];
