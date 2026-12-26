#!/usr/bin/env node
// An expedition row that cannot be taken is greyed out and says what it is short of, instead of
// staying pressable and refusing when pressed (bendang #5, Irvan 24 December 2026: "why we are
// still not disabling the options for expeditions not possible yet").
//
// The card's rows carry a gate as the option's third element, and page.js disables a row whose gate
// answers with a reason. The voyage rows were the one kind pushed with no gate at all, so they were
// pressable and only refused at press time. They carry the same shortfall now. This builds the card
// in a realm whose stores are too low to sail, and again with stores enough, and holds the rows to
// it: disabled with the shortfall in the first, pressable in the second.
//
// Run: node tools/expedition_gate_check.js
//      node tools/expedition_gate_check.js --self-test   (a row that stays pressable must fail)
const { open } = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

/** Build an expedition card with the stores given, and report each row's gate. */
const MEASURE = (food, prod) => `(() => {
  startGame(0);
  G.era = "colonial"; G.exp = null; G.units = []; G.expCd = 0;
  G.food = ${food}; G.prod = ${prod};
  const card = expeditionCard();
  if (!card) return JSON.stringify({ error: "no expedition card" });
  const rows = card.choice.opts.map((o, i) => ({
    label: String(o[0]),
    gated: !!gateReason(o),
    why: gateReason(o) || "",
    documented: i === card.choice.hist,
    hasGate: o.length > 2 && !!o[2],
  }));
  return JSON.stringify({ rows, hist: card.choice.hist });
})()`;

/** What is wrong with the rows measured with stores too low, and with stores enough. */
function problems(low, high) {
  const out = [];
  const voyage = (r) => /^Encourage /.test(r.label) && /aboard/.test(r.label);
  const lowVoy = low.rows.filter(voyage);
  const highVoy = high.rows.filter(voyage);
  if (!lowVoy.length) out.push("no voyage row was offered with stores too low");
  for (const r of lowVoy) {
    if (!r.hasGate)
      out.push('the voyage row "' + r.label.slice(0, 40) + '" carries no gate');
    else if (!r.gated)
      out.push(
        'the voyage row "' +
          r.label.slice(0, 40) +
          '" can be pressed while its stores are short',
      );
  }
  for (const r of highVoy)
    if (r.gated)
      out.push(
        'the voyage row "' +
          r.label.slice(0, 40) +
          '" is disabled with stores enough to sail',
      );
  // The rule Irvan set on 24 December 2026: "no exception please", then "not only Raja Ampat". The
  // documented row of the card is marked, not exempt, so when it is a voyage row whose stake the
  // stores cannot cover it is greyed with the rest.
  const doc = low.hist >= 0 ? low.rows[low.hist] : null;
  if (doc && voyage(doc) && !doc.gated)
    out.push(
      'the documented row "' +
        doc.label.slice(0, 40) +
        '" can be pressed while its stores are short',
    );
  return out;
}

/**
 * The measurement, over a page the caller opens: the card built with stores too low, and again
 * with stores enough.
 * @param {{open: Function}} o
 */
async function measure(o) {
  const s = await o.open({ view: VIEW, page: PAGE, settleMs: 400 });
  const run = async (food, prod) => {
    const r = await s.send(
      "Runtime.evaluate",
      { expression: MEASURE(food, prod), returnByValue: true },
      s.session,
    );
    return JSON.parse(r.result.result.value);
  };
  const low = await run(0, 0);
  const high = await run(400, 400);
  await s.close();
  if (low.error || high.error)
    return { error: low.error || high.error, found: [] };
  return { low, high, found: problems(low, high) };
}

/** The row a self test plants on: a voyage the stores cannot cover. */
const voyageRow = (r) => /^Encourage /.test(r.label) && /aboard/.test(r.label);

/**
 * The run: measure, then hold the rows to the rule. The opener and the sinks are parameters so a
 * test can drive every answer without a browser, and so can the self test, which plants a row that
 * stays pressable while its stores are short and fails unless the check reports it.
 * @param {{open?: Function, log?: Function, err?: Function, selfTest?: boolean}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    { log: console.log, err: console.error, selfTest: false },
    o,
  );
  let r;
  try {
    r = await measure({ open: opt.open || open });
  } catch (e) {
    opt.err("expedition gate: could not measure: " + e.message);
    return 1;
  }
  if (r.error) {
    opt.err("expedition gate: " + r.error);
    return 1;
  }
  if (opt.selfTest) {
    const planted = JSON.parse(JSON.stringify(r.low));
    const row = planted.rows.find(voyageRow);
    if (!row) {
      opt.err("expedition gate self-test: no voyage row to plant on");
      return 1;
    }
    row.gated = false;
    if (!problems(planted, r.high).some((p) => p.includes("can be pressed"))) {
      opt.err(
        "expedition gate self-test: a pressable short row was not reported",
      );
      return 1;
    }
    opt.log(
      "expedition gate self-test: a voyage row that can be pressed while short is caught",
    );
    return 0;
  }
  for (const p of r.found) opt.err("FAIL " + p);
  const lowVoy = r.low.rows.filter(voyageRow).length;
  const highVoy = r.high.rows.filter(voyageRow).length;
  opt.log(
    "expedition gate: " +
      lowVoy +
      " voyage rows with stores too low, " +
      highVoy +
      " with stores enough, " +
      (r.found.length
        ? r.found.length + " problem(s)"
        : "every short row is disabled and says what it needs"),
  );
  return r.found.length ? 1 : 0;
}

module.exports = { problems, measure, main, MEASURE };
if (require.main === module)
  main({ selfTest: process.argv.includes("--self-test") }).then((code) =>
    process.exit(code),
  );
