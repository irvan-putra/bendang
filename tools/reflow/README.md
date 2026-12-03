# One-off reflow tools (v0.9.251)

Used for the 3 Dec 2026 short-line pass (every site file at or under
100 chars per line, no behavior change). Kept for the remaining
index.html code-line pass and any future rewrap.

- `reflow_data.py` - wraps giant const data lines: newline insertion
  after commas outside strings, word-boundary string chunking into
  concatenated pieces, ASI-safe (never breaks after a bare return).
- `reflow_code.py` - iterative driver for ordinary code files: adds
  operator/statement breaks, folds long comments, skips lines with
  backticks, trailing comments or regex literals, and reports leftover
  long lines plus ASI hazards for manual fixing.
- `matrix.sh` - 24-game identity check: plays 12 realms x 2 seeds
  (first-pick policy to the modern era) through tools/core_sim.js and
  prints per-game state hash tails; run before and after a rewrap and
  diff the outputs (must be identical).

Verification pattern per file: node parse check, matrix diff, browser
self-test, click-through; then one commit per file.
