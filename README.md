# bendang

Indonesia as a Civilization-style strategy-game map, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, and seven hours and about 45,000 lines of code later it had reconciled 31 public datasets onto a 25-kilometer hexagonal grid, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/kaji/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**Live map: https://vanipy.com/bendang/**

## Status (v0.3.4, 2 Dec 2026)

- Shortened three long province names (Jakarta, Yogyakarta, Bangka Belitung) so the table fits a phone screen.
- On phones the map fills the screen edge to edge (no card chrome) and the numbers keep a real table layout (sticky header and first column, horizontal scroll) instead of per-row cards, matching the patuh table style.
- The map now pans and zooms (drag, pinch, scroll wheel, or the on-map buttons) and opens zoomed in on a phone, so it stays readable on small screens.
- New Terrain view: each of the 4,505 hexes classed as mountain, hills, tree cover, scrub, grassland, cropland, urban, bare, wetland, mangrove or coast, from sampled elevation and land cover. Rule-based classes; rice paddy is split from cropland by a simple rule (cropland below 100 m mean elevation, unverified).
- Terrain data: elevation from Mapzen terrain tiles on AWS (SRTM-derived), land cover from ESA WorldCover 2021 (CC BY 4.0). Scripts and per-hex samples are in tools/.
- (c) ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

## Earlier status (v0.2, 30 Nov 2026)

- 38 provinces, four lenses: population (mid-2025 estimate), land area, density, gold yield (PDRB 2025).
- Two map views: province polygons (default) and a 25 km hex grid (4,505 land cells, switchable on the page). A hex shows its whole province's value, assigned by center point; the grid changes display resolution, not data resolution.
- No game mechanics yet. See the roadmap on the site.
- All 38 provinces covered; none skipped.

## Data sources

Facts carry their check dates; sources change without notice.

- Province boundaries: Badan Informasi Geospasial (geoservice.big.go.id), via the MIT-licensed [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, simplified for the web (Douglas-Peucker, ~1 km tolerance) on 29 Nov 2026.
- Hex grid: generated from the same boundary dataset on 30 Nov 2026 (center-point assignment, ~1 km coastline simplification; cells 25 km corner to corner, 406 km² each).
- Population, land area, density: [Wikipedia's Provinces of Indonesia table](https://en.wikipedia.org/wiki/Provinces_of_Indonesia), which cites BPS mid-2025 estimates; read 29 Nov 2026.
- Gold yield (gross regional domestic product, PDRB, 2025, in billion Rp): [Wikipedia's List of Indonesian provinces by GDP](https://en.wikipedia.org/wiki/List_of_Indonesian_provinces_by_GDP), which cites BPS; read 29 Nov 2026. Province values sum to 23,636,029 billion Rp, about 0.8% below the published national GDP of 23,821,104 (statistical discrepancy).

## License

Code: MIT (see [LICENSE](LICENSE)). Boundary data: MIT per the dataset above, original source BIG. Province statistics: figures as published by BPS, via the Wikipedia tables cited above.

---

Built with AI assistance (Instinct and others). Not everything has been reviewed by Irvan.
