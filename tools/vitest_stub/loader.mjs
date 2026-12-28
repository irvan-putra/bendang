// Hands tools/unit_tests.vitest.mjs a `test` function without vitest.
//
// The adapter exists only while vitest runs, and vitest runs test files through its own module
// runner, so V8 has no script URL for the adapter: the shard runs all 265 of its tests and c8
// still writes no coverage for the file (28 December 2026, 0 of 43 on the gate). This loader
// resolves the bare "vitest" specifier to the recorder next door, so the adapter can be run as an
// ordinary program, every one of its lines executes, and the gate has a number for it.
export async function resolve(specifier, context, next) {
  if (specifier === "vitest") {
    return {
      url: new URL("./vitest.mjs", import.meta.url).href,
      shortCircuit: true,
    };
  }
  return next(specifier, context);
}
