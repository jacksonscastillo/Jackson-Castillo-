// Acceptance tests for One Bad Year. The engine is read out of the shipped HTML,
// so these check the exact code a client runs. Dollar values come from the brief,
// except where the owner now spends his last cash value (see the engine comment).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const DIR = new URL("../one-bad-year/", import.meta.url);
const FILES = ["one_bad_year.html", "one_bad_year_advisor_sheet.html"];
const read = f => readFileSync(new URL(f, DIR), "utf8");
const block = (s, name) => s.match(new RegExp(`// ---- ${name} START ----[\\s\\S]*?// ---- ${name} END ----`))?.[0];

const source = block(read("src/engine.js"), "ENGINE");
const { run, MARKET } = vm.runInNewContext(`${block(read(FILES[0]), "ENGINE")}
;({run:runOneBadYear,MARKET})`);
const copy = vm.runInNewContext(`${block(read(FILES[0]), "ENGINE")}
${block(read(FILES[0]), "COPY")}
;({balanceLine,honestWords,captionsFor})`);
const $ = Math.round;
const base = { savings: 1_000_000, paycheckPct: 4 };
const windows = o => Array.from({ length: 71 }, (_, i) => run({ ...base, ...o, startYear: 1926 + i }).summary);
const median = a => [...a].sort((x, y) => x - y)[(a.length - 1) / 2];

test("engine is byte for byte the same in every file", () => {
  assert.ok(source);
  for (const f of FILES) assert.equal(block(read(f), "ENGINE"), source, f);
});

test("market table sanity", () => {
  assert.equal(MARKET.length, 100);
  assert.equal(MARKET.filter(r => r < 0).length, 26);
  let run_ = 0, longest = 0;
  for (const r of MARKET) { run_ = r < 0 ? run_ + 1 : 0; longest = Math.max(longest, run_); }
  assert.equal(longest, 4);
  assert.deepEqual([MARKET[99], MARKET[5], MARKET[82]], [17.9, -43.3, -37]);
});

test("acceptance: 2000 start", () => {
  const { years, summary: s } = run({ ...base, startYear: 2000 });
  assert.equal(years.length, 26);
  assert.equal($(s.seller.end), 477736);
  assert.equal($(s.owner.end), 954659);
  assert.equal($(s.owner.cvEnd), 19732);
  assert.equal(s.owner.policyPayments, 6);
  assert.equal(s.owner.dryYears, 0);
});

test("acceptance: all 71 windows", () => {
  const b = run({ ...base, startYear: 2000 }).summary.balance;
  assert.equal(b.windows, 71);
  assert.equal(b.sellerEndedHigher, 61);
  assert.equal(b.sellerRanOut, 2);
  assert.equal(b.ownerRanOut, 2);
  assert.deepEqual([b.ownerEndedHigher, b.tied, b.winners.length], [8, 2, 71]);
  assert.deepEqual([...b.winners].flatMap((w, i) => w === "tie" ? [1926 + i] : []), [1929, 1930]);
  const w = windows();
  assert.equal(Math.min(...w.filter(s => s.seller.ranOutYear).map(s => s.seller.ranOutYear - s.firstYear + 1)), 15);
  assert.deepEqual(w.map(s => $(s.owner.end)).sort((x, y) => x - y).slice(0, 3), [0, 0, 1319425]);
  assert.equal($(median(w.map(s => s.owner.end))), 11088940);
  assert.equal($(median(w.map(s => s.seller.end))), 12853444);
  assert.equal((w.reduce((n, s) => n + s.owner.policyPayments, 0) / 71).toFixed(1), "5.9");
});

// Prior engine: $1,000,000 in stocks for both, plus a separate $250,000 of cash
// value at 5 percent. $1,250,000 with a 20 percent share and a 3.2 percent
// paycheck is that same owner, so no extra engine options are needed.
test("reference values from the prior engine", () => {
  const cases = [
    [2000, 477736, 2442646, 229043, 6, 0], [1929, 0, 2049256, 58850, 7, 5],
    [1973, 8622360, 12767552], [2008, 3278810, 3825979],
  ];
  for (const [startYear, seller, stocks, cv, payments, dry] of cases) {
    assert.equal($(run({ ...base, startYear }).summary.seller.end), seller, `${startYear} seller`);
    const { years, summary: { owner: o } } = run({ savings: 1_250_000, paycheckPct: 3.2, credit: 1.05, startYear });
    assert.equal($(years.at(-1).owner.invEnd), stocks, `${startYear} owner stocks`);
    if (cv) assert.deepEqual([$(o.cvEnd), o.policyPayments, o.dryYears], [cv, payments, dry], `${startYear} policy`);
  }
});

