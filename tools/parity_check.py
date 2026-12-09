#!/usr/bin/env python3
"""Check that the browser game and the headless core give identical results for the same seed.

Plays the same seeded games twice: once through the real page in headless Chrome (clicking buttons),
once through site/core.js in Node (tools/core_sim.js). Compares every choice and the final game
state.
  python3 tools/parity_check.py                 # default set of games
  python3 tools/parity_check.py Srivijaya:7:random:1700 Gowa:3:first:1650
Needs: Node, Chrome or Chromium, `pip install websocket-client`.
"""

import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import balance_sim as B

PAGE_JS = r"""
(async (cfg) => {
  let a = cfg.seed >>> 0;
  Math.random = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const link = [...document.querySelectorAll("a")].find((x) => x.textContent === cfg.realm);
  if (!link) return { error: "no realm" };
  link.click();
  await new Promise((r) => setTimeout(r, 200));
  const steps = [];
  let guard = 0;
  while (guard++ < 12000) {
    if (G.t >= cfg.until) break;
    if (G.pending) {
      const opts = G.pending.opts,
        bs = [...document.querySelectorAll("button.primary")],
        open = [];
      opts.forEach((o, i) => {
        const b = bs.find((x) => x.textContent.startsWith(realText(o[0])));
        if (b && !b.disabled) open.push([i, b]);
      });
      if (!open.length) break;
      let p;
      if (cfg.policy === "first") p = open[0];
      else if (cfg.policy === "last") p = open[open.length - 1];
      else p = open[Math.floor(Math.random() * open.length)];
      p[1].click();
      steps.push(p[0]);
      continue;
    }
    if (G.era === "early" || G.era === "colonial") {
      const ec = !expeditionState() && expeditionCard();
      if (ec) {
        G.pending = withReturn(ec.choice);
        gameBar();
        continue;
      }
    }
    const ob = [...document.querySelectorAll("button")].find((b) =>
      /Approve Budget|^Advance$|Advance in small|Advance a day/.test(b.textContent),
    );
    if (!ob) break;
    const t0 = G.t;
    ob.click();
    steps.push("a" + G.t.toFixed(3));
  }
  return {
    steps,
    hash: JSON.stringify(G, (k, v) => (k === "look" || k === "pv" ? undefined : v)),
  };
})(%s);
"""


def main():
    games = sys.argv[1:] or [
        "Srivijaya:7:first:1650",
        "Gowa:3:random:1700",
        "Bali:5:last:1650",
        "Pasai:2:random:1800",
        "Pajajaran:4:first:1650",
        "Medang:9:random:1650",
    ]
    port = 8791
    B.serve(port)
    ch = B.Chrome(9398)
    bad = 0
    try:
        ch.call(
            "Emulation.setDeviceMetricsOverride",
            width=411,
            height=900,
            deviceScaleFactor=1,
            mobile=True,
        )
        for g in games:
            realm, seed, policy, until = g.split(":")
            ch.call("Page.navigate", url=f"http://127.0.0.1:{port}/index.html")
            time.sleep(0.8)
            ch.call("Runtime.evaluate", expression="localStorage.clear()")
            ch.call("Page.navigate", url=f"http://127.0.0.1:{port}/index.html")
            time.sleep(0.8)
            cfg = dict(realm=realm, seed=int(seed), policy=policy, until=float(until))
            r = ch.call(
                "Runtime.evaluate",
                expression=PAGE_JS % json.dumps(cfg),
                awaitPromise=True,
                returnByValue=True,
            )
            page = r["result"]["result"].get("value") or {"error": json.dumps(r)[:300]}
            node = json.loads(
                subprocess.check_output(
                    [
                        "node",
                        os.path.join(os.path.dirname(__file__), "core_sim.js"),
                        "one",
                        realm,
                        seed,
                        policy,
                        until,
                    ]
                )
            )
            ok = page.get("steps") == node.get("steps") and page.get(
                "hash"
            ) == node.get("hash")
            if not ok:
                bad += 1
                ps, ns = page.get("steps") or [], node.get("steps") or []
                d = next(
                    (i for i, (x, y) in enumerate(zip(ps, ns, strict=False)) if x != y),
                    min(len(ps), len(ns)),
                )
                print(
                    "DIFF",
                    g,
                    "first step difference at",
                    d,
                    "page",
                    ps[d : d + 3],
                    "core",
                    ns[d : d + 3],
                    "hash equal:",
                    page.get("hash") == node.get("hash"),
                    page.get("error", ""),
                )
            else:
                print("same", g, len(node["steps"]), "steps, state identical")
    finally:
        ch.close()
    print("PARITY OK" if not bad else f"PARITY FAILED ({bad})")
    sys.exit(1 if bad else 0)


main()
