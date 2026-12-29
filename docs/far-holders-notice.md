# Far holders: what the table is made of, and what was changed

`site/data-far-holders.js` says who holds each far tile in each year. It is derived, not
invented: a tile is held where the source records a named holder on it, and the years are the
years the source records that holder there. Nothing else holds a tile. This is the notice the
table's own header carries, kept here where a reader can find it without opening the data.

## Source

| What                   | Value                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Layer                  | historitory.com atlas v3, build 6f85772c75c5, built 2026-12-08                                                         |
| Files                  | the dated peoples layer (`objects.under`) of the 180 chunk files that carry it                                         |
| Records                | 41,501 holder records                                                                                                  |
| Chunks hash            | `384d793ca5feb46d8f189044c65fa5b08b91acbfdf60e46ce2dd4b730660fe3e` (sha256 over the sorted file names and their bytes) |
| The layer's own source | historical-basemaps by A. Ourednik, GPL-3.0, modified (named on <https://historitory.com/credits>)                     |
| Licence                | GPL-3.0; the derived table is distributed under the same licence                                                       |

The licence text travels with the table, at `docs/gpl-3.0.txt` (a copy of
<https://www.gnu.org/licenses/gpl-3.0.txt>).

## What was taken

The holder's name as the layer writes it, the tiles it covers, and the years it covers them.
Nothing else: no share, no invented holder, no thinning.

## What was changed

Each feature's TopoJSON rings are tested against the game's own tile lattice with the same
inside test the page uses (`site/geo-ring.js`), and reduced to one row per tile: name index,
from year, to year. No name is renamed, merged or reattributed.

## How to rebuild

```sh
node tools/build_far_holders.js --layer peoples /tmp/hg --out site/data-far-holders.js --write
```

## Which licence covers what

The same atlas has a polities layer under CC BY 4.0. It is not used: the game's polities come
from Cliopatria, credited on Details. Only the peoples layer's derived table is in this
repository, and it keeps its own GPL-3.0 notice.

The game code is AGPL-3.0. AGPL-3.0 section 13 allows combining with GPL-3.0 material, so the
game may load the table; the table keeps its own licence and notice.
