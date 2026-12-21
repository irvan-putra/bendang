# ArchaeoGLOBE: what the model layer is made of, and what is ours

The yield modifier drawn from ArchaeoGLOBE comes from one release, pinned to a version and a file
hash so a later run can be compared with this one rather than replacing it silently. This is the
notice the layer's own build writes into its header, kept here where a reader can find it without
opening the data. The rules that turn the release into a number are in
[archaeoglobe-rules.md](archaeoglobe-rules.md); this page is only what the source is.

## Source

| What          | Value                                                                   |
| ------------- | ----------------------------------------------------------------------- |
| Dataset       | ArchaeoGLOBE, archaeological land use 10,000 BCE to 1850 CE             |
| Release       | version 3.0, published 2 June 2019                                      |
| DOI           | 10.7910/DVN/CNCANQ                                                      |
| File          | `ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab`, datafile 3442650, 72,193 bytes |
| MD5 published | `a4284f8eff6878e79ac2f49e82d101ba` (as Dataverse lists it)              |
| MD5 served    | `f6531e1cc5cada1eba4aa48c18765bef` (the bytes the build reads)          |
| Licence       | CC0 1.0                                                                 |
| Paper         | ArchaeoGLOBE, _Science_ 365, 897–902 (2019)                             |

The two hashes differ because Dataverse serves the `.tab` with its own conversion of the stored
file. The build pins the served hash, because that is what it reads, and records the published one
beside it so a reader can check both against the archive.

## What the source is

146 regions by 10 time slices by five land-use variables (foraging, extensive agriculture, intensive
agriculture, pastoralism, urban centres) on a five-level ordinal scale, with the levels named None,
Minimal, Common and Widespread (urban centres are Present, Absent or Split). It is an assessment of
expert consensus about how land was used in each region at each slice. It is not a grid and carries
no per-hex number.

## What is ours, not the source's

1. The four slices the layer reads (1000 BCE, 1500 CE, 1750 CE, 1850 CE) and the rule that a played
   year reads the nearest one.
2. The ordinal-to-multiplier table.
3. The region-to-hex rule, including that a hex outside the five regions gets no value. It is not
   settled yet: the board does not carry the Philippines, and a box rule leaves a third of its
   hexes unassigned, so the rule will be built on the islands the board actually has.

All three are argued in [archaeoglobe-rules.md](archaeoglobe-rules.md). The levels are expert
assessments; the multiplier is ours, and every place the effect appears says so.

## How to rebuild

```sh
node tools/build_archaeoglobe.js --source ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab --out site/data-archaeoglobe.js
node tools/archaeoglobe_check.js
```

The source file is committed at `data/ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab`, 72 kB under CC0, so
the check can rebuild the layer on every run rather than only where someone has the file to hand.
The build reads it, refuses it if the hash is not the one above, and writes the layer.
