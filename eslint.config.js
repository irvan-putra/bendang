// Lint for the game's scripts. They share one global scope, so the shared names come from
// tools/lint_globals.js.
// CI only; see .github/workflows/code-checks.yml. Nothing here changes the game.
const js = require("@eslint/js"),
  globals = require("globals");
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
    rules: {
      ...js.configs.recommended.rules,
      "no-redeclare": ["error", { builtinGlobals: false }],
      // localStorage and vibrate can fail; ignoring is the intent
      "no-empty": ["error", { allowEmptyCatch: true }],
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
