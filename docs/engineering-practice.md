# Engineering practice

What this repository has learned about its own checks, and what a reader should
know before adding one. The commands themselves and what each one fails on are
in the table under "What runs" in `README.md`; this file does not repeat them.

The yardstick is Lauren Tan's "All Code Is Slop (Except Mine)" list, seven
groups from static analysis and testing to the feedback loop and agent judgment.
Measured against it, bendang runs type checking over its programs, ruff and
pyright for Python, prettier, htmlhint, yaml lint, lychee link checking with
fragments, a per-file size budget, unit and data tests, golden save fixtures in
four scenarios, a parity check between the game and its data, JavaScript
coverage measured in a real Chrome and Python coverage at 100% line and branch.
CI gates every push, and the local gate list mirrors it.

## Four lessons this repository paid for

1. **Local gates must mirror CI exactly.** CI caught a type error every local
   gate missed; the type check went into the local list the same day.
2. **Staleness checks on generated files earn their keep.** A gallery check
   failed a commit that renamed folders before regenerating the index, which
   forced the correct two-commit order: content first, then regeneration.
3. **Golden fixtures pay twice.** The save-format codec, where every save string
   is derivable from an id, halved fixture sizes, and the same fixtures served
   as replay proofs loaded in a real browser.
4. **Encode lessons in structure.** Each miss became a new check, not a note to
   remember.

## A check must fail while the problem exists

The rule the twelve findings below established: a check that passes while the
thing it guards is broken is worse than no check, because it buys confidence it
has not earned. Each finding was a real gate in this repository that could not
fail, and each was fixed the same morning. What each one taught, in the order it
was found:

1. A forced state that throws counted as a pass. The harness printed misses and
   exited 0. Now the run fails on any miss, after a written allow-list.
2. A failing golden check could not fail the script (`|| true` in the coverage
   script). The ignore is gone and the known offenders are in the checker.
3. The unit tests failed by hand and passed in CI, because coverage exported a
   skip flag for the whole run. One offender list, one behaviour on both paths.
4. The page harness drove the game and asserted nothing: it clicked and counted.
   Behavioural assertions on the main states followed.
5. The save-to-file path never ran, because a download click was skipped. The
   download is now recorded and the blob asserted.
6. Every fit decision was made against geometry no browser produces, since jsdom
   returns fixed boxes. The geometry is synthetic and the harness says so; a
   passing fit means the branch ran, never that the label fits.
7. One seed sampled the game along one sequence. A second boot uses another.
8. In-state overrides replaced browser behaviour to reach branches. Kept, and
   each override carries a comment saying what it stands in for.
9. Real code ran on invented data. The synthetic inputs are labelled as such.
10. A storage override covered nothing and poisoned later states. The state is
    deleted instead.
11. A dead leftover read like a hook. The line is deleted.
12. The dialog shim was not a dialog test. It is no longer called dialog
    coverage.

## Not done yet

An eval suite for the agent-facing rules and prompts, mutation testing,
property-based UI tests, formal methods, and a comment ban (bendang keeps sparse
comments). The closest thing to a feature map and driver CLI is the scripted
fixture-replay proof: the same fixtures, loaded in a real browser.

## Style rules deliberately absent

No line-length limit runs in bendang or cetakan. Irvan, 9 December 2026: "line
length of course leave out, add comments on that it is bikeshedding". The limit
went in on 8 December and came out the next day. Nothing in the docs or the
config recommends one, and nothing should.
