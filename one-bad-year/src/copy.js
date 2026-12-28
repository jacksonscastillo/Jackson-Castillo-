// ---- COPY START ----
// Sentences that depend on the numbers. No hyphens or dashes in any visible string.
const money = n => "$" + Math.round(n).toLocaleString("en-US");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Required on the picture screen. The owner's half counts missed paychecks, so it
// can never claim he was fine when he was not.
function balanceLine(b) {
  const seller = b.sellerRanOut ? `ran out of money in ${b.sellerRanOut}` : "never ran out of money";
  const owner = b.ownerMissed
    ? `The policy owner ran out of money in ${b.ownerMissed}.`
    : "The policy owner never ran out.";
  return `In all ${b.windows} thirty year retirements since 1926 with these numbers, the seller ended ` +
    `with more money in ${b.sellerEndedHigher} of them and ${seller}. ${owner}`;
}

// One caption per notable year: { index: { text, pause } }. Reads engine output only.
function captionsFor(result) {
  const { years, summary: s } = result;
  const out = {};
  let paidBefore = false, dryStreak = false, goneBefore = false;
  years.forEach((y, i) => {
    const sellerOut = y.year === s.seller.firstMissedYear;
    const ownerOut = y.year === s.owner.firstMissedYear;
    const o = y.owner;
    let text = null, pause = false;
    if (o.stocksGone) {
      text = goneBefore ? "His stocks are gone. The policy money pays him." : "His stocks run out. The policy money pays the rest.";
      pause = !goneBefore;
      goneBefore = true;
    } else if (o.paidByPolicy) {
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
      text = `The policy owner has no money left. He misses ${plural(s.owner.missedPaychecks, "paycheck", "paychecks")}.`;
      pause = true;
    }
    if (text) out[i] = { text: `${y.year}. ${text}`, pause };
  });
  return out;
}

// The honest screen. Ties are retirements where both people ended with nothing.
function honestWords(b) {
  const ties = b.tied ? ` In ${b.tied}, shown flat, both ended with nothing.` : "";
  const ran = n => n ? `ran out of money in ${n}` : "never ran out of money";
  return {
    title: "Most of the time, the seller ended with more.",
    text: `We checked all ${b.windows} retirements since 1926. The seller won ${b.sellerEndedHigher}. The policy owner won ${b.ownerEndedHigher}, shown in blue.${ties}`,
    small: `The seller ${ran(b.sellerMissed)}. The policy owner ${ran(b.ownerMissed)}.`
  };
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

// One entry per beat of the presentation, in order.
const NOTES = [
  { name: "Open", say: "Let me show you one idea. It takes five minutes.", ask: "Who has told you how the paycheck part works?" },
  { name: "The day you retire", say: "This is your money on the day you stop work.", ask: "" },
  { name: "The paycheck", say: "No one pays you now. You pay yourself.", ask: "What do you need each year?" },
  { name: "The market falls", say: "These are real years. Watch the stack.", ask: "" },
  { name: "The bad sale", say: "Red means he sold after a bad year.", ask: "How would that feel?" },
  { name: "The second person", say: "Same dollars. Part of his is in a policy.", ask: "" },
  { name: "The policy pays", say: "Blue means the policy paid. He sold nothing.", ask: "What did you notice?" },
  { name: "26 real years", say: "Now watch it all. I will stay quiet.", ask: "Which one would you rather be?" },
  { name: "The honest part", say: "Most of the time the seller ends with more. You should know that.", ask: "Which matters more to you, the most money or a steady paycheck?" },
  { name: "Your numbers", say: "That was an example. Let us run yours.", ask: "What year feels most like today?" },
  { name: "The question", say: "A policy takes years to build. So this is a choice you make early.", ask: "What would you want to pay you in a bad year?" }
];
// ---- COPY END ----
