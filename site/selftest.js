// bendang rules core: events, self-test: the headless self-test. Pure move, no behavior change.
function selfTest() {
  const out = {
    version: UI.version,
    generatedAt: new Date().toISOString(),
    static: [],
    dynamic: [],
    ok: true,
  };
  const sets = noteSets();
  const re = /^~?(?:(\d{1,2}) ([A-Z][a-z]{2,8}) |[A-Z][a-z]+ )?(\d{3,4})\b/;
  for (const st of sets) {
    const mm = st[2].match(re);
    if (!mm) {
      const dec = st[2].match(/(?<!\d)(\d{4})s\b/);
      if (dec && Math.abs(+dec[1] + 5 - st[1]) <= 6) continue;
      out.static.push({
        src: st[0],
        issue: "no leading year",
        text: st[2].slice(0, 80),
      });
      continue;
    }
    const yr = +mm[3];
    if (Math.abs(yr - st[1]) > 1) {
      out.static.push({
        src: st[0],
        issue: "year mismatch",
        stated: yr,
        dateT: +st[1].toFixed(2),
        text: st[2].slice(0, 80),
      });
      continue;
    }
    if (mm[1]) {
      const mi = MON.indexOf(mm[2]);
      if (mi >= 0) {
        const tt = dateT(yr, mi + 1, +mm[1]);
        if (Math.abs(tt - st[1]) > 0.01)
          out.static.push({
            src: st[0],
            issue: "date mismatch",
            stated: mm[1] + " " + mm[2] + " " + yr,
            dateT: +st[1].toFixed(3),
            text: st[2].slice(0, 80),
          });
      }
    }
  }
  for (const mk of MARKS) {
    const my = mk[0].match(/(\d{3,4})$/);
    if (my && Math.abs(+my[1] - mk[2]) > 1)
      out.static.push({
        src: "mark:" + mk[0],
        issue: "year mismatch",
        stated: +my[1],
        dateT: +mk[2].toFixed(2),
        text: mk[0],
      });
  }
  for (let i = 0; i < KINGDOMS.length; i++) {
    const k = KINGDOMS[i];
    if (k.nostart) continue;
    const rec = { realm: k.name, start: k.year, ok: true, issues: [] };
    try {
      startGame(i);
      fogEnsure();
      if (G.cities[0].hex != null && !fogKnown(G.cities[0].hex)) {
        rec.ok = false;
        rec.issues.push("fog: the first town is not Known");
      }
      const seenBefore = {};
      let n = 0,
        guard = 0;
      while (G.on && !G.realmEnded && G.t < 2027 && n < 3000) {
        const t0 = G.t;
        endTurn();
        n++;
        if (G.t < t0) {
          rec.ok = false;
          rec.issues.push(
            "clock moved backward: " + t0.toFixed(4) + " -> " + G.t.toFixed(4),
          );
          break;
        }
        if (G.t === t0) {
          guard++;
          if (guard > 5) {
            rec.ok = false;
            rec.issues.push("clock stalled at " + G.t.toFixed(4));
            break;
          }
        } else guard = 0;
        for (const s of G.seen || []) {
          if (seenBefore[s]) continue;
          seenBefore[s] = 1;
          for (const st of sets) {
            if (st[2] === s && G.t < st[1] - 0.001) {
              rec.ok = false;
              rec.issues.push(
                "note fired early at " +
                  G.t.toFixed(3) +
                  " < " +
                  st[1].toFixed(3) +
                  ": " +
                  s.slice(0, 60),
              );
            }
          }
        }
        if (G.policyCard) {
          G.policyCard = null;
          G.pending = null;
        }
      }
      rec.turns = n;
      rec.endT = +G.t.toFixed(2);
      if (!G.fogEnd) {
        rec.ok = false;
        rec.issues.push("fog: never lifted by " + G.t.toFixed(2));
      }
      if (G.on && !G.realmEnded && !(G.t >= 2026)) {
        rec.ok = false;
        rec.issues.push(
          "stopped at " + G.t.toFixed(2) + " after " + n + " turns",
        );
      }
    } catch (e) {
      rec.ok = false;
      rec.issues.push("exception: " + (e && e.message));
    }
    out.dynamic.push(rec);
  }
  // Claims: every claim is a documented on-map site of another realm, and pressing is
  // deterministic (backlog item 8, Irvan's picks 4 Dec).
  try {
    for (let ki = 0; ki < KINGDOMS.length; ki++) {
      if (KINGDOMS[ki].nostart) continue;
      startGame(ki);
      G.era = "modern";
      G.t = 2000;
      const own = KINGDOMS[ki];
      for (const cl of claimList()) {
        if (cl.realm === own.name) {
          out.ok = false;
          out.static.push({
            src: "claims",
            issue: "own-realm claim",
            text: cl.key,
          });
        }
        if (!HEXES[cl.hex]) {
          out.ok = false;
          out.static.push({ src: "claims", issue: "bad hex", text: cl.key });
        }
        if (claimHold(cl) !== claimHold(cl)) {
          out.ok = false;
          out.static.push({
            src: "claims",
            issue: "hold not deterministic",
            text: cl.key,
          });
        }
      }
      if (claimList().length && !END_GATES.arch.fn()) {
        out.ok = false;
        out.static.push({
          src: "claims",
          issue: "arch ending open with claims unheld",
          text: own.name,
        });
      }
    }
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "claims",
      issue: "exception: " + (e && e.message),
      text: "",
    });
  }
  // Rivals: documented only (backlog item 10, Irvan's picks 4 Dec).
  try {
    for (let ki = 0; ki < KINGDOMS.length; ki++) {
      if (KINGDOMS[ki].nostart) continue;
      startGame(ki);
      for (const t of [700, 1000, 1300, 1500, 1700, 1900]) {
        G.t = t;
        G.era = t >= 1602 ? "colonial" : "early";
        for (const rv of rivalList())
          if (rv.realm === KINGDOMS[ki].name) {
            out.ok = false;
            out.static.push({
              src: "rivals",
              issue: "own-realm rival",
              text: rv.realm,
            });
          }
        for (const K2 of KINGDOMS) {
          const f = rivalFactor(K2);
          if (!(f >= RIVAL_FADE_MIN - 1e-9 && f <= RIVAL_HEIGHT_X + 1e-9)) {
            out.ok = false;
            out.static.push({
              src: "rivals",
              issue: "factor out of range",
              text: K2.name + " " + f,
            });
          }
        }
      }
    }
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "rivals",
      issue: "exception: " + (e && e.message),
      text: "",
    });
  }
  // Rival towns and conflict cards (follow-up to rivals, Irvan's 4 Dec 12:33 directions).
  try {
    startGame(
      KINGDOMS.findIndex((k) =>
        k.name === "Majapahit" || k.nostart ? false : true,
      ),
    );
    G.era = "early";
    G.t = 1400;
    const rl = rivalList(),
      caps = new Set(rl.map((r) => r.realm));
    if (!(rl.length > caps.size)) {
      out.ok = false;
      out.static.push({
        src: "rivals",
        issue: "only capitals",
        text: rl.length + "",
      });
    }
    for (const K2 of KINGDOMS)
      for (const nm of K2.cities || []) {
        if (nm !== K2.cap && SITE_DOC[nm] == null) {
          out.ok = false;
          out.static.push({
            src: "rivals",
            issue: "no first mention",
            text: K2.name + " " + nm,
          });
        }
      }
    for (const [nm, w] of Object.entries(RIVAL_HEIGHT))
      if (!(w[1] > w[0])) {
        out.ok = false;
        out.static.push({
          src: "rivals",
          issue: "bad height window",
          text: nm,
        });
      }
    for (const id of [
      "ba1343",
      "go1541",
      "go1621",
      "go1641",
      "te1575",
      "te1606",
      "ba1645",
      "sr1025",
      "pa1527",
      "sr1275",
    ]) {
      const c = REALM_CARDS.find((x) => x.id === id),
        K2 = c && KINGDOMS.find((k) => k.name === c.realm);
      if (
        !c ||
        !K2 ||
        K2.nostart ||
        c.opts.length !== 2 ||
        !/\d money|strength|happy/.test(c.text + c.opts[0].label) ||
        c.y < K2.year ||
        (K2.end && c.y >= K2.end.y)
      ) {
        out.ok = false;
        out.static.push({
          src: "rivals",
          issue: "bad conflict card",
          text: id,
        });
      }
    }
    for (const c2 of REALM_CARDS)
      if (c2.opts.every((o) => o.gate)) {
        out.ok = false;
        out.static.push({
          src: "rivals",
          issue: "no open option",
          text: c2.id,
        });
      }
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "rivals",
      issue: "exception: " + (e && e.message),
      text: "",
    });
  }
  // Fertility decline: towns above the eased cap shrink by one per decade mark, never below 2.
  try {
    startGame(KINGDOMS.findIndex((k) => !k.nostart));
    G.fic = true;
    G.era = "modern";
    const c0 = G.cities[0];
    c0.pop = 12;
    G.t = 2030;
    fertilityStep();
    G.t = 2091;
    G.fertMark = null;
    G.exNote = "";
    fertilityStep();
    if (c0.pop !== 11 || capOf(c0) > 12 * depopNow() + 1e-9) {
      out.ok = false;
      out.static.push({
        src: "fertility",
        issue: "no shrink",
        text: c0.pop + " " + capOf(c0),
      });
    }
    const p1 = c0.pop;
    fertilityStep();
    if (c0.pop !== p1) {
      out.ok = false;
      out.static.push({
        src: "fertility",
        issue: "twice in a decade",
        text: "",
      });
    }
    c0.pop = 2;
    G.t = 2061;
    fertilityStep();
    if (c0.pop < 2) {
      out.ok = false;
      out.static.push({ src: "fertility", issue: "below 2", text: "" });
    }
    if (/die|death|dead|hunger|starv/i.test(G.exNote)) {
      out.ok = false;
      out.static.push({ src: "fertility", issue: "wording", text: G.exNote });
    }
    G.fic = false;
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "fertility",
      issue: "exception: " + (e && e.message),
      text: "",
    });
  }
  // Merge handover: a merged line draws the successors' cards.
  try {
    const want = [
      ["Srivijaya", 1600, "Mataram Sultanate"],
      ["Srivijaya", 1530, "Demak"],
      ["Pasai", 1530, "Aceh"],
    ];
    for (const [rn, t, must] of want) {
      startGame(KINGDOMS.findIndex((k) => k.name === rn));
      G.succN = 0;
      G.t = t;
      if (!cardRealms(KINGDOMS[G.k]).includes(must)) {
        out.ok = false;
        out.static.push({
          src: "handover",
          issue: "missing successor",
          text: rn + " " + must,
        });
      }
    }
    startGame(KINGDOMS.findIndex((k) => k.name === "Srivijaya"));
    G.t = 1600;
    if (cardRealms(KINGDOMS[G.k]).length !== 1) {
      out.ok = false;
      out.static.push({
        src: "handover",
        issue: "unmerged line borrows cards",
        text: "",
      });
    }
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "handover",
      issue: "exception: " + (e && e.message),
      text: "",
    });
  }
  // HYDE era pattern: every factor stays in its clamp, no hex is zero, the data is whole.
  try {
    if (
      HYDE_CROP.length !== HYDE_Y.length ||
      HYDE_POP.length !== HYDE_Y.length ||
      HYDE_GRAZ.length !== HYDE_Y.length
    ) {
      out.ok = false;
      out.static.push({ src: "hyde", issue: "table size", text: "" });
    }
    for (const tab of [HYDE_CROP, HYDE_POP, HYDE_GRAZ])
      for (const row of tab) {
        if (row.length !== HEXES.length) {
          out.ok = false;
          out.static.push({
            src: "hyde",
            issue: "row length",
            text: row.length + "",
          });
        }
      }
    for (const t of [500, 700, 850, 1300, 1650, 1950, 2020, 2060]) {
      for (let h = 0; h < HEXES.length; h += 7) {
        for (const tab of [HYDE_CROP, HYDE_POP, HYDE_GRAZ]) {
          const f = hydeAt(tab, h, t);
          if (!(f >= HYDE_LO - 1e-9 && f <= HYDE_HI + 1e-9 && f > 0)) {
            out.ok = false;
            out.static.push({
              src: "hyde",
              issue: "factor out of range",
              text: t + " " + h + " " + f,
            });
          }
        }
      }
    }
    G.fic = true;
    G.t = 2100;
    if (!(depopNow() >= DEPOP_FLOOR - 1e-9 && depopNow() < 1)) {
      out.ok = false;
      out.static.push({ src: "hyde", issue: "depop", text: depopNow() + "" });
    }
    G.t = 2030;
    if (depopNow() !== 1) {
      out.ok = false;
      out.static.push({ src: "hyde", issue: "plateau", text: depopNow() + "" });
    }
    G.fic = false;
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "hyde",
      issue: "exception: " + (e && e.message),
      text: "",
    });
  }
  try {
    endGame();
  } catch (e) {
    out.ok = false;
    out.static.push({
      src: "cleanup",
      issue: "endGame threw: " + (e && e.message),
      text: "",
    });
  }
  out.ok = out.static.length === 0 && out.dynamic.every((r) => r.ok);
  return out;
}
