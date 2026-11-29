# peta

Indonesia as a Civilization-style strategy-game map, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, and seven hours and about 45,000 lines of code later it had reconciled 31 public datasets onto a 25-kilometer hexagonal grid, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/kaji/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**Live map: https://vanipy.com/peta/**

## Status (v0, 29 Nov 2026)

- 38 provinces, three lenses: population (mid-2025 estimate), land area, density.
- No hex grid, no game mechanics yet. See the roadmap on the site.
- All 38 provinces covered; none skipped.

## Data sources

Facts carry their check dates; sources change without notice.

- Province boundaries: Badan Informasi Geospasial (geoservice.big.go.id), via the MIT-licensed [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, simplified for the web (Douglas-Peucker, ~1 km tolerance) on 29 Nov 2026.
- Population, land area, density: [Wikipedia's Provinces of Indonesia table](https://en.wikipedia.org/wiki/Provinces_of_Indonesia), which cites BPS mid-2025 estimates; read 29 Nov 2026.

## License

Code: MIT (see [LICENSE](LICENSE)). Boundary data: MIT per the dataset above, original source BIG. Province statistics: figures as published by BPS, via the Wikipedia table cited above.

---

Built with AI assistance (Instinct and others). Not everything has been reviewed by Irvan.
