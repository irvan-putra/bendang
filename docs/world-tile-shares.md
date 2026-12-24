# World tile shares

Land-cover shares for every world tile of the map plan, so no tile is left
without a class. Irvan asked for the picture and the data to be published. The
shares are measured from the sources below; the game does not use them yet.

The data is `world_tile_shares.csv`, in the same 11 class columns the game's
yield data uses, scaled to 5,000 units per tile. The two pictures are
`ant_shares.png` (Antarctica) and `arc_shares.png` (the Arctic edge).

## Coverage, measured

24,363 tiles from ESA WorldCover, 1,921 Antarctic tiles from SCAR ADD, and 6
Arctic edge tiles from Natural Earth: 26,290 of 26,290 tiles, 0 missing, 0
duplicated against the tile list. Gaps in the picture are places with no tile,
because the tile set is sparser than the 50 km size. The thin slivers near the
pole come from shrinking tile footprints at high latitude (width divided by the
cosine of latitude, floor 0.2), which is a footprint rule, not the land.

## Sources, licences and credit

- **ESA WorldCover 10 m 2021 v200** (24,363 tiles). Licence: Creative Commons
  Attribution 4.0. Credit: contains ESA WorldCover data, doi
  10.5281/zenodo.7254221. It has no pixels south of 60 S or north of about
  82.75 N, so it cannot cover the poles.
- **SCAR Antarctic Digital Database, British Antarctic Survey** (1,921 tiles
  south of 59.5 S): medium resolution rock outcrop v7.10 (Gerrish, Fretwell and
  Cooper 2024) and coastline polygons v7.12. Licence: Creative Commons
  Attribution 4.0. Credit: SCAR Antarctic Digital Database, British Antarctic
  Survey / NERC EDS UK Polar Data Centre.
- **Natural Earth 1:10m land and glaciated areas** (6 Arctic tiles at 82.96 N).
  Public domain, credited anyway: Natural Earth.

## How the polar shares were measured

Each tile footprint was projected to a polar map and overlaid on the polygons.
For Antarctica, rock outcrop is bare, land, ice shelf, ice tongue and rumple are
ice, and outside the coastline is water. For the Arctic, glaciated area is ice,
other land is bare, the rest water.

Antarctic result, mean shares: ice 97.6%, water 1.8%, bare 0.5%. Of the tiles,
1,894 are mostly ice, 27 mostly water, 90 mixed, and 71 have over 5% rock. An
independent elevation file says 8 tiles are at sea level and the overlay finds
exactly 8 tiles over 90% water.

## Unverified

The medium resolution rock layer is mostly a 1993 compilation and its item page
says its quality is uncertain. Sea ice is not modelled.
