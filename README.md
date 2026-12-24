# bendang

Indonesia as a Civilization-style strategy game, built from public data. You start
a realm at a documented time and place and you do not command it: the game moves on
its own and stops at a card when something happens.

**[Play](https://vanipy.com/bendang/)** · [Details](https://vanipy.com/bendang/details/) · [Roadmap](https://github.com/users/irvan-putra/projects/1)

The roadmap is the [Bendang roadmap board](https://github.com/users/irvan-putra/projects/1),
one item per issue, and each issue holds the detail. Status lives on the board, not here.

- The game is `site/`: one static page (`site/index.html`, `site/page.js`, its data in
  `site/page-data.js`) and the rules core it loads, which also runs in Node for the
  tests and the balance runs.
- The notes are `site/notes/`, published at
  [vanipy.com/bendang/notes](https://vanipy.com/bendang/notes/).
- The docs are `docs/`: the notices, the design records and the checks, in
  [docs/checks.md](docs/checks.md).
- The scripts are `tools/`, the Python tests `tests_py/`, and `mise run check` runs
  every check in the order [docs/checks.md](docs/checks.md) lists.

## Licence

Code: AGPL-3.0, in [LICENSE](LICENSE). Data keeps its own licences, listed item by item
in the [Credits](https://vanipy.com/bendang/details/#credits) section of the Details page.

## AI

Built with AI assistance, at Irvan's direction. He has not reviewed everything here:
[AI-DECLARATION.md](AI-DECLARATION.md).
