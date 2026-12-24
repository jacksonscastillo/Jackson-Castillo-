// Browser walk through of the built files, opened from disk with the network off.
// Needs Playwright: node one-bad-year/e2e.mjs [folder for screenshots] [phone|desktop|sheet]
// The three parts are independent, so they can run side by side.
// Named so that `npm test` does not pick it up; CI has no browser.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2] || "shots", only = process.argv[3];
mkdirSync(shots, { recursive: true });
const url = f => new URL(f, import.meta.url).href;
const usd = n => "$" + Math.round(n).toLocaleString("en-US");

// ---- readability: Flesch Kincaid grade, with a simple syllable count ----
const syllables = w => {
  w = w.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  return Math.max(1, (w.replace(/(?:[^laeiouy]es|[^laeiouytd]ed|[^laeiouy]e)$/, m => m[0]).match(/[aeiouy]{1,2}/g) || []).length);
};
const grade = s => {
  const words = s.split(/\s+/).filter(w => /[a-z0-9]/i.test(w));
  return .39 * words.length + 11.8 * words.reduce((n, w) => n + syllables(w), 0) / words.length - 15.59;
};
const sentences = t => t.split(/(?<=[.?!])\s+(?=[A-Z0-9])|\n+/).map(s => s.trim()).filter(s => s.split(" ").length > 3);
const DASH = /[-\u2010-\u2015\u2212\u00AD]/;
const BANNED = /sequence risk|decumulation|volatility buffer|portfolio|liquidate|drawdown|projection|guaranteed|earns|j capital/i;
// Wording the brief dictates word for word, exempt from the grade check only.
const MANDATED = [/^In all 71 thirty year retirements/, /^Historical illustration/, /^With \$[\d,]+ saved and a/,
  /^Building it takes premiums over many years/, /^Paychecks taken from the policy$/, /^Jackson Castillo, Northwestern Mutual$/];

const visible = p => p.evaluate(() => {
  const inputs = [...document.querySelectorAll("input[type=text]")].filter(e => e.offsetParent).map(e => e.value);
  const aria = [...document.querySelectorAll("[aria-label],[aria-valuetext]")].flatMap(e => [e.getAttribute("aria-label"), e.getAttribute("aria-valuetext")]).filter(Boolean);
  return [document.title, document.body.innerText, ...inputs, ...aria].join("\n");
});

const browser = await chromium.launch();
const graded = new Map();

