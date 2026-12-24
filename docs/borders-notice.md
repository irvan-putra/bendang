# Border layer: what it is made of, and what was changed

The borders drawn on Realms over time come from one source, pinned to a release and a file hash so a
later run can be compared with this one rather than replacing it silently. This is the notice the
layer's own build writes into its header, kept here where a reader can find it without opening the
data.

## Source

| What            | Value                                                              |
| --------------- | ------------------------------------------------------------------ |
| Dataset         | Cliopatria, Seshat Global History Databank                         |
| Release         | v0.2.2, published 25 November 2026                                 |
| DOI             | 10.5281/zenodo.24518977 (version DOI, fixed forever)               |
| Concept DOI     | 10.5281/zenodo.13363120 (record 13363120; resolves to the newest)  |
| File            | `cliopatria.geojson` inside `cliopatria-v0.2.2.zip`                |
| Archive SHA-256 | `20d8e38baf8ea958d149883bc9b8e10f72c703bfdc79cb655b4fe16534c2f003` |
| Licence         | CC BY 4.0                                                          |
| Paper           | doi:10.1038/s41597-025-04516-9                                     |

## What was changed, in order

1. Kept rows whose `Type` is `POLITY`; `RELATION` rows are dropped.
2. Kept rows whose years overlap 400 to 2024, and trimmed their span to those years.
3. Clipped every ring to the box 90E to 145E, 14S to 24N: Indonesia, the Malay peninsula, the
   Philippines, southern China, the Bay of Bengal and northern Australia.
4. Dropped rings smaller than 0.6 square degrees.
5. Simplified every ring to 0.15 degrees (about 17 km at the equator).
6. Rounded coordinates to two decimals.
7. Stored the result as change windows: every distinct start or end year inside the span becomes a
   window edge, and a year is drawn from the polities whose span covers it.

The world layer uses the same release and archive. Its extent is 180W to 180E, 58S to 84N, and it is simplified to 1.2 degrees.

Nothing is renamed, merged or reattributed: names are the source's own, as published in v0.2.2.

## Not in use

- historical-basemaps (A. Ourednik, GPL-3.0): the layer carries no row of it yet. If a later pass
  fills the gaps Cliopatria leaves, its rows come in under GPL-3.0 and are listed here one by one,
  with the same discipline.
- ArchaeoGLOBE (CC0, Harvard Dataverse doi:10.7910/DVN/CNCANQ): not a border source, and it never
  will be. It is not gridded: the public release is 146 regions by 10 time slices by five land-use
  variables on a five-level ordinal scale, and the maps in the paper are produced from those region
  values by their R compendium. It is now used as a yield model instead, with the two invented rules
  written down in [archaeoglobe-rules.md](archaeoglobe-rules.md) and its release pinned in
  [archaeoglobe-notice.md](archaeoglobe-notice.md).

## How to rebuild

```sh
python3 tools/build_borders.py <cliopatria-v0.2.2.zip> --out site/data-borders.js
```

The tool writes the release, the DOI, the concept DOI, the file hash, the box and the simplification
into the data file's header, so the committed layer says what it was made from.

## How the pin is watched

`.github/workflows/upstream-check.yml` runs quarterly, on the first day of January, April, July and
October, by schedule only. It asks Zenodo's concept record for its newest version and compares that
with the release pinned here; a version DOI never changes, so watching it would watch nothing. The
reserve source, historical-basemaps, is not on Zenodo and is watched at its repository by head
commit instead.

A run that cannot resolve the concept or its newest version fails. A watch that answers "nothing
moved" because it could not read its source is worse than no watch, so the check is only green when
it actually read both sources.

## Land shown with and without the layer

`tools/border_record.json` lists exact land hexes by realm whenever those sets
change. Each row applies until the next year listed. The check walks every
polity boundary date and realm start and end in the timeline. It uses the
same growth as the map: start at the realm's documented sites and capital,
then grow outward in the realm list's order. A realm cannot take a hex
already assigned to another realm. The comparison without the layer removes
sourced polities from that same walk, including the test that skips a realm
when its capital already has a sourced boundary. This is a comparison of the
same rules, not an old game's save. It does not count the land drawn directly
from the source as simulated land.

Run `node tools/border_record_check.js` to compare the record and attribution
with the code. To record an intended change, run it with `--record`, then run
`npx prettier --write tools/border_record.json`.

The game trials also replay Srivijaya's home and one far town with and without
Cliopatria's world layer, leaving the separate peoples table in place. The
same tile keeps its food, production and money in both runs. The world layer
can give it a recorded holder, which adds the choice to trade, share the tile
or take it. The record measures what those options do to yield, money,
support, unrest, strength and settlement count, including trying to take a
tile with one point too little strength. The trials keep an early shore, the
same shore in 1900, 2024 and 2050, and one open water tile. The years after
2024 use the last recorded year for the holder, not for the whole game.
