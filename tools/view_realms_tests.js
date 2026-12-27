#!/usr/bin/env node
// The realms-over-time view's own edges: a realm the record never ends, a site given as a longitude
// and latitude rather than a hex, a page with no border layer loaded, the year the view leaves at
// its own default, and a border layer whose rings a canvas cannot fill.
// Run: node tools/view_realms_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { failureArms, runner } = require("./test_common.js");

const { counts, t, finish } = runner();
const SITE = path.join(__dirname, "..", "site");
const S = (f) => fs.readFileSync(path.join(SITE, f), "utf8");

/**
 * The view as the realms page loads it: the same scripts in the same order, taken from the page
 * itself, then the view. `borders` puts a border layer in the page's place before the view is read,
 * which is how the layer's own answers are driven; leaving it out is a page with no layer at all.
 */
function view(borders) {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const html = S("realms.html");
  const names = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(
    (m) => m[1],
  );
  for (const f of names) {
    if (f === "view-realms.js") break;
    if (f === "data-borders.js") {
      if (borders !== undefined) ctx.BORDERS = borders;
      continue;
    }
    new vm.Script(S(f), { filename: path.join(SITE, f) }).runInContext(ctx);
  }
  new vm.Script(S("view-realms.js"), {
    filename: path.join(SITE, "view-realms.js"),
  }).runInContext(ctx);
  return ctx;
}

/** A canvas that records what it was asked to draw, and answers the calls the view makes. */
function canvas() {
  const calls = [];
  const ctx = {
    calls,
    save: () => calls.push(["save"]),
    restore: () => calls.push(["restore"]),
    beginPath: () => calls.push(["beginPath"]),
    closePath: () => calls.push(["closePath"]),
    moveTo: (x, y) => calls.push(["moveTo", x, y]),
    lineTo: (x, y) => calls.push(["lineTo", x, y]),
    fill: (r) => calls.push(["fill", r]),
    stroke: () => calls.push(["stroke"]),
    setTransform: () => calls.push(["setTransform"]),
    clearRect: () => calls.push(["clearRect"]),
    fillRect: () => calls.push(["fillRect"]),
    setLineDash: () => calls.push(["setLineDash"]),
    fillText: (t) => calls.push(["fillText", t]),
    strokeText: (t) => calls.push(["strokeText", t]),
    arc: () => calls.push(["arc"]),
    measureText: (t) => ({ width: String(t).length * 6 }),
  };
  return ctx;
}

const xy = (lon, lat) => [lon, lat];
/** A name the view keeps in a const, which a vm context does not put on its global. */
const get = (ctx, name) => vm.runInContext(name, ctx);
const json = (x) => JSON.stringify(x);

