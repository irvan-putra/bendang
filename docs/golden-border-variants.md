# Golden-border money: the four variants measured on today's tree

Measurements for issue #15, run 18 Dec 2026 on main at 0bef845. No game number is changed by
this file or by the branch that carries it.

## Method

- 72 games: the nine playable realms, eight seeds each, the same walk `tools/golden_gate_check.js`
  uses (take the documented option when it is open, otherwise the first open one), played to 2023.
- Treasury sampled as the clock passes 1900, 1950, 2000 and 2023; tech sampled at 2023.
- "Refused" is a moment where a card's documented option was disabled by `gateReason()`.
- Greyed cards come from `node tools/golden_gate_check.js --games 8` (to 2100) and the same with
  `--until 2023`.
- Variants:
  - M15: money income x1.5 in the war and modern eras. One line in `site/game-turn.js`, the
    income term `(m * B.keep) / 100`.
  - M2: the same with x2.
  - S1: the documented option is never disabled. `gateReason()` returns null for it and `choose()`
    accepts it; the option's own cost code then takes what the stock has, which is 0.
  - Mix: M15 plus S1.

## Results

| measure                             | today | M15 (x1.5) | M2 (x2) | S1 (soft gate)    | Mix (x1.5 + soft) |
| ----------------------------------- | ----- | ---------- | ------- | ----------------- | ----------------- |
| median money 1900                   | 112.9 | 112.9      | 112.9   | 0                 | 0                 |
| median money 1950                   | 3.0   | 5.1        | 11.0    | 2.6               | 5.1               |
| median money 2000                   | 0     | 17.5       | 158.1   | 0                 | 18.1              |
| median money 2023                   | 0     | 31.3       | 262.5   | 5.4               | 21.0              |
| games under 5 money at 2000         | 56    | 16         | 8       | 72                | 24                |
| games under 5 money at 2023         | 48    | 24         | 0       | 32                | 16                |
| games at 0 money at 2023            | 40    | 16         | 0       | 8                 | 0                 |
| median tech 2023                    | 100   | 100        | 100     | 100               | 100               |
| documented options refused, moments | 600   | 392        | 312     | 0 (664 overrides) | 0 (384 overrides) |
| greyed cards, gate check to 2023    | 36    | 36         | 36      | 0 by rule         | 0 by rule         |
| greyed cards, gate check to 2100    | 44    | 44         | 44      | 0 by rule         | 0 by rule         |

## What the numbers say

- More income does not remove the greying. Every income variant still greys the same 36 cards in
  games to 2023 and the same 44 to 2100; it only makes each refusal rarer (600 moments down to 392
  at x1.5 and 312 at x2) and lifts the treasury.
- The soft gate is the only variant that removes them, by rule: 0 greyed, with 664 refusals
  overridden in the same 72 games.
- Keeping the promise costs money, because the promised options are the ones that spend. Under S1
  alone the median treasury is 0 at 1900 (against 112.9 today) and all 72 games are under 5 money
  at 2000; the realm recovers late (median 5.4 at 2023, 8 games at 0).
- The mix is the only row with no game at 0 money at 2023 and 16 games under 5: the promise is
  kept and the treasury still ends the game small but alive.
- x2 makes the treasury large (median 262.5 at 2023) and changes the whole late game; x1.5 leaves a
  working balance (31.3) without removing a single greyed card.
- Tech is 100 in every variant at 2023, so tech is not a lever in this decision.
