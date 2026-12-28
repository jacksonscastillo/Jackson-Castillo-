// ---- ENGINE START ----
// One Bad Year engine. Pure, no DOM. This block is identical in all three files.
// Every dollar figure on every screen comes from the object this returns.

// S&P 500 calendar year total returns, percent, 1926 first. One decimal place:
// this is the table that reproduces the acceptance values to the dollar.
const MARKET_FIRST_YEAR = 1926;
const MARKET_LAST_YEAR = 2025;
const MARKET = [
  11.6, 37.5, 43.6, -8.4,                                           // 1926 to 1929
  -24.9, -43.3, -8.2, 54.0, -1.4, 47.7, 33.9, -35.0, 31.1, -0.4,    // 1930s
  -9.8, -11.6, 20.3, 25.9, 19.8, 36.4, -8.1, 5.7, 5.5, 18.8,        // 1940s
  31.7, 24.0, 18.4, -1.0, 52.6, 31.6, 6.6, -10.8, 43.4, 12.0,       // 1950s
  0.5, 26.9, -8.7, 22.8, 16.5, 12.4, -10.1, 24.0, 11.1, -8.5,       // 1960s
  4.0, 14.3, 19.0, -14.7, -26.5, 37.2, 23.8, -7.2, 6.6, 18.4,       // 1970s
  32.4, -4.9, 21.6, 22.6, 6.3, 31.7, 18.7, 5.3, 16.6, 31.7,         // 1980s
  -3.1, 30.5, 7.6, 10.1, 1.3, 37.6, 23.0, 33.4, 28.6, 21.0,         // 1990s
  -9.1, -11.9, -22.1, 28.7, 10.9, 4.9, 15.8, 5.5, -37.0, 26.5,      // 2000s
  15.1, 2.1, 16.0, 32.4, 13.7, 1.4, 12.0, 21.8, -4.4, 31.5,         // 2010s
  18.4, 28.7, -18.1, 26.3, 25.0, 17.9                               // 2020 to 2025
];
const HORIZON = 30;
const BALANCE_LAST_START = MARKET_LAST_YEAR - HORIZON + 1; // 1996

// The brief's rule text says the first December should look at the year before
// retirement, but its dollar figures only come out when the first December is
// always paid by selling. Settled in favor of always selling, December 2026.
const FIRST_DECEMBER_LOOKS_BACK = false;

// When the owner's stocks cannot cover a paycheck, he spends the cash value that
// is left. The brief's engine left that money unspent, which is where its $74,869
// worst ending came from. Changed at the advisor's request, December 2026.

function marketReturn(year) {
  const v = MARKET[year - MARKET_FIRST_YEAR];
  return v === undefined ? null : v / 100;
}

