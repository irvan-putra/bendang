# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/bendang/notes/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**[Play](https://vanipy.com/bendang/)** · [Details](https://vanipy.com/bendang/details/) · [Roadmap](#roadmap)

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang, Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The game moves on its own and stops at a card when something happens, with a few options to choose from. Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the independence struggle and the modern state. Real history stops at the end of 2023. From 2024 to 2100 the game is a fictional story, and every card says so ("A fictional story, not real history"). Where a card offers a path history did not take, it says the same. Money sizes that have no documented figure are marked "(estimate)".

During a game the map can be shown flat (2D), tilted (2.5D) or as an orbitable board (3D). In the fictional era the whole world is on the map, in every view.

Play it on a phone. Every screen is built for a 411 px wide view first.

## Roadmap

Order: known gaps, then work in progress, then planned work in the order it has to happen (features before the checks that test them, the realm-end work last), then the reviews that wait for all features, then dated work earliest first, then undated ideas. A booked date outranks a version label: the item reviewed on 5 January 2027 comes before the version planned for 2027 with no month in it, and 2.x.x comes before 3.x.x. An item's marker carries every date the item has, so a booked review or a deadline goes in the marker and not only in the body. Finished items are removed. Progress is on the [Status page](https://vanipy.com/bendang/status/). Details and sources are on [Details](https://vanipy.com/bendang/details/), and the research behind each line is on [Notes](https://vanipy.com/bendang/notes/).

Each item is one line here; its issue holds the detail, the discussion and the status. Work that needs a look first, such as a game change, a page move or a rule change, goes in a pull request.

Labels, so a line can be read cold:

- Stage C: the world map made playable, in five parts on the [World hex map](https://vanipy.com/bendang/notes/world-map-plan/) page.
- The walk, also called the golden path: the scripted playthrough that takes the documented option on every card, run by `tools/golden_gate_check.js`.
- The golden-border option: the option a card documents as the historical one.
- 2.x.x and 3.x.x: version markers, not item numbers.

- **1. Known gaps, from the [design audit](https://vanipy.com/bendang/notes/design-audit/).** Eight gaps between the design pages and the code at v1.3.286, from an ending no run can reach to two cards that can fire twice; first because a gap comes before a plan.
  Issue: [issue 1](https://github.com/irvan-putra/bendang/issues/1).

- **2. In progress, code checks.** A separate CI workflow runs the checks and a coverage report, working towards 100% coverage on all JavaScript with real tests and no ignore comments.
  Issue: [issue 2](https://github.com/irvan-putra/bendang/issues/2).

- **3. Planned, broader checks.** Free tools with pinned versions only: mutation testing, property-based interface tests, security scans, spell check, accessibility and speed, dead code and duplication, licences, visual regression.
  Issue: [issue 3](https://github.com/irvan-putra/bendang/issues/3).

- **4. Planned, world tiles as real hexes.** The layer is drawn but not playable; this is stage C Part 1, the base layer, and the settling rules are the far settlements below.
  Issue: [issue 4](https://github.com/irvan-putra/bendang/issues/4).

- **5. Planned, realm first view, preview mode.** Display only first: sourced research for each of the 9 realms, a look prototype for Irvan to judge, then a read-only late state of the real map behind a "Start from the beginning" button.
  Issue: [issue 5](https://github.com/irvan-putra/bendang/issues/5).

- **6. Planned, stored playthrough and replay test.** Each realm's previewed state comes from a stored playthrough replayed by the real rules, and a test fails if the state cannot be reached.
  Issue: [issue 6](https://github.com/irvan-putra/bendang/issues/6).

- **7. Planned, far settlements, the rest of stage C.** Any land tile can be settled on the playable world map, with distance steps, world-tile yields, ships, and invented names for undocumented places.
  Issue: [issue 7](https://github.com/irvan-putra/bendang/issues/7).

- **8. Planned, documented places per realm.** Each realm's documented places that the map does not hold yet, such as Tambralinga for Srivijaya, found and given their real names.
  Issue: [issue 8](https://github.com/irvan-putra/bendang/issues/8).

- **9. Planned, owned-area display.** A realm-wide owned area shown in play, display only, with no yield effect until its numbers are designed and approved.
  Issue: [issue 9](https://github.com/irvan-putra/bendang/issues/9).

- **10. Planned, per-realm event checks.** A check for each realm that its documented peak events can be reached and still fire in play.
  Issue: [issue 10](https://github.com/irvan-putra/bendang/issues/10).

- **11. Planned, fix the golden path.** The walk is red: on 47 cards the golden-border option can come out as a disabled button, and the walk requires it never to be.
  Issue: [issue 11](https://github.com/irvan-putra/bendang/issues/11).

- **12. Planned, no date: view parity.** Bring over what one map view has and the others lack, such as the animated expedition journey in 2D.
  Issue: [issue 12](https://github.com/irvan-putra/bendang/issues/12).

- **13. Planned, the References rewrite.** Rewrite the References pages for first-time readers, so a newcomer can follow what each source is for. It sits here because the rules model waits for it.
  Issue: [issue 13](https://github.com/irvan-putra/bendang/issues/13).

- **14. Planned, entry shapes at card level.** All five entry shapes approved with the numbers as proposed, each keeping its own list of numbers to overrule first.
  Issue: [issue 14](https://github.com/irvan-putra/bendang/issues/14).

- **15. Planned, after all features and fixes are done.** Review the golden-border money shortage, remeasure it, then decide; no economy numbers change without Irvan's approval.
  Issue: [issue 15](https://github.com/irvan-putra/bendang/issues/15).

- **16. Idea, review booked for 5 January 2027: a real tiled 3D sphere.** The horizon world-tile labs are the prototype, and the review that decides the 3D look is booked for 5 January 2027.
  Issue: [issue 16](https://github.com/irvan-putra/bendang/issues/16).

- **17. Planned for 2027, version 2.x.x (after the References rewrite at item 13).** One written model of the game rules that the game and a checking tool both read, then a graph and solver of reachable choices run on that model.
  Issue: [issue 17](https://github.com/irvan-putra/bendang/issues/17).

- **18. Idea for version 3.x.x.** Formal methods on the rules model of 2.x.x: machine-checked properties such as no stuck states and no unreachable endings.
  Issue: [issue 18](https://github.com/irvan-putra/bendang/issues/18).

- **19. Idea, agent-facing tooling.** An eval suite for the agent-facing rules and prompts, a comment policy decision, and a feature map with a small driver CLI so an agent can exercise the running game.
  Issue: [issue 19](https://github.com/irvan-putra/bendang/issues/19).

## How it is built

A single static page (`site/index.html`, with its script in `site/page.js` and its data in `site/page-data.js`) and a headless rules core, split by topic into small files (`site/data-*.js` world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks, `site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order `site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server, no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the internal numbers stay small. The rules, the design settings and the sources behind each card are on the Details page, with their check dates.

## License

Code: AGPL-3.0 (see [LICENSE](LICENSE)). Boundary data: MIT per the [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via Wikipedia's province tables.

---

Built with AI assistance. Not everything by Irvan.
