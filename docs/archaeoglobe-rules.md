# ArchaeoGLOBE as a model: the two choices, written down

ArchaeoGLOBE is a reading of expert consensus about how land was used, not a grid of numbers. Its
public release is 146 regions by 10 time slices by five land-use variables on a five-level ordinal
scale, and it carries no per-hex figure. So turning it into something a hex's yield can read takes
two invented rules, plus a small third one for the years between slices. They are ours, not the
source's, and this page is where they are written down so a later run can argue with them instead
of guessing what was meant.

Nothing here changes a number in the game on its own: the layer is built, checked and then walked
(72 games) before it is allowed to touch a yield.

## The slices, and the years between them

The file has ten slices; four matter to the years bendang plays: 1KBP (1000 BCE), 1500 CE, 1750 CE
and 1850 CE. A played year reads **the nearest slice by absolute distance in time**, and the slice's
real date is printed beside the figure wherever it is shown, so a reader can see which year the
statement belongs to.

There is no interpolation. The gap between 1000 BCE and 1500 CE is 2,500 years, and drawing a curve
across it would invent the one thing the source does not have: a value for those years. A year
exactly halfway between two slices takes the earlier one.

**The limitation, in one sentence:** the source says nothing between 1000 BCE and 1500 CE, so a
played year in that span shows the nearer of the two with its date, not a value of its own.

## Rule one: ordinal to multiplier

Each of the four land-use variables is read onto a 0 to 3 scale: None or Absent 0, Minimal 1, Common
2, Widespread 3. Urban centres are a separate, mostly binary assessment (Absent 0, Present 1, Split
0.5) and carry a third of a land-use step's weight.

A region's **intensity** at a slice is the mean of its four land-use variables, so it runs 0 to 3.
Its multiplier is measured against the mean of the five regions at the same slice:

    multiplier = 1 + 0.08 x (intensity - mean intensity) + 0.03 x (urban - mean urban)

Read plainly: a region whose land was used more intensively than the other four at that time earns
up to 6% more on a hex's yield, one used less earns up to 8% less, and the whole five-region spread
inside a single slice is about 14%. That is a modifier on top of what HYDE already gives, not a
second measurement of it.

The 1500 CE row, as the rule produces it:

| Region              | Intensity | Urban | Multiplier |
| ------------------- | --------- | ----- | ---------- |
| Peninsular Malaysia | 0.75      | 1     | 0.922      |
| Sumatra             | 2.00      | 1     | 1.022      |
| Java and Timor      | 2.50      | 1     | 1.062      |
| Borneo              | 1.75      | 1     | 1.002      |
| Philippines         | 2.00      | 0     | 0.992      |

(Mean intensity 1.80, mean urban 0.80.)

### Why relative, and why these numbers

The source's levels are expert assessments of how much of a region's land was used a certain way.
They are not a physical quantity, and they are not comparable across variables: "Widespread"
foraging and "Widespread" intensive agriculture are not the same amount of anything. What they do
support is a comparison between regions at one moment, which is exactly what a relative reading
asks. HYDE already supplies the absolute land use; this layer says which of the five regions was
being used harder than its neighbours, and by how much.

Four equal steps are the least structure that can be put on an ordinal scale. Any weighting that
made one variable worth more than another would be a second invention stacked on the first.

### Alternatives rejected for the ladder

- **Each variable multiplies a matching resource** (foraging to food, extensive agriculture to food,
  intensive agriculture to production, pastoralism to money). The source does not make that mapping;
  inventing it here would mean inventing twice, once for the ladder and once for the pairing.
- **Absolute levels into a wide band** (0.8 to 1.25, say). A wide band makes this a second land-use
  measurement competing with HYDE, which the issue rules out, and it would swamp the game's own
  numbers with a scale the source never had.
- **Interpolating between slices.** Covered above: it invents a curve.
- **Reading the "Indonesia" row (134).** It is a broader region that overlaps the five, so a hex
  could take two values. The five regional rows are the model's scope, and the check fails if any
  hex outside them gets a value.

## Rule two: region to hex

**Not settled yet, and this section says why.** The five regions are not five areas on the board.
The board is 4,505 Indonesian land hexes running from 95.4 E to 140.9 E and from 10.8 S to 5.6 N:
Sumatra, Java and the Lesser Sundas, Borneo, Sulawesi, Maluku and New Guinea. The Philippines is not
on it, and the Malay Peninsula reaches only to 5.6 N.

Fitting five latitude and longitude boxes to the source's regions and measuring every hex against
them gives: Sumatra 1,121 hexes, Java and Timor 516, Borneo 1,396, Peninsular Malaysia 12, the
Philippines 3, and 1,457 hexes in none of them. Two things follow. The Philippines row has no hexes
to apply to (the three it reaches are the Talaud and Sangihe islands, which are Indonesian), and a
box rule leaves a third of the board with no value for no better reason than where a line was drawn.

So the rule that will be built is a rule about the map rather than about latitude: **each hex takes
the region of the island it is connected to on the board**, with each island mapped once to one of
the source's regions and the mapping listed in the build. The islands are few, the mapping is
readable, and the check that no hex outside the five regions gets a value becomes a check that every
hex belongs to a listed island.

Until that mapping is written here and built, no hex has a value.

### Alternatives rejected for the region rule

- **Latitude and longitude boxes.** Measured above: a third of the board unassigned, and the
  Philippines unreachable.
- **Smoothing across region borders** (a hex taking a blend of the two nearest regions). It would
  make the layer look like a continuous field, which is a claim about the data's resolution that the
  data does not make: the source assesses regions, not distances.
- **Filling the rest of Indonesia from the "Indonesia" row.** It would put two different assessments
  on neighbouring hexes, and it is the row the source itself defines as the union of the others.
- **Nearest-region-centre for every hex.** It assigns a hex to Sumatra across the Malacca Strait
  whenever the geometry is close, which is how a coastal hex on the wrong island ends up with a
  neighbour's number.

## What the layer must not do

It must not read as if the dataset said it. In the game and on Details the effect is labelled an
estimate, and the page says in one line that the levels are expert assessments and the multiplier is
ours. It must not replace HYDE or pretend to be a second measurement of the same thing. Nothing is
imported and no pin is bumped until the 72-game walk passes.
