# River table: what it is made of, and where its builder is

`site/data-rivers-osm.js` is a derived database of OpenStreetMap data, one row per hex, holding the
river length and the named rivers a hex carries. This is the notice the layer's own build writes
into its header, kept here where a reader can find it without opening the data.

## Source

| What          | Value                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Dataset       | OpenStreetMap, via the Geofabrik Indonesia extracts                                                   |
| Extracts      | `asia/indonesia/sulawesi`, `asia/indonesia/maluku`, `asia/indonesia/nusa-tenggara`, `-latest.osm.pbf` |
| Snapshot      | `osmosis_replication_timestamp` 2026-12-23T21:21:27Z, sequence 1907                                   |
| Licence       | ODbL 1.0 (Open Data Commons Open Database License)                                                    |
| Credit        | © OpenStreetMap contributors                                                                          |
| What is taken | `waterway=river` ways, named or not, each assigned to its nearest hex centre                          |
| Coverage      | 722 rows over 47 islands: Sulawesi, Maluku and Nusa Tenggara                                          |

The extracts are 17 days newer than the 6 December 2026 ones the issue measured, so the counts differ
from that measurement: 276 named rivers on Sulawesi against 250, 67 on Maluku against 65, and 378 on
Nusa Tenggara against 370.

## Where the builder is

The file is the output of `tools/build_rivers_osm.py`, and that tool is **not on main**.
`check:pytest` holds every Python tool to 100% coverage from `tests_py/`, and the tool has no tests
yet, so it failed the coverage floor and held the deploy.

- Branch: `rivers-osm-tool`, at `1ec998f8`.
- Main's history: the tool is in it at `95545ca`.
- The work of landing it: bendang #85.

Nothing in the tree rebuilds this file until #85 lands. What holds it in the meantime is
`tools/data_tests.js`, which checks its shape, its ODbL line, its credit and its counts, and
`tools/spell_check.js`, which skips it as a data file of external proper nouns.

## What the game does with it

Nothing yet. No page loads `site/data-rivers-osm.js`; it is in the repository under ODbL with the
credit above, and it does not feed the yields. The cut-off rank and the yields are numbers still to
be set, and they are listed on bendang #5.
