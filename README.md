# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/kaji/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**Play: https://vanipy.com/bendang/** · Details and roadmap: https://vanipy.com/bendang/details/

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang, Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The game moves on its own and stops at a card when something happens, with a few options to choose from. Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the independence struggle and the modern state, and it ends before the 2024 election. Where a card offers a path history did not take, the card says "A fictional story, not real history". Money sizes that have no documented figure are marked "(estimate)".

Play it on a phone. Every screen is built for a 411 px wide view first.

## How it is built

A single static page (`site/index.html`) and a headless rules core, split by topic into small files (`site/data-*.js` world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks, `site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order `site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server, no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the internal numbers stay small. The rules, the design settings and the sources behind each card are on the Details page, with their check dates.

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## License

Code: MIT (see [LICENSE](LICENSE)). Boundary data: MIT per the [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via Wikipedia's province tables.

---

Built with AI assistance. Not everything by Irvan.
