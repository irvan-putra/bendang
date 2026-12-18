#!/usr/bin/env python3
"""Quantise a screenshot to 256 colours, in place.

Why this exists: the visual check keeps one picture per page, and a page shot
at the phone's own 2.625 scale is 300 KB to 900 KB. 46 of those are about 19 MB
in the repository. The picture is a baseline for layout, not a way to judge how
type renders, so the shot is taken at the phone's CSS size (411 by 891 at a
device scale factor of 1) and quantised here: 20 KB to 110 KB a page, about
3 MB for the whole site, and the layout is the same layout either way.

The check calls this on every shot before it compares or writes it, so a fresh
shot and a committed picture always go through the same step and compare like
with like. Pillow is already a pinned dev dependency (requirements-dev.txt),
which is why the quantiser is here and not a new binary.

Run: python3 tools/shrink_shot.py <picture.png> [more.png ...]
"""

import sys

from PIL import Image


def shrink(path):
    """Rewrite one PNG as a 256-colour palette picture, in place."""
    picture = Image.open(path).convert("RGB")
    palette = picture.quantize(
        colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG
    )
    palette.save(path, format="PNG", optimize=True)


def main(argv):
    """Shrink each file named on the command line."""
    for path in argv[1:]:
        shrink(path)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
