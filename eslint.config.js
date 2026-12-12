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
    // the rules-graph prototype is a node script that lives next to its page
    files: ["site/notes/rules-graph/**"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node },
    },
  },
];
