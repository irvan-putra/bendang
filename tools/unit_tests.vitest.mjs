// The unit tests under vitest, for Stryker's perTest coverage.
//
// The tests themselves are not rewritten: tools/unit_tests.js registers each one through its own
// t(name, fn), and this file hands that function vitest's test(). One definition, two runners:
// `node tools/unit_tests.js` still runs the whole suite the way it always has, and this file runs
// the same list under vitest so a mutation run can ask which test covers which line.
//
// Run: npx vitest run --config vitest.config.mjs
import { test } from "vitest";

globalThis.__vitestTest = test;
await import("./unit_tests.js");