async function checkText(p, where, { client = true } = {}) {
  const text = await visible(p);
  const hit = text.split("\n").find(l => DASH.test(l));
  assert.equal(hit, undefined, `dash or hyphen on ${where}: ${hit}`);
  if (!client) return;
  const body = text.replace("Not a projection.", "");
  assert.ok(!BANNED.test(body), `banned word on ${where}: ${body.match(BANNED)}`);
  for (const s of sentences(text)) graded.set(s, { g: grade(s), where });
}
const fits = async (p, where) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll on ${where}`);

async function open(file, opts) {
  const ctx = await browser.newContext({ offline: true, ...opts });
  const p = await ctx.newPage();
  const problems = [];
  p.on("console", m => m.type() === "error" && problems.push(m.text()));
  p.on("pageerror", e => problems.push(String(e)));
  p.on("request", r => { if (!/^(file|data):/.test(r.url())) problems.push("network: " + r.url()); });
  await p.goto(url(file));
  await p.evaluate(() => document.fonts.ready);
  return { p, ctx, problems };
}

for (const [name, file, opts] of [
  ["phone", "one_bad_year.html", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }],
  ["desktop", "one_bad_year_desktop.html", { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }],
]) {
  if (only && only !== name) continue;
  const { p, ctx, problems } = await open(file, opts);
  const shot = (n, full = true) => p.screenshot({ path: `${shots}/${name}_${n}.png`, fullPage: full });
  const press = sel => (name === "phone" ? p.tap(sel) : p.click(sel));

  await checkText(p, name + " numbers"); await fits(p, name + " numbers"); await shot("1_numbers");
  await press('[data-savings="2000000"]');
  assert.equal(await p.inputValue("#savings"), "$2,000,000");
  assert.match(await p.innerText("#payText"), /^\$80,000 a year,\s+about \$6,667 a month$/);
  await press('[data-year="2008"]');
  assert.match(await p.textContent("#historyText"), /^18 years of history/);
  // every start year on the strip can be reached by hand
  await press('#later:not([disabled]), #earlier');
  await p.evaluate(() => window.__set({ savings: 1000000, paycheckPct: 4, startYear: 1996 }));
  for (let y = 1995; y >= 1926; y--) { await p.evaluate(() => document.getElementById("earlier").click()); assert.equal(await p.textContent("#yearText"), String(y)); }
  // tapping the strip lands on the year under the finger
  const box = await p.locator("#yearInput").boundingBox();
  for (const y of [1926, 1931, 1974, 1996]) {
    const x = box.x + 12 + (y - 1926) / 70 * (box.width - 24);
    await (name === "phone" ? p.touchscreen.tap(x, box.y + 26) : p.mouse.click(x, box.y + 26));
    assert.equal(await p.textContent("#yearText"), String(y), "strip tap");
  }

  // ending numbers match the engine, for ordinary and awkward cases
  const cases = [[1e6, 4, 1996], [1e6, 4, 2000], [1e6, 4, 1929], [1e6, 4, 1930], [1e6, 4, 1973], [1e6, 4, 2008], [5e6, 7, 1968], [250000, 3, 1982], [20000000, 3, 1975]];
  for (const [savings, paycheckPct, startYear] of cases) {
    const tag = `${name} ${startYear} at ${paycheckPct}`;
    await p.evaluate(v => window.__set(v), { savings, paycheckPct, startYear });
    await p.evaluate(() => window.__end());
    const { result: { summary: s }, captions } = await p.evaluate(() => window.__state());
    assert.equal(await p.textContent("#sellerLeft"), usd(s.seller.end), tag);
    assert.equal(await p.textContent("#sellerValue"), usd(s.seller.end), tag);
    assert.equal(await p.textContent("#ownerLeft"), usd(s.owner.end), tag);
    assert.equal(await p.textContent("#ownerValue"), usd(s.owner.end), tag);
    assert.equal(await p.textContent("#cvValue"), usd(s.owner.cvEnd), tag);
    assert.equal(await p.textContent("#ownerPaid"), String(s.owner.policyPayments), tag);
    assert.equal(await p.isVisible("#ownerLasted"), !!(s.seller.missedPaychecks || s.owner.missedPaychecks), tag);
    const line = await p.textContent("#balance"), b = s.balance;
    assert.ok(line.includes(`in ${b.sellerEndedHigher} of them`) && line.includes(b.sellerRanOut ? `money in ${b.sellerRanOut}.` : "never ran out of money"), tag);
    assert.equal(line.endsWith("The policy owner never ran out."), b.ownerMissed === 0, tag);
    await checkText(p, tag); await fits(p, tag);
    for (const c of Object.values(captions)) for (const t of sentences(c.text)) graded.set(t, { g: grade(t), where: tag });
    if (savings === 1e6 || startYear === 1968 || startYear === 1975) await shot(`2_end_${startYear}`);
  }

  // a real run in real time, sampled part way through, then paused
  await p.evaluate(() => { window.__set({ savings: 1000000, paycheckPct: 4, startYear: 2000 }); });
  await shot("2_before");
  await press("#runBtn");
  await p.waitForFunction(() => window.__state().index === 1 && document.getElementById("caption").textContent.startsWith("2001"));
  await shot("2_first_payment");
  await press("#runBtn");
  const at = await p.evaluate(() => window.__state().index);
  await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => window.__state().index), at, "pause holds");
  assert.equal(await p.textContent("#runBtn"), "Resume");
  const t0 = Date.now();
  await press("#runBtn");
  await p.waitForFunction(() => window.__state().run === "ended", null, { timeout: 60000 });
  console.log(`${name}: 2000 start ran to the end in ${((Date.now() - t0) / 1000).toFixed(1)}s after resuming`);
  assert.equal(await p.textContent("#ownerLeft"), "$954,659");
  assert.equal(await p.textContent("#sellerLeft"), "$477,736");

  await press("#runBtn");
  assert.equal(await p.evaluate(() => window.__state().screen), "next");
  await checkText(p, name + " next"); await fits(p, name + " next"); await shot("3_next");
  await press("#footer a");
  const how = await visible(p);
  assert.ok(!DASH.test(how), "dash on how page: " + how.split("\n").find(l => DASH.test(l)));
  for (const s of sentences(how)) graded.set(s, { g: grade(s), where: "disclosure" });
  await fits(p, name + " how"); await shot("4_how");
  await press('[data-go="back"]');
  assert.equal(await p.evaluate(() => window.__state().screen), "next");
  await press("#startOver");
  assert.equal(await p.textContent("#yearText"), "1996");

  if (name === "desktop") {
    const st = () => p.evaluate(() => window.__state());
    await p.keyboard.press("Enter"); assert.equal((await st()).screen, "picture");
    await p.keyboard.press("a"); assert.ok(await p.isVisible("#notes")); await checkText(p, "notes"); await shot("5_notes", false);
    await p.keyboard.press("a"); assert.ok(!(await p.isVisible("#notes")));
    await p.keyboard.press("r"); assert.equal((await st()).run, "running");
    await p.keyboard.press("r"); assert.equal((await st()).run, "paused");
    await p.keyboard.press("ArrowRight"); assert.equal((await st()).run, "ended");
    await p.keyboard.press("ArrowRight"); assert.equal((await st()).screen, "next");
    await p.keyboard.press("ArrowLeft"); assert.equal((await st()).screen, "picture");
  }
  const stored = await p.evaluate(() => { try { return localStorage.length + sessionStorage.length; } catch { return 0; } });
  assert.equal(stored, 0);
  assert.deepEqual(problems, []);
  await ctx.close();
}

if (!only || only === "sheet") {
  const { p, ctx, problems } = await open("one_bad_year_advisor_sheet.html", { viewport: { width: 900, height: 1100 }, deviceScaleFactor: 2 });
  await checkText(p, "advisor sheet", { client: false });
  const pdf = await p.pdf({ path: `${shots}/advisor_sheet.pdf`, preferCSSPageSize: true, printBackground: true });
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
  assert.equal(pages, 1, `advisor sheet prints on ${pages} pages`);
  await p.screenshot({ path: `${shots}/advisor_sheet.png`, fullPage: true });
  assert.deepEqual(problems, []);
  await ctx.close();
}
await browser.close();

const hard = [...graded].filter(([s, { g }]) => g > 7.05 && !MANDATED.some(m => m.test(s))).sort((a, b) => b[1].g - a[1].g);
console.log(`${graded.size} sentences graded, ${hard.length} above grade seven`);
for (const [s, { g, where }] of hard) console.log(`  ${g.toFixed(1)} [${where}] ${s}`);
const clientHard = hard.filter(([, { where }]) => where !== "disclosure");
assert.equal(clientHard.length, 0, "client sentences above grade seven");
console.log("all browser checks passed");
