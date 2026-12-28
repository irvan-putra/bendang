// The recorder that stands in for vitest.
//
// It keeps what the adapter hands it, name and ceiling, and prints it on the way out, so a test
// can check the handover without running 265 tests. The marker keeps the line apart from anything
// the suite prints while it is being imported.
const seen = [];

export const test = (name, fn, timeout) => {
  seen.push({
    name,
    fn: typeof fn,
    timeout: timeout === undefined ? null : timeout,
  });
};

process.on("exit", () => {
  process.stdout.write("\n__VITEST_STUB__" + JSON.stringify(seen) + "\n");
});