test("money is conserved every year, for both people", () => {
  for (const paycheckPct of [3, 4, 5.5, 7]) for (let startYear = 1926; startYear <= 2008; startYear++) {
    for (const y of run({ savings: 750_000, paycheckPct, startYear }).years) {
      if (!y.seller.missed) assert.ok(Math.abs(y.seller.afterMarket - y.paycheck - y.seller.end) < 0.01);
      if (!y.owner.missed) assert.ok(Math.abs(y.owner.afterMarket - y.paycheck - y.owner.end) < 0.01);
      assert.ok(y.owner.cvAfterCredit >= y.owner.cvStart && y.owner.cvEnd >= 0 && y.owner.invEnd >= 0);
      // The policy pays after a bad year, or when the stocks cannot.
      if (y.owner.fromPolicy && !y.owner.missed) assert.ok((y.priorYearDown && y.owner.paidByPolicy) || y.owner.invAfterMarket < y.paycheck);
      // He never misses a paycheck while he still has the money for it.
      assert.equal(y.owner.missed, y.owner.afterMarket < y.paycheck);
      if (y.owner.missed) assert.equal(y.owner.end, 0);
    }
  }
});

test("the balance line never says the owner was fine when he missed paychecks", () => {
  let sawClean = false, sawShort = false;
  for (let p = 30; p <= 70; p++) {
    const paycheckPct = p / 10;
    const b = run({ ...base, paycheckPct, startYear: 1996 }).summary.balance;
    assert.equal(b.ownerMissed, windows({ paycheckPct }).filter(s => s.owner.missedPaychecks).length);
    const line = copy.balanceLine(b);
    assert.equal(line.includes("The policy owner never ran out."), b.ownerMissed === 0);
    if (b.ownerMissed) { sawShort = true; assert.ok(line.includes(`in ${b.ownerMissed}.`)); } else sawClean = true;
  }
  assert.ok(sawClean && sawShort);
});

test("1929: the owner spends his last cash value before he misses a paycheck", () => {
  const { years, summary: s } = run({ ...base, startYear: 1929 });
  assert.deepEqual([s.owner.firstMissedYear, s.owner.missedPaychecks, s.seller.firstMissedYear, s.seller.missedPaychecks], [1950, 9, 1943, 16]);
  const y = years.find(q => q.year === 1949).owner;
  assert.ok(y.stocksGone && !y.missed && y.invEnd === 0 && y.cvEnd > 0);
});

test("the honest screen is true at every paycheck the slider allows", () => {
  for (let p = 30; p <= 70; p++) {
    const b = run({ ...base, paycheckPct: p / 10, startYear: 1996 }).summary.balance, w = copy.honestWords(b);
    assert.ok(b.sellerEndedHigher > b.windows / 2, `not most of the time at ${p / 10}`);
    assert.equal(b.sellerEndedHigher + b.ownerEndedHigher + b.tied, b.windows);
    assert.equal(b.sellerRanOut, b.sellerMissed);
    assert.equal(w.text.includes("ended with nothing"), b.tied > 0);
    assert.ok(w.small.includes(b.ownerMissed ? `owner ran out of money in ${b.ownerMissed}.` : "owner never ran out"));
  }
});

test("captions never say he leaves stocks alone once they are gone", () => {
  for (const paycheckPct of [4, 5.5, 7]) for (let startYear = 1926; startYear <= 2000; startYear++) {
    const r = run({ ...base, paycheckPct, startYear }), c = copy.captionsFor(r);
    r.years.forEach((y, i) => { if (y.owner.stocksGone && c[i]) assert.ok(!/alone|sells nothing|sells too/.test(c[i].text), c[i].text); });
  }
});
