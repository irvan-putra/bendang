// bendang rules core: modern-era conquest gating and the seventh ending (backlog item 8,
// Irvan's picks 4 Dec 2026). Claims are other realms' documented on-map sites; the press is a
// deterministic strength check, no dice. All numbers are design settings, on the Details page.
const CLAIM_THRESHOLD = 60; // support needed for a clean press (Irvan, 4 Dec)
const CLAIM_COST = 6; // money per public campaign
const CLAIM_GAIN = 8; // support per public campaign
const CLAIM_FEED = 0.3; // support per turn from a content or discontent people
const CLAIM_LOW_UNREST = 6; // pressing below the threshold
const CLAIM_LOW_HAPPY = 6; // pressing below the threshold
const CLAIM_LOW_DRIFT = 6; // pressing below the threshold: a nudge off the course
const CLAIM_STALL_SUP = 10; // support lost when the strength falls short
const CLAIM_STALL_UNREST = 8; // unrest when the strength falls short
const CLAIM_JUST = 5; // support from a justification event
const CLAIM_SPEND_DIV = 3; // a press spends a third of the claim's hold value
const CLAIM_SPEND_MIN = 3; // and never less than this
// Every documented on-map site of the other realms; off-map sites wait for the world-map
// epilogue (item 12). Modern era onward, including the fictional era (Irvan, 4 Dec).
function claimList() {
  if (G.era !== "modern") return [];
  const out = [];
  for (let k2 = 0; k2 < KINGDOMS.length; k2++) {
    if (k2 === G.k) continue;
    const K2 = KINGDOMS[k2];
    // A realm with no town list has no claims to list: the same guard the rival block keeps, so
    // a realm that is documented but not yet placed does not throw here (Irvan, 12 Dec 2026).
    for (const nm of K2.cities || []) {
      const st = K2.sites[nm];
      if (st == null || Array.isArray(st)) continue;
      out.push({ key: k2 + ":" + nm, realmId: K2.id, name: nm, hex: st });
    }
  }
  return out;
}
// A claim is held while a town stands on its site; the settlement-loss rule opens it again.
function claimHeld(cl) {
  return G.cities.some((c) => c.hex === cl.hex);
}
function claimsRemain() {
  return claimList().some((cl) => !claimHeld(cl));
}
// The hold value: farther sites hold harder (design setting).
function claimHold(cl) {
  const o =
    G.cities.length && G.cities[0].hex != null
      ? G.cities[0].hex
      : KINGDOMS[G.k].hex;
  const a = hexLL(o),
    b = hexLL(cl.hex);
  const km = Math.hypot((b[0] - a[0]) * 111, (b[1] - a[1]) * 111);
  return 10 + Math.min(30, Math.round(km / 120));
}
// What a press costs: a share of the hold, so a realm can finish its claims (design note).
function claimSpend(cl) {
  return Math.max(CLAIM_SPEND_MIN, Math.round(claimHold(cl) / CLAIM_SPEND_DIV));
}
// The line under a claim's name: the strength it needs and the strength a press spends, both read
// from the same functions the press itself reads, so what the card says and what a press does
// cannot drift (Irvan, 22 December 2026: "needs strength 12, spends 4").
function claimRowLine(cl, weak, short) {
  return (
    "needs strength " +
    claimHold(cl) +
    ", spends " +
    claimSpend(cl) +
    (weak ? "" : short ? ", will stall" : "")
  );
}
function claimCampaign(cl) {
  G.gold = Math.max(0, G.gold - CLAIM_COST);
  G.support = Math.min(100, G.support + CLAIM_GAIN);
  return (
    "The case for " +
    cl.name +
    " is made in the papers and the markets (-" +
    CLAIM_COST +
    " money, +" +
    CLAIM_GAIN +
    " support)."
  );
}
// Pressing below the threshold is allowed, with named costs (Irvan, 4 Dec). The strength
// check decides: met, the site is held and a third of the hold (at least 3) is spent; short,
// the attempt stalls, support drops and unrest rises. Each pressed claim adds Fear +1 and
// Greed +1, so a conquering path drifts toward the Invasion ending without any new meter.
function claimPress(cl) {
  let msg = "";
  if (G.support < CLAIM_THRESHOLD) {
    G.unrest = Math.min(100, G.unrest + CLAIM_LOW_UNREST);
    G.happy = Math.max(0, G.happy - CLAIM_LOW_HAPPY);
    G.drift = Math.min(100, G.drift + CLAIM_LOW_DRIFT);
    msg =
      "The people are not convinced: unrest rises (+" +
      CLAIM_LOW_UNREST +
      "), happiness falls (-" +
      CLAIM_LOW_HAPPY +
      "), and the course bends. ";
  }
  const hold = claimHold(cl);
  if (G.str >= hold) {
    G.str -= claimSpend(cl);
    G.cities.push({ hex: cl.hex, name: cl.name, pop: startPop(cl.hex) });
    fogTown(cl.hex);
    G.fear = (G.fear || 0) + 1;
    G.greed = (G.greed || 0) + 1;
    return (
      msg +
      cl.name +
      " is held: the site joins the realm's towns (-" +
      claimSpend(cl) +
      " strength, +1 town)."
    );
  }
  G.support = Math.max(0, G.support - CLAIM_STALL_SUP);
  G.unrest = Math.min(100, G.unrest + CLAIM_STALL_UNREST);
  return (
    msg +
    "The press on " +
    cl.name +
    " stalls: the strength is not there (-" +
    CLAIM_STALL_SUP +
    " support, +" +
    CLAIM_STALL_UNREST +
    " unrest)."
  );
}
// Justification events: documented ties retold, raising support for free. The documented years
// and the fictional ones are one card shape with different words, so the shape is written once
// and each list brings its own year and its own text.
function pushClaimJust(id, y, text) {
  MODERN_CARDS.push({
    id: id,
    era: "modern",
    y: y,
    w: 60,
    text: text,
    opts: [
      {
        label: "Let the telling spread (+" + CLAIM_JUST + " support)",
        run: () => {
          G.support = Math.min(100, G.support + CLAIM_JUST);
          return "The telling spreads (+" + CLAIM_JUST + " support).";
        },
      },
      {
        label: "Keep the records in the archive (+1 happy)",
        run: () => {
          G.happy = Math.min(100, G.happy + 1);
          return "The records stay in the archive (+1 happy).";
        },
      },
    ],
  });
}
const CLAIM_JUST_YEARS = [1958, 1979, 2001, 2019];
for (let ji = 0; ji < CLAIM_JUST_YEARS.length; ji++)
  pushClaimJust(
    "just" + ji,
    CLAIM_JUST_YEARS[ji],
    () =>
      "The old records name the realm's ties across the archipelago, and the " +
      "school texts retell them. The case for the claims finds a hearing.",
  );
const CLAIM_JUST_FIC = [2041, 2068, 2093];
for (let ji = 0; ji < CLAIM_JUST_FIC.length; ji++)
  pushClaimJust(
    "justf" + ji,
    CLAIM_JUST_FIC[ji],
    () =>
      ficYear(G.t) +
      " The archives are opened again, and the old ties of the " +
      "archipelago are retold for a new generation." +
      FIC_END,
  );
