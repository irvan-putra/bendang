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
  // The realm link opens the first view, and play begins at its own button (#108).
  const go = document.getElementById("firstview-start");
  if (go) {
    go.click();
    await new Promise((r) => setTimeout(r, 200));
  }
  // The loop follows tools/turn_step.js step for step, which is what the core plays: answer a card,
  // then let the turn settle (pressing Advance only when the clock did not move), then open the
  // expedition card where the page offers one, then advance. Anything else is a second copy of the
  // rules, and a second copy is what drifted (#108).
  const steps = [];
  const findAdvance = () =>
    [...document.querySelectorAll("button")].find((b) =>
      /Approve Budget|^Advance$|Advance in small|Advance a day/.test(b.textContent),
    );
  let answered = null;
  let guard = 0;
  while (guard++ < 12000) {
    const t = G.t;
    if (t >= cfg.until) break;
    if (answered != null) {
      // A card was answered on this clock: the turn settles here, and the clock only moves if
      // nothing else opened. That press is not a step of its own.
      if (!G.pending && !G.bOpen && G.t === answered) {
        const adv = findAdvance();
        if (adv) {
          adv.click();
          await new Promise((r) => setTimeout(r, 30));
        }
      }
      answered = null;
      continue;
    }
    if (G.pending) {
      const opts = G.pending.opts,
        rows = [...document.querySelectorAll("button.row")],
        open = [];
      // A card's options are rows carrying the option's label in data-label (#108).
      opts.forEach((o, i) => {
        const b = rows.find((x) =>
          (x.dataset.label || "").startsWith(realText(o[0])),
        );
        if (b && !b.disabled) open.push([i, b]);
      });
      if (!open.length) break;
      let p;
      if (cfg.policy === "first") p = open[0];
      else if (cfg.policy === "last") p = open[open.length - 1];
      else p = open[Math.floor(Math.random() * open.length)];
      p[1].click();
      await new Promise((r) => setTimeout(r, 30));
      steps.push(p[0]);
      answered = t;
      continue;
    }
    // The expedition card is opened before the clock advances, the order stepTurn takes for the
    // core. The page's own button is what opens it: openExpedition() alone leaves the bar undrawn,
    // so the card's rows are not there to answer (#108).
    if (G.era === "early" || G.era === "colonial" || G.fic) {
      const eb = [...document.querySelectorAll("button")].find((b) =>
        /^Outfit an expedition/.test(b.textContent),
      );
      if (eb && !eb.disabled) {
        eb.click();
        await new Promise((r) => setTimeout(r, 30));
        if (G.pending) continue;
      }
    }
    const ob = findAdvance();
    if (!ob) break;
    ob.click();
    await new Promise((r) => setTimeout(r, 30));
    steps.push("a" + G.t.toFixed(3));
  }
  return {
    steps,
    hash: JSON.stringify(G, (k, v) => (k === "look" || k === "pv" ? undefined : v)),
  };
})(%s);
"""


def canon(o):
    """The state with its numbers rounded, for comparing two runs.

    The page and the core sum the same figures in the same order but not always in the same
    chunking - the page's clock can be pressed in smaller steps - so a total can land a few units
    in the last place apart. That is the same state; a different state is a different figure.
    """
    if isinstance(o, float):
        return round(o, 9)
    if isinstance(o, list):
        return [canon(x) for x in o]
    if isinstance(o, dict):
        return {k: canon(v) for k, v in o.items()}
    return o


def main():
    # The realms are the picker's own names: Pasai was in this list and is not a realm the game
    # has, so the core answered "no realm" and the check died on the missing trace.
    games = sys.argv[1:] or [
        "Srivijaya:7:first:1650",
        "Gowa:3:random:1700",
        "Bali:5:last:1650",
        "Pajajaran:4:first:1650",
        "Medang:9:random:1650",
        "Perlak:2:random:1800",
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
            # The state is compared as data, not as text: JSON.stringify keeps the order the keys
            # were inserted in, and a page whose game was started after a first view holds the same
            # fields in a different order than the core's (a difference in the record's shape, not
            # in the game). Comparing the parsed objects is what "the same state" means.
            # Compared as canonical text, not as parsed objects: a NaN in the state is never
            # equal to itself in Python, so two identical states read as different ones.
            same_state = json.dumps(
                canon(json.loads(page.get("hash") or "{}")), sort_keys=True
            ) == json.dumps(canon(json.loads(node.get("hash") or "{}")), sort_keys=True)
            ok = page.get("steps") == node.get("steps") and same_state
            if node.get("error"):
                bad += 1
                print("ERROR", g, "the core could not play it:", node["error"])
                continue
            if not ok:
                bad += 1
                ps, ns = page.get("steps") or [], node.get("steps") or []
                d = next(
                    (i for i, (x, y) in enumerate(zip(ps, ns, strict=False)) if x != y),
                    min(len(ps), len(ns)),
                )
                pa, na = (
                    json.loads(page.get("hash") or "{}"),
                    json.loads(node.get("hash") or "{}"),
                )
                open("/tmp/pa.json", "w").write(json.dumps(pa, sort_keys=True))
                open("/tmp/na.json", "w").write(json.dumps(na, sort_keys=True))
                moved = [
                    k
                    for k in sorted(set(pa) | set(na))
                    if json.dumps(pa.get(k), sort_keys=True)
                    != json.dumps(na.get(k), sort_keys=True)
                ]
                print(
                    "DIFF",
                    g,
                    "first step difference at",
                    d,
                    "page",
                    ps[d : d + 3],
                    "core",
                    ns[d : d + 3],
                    "state equal:",
                    same_state,
                    "fields:",
                    moved[:6],
                    "values:",
                    [
                        (k, pa.get(k), na.get(k))
                        for k in moved[:3]
                        if not isinstance(pa.get(k), (dict, list))
                    ],
                    "lens:",
                    (
                        len(json.dumps(pa, sort_keys=True)),
                        len(json.dumps(na, sort_keys=True)),
                    ),
                    page.get("error", ""),
                )
            else:
                print("same", g, len(node.get("steps") or []), "steps, state identical")
    finally:
        ch.close()
    print("PARITY OK" if not bad else f"PARITY FAILED ({bad})")
    sys.exit(1 if bad else 0)


main()
