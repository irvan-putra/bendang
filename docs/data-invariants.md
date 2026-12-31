# What the realm and card data is held to

The two files that carry this site's facts are `site/data-realm-*.js`, which push into `KINGDOMS`,
and `site/game-cards.js` with the three files that add cards to its decks (`RESIST`,
`REGIONAL_CARDS`, `REALM_CARDS`). `tools/data_invariants_check.js` is the check; this page is the
list it enforces, written for whoever edits the data next.

## Realms

1. No two realms share an `id`. A save and a card dependency point at that id.
2. Every realm has an `id`, a `name` and a `region`.
3. `year` and `end.y` are numbers, and the realm ends after it starts.
4. When `early` is there, `early.y` falls inside `year`..`end.y` and `early.name` is not empty: the
   name change happens inside the run, not before it or after it.
5. `lab`, where a realm carries one, is two numbers, and `color` is a six-digit hex. Eight of the
   fifteen realms carry no `lab`: the page draws a label at `k.lab` when there is one and at its own
   offset when there is not, so a missing label is a choice and not a fault.

## Cards

1. No two cards share an `id`, across all three decks: a dependency names a card by id.
2. When a card carries `y0` and `y1`, it ends in or after the year it starts.
3. A card's `regions` name a region a realm holds. The check asks the realms rather than holding a
   list of its own, so a realm that moves region takes the answer with it.

## Running it

    node tools/data_invariants_check.js

It prints one line per broken rule, naming the realm or the card, and exits 1. The gate runs it as
"The realm and card data hold their invariants", and `tools/data_invariants_check_tests.js` hands
the check data doctored one rule at a time, so a rule that stops being looked at fails there.