(async () => {
  await t("a realm the record never ends still stands", () => {
    const v = view();
    const at = (K, y) => v.realmStateAt(K, y);
    const open = { id: "x", year: 1500, cities: [], sites: {} };
    assert.strictEqual(
      json(at(open, 1600)),
      json({ own: true, since: 1500, until: null, into: null }),
      "a realm with no end stands at any year after its start",
    );
    assert.strictEqual(at(open, 1400).own, false, "and not before it");
    const ended = {
      id: "y",
      year: 1000,
      end: { y: 1500 },
      succ: [{ y: 1500, name: "the next line" }],
      cities: [],
      sites: {},
    };
    assert.strictEqual(
      at(ended, 1499).own,
      true,
      "a realm with an end stands before it",
    );
    const after = at(ended, 1500);
    assert.strictEqual(after.own, false, "and not at it");
    assert.strictEqual(after.until, 1500, "the year it ends is carried");
    assert.strictEqual(
      after.into,
      "the next line",
      "with the line that holds its sites",
    );
  });

  await t(
    "a site given as a longitude and latitude is drawn where it says",
    () => {
      const v = view();
      const realms = get(v, "KINGDOMS");
      realms.push({
        id: "probe",
        name: "Probe",
        year: 1000,
        color: "#000",
        cap: "Probe",
        hex: null,
        cities: ["Nowhere"],
        sites: { Nowhere: [110.5, -7.5] },
      });
      const rows = v.realmSitesAt(1100).filter((r) => r.name === "Nowhere");
      const box = v.realmSiteBounds();
      realms.pop();
      assert.ok(
        box.x0 <= 110.5 && 110.5 <= box.x1 && box.y0 <= -7.5 && -7.5 <= box.y1,
        "the frame the sites fill holds that site too",
      );
      assert.strictEqual(rows.length, 1, "the site is listed once");
      assert.strictEqual(rows[0].lon, 110.5, "at the longitude it gives");
      assert.strictEqual(rows[0].lat, -7.5, "and the latitude");
    },
  );

  await t("a page with no border layer draws none of it", () => {
    const v = view();
    assert.strictEqual(
      json(v.politiesHereIndex()),
      "[]",
      "no layer, no polities",
    );
    assert.strictEqual(json(v.politiesHere(1200)), "[]", "for any year");
    assert.strictEqual(
      json(v.borderPolitiesAt(1200)),
      "[]",
      "and none to draw",
    );
    const wrong = view({ polities: "not a list" });
    assert.strictEqual(
      json(wrong.borderPolitiesAt(1200)),
      "[]",
      "a layer that is not a list of polities is no layer",
    );
    const ctx = canvas();
    assert.strictEqual(
      wrong.drawBorders(ctx, xy, 1200),
      0,
      "and nothing is drawn on the canvas",
    );
    assert.deepStrictEqual(ctx.calls, [], "the canvas is left alone");
  });

  await t("the view's own last year is the default frame", () => {
    const v = view();
    assert.strictEqual(
      json(v.realmViewBounds(null)),
      json(v.realmViewBounds(get(v, "REALM_VIEW_TO"))),
      "no year asked is the view's last year",
    );
    const b = v.realmViewBounds(null);
    assert.ok(b.y0 < b.y1, "the frame has room above its topmost name");
  });

  await t(
    "a ring a canvas cannot fill is left out, and the rest is drawn",
    () => {
      const v = view({
        polities: [
          [
            "Short",
            1000,
            1500,
            [
              [
                [100, -6],
                [101, -6],
              ],
            ],
          ],
          [
            "Good",
            1000,
            1500,
            [
              [
                [100, -6],
                [101, -6],
                [101, -7],
              ],
            ],
          ],
        ],
      });
      assert.strictEqual(
        v.politiesHere(1200).length,
        2,
        "both polities are here",
      );
      const ctx = canvas();
      const drawn = v.drawBorders(ctx, xy, 1200);
      assert.strictEqual(drawn, 2, "the view reports both");
      const fills = ctx.calls.filter((c) => c[0] === "fill");
      assert.strictEqual(
        fills.length,
        1,
        "but only the ring with three points is filled",
      );
      assert.strictEqual(fills[0][1], "nonzero", "with the canvas's own rule");
      assert.strictEqual(
        v.polityLabelPoint(
          [
            "Short",
            1000,
            1500,
            [
              [
                [100, -6],
                [101, -6],
              ],
            ],
          ],
          xy,
        ),
        null,
        "and a polity whose rings are all too short has no place for a name",
      );
    },
  );

  await t(
    "the first year the source covers a capital is the year it says",
    () => {
      const v = view({
        polities: [
          [
            "Wide",
            900,
            2000,
            [
              [
                [90, -15],
                [150, -15],
                [150, 12],
                [90, 12],
              ],
            ],
          ],
        ],
      });
      const K = get(v, "KINGDOMS").find((k) => k.hex != null);
      assert.ok(K, "a realm with a capital is in the data");
      assert.strictEqual(
        v.realmFirstCovered(K, 1000),
        1000,
        "a capital the source covers is covered at once",
      );
      assert.strictEqual(
        v.realmFirstCovered(K, 500),
        900,
        "and a year before the source's first row is answered with that row",
      );
      const late = view({
        polities: [
          [
            "Late",
            2100,
            2300,
            [
              [
                [90, -15],
                [150, -15],
                [150, 12],
                [90, 12],
              ],
            ],
          ],
        ],
      });
      const open = { id: "open", year: 500, hex: K.hex };
      assert.strictEqual(
        late.realmFirstCovered(open, 2000),
        null,
        "a realm with no end is looked for only as far as the view's own last year",
      );
      const ended = { id: "ended", year: 600, end: { y: 800 }, hex: K.hex };
      assert.strictEqual(
        v.realmFirstCovered(ended, 500),
        null,
        "a realm that ends before the source's first row is never covered",
      );
      const noHex = { id: "nohex", year: 1000, cities: [], sites: {} };
      assert.strictEqual(
        v.realmCoveredAt(noHex, 1200),
        false,
        "a realm with no capital has nothing covered",
      );
      assert.strictEqual(
        v.realmFirstCovered(noHex, 1000),
        null,
        "and no first year either",
      );
    },
  );

  await t("a realm with no capital sits on no hex and seeds nothing", () => {
    const v = view();
    const withHex = get(v, "KINGDOMS").find((k) => k.hex != null);
    assert.strictEqual(
      v.realmHexIndex(withHex),
      withHex.hex,
      "a realm with a capital sits on that capital's own hex",
    );
    assert.strictEqual(
      v.realmHexIndex({ id: "nohex", hex: null }),
      -1,
      "a realm with no capital sits on no hex",
    );
    assert.strictEqual(
      json(v.simSeeds({ id: "bare" })),
      "[]",
      "a realm with no sites seeds nothing",
    );
    assert.strictEqual(
      json(v.simSeeds({ id: "odd", sites: { Somewhere: "not a site" } })),
      "[]",
      "and a site that is neither a hex nor a point is passed over",
    );
    assert.strictEqual(
      json(v.simulatedHexes({ id: "bare" }, new Set())),
      "[]",
      "so it holds no ground",
    );
  });

  await t("a page that cannot measure its canvas still draws it", () => {
    const v = view({
      polities: [
        [
          "Short",
          1000,
          1500,
          [
            [
              [100, -6],
              [101, -6],
            ],
          ],
        ],
      ],
    });
    const box = (width) => ({
      clientWidth: width,
      style: {},
      width: 0,
      height: 0,
      getContext: () => canvas(),
    });
    v.window = { devicePixelRatio: 2 };
    const measured = box(500);
    v.drawRealms(measured, 1200);
    assert.strictEqual(
      measured.width,
      1000,
      "a box it can measure is drawn at its own width, doubled for the device",
    );
    assert.ok(measured.height > 0, "the canvas is given a height");
    assert.ok(
      /px$/.test(measured.style.height),
      "and the height it is shown at is set on the element",
    );
    const unmeasured = box(0);
    v.drawRealms(unmeasured, 1200);
    assert.strictEqual(
      unmeasured.width,
      2000,
      "a box that cannot be measured falls back to a thousand, doubled",
    );
    v.window = {};
    const plain = box(500);
    v.drawRealms(plain, 1200);
    assert.strictEqual(
      plain.width,
      500,
      "a device with no ratio is drawn at 1",
    );
    v.window = { devicePixelRatio: 4 };
    const dense = box(500);
    v.drawRealms(dense, 1200);
    assert.strictEqual(
      dense.width,
      1500,
      "and a very dense one is held at three",
    );
  });

  await failureArms(t, counts);

  finish();
})();
