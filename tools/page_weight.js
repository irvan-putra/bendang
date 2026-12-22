#!/usr/bin/env node
// What a page pays to open, and the band it has to stay inside.
//
// The two bands are the page's own scripts, read with the page, and each table read on demand.
// They used to fail the build: a table that doubled in silence is how 3 MB becomes 6. They warn
// now instead (bendang #59, Irvan's approval 22 December 2026): the weekly Lighthouse run already
// watches weight, so a page over its band says so and the build carries on. What is left here is
// the band itself and the sentence it prints, so the warning is one rule in one place.
const KB = 1024;
const BANDS = { page: 700 * KB, table: 1400 * KB };

/**
 * The weights that are over their band, each with the band it passed.
 * @param {{eager: number, lazy?: Record<string, number>}} o
 */
function over(o) {
  const out = [];
  if (o.eager > BANDS.page)
    out.push({
      what: "the page's own scripts",
      size: o.eager,
      band: BANDS.page,
    });
  for (const [name, size] of Object.entries(o.lazy || {}))
    if (size > BANDS.table) out.push({ what: name, size, band: BANDS.table });
  return out;
}

/** How one weight reads: what it is, what it weighs, and the band it is inside or over. */
function line(weight) {
  return (
    weight.what +
    " weigh " +
    Math.round(weight.size / KB) +
    " KB gzipped, " +
    (weight.size > weight.band ? "over" : "inside") +
    " the " +
    Math.round(weight.band / KB) +
    " KB band"
  );
}

/** Every weight the page pays, as the lines a run prints. */
function lines(o) {
  const weights = [
    { what: "the page's own scripts", size: o.eager, band: BANDS.page },
    ...Object.entries(o.lazy || {}).map(([name, size]) => ({
      what: name,
      size,
      band: BANDS.table,
    })),
  ];
  return weights.map(line);
}

module.exports = { BANDS, over, line, lines };
