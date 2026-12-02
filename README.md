# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, and seven hours and about 45,000 lines of code later it had reconciled 31 public datasets onto a 25-kilometer hexagonal grid, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/kaji/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**Play: https://vanipy.com/bendang/** · Details and roadmap: https://vanipy.com/bendang/details/

![The realm picker: ten realm lines at their historical sites](docs/realm-picker.png)

## The map

- All 38 provinces with four data lenses: population (mid-2025 estimate), land area, density, and gold yield (PDRB 2025).
- A Terrain view classes each of the 4,505 land hexes (25 km corner to corner) as mountain, hills, tree cover, scrub, grassland, cropland, urban, bare, wetland, mangrove or coast, from sampled elevation and land cover. Rule-based classes; likely rice field (sawah) is split from other cropland by a simple elevation rule (unverified).
- Phone-first: the map fills the screen edge to edge, pans and zooms (drag, pinch, scroll wheel), and the province tables keep a real table layout on small screens.

## The game

- Ten playable realm lines, west to east: Srivijaya, Medang, Kutai, Bali, Gowa, Ternate, Pasai, Pajajaran, Raja Ampat and Tidore. Fourteen realms in all: Singhasari, Majapahit, Demak and Aceh arrive by documented succession as a line carries on. The capital starts at its documented historical site.
- No build buttons. The standing control is the budget split - prosperity, military, science, and what stays kept - which drives the happiness, strength and tech meters in the status strip.
- Decisions at historical crossroads grant lasting boons (terraced fields, harbor dues and the like). Fate pushes back with monsoons, floods and raiders; a stronger military share keeps raiders off.
- Expeditions are decisions too, and sail only to documented destinations: real settlements to found, or trade and tribute voyages that return with money after some turns. Hypothesized voyages are labeled honestly as unverified.
- On the roadmap: the colonial chapter and the independence-war arc, the modern era with its endings (multiplanetary reachable without conquest), more realms, a historical land-cover and population layer from the HYDE 3.3 database with fog of war, then rivals.

## Data sources

Facts carry their check dates; sources change without notice.

- Province boundaries: Badan Informasi Geospasial (geoservice.big.go.id), via the MIT-licensed [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, simplified for the web (Douglas-Peucker, ~1 km tolerance) on 29 Nov 2026.
- Hex grid: generated from the same boundary dataset on 30 Nov 2026 (center-point assignment, ~1 km coastline simplification; cells 25 km corner to corner, 406 km² each).
- Population, land area, density: [Wikipedia's Provinces of Indonesia table](https://en.wikipedia.org/wiki/Provinces_of_Indonesia), which cites BPS mid-2025 estimates; read 29 Nov 2026.
- Gold yield (gross regional domestic product, PDRB, 2025, in billion Rp): [Wikipedia's List of Indonesian provinces by GDP](https://en.wikipedia.org/wiki/List_of_Indonesian_provinces_by_GDP), which cites BPS; read 29 Nov 2026. Province values sum to 23,636,029 billion Rp, about 0.8% below the published national GDP of 23,821,104 (statistical discrepancy).
- Terrain: elevation from Mapzen terrain tiles on AWS (SRTM-derived); land cover from ESA WorldCover 2021 (CC BY 4.0). Fetch scripts and per-hex samples are in tools/. (c) ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

## License

Code: MIT (see [LICENSE](LICENSE)). Boundary data: MIT per the dataset above, original source BIG. Province statistics: figures as published by BPS, via the Wikipedia tables cited above.

---

Built with AI assistance (Instinct and others). Not everything by Irvan.
