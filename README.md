# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/bendang/notes/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**[Play](https://vanipy.com/bendang/)** · [Details](https://vanipy.com/bendang/details/) · [Roadmap](https://github.com/users/irvan-putra/projects/1)

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang, Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The game moves on its own and stops at a card when something happens, with a few options to choose from. Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the independence struggle and the modern state. Real history stops at the end of 2023. From 2024 to 2100 the game is a fictional story, and every card says so ("A fictional story, not real history"). Where a card offers a path history did not take, it says the same. Money sizes that have no documented figure are marked "(estimate)".

During a game the map can be shown flat (2D), tilted (2.5D) or as an orbitable board (3D). In the fictional era the whole world is on the map, in every view.

Play it on a phone. Every screen is built for a 411 px wide view first.

## How it is built

A single static page (`site/index.html`, with its script in `site/page.js` and its data in `site/page-data.js`) and a headless rules core, split by topic into small files (`site/data-*.js` world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks, `site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order `site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server, no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the internal numbers stay small. The rules, the design settings and the sources behind each card are on the Details page, with their check dates.

## License

Code: AGPL-3.0 (see [LICENSE](LICENSE)). Boundary data: MIT per the [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via Wikipedia's province tables. The full attribution list, item by item, is in the [Credits](https://vanipy.com/bendang/details/#credits) section on the Details page.

---

Built with AI assistance. Not everything by Irvan.
