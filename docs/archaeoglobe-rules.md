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

Each hex takes the value of exactly one region, by where it is:

| Region              | Bounds (longitude, latitude) |
| ------------------- | ---------------------------- |
| Peninsular Malaysia | 99 E to 105 E, 1 N to 7 N    |
| Sumatra             | 95 E to 107 E, 6 N to 6 S    |
| Java and Timor      | 105 E to 135 E, 6 S to 11 S  |
| Borneo              | 108 E to 120 E, 7 N to 5 S   |
| Philippines         | 116 E to 127 E, 4 N to 21 N  |

A hex's position is its own centre in latitude and longitude, taken by inverting the game's own
projection (`ll2xy`) at build time, so the boxes are drawn against the same map the player sees.

The boxes overlap, in the Malacca Strait and the Java Sea, and that is deliberate: a hard line drawn
through open water is a line the source does not have either. A hex inside two boxes takes the one
whose centre is nearer; a hex in no box takes **no value at all**, and the check fails if one gets
one. That is the honest answer for Sulawesi, Maluku and New Guinea: the source's five regions do not
cover them, and the "Indonesia" row is not read, so the model is silent there rather than borrowing
a neighbour's number.

### Alternatives rejected for the region rule

- **Smoothing across region borders** (a hex taking a blend of the two nearest regions). It would
  make the layer look like a continuous field, which is a claim about the data's resolution that the
  data does not make: the source assesses regions, not distances.
- **Filling the rest of Indonesia from the "Indonesia" row.** It would put two different
  assessments on neighbouring hexes, and it is the row the source itself defines as the union of
  the others.
- **Nearest-region-centre for every hex.** It assigns a hex to Sumatra across the Malacca Strait
  whenever the geometry is close, which is how a coastal hex on the wrong island ends up with a
  neighbour's number.

## What the layer must not do

It must not read as if the dataset said it. In the game and on Details the effect is labelled an
estimate, and the page says in one line that the levels are expert assessments and the multiplier is
ours. It must not replace HYDE or pretend to be a second measurement of the same thing. Nothing is
imported and no pin is bumped until the 72-game walk passes.
