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
