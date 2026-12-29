#!/usr/bin/env python3
"""Auto-play bendang many times and report balance numbers.

It drives the real game in headless Chrome (no re-implementation of the rules), with a seeded
random number generator so a run can be repeated, and with a few knobs patched in from outside
so the game file itself is never changed.

Needs: Python 3, Google Chrome (or Chromium), and `pip install websocket-client`.

Run a batch (writes JSON):
  python3 tools/balance_sim.py run --out /tmp/base.json --games 4 --until 1650 --label base
  python3 tools/balance_sim.py run --out /tmp/up10.json --games 4 --until 1650 --label upkeep0.10 \
    --upkeep-early 0.10
Read one or more batches:
  python3 tools/balance_sim.py report /tmp/base.json /tmp/up10.json

Knobs (all default to the game's own numbers, so no knob means "as shipped"):
  --upkeep-early X   money per person per turn in the early age (shipped: 0.15)
  --eat-early X      food per person per turn in the early age (shipped: 0.45)
  --voyage-pay X     multiplier on documented voyage pay (shipped: 1)
Policies: random (any open button), first (the first-listed button, the documented course),
last (the last-listed button, usually the decline).
"""

import argparse
import json
import os
import shutil
import statistics
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import websocket  # pip install websocket-client

SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")

PLAY_JS = r"""
(async (cfg) => {
  let a = cfg.seed >>> 0;
  Math.random = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  if (!window.__V0) window.__V0 = JSON.stringify(VOYAGES);
  const V = JSON.parse(window.__V0 || "{}");
  for (const k in V) {
    if (!window.VOYAGES || !VOYAGES[k]) continue;
    VOYAGES[k].forEach((v, i) => {
      // One figure per voyage now, scaled by the sweep's own factor: the pair it used to be
      // was the storm roll's range, and that roll is gone.
      v.pay = Math.round(V[k][i].pay * cfg.voyagePay);
    });
  }
  // The population curve (#96): the game ships a value and the sweep sets it from outside, so no
  // run edits the game between batches.
  if (typeof setPopCurve === "function") setPopCurve(cfg.popCurve);
  const origSinks = window.sinksNow,
    origEat = window.eatNow;
  window.sinksNow = function () {
    const s = origSinks();
    if (G.era === "early") {
      const pop = G.cities.reduce((x, c) => x + c.pop, 0);
      s.up += (cfg.upkeepEarly - 0.15) * pop;
    }
    return s;
  };
  window.eatNow = function () {
    let e = origEat();
    if (G.era === "early") {
      const pop = G.cities.reduce((x, c) => x + c.pop, 0);
      e += (cfg.eatEarly - 0.45) * pop;
    }
    return e;
  };
  const link = [...document.querySelectorAll("a")].find((x) => x.textContent === cfg.realm);
  if (!link) return { error: "no realm " + cfg.realm };
  link.click();
  await new Promise((r) => setTimeout(r, 300));
  // The realm link opens the first view: a picture of the realm at its peak, with its own button,
  // and the rules held still while it is up. Play begins only when that button is pressed (#108).
  // Without this the loop below found no card and no advance button, recorded the panel's state,
  // and reported it as a played game.
  const go = document.getElementById("firstview-start");
  if (go) {
    go.click();
    await new Promise((r) => setTimeout(r, 300));
  }
  const t0 = G.t;
  const snap = () => ({
    t: +G.t.toFixed(1),
    era: G.era,
    gold: Math.round(G.gold),
    food: Math.round(G.food),
    prod: Math.round(G.prod),
    tech: Math.round(G.tech),
    str: Math.round(G.str),
    happy: Math.round(G.happy),
    cities: G.cities.length,
  });
  const out = {
    realm: cfg.realm,
    seed: cfg.seed,
    policy: cfg.policy,
    curve: typeof POP_CURVE === "number" ? POP_CURVE : null,
    snaps: {},
    gates: {},
    cards: 0,
  };
  const marks = [1602, 1950, 2023];
  let guard = 0;
  while (guard++ < 12000) {
    const t = G.t;
    for (const m of marks) if (t >= m && !out.snaps[m]) out.snaps[m] = snap();
    if (t >= cfg.until) break;
    if (G.pending) {
      out.cards++;
      const opts = G.pending.opts;
      const open = [];
      // A card's options are rows (button.row) carrying the option's own label in data-label, which
      // the page sets for exactly this: the row's words are split across two lines and a gated row
      // adds its reason, so the visible text no longer starts with the option (#108).
      const rows = [...document.querySelectorAll("button.row")];
      opts.forEach((o, i) => {
        const label = realText(o[0]);
        const b = rows.find((x) => (x.dataset.label || "").startsWith(label));
        if (!b) return;
        const key = o[0].replace(/\s*\(.*$/, "");
        if (o[2] || /costs \d+ more money/.test(b.dataset.label || "")) {
          const g = (out.gates[key] = out.gates[key] || { offered: 0, disabled: 0, soft: 0 });
          g.offered++;
          if (b.disabled) g.disabled++;
          if (/costs \d+ more money/.test(b.dataset.label || "")) g.soft++;
        }
        if (!b.disabled) open.push([i, b]);
      });
      if (!open.length) {
        out.stuck = snap();
        break;
      }
      let pick;
      if (cfg.policy === "first") pick = open.slice().sort((x, y) => x[0] - y[0])[0];
      else if (cfg.policy === "last") pick = open.slice().sort((x, y) => y[0] - x[0])[0];
      else pick = open[Math.floor(Math.random() * open.length)];
      pick[1].click();
      await new Promise((r) => setTimeout(r, 3));
      continue;
    }
    const findAdvance = () =>
      [...document.querySelectorAll("button")].find((b) =>
        /Approve Budget|^Advance$|Advance in small|Advance a day/.test(b.textContent),
      );
    let ob = findAdvance();
    if (!ob) {
      // The bar is drawn on the page's own frame, so a first miss is not an ending: wait for it.
      // A game that never draws one was never played, and says so instead of writing its start
      // state out as a result (#108).
      for (let w = 0; w < 100 && !ob && !G.pending; w++) {
        await new Promise((r) => setTimeout(r, 50));
        ob = findAdvance();
      }
      if (!ob && !G.pending) {
        out.stalled = snap();
        break;
      }
      continue;
    }
    ob.click();
    await new Promise((r) => setTimeout(r, 3));
  }
  out.final = snap();
  out.advanced = G.t > t0;
  return out;
})(%s);
"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def serve(port):
    srv = ThreadingHTTPServer(("127.0.0.1", port), partial(Quiet, directory=SITE))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class Chrome:
    def __init__(self, port):
        exe = next(
            (
                shutil.which(x)
                for x in ("google-chrome", "chromium", "chromium-browser")
                if shutil.which(x)
            ),
            None,
        )
        if not exe:
            sys.exit("Chrome or Chromium not found")
        self.dir = tempfile.mkdtemp()
        self.p = subprocess.Popen(
            [
                exe,
                "--headless=new",
                "--no-sandbox",
                "--disable-gpu",
                f"--remote-debugging-port={port}",
                f"--user-data-dir={self.dir}",
                "--window-size=411,900",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        tabs = None
        for _ in range(50):
            try:
                tabs = json.load(
                    urllib.request.urlopen(f"http://127.0.0.1:{port}/json")
                )
                break
            except Exception:
                time.sleep(0.2)
        if tabs is None:
            raise RuntimeError("Chrome did not open a debugging port")
        self.ws = websocket.create_connection(
            next(t for t in tabs if t["type"] == "page")["webSocketDebuggerUrl"],
            timeout=300,
        )
        self.i = 0

    def call(self, method, **params):
        self.i += 1
        self.ws.send(json.dumps({"id": self.i, "method": method, "params": params}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("id") == self.i:
                return m

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        self.p.kill()
        shutil.rmtree(self.dir, ignore_errors=True)


def worker(args, http_port, wid, jobs):
    ch = Chrome(9400 + wid)
    res = []
    try:
        ch.call(
            "Emulation.setDeviceMetricsOverride",
            width=411,
            height=900,
            deviceScaleFactor=1,
            mobile=True,
        )
        for realm, seed, policy in jobs:
            ch.call("Page.navigate", url=f"http://127.0.0.1:{http_port}/index.html")
            time.sleep(0.8)
            ch.call(
                "Runtime.evaluate", expression="localStorage.clear()"
            )  # the game autosaves; start every run from the picker
            ch.call("Page.navigate", url=f"http://127.0.0.1:{http_port}/index.html")
            time.sleep(0.8)
            cfg = dict(
                realm=realm,
                seed=seed,
                policy=policy,
                until=args.until,
                upkeepEarly=args.upkeep_early,
                eatEarly=args.eat_early,
                voyagePay=args.voyage_pay,
                popCurve=args.pop_curve,
            )
            r = ch.call(
                "Runtime.evaluate",
                expression=PLAY_JS % json.dumps(cfg),
                awaitPromise=True,
                returnByValue=True,
            )
            v = r.get("result", {}).get("result", {}).get("value")
            if v:
                v["label"] = args.label
                res.append(v)
            else:
                res.append(
                    {
                        "realm": realm,
                        "seed": seed,
                        "error": json.dumps(r)[:200],
                        "label": args.label,
                    }
                )
            print(".", end="", flush=True)
    finally:
        ch.close()
    return res


def run(args):
    http_port = 8790
    serve(http_port)
    ch = Chrome(9399)
    names = json.loads(
        ch.call("Page.navigate", url=f"http://127.0.0.1:{http_port}/index.html")
        and (
            time.sleep(1.5)
            or json.dumps(
                ch.call(
                    "Runtime.evaluate",
                    expression="JSON.stringify(KINGDOMS.map(k=>k.name))",
                    returnByValue=True,
                )["result"]["result"]["value"]
            )
        )
    )
    names = json.loads(names) if isinstance(names, str) else names
    ch.close()
    # The realm names are the picker's own, so a name that matches nothing is a mistake worth
    # stopping for: it used to write a batch of 0 games and exit 0 (#108).
    unknown = [n for n in (args.realm or []) if n not in names]
    if unknown:
        sys.exit(
            "no realm named "
            + ", ".join(unknown)
            + "; the realms are "
            + ", ".join(names)
        )
    realms = [n for n in names if not args.realm or n in args.realm]
    policies = args.policy.split(",")
    jobs = [
        (r, 1000 + s, p) for r in realms for p in policies for s in range(args.games)
    ]
    chunks = [jobs[i :: args.workers] for i in range(args.workers)]
    with ThreadPoolExecutor(args.workers) as ex:
        parts = list(
            ex.map(lambda x: worker(args, http_port, x[0], x[1]), enumerate(chunks))
        )
    allres = [r for p in parts for r in p]
    json.dump(allres, open(args.out, "w"), indent=1)
    print(f"\n{len(allres)} games -> {args.out}")
    # A batch in which no game played a turn is not a result: it is a harness that never entered
    # play, which is what #108 was. The file is written first so the state it stopped in can be
    # read, and the exit code is what a caller and CI see.
    if not any(r.get("advanced") for r in allres):
        print(
            f"no game advanced: {len(allres)} game(s) written to {args.out}, "
            "none of them played a turn"
        )
        sys.exit(1)


def stuck_game(r):
    return "stuck" in r or "noadvance" in r


def q(xs, p):
    xs = sorted(xs)
    k = (len(xs) - 1) * p
    lo = int(k)
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (k - lo)


def report(args):
    for f in args.files:
        rs = json.load(open(f))
        ok = [r for r in rs if "snaps" in r]
        print(
            f"\n=== {f}  label={rs[0].get('label') if rs else ''}  games={len(ok)} "
            f"(errors {len(rs) - len(ok)})"
        )
        print(
            "Treasury at 1602 by realm (min / median / max), food and tech medians, stuck games:"
        )
        for realm in sorted({r["realm"] for r in ok}):
            g = [r for r in ok if r["realm"] == realm and "1602" in r["snaps"]]
            if not g:
                print(f"  {realm:18} no run reached 1602")
                continue
            gold = [r["snaps"]["1602"]["gold"] for r in g]
            print(
                f"  {realm:18} n={len(g):2} Treasury {min(gold):4} / "
                f"{statistics.median(gold):6.1f} / {max(gold):4}   food "
                f"{statistics.median([r['snaps']['1602']['food'] for r in g]):5.1f}  tech "
                f"{statistics.median([r['snaps']['1602']['tech'] for r in g]):5.1f}  stuck "
                f"{sum(1 for r in ok if r['realm'] == realm and stuck_game(r))}"
            )
        allg = [r["snaps"]["1602"]["gold"] for r in ok if "1602" in r["snaps"]]
        if allg:
            print(
                f"  ALL: Treasury p10 {q(allg, 0.1):.0f}, median {q(allg, 0.5):.0f}, "
                f"p90 {q(allg, 0.9):.0f}, max {max(allg)}  (mean {statistics.mean(allg):.1f}; "
                "compare mean with the median and p90)"
            )
        hp = [r["snaps"]["1602"]["happy"] for r in ok if "1602" in r["snaps"]]
        if hp:
            print(
                f"  happy at 1602: p10 {q(hp, 0.1):.0f}, median {q(hp, 0.5):.0f}, "
                f"p90 {q(hp, 0.9):.0f}"
            )
        for m in ("1950", "2023"):
            g = [r["snaps"][m] for r in ok if m in r["snaps"]]
            if g:
                print(
                    f"  at {m}: n={len(g)} Treasury median "
                    f"{statistics.median([x['gold'] for x in g]):.0f}, food "
                    f"{statistics.median([x['food'] for x in g]):.0f}, tech "
                    f"{statistics.median([x['tech'] for x in g]):.0f}, happy "
                    f"{statistics.median([x['happy'] for x in g]):.0f}"
                )
        gates = {}
        for r in ok:
            for k, v in r["gates"].items():
                a = gates.setdefault(k, [0, 0, 0])
                a[0] += v["offered"]
                a[1] += v["disabled"]
                a[2] += v["soft"]
        if gates:
            print(
                "Gate reachability (share of offers where the button was closed, strict, "
                "or carried the extra cost, soft):"
            )
            for k, (o, d, s) in sorted(gates.items(), key=lambda kv: -kv[1][0]):
                print(
                    f"  {k[:46]:46} offered {o:3}  closed {100 * d / o:3.0f}%  "
                    f"extra-cost {100 * s / o:3.0f}%"
                )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    r = sp.add_parser("run")
    r.add_argument("--out", required=True)
    r.add_argument("--games", type=int, default=4)
    r.add_argument("--until", type=float, default=1650)
    r.add_argument("--policy", default="random")
    r.add_argument("--realm", action="append")
    r.add_argument("--workers", type=int, default=2)
    r.add_argument("--label", default="")
    r.add_argument("--upkeep-early", type=float, default=0.15)
    r.add_argument("--eat-early", type=float, default=0.45)
    r.add_argument("--voyage-pay", type=float, default=1.0)
    r.add_argument("--pop-curve", type=float, default=0.5)
    p = sp.add_parser("report")
    p.add_argument("files", nargs="+")
    a = ap.parse_args()
    run(a) if a.cmd == "run" else report(a)