function runOneBadYear({ savings, paycheckPct, startYear, policyShare = 0.20, credit = 1.045, cola = 1.025 }) {
  function simulate(from) {
    const count = Math.min(HORIZON, MARKET_LAST_YEAR - from + 1);
    const firstPaycheck = savings * paycheckPct / 100;
    const years = [];
    let sold = savings;                      // the seller, all invested
    let inv = savings * (1 - policyShare);   // the owner, invested part
    let cv = savings * policyShare;          // the owner, policy cash value

    for (let i = 0; i < count; i++) {
      const year = from + i;
      const r = marketReturn(year);
      const prior = marketReturn(year - 1);
      const priorYearDown = prior !== null && prior < 0;
      const badDecember = priorYearDown && (i > 0 || FIRST_DECEMBER_LOOKS_BACK);
      const paycheck = firstPaycheck * Math.pow(cola, i);

      const sStart = sold;
      const sAfter = sStart * (1 + r);
      const sMissed = sAfter < paycheck;
      sold = sMissed ? 0 : sAfter - paycheck;

      const invStart = inv, cvStart = cv;
      const invAfter = invStart * (1 + r);
      const cvAfter = cvStart * credit;
      const dry = badDecember && cvAfter < paycheck;
      const oMissed = invAfter + cvAfter < paycheck;
      // After a bad year the policy pays if it can cover it all. Otherwise he sells,
      // and the policy makes up whatever his stocks cannot. Like the seller, in the
      // year the money runs out he takes what is left and the paycheck counts as missed.
      const fromPolicy = badDecember && !dry ? paycheck : Math.min(cvAfter, Math.max(0, paycheck - invAfter));
      const paidByPolicy = !oMissed && fromPolicy >= paycheck; // the whole paycheck, not a part of it
      // Exact zeros, so rounding can never leave him a stray cent or a debt.
      const stocksGone = !oMissed && fromPolicy > 0 && invAfter + fromPolicy <= paycheck + 1e-6;
      inv = oMissed || stocksGone ? 0 : invAfter - (paycheck - fromPolicy);
      cv = oMissed ? 0 : cvAfter - fromPolicy;

      years.push({
        year, marketReturn: r, priorYearDown, paycheck,
        seller: {
          start: sStart, afterMarket: sAfter, end: sold,
          soldThisYear: !sMissed, ranOut: sold <= 0, missed: sMissed
        },
        owner: {
          // start, afterMarket and end are everything he has: investments plus cash value
          start: invStart + cvStart, afterMarket: invAfter + cvAfter, end: inv + cv,
          invStart, invAfterMarket: invAfter, invEnd: inv,
          cvStart, cvAfterCredit: cvAfter, cvEnd: cv,
          paidByPolicy, fromPolicy, stocksGone, dry, missed: oMissed
        }
      });
    }

    const count_ = f => years.reduce((n, y) => n + (f(y) ? 1 : 0), 0);
    const firstYear = f => { const y = years.find(f); return y ? y.year : null; };
    const last = years[years.length - 1];
    const sellerMiss = firstYear(y => y.seller.missed);
    const ownerMiss = firstYear(y => y.owner.missed);
    return {
      years,
      summary: {
        firstYear: from, lastYear: last.year, yearsOfHistory: count,
        paycheckYear: firstPaycheck, paycheckMonth: firstPaycheck / 12,
        downYears: count_(y => y.marketReturn < 0),
        seller: {
          end: last.seller.end,
          ranOutYear: firstYear(y => y.seller.ranOut),
          firstMissedYear: sellerMiss,
          missedPaychecks: count_(y => y.seller.missed),
          yearsLasted: sellerMiss === null ? count : sellerMiss - from
        },
        owner: {
          end: last.owner.end, cvStart: years[0].owner.cvStart, cvEnd: last.owner.cvEnd,
          policyPayments: count_(y => y.owner.paidByPolicy),
          dryYears: count_(y => y.owner.dry),
          soldAfterDownYear: count_(y => y.priorYearDown && !y.owner.paidByPolicy),
          ranOutYear: firstYear(y => y.owner.end <= 0),
          firstMissedYear: ownerMiss,
          missedPaychecks: count_(y => y.owner.missed),
          yearsLasted: ownerMiss === null ? count : ownerMiss - from
        }
      }
    };
  }

  const result = simulate(startYear);
  const balance = { windows: 0, sellerEndedHigher: 0, sellerRanOut: 0, ownerRanOut: 0, sellerMissed: 0, ownerMissed: 0, ownerEndedHigher: 0, tied: 0, winners: [] };
  for (let y = MARKET_FIRST_YEAR; y <= BALANCE_LAST_START; y++) {
    const s = simulate(y).summary;
    balance.windows++;
    const winner = s.seller.end > s.owner.end ? "seller" : s.owner.end > s.seller.end ? "owner" : "tie";
    balance.winners.push(winner); // one per start year, 1926 first. A tie means both ended with nothing.
    if (winner === "seller") balance.sellerEndedHigher++; else if (winner === "owner") balance.ownerEndedHigher++; else balance.tied++;
    if (s.seller.ranOutYear !== null) balance.sellerRanOut++;
    if (s.owner.ranOutYear !== null) balance.ownerRanOut++;
    if (s.seller.missedPaychecks > 0) balance.sellerMissed++;
    if (s.owner.missedPaychecks > 0) balance.ownerMissed++;
  }
  result.summary.balance = balance;
  return result;
}
// ---- ENGINE END ----
