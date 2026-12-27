// vitest for the rules core. Its one job today is Stryker's perTest coverage: a real runner can
// tell Stryker which test covers which line, which is what makes ignoreStatic and a whole-tree
// mutate list possible without excluding anything.
export default {
  test: {
    include: ["tools/unit_tests.vitest.mjs"],
    pool: "forks",
    fileParallelism: false,
    testTimeout: 30000,
  },
};
