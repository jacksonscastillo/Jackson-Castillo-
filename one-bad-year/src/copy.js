// ---- COPY START ----
// Sentences that depend on the numbers. No hyphens or dashes in any visible string.
const money = n => "$" + Math.round(n).toLocaleString("en-US");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Required on the picture screen. The owner's half counts missed paychecks, so it
// can never claim he was fine while he held cash value too small to pay him.
function balanceLine(b) {
  const seller = b.sellerRanOut ? `ran out of money in ${b.sellerRanOut}` : "never ran out of money";
  const owner = b.ownerMissed
    ? `The policy owner ran out of money for paychecks in ${b.ownerMissed}.`
    : "The policy owner never ran out.";
  return `In all ${b.windows} thirty year retirements since 1926 with these numbers, the seller ended ` +
    `with more money in ${b.sellerEndedHigher} of them and ${seller}. ${owner}`;
}

// One caption per notable year: { index: { text, pause } }. Reads engine output only.
function captionsFor(result) {
  const { years, summary: s } = result;
  const out = {};
  let paidBefore = false, dryStreak = false;
  years.forEach((y, i) => {
    const sellerOut = y.year === s.seller.firstMissedYear;
    const ownerOut = y.year === s.owner.firstMissedYear;
    const o = y.owner;
    let text = null, pause = false;
    if (o.paidByPolicy) {
      text = paidBefore
        ? "The policy pays again. He leaves his stocks alone."
        : "His paycheck comes from the policy. He sells nothing.";
      pause = !paidBefore;
      paidBefore = true;
      dryStreak = false;
    } else if (o.dry && !dryStreak && !o.missed) {
      text = "The policy money is too small to pay. Now he sells too.";
      pause = dryStreak = true;
    }
    if (sellerOut && ownerOut) {
      text = "The money for paychecks is gone for both.";
      pause = true;
    } else if (sellerOut) {
      const n = s.seller.missedPaychecks;
      text = `The money is gone. ${plural(n, "year of paychecks was", "years of paychecks were")} left to pay.`;
      pause = true;
    } else if (ownerOut) {
      text = `The policy owner has no stocks left to sell. He misses ${plural(s.owner.missedPaychecks, "paycheck", "paychecks")}.`;
      pause = true;
    }
    if (text) out[i] = { text: `${y.year}. ${text}`, pause };
  });
  return out;
}

function endCaption(s) {
  const missed = s.seller.missedPaychecks || s.owner.missedPaychecks;
  const paid = s.owner.policyPayments;
  let text;
  if (missed) text = `Same market. The policy paid ${plural(paid, "paycheck", "paychecks")}.`;
  else if (s.owner.soldAfterDownYear) text = `Same market. Same paychecks. The policy paid ${paid} of them.`;
  else text = "Same market. Same paychecks. One sold stocks in bad years. One did not.";
  return `${s.lastYear}. ${text}`;
}

const NOTES = {
  numbers: {
    name: "Your numbers",
    say: "These are your numbers. Both people start with the same dollars.",
    ask: "What paycheck do you want to pay yourself?"
  },
  picture: {
    name: "The picture",
    say: "Watch the color of each paycheck. Blue came from the policy.",
    ask: "What did you notice in the bad years?"
  },
  next: {
    name: "Your next step",
    say: "The policy takes years to build. Let us see what yours would take.",
    ask: "What day works for 20 minutes?"
  }
};
// ---- COPY END ----
