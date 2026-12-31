# What the deploy waits on

**The rule, from 28 December 2026.** The site deploys when this repository's behaviour
checks pass: the rules tests and the golden-path walk. Coverage is a check of its own
and is not one of them. It stays at 100, it stays a check, and it stays red until its
figures close - it does not hold the site back.

Irvan's words, 28 December 2026: "okay 1 and make sure we have similar setup for all
repod".

## What that means in the workflow

`pages.yml` runs after Code checks completes and does not require Code checks to have
succeeded. It publishes only if its own steps pass, and the one that decides is "Run
the rules tests and the golden-path walk" (`node tools/unit_tests.js`), which was
already there and already gated the deploy (Irvan, 11 December 2026). A cancelled Code
checks run still publishes nothing: it measured nothing.

Before this, the job's condition was `conclusion == 'success'`, so any red in Code
checks - including the coverage gate, which has been red since before 28 December -
kept the site on its last published build. That is how `notes/land-compound/` was on
main and answering 404.

## Which pushes run the game's tests

A push that changes only notes, docs and Details publishes after the docs, note, link and
spelling checks and does not wait for the game's tests. A push that changes the game, or
anything under `tools/`, runs `node tools/unit_tests.js` before it publishes, exactly as it
did before this split. Notes are most of what lands on a quiet day, and a red note check has
no business holding the game back.

The boundary is not a second list. `tools/deploy_gate_check.js` reads the game's files from
`tools/version_guard_check.js`, which already defines the game as the files `site/index.html`
loads, so the two cannot drift apart.

A tip whose own changes cannot be read from git - a root commit, or a checkout without the
history to diff - runs the tests. So does a docs tip with no earlier game commit behind it.
When the answer is not certain, the tests run.

The hole the skip would open is a docs commit sitting on top of a game commit whose own Code
checks never passed. Before skipping, the deploy finds the last commit at or before its own
that touched the game or `tools/`, asks GitHub what that commit's Code checks did, and runs
the tests anyway unless the answer is success. A cancelled run counts as not green, because a
run that was cancelled measured nothing.

Issue #121 holds the change and its reasoning.

## What did not change

- The coverage gate. It is still every figure at 100, it still fails the run it is in,
  and nobody lowers it to make a deploy happen. A red coverage gate is a measurement
  that says the work is not finished, not a reason to hold the site.
- The rules tests and the golden path. They are the deploy's own gate and they are not
  skippable; `SKIP_GOLDEN_WALK` is not set anywhere on purpose.

## The same shape everywhere

Every repository that deploys or releases should wait on its behaviour checks, not on
a coverage figure. Where coverage is the only check a repository has, that repository
must not become a deploy with nothing guarding it: it needs a behaviour check first,
and that is a decision, not a cleanup.
