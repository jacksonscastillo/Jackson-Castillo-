// Browser walk through of the built files, opened from disk with the network off.
// Needs Playwright: node one-bad-year/e2e.mjs [folder for screenshots] [words|cases|bigger|keys|play|phone|sheet]
// The parts are independent, so they can run side by side.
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
  /^Building it takes premiums over many years/, /^Jackson Castillo, Northwestern Mutual$/];

const visible = p => p.evaluate(() => {
  const seen = [...document.querySelectorAll("main *:not(h1 *), footer *, .notes *")].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && (e.children.length === 0 || e.id === "title") && e.textContent.trim());
  const attrs = [...document.querySelectorAll("[aria-label],[aria-valuetext]")].flatMap(e => [e.getAttribute("aria-label"), e.getAttribute("aria-valuetext")]).filter(Boolean);
  return [document.title, ...seen.map(e => e.textContent), document.querySelector("footer p").textContent, el("inSavings").value, ...attrs].join("\n");
});
const args = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const browser = await chromium.launch({ args });
const graded = new Map();
const note = (text, where) => { for (const s of sentences(text)) graded.set(s, { g: grade(s), where }); };
function clean(text, where) {
  const hit = text.split("\n").find(l => DASH.test(l));
  assert.equal(hit, undefined, `dash or hyphen on ${where}: ${hit}`);
}
async function checkText(p, where) {
  const text = await visible(p), body = text.replaceAll("Not a projection.", "");
  clean(text, where);
  assert.ok(!BANNED.test(body), `banned word on ${where}: ${body.match(BANNED)}`);
  note(text, where);
}
async function open(file, opts, still = true) {
  const ctx = await browser.newContext({ offline: true, ...opts });
  const p = await ctx.newPage(), problems = [];
  p.on("console", m => m.type() === "error" && problems.push(m.text()));
  p.on("pageerror", e => problems.push(String(e)));
  p.on("request", r => { if (!/^(file|data|blob):/.test(r.url())) problems.push("network: " + r.url()); });
  await p.goto(url(file));
  if (still) await p.addStyleTag({ content: "*{transition:none!important}" });
  await p.evaluate(() => document.fonts.ready);
  const close = async () => { assert.deepEqual(problems, []); await ctx.close(); };
  return { p, close };
}
const part = async (name, fn) => { if (!only || only === name) { await fn(); console.log(name, "ok"); } };
const deck = "one_bad_year.html", small = { viewport: { width: 640, height: 360 } };
const st = p => p.evaluate(() => { const { beat, busy, input, result, webgl, caption } = window.__state(); return { beat, busy, input, webgl, caption, s: result.summary }; });

// Every beat, at presentation size, in words and pictures.
await part("words", async () => {
  const { p, close } = await open(deck, { viewport: { width: 1280, height: 720 } });
  assert.ok((await st(p)).webgl, "3D picture did not start");
  for (let n = 0; n <= 10; n++) {
    await p.evaluate(n => window.__go(n), n);
    await p.waitForTimeout(400);
    await checkText(p, `beat ${n}`);
    if (n === 8) {
      const said = await p.evaluate(() => el("words").innerText);
      for (const t of ["Most of the time, the seller ended with more.", "The seller won 61.", "The policy owner won 8, shown in blue.", "In 2, shown flat, both ended with nothing."]) assert.ok(said.includes(t), said);
    }
    if (n === 3) assert.equal(await p.textContent("#fell"), "The market fell 22.1 percent.");
    await p.screenshot({ path: `${shots}/beat_${n}.png` });
  }
  // On squarer screens the tiles stay on the page and off the words.
  for (const [width, height] of [[1024, 768], [1000, 708]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.__go(8));
    const gap = await p.evaluate(() => {
      const ends = ["title", "sub"].flatMap(id => { const r = document.createRange(), w = document.createTreeWalker(el(id), NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) { r.selectNodeContents(w.currentNode); out.push(...[...r.getClientRects()].map(q => q.right)); } return out; });
      const x = [...gridKinds.keys()].map(i => gridSlot(i)).flatMap(g => [toScreen(g.x - .27, .1, g.z + .45).x, toScreen(g.x + .27, .1, g.z + .45).x]);
      return { left: Math.min(...x) - Math.max(...ends), right: innerWidth - Math.max(...x, el("last").firstElementChild.getBoundingClientRect().right) };
    });
    assert.ok(gap.left > 0 && gap.right > 0, `tiles crowd the slide at ${width} by ${height}: ${JSON.stringify(gap)}`);
  }
  // The deck is presented in the room, so it never asks anyone to book or write.
  assert.equal(await p.locator('a[href^="mailto:"],a[href^="sms:"],a[href^="tel:"]').count(), 0);
  await p.evaluate(() => el("howLink").click());
  const how = await p.evaluate(() => el("how").innerText);
  clean(how, "how"); note(how, "disclosure");
  assert.ok(how.includes("5.75 percent") && how.includes("member FINRA and SIPC"));
  await close();
});

// Nothing at the ending may sit on top of anything else.
async function apart(p, tag) {
  const hits = await p.evaluate(() => {
    const ids = ["valA", "valB", "noteA", "noteB", "cvVal", "caption", "balance", "unit", "key"];
    const box = ids.map(id => { const r = document.createRange(); r.selectNodeContents(el(id)); return [id, r.getBoundingClientRect()]; }).filter(([, r]) => r.width && r.height);
    const out = box.filter(([, r]) => r.left < 0 || r.right > innerWidth || r.top < 0).map(([id]) => id + " off screen");
    box.forEach(([a, r], i) => box.slice(i + 1).forEach(([b, q]) => {
      if (el(a).closest(".tag") && el(a).closest(".tag") === el(b).closest(".tag")) return; // lines of one label, stacked by the browser
      if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 4 && q.top < r.bottom - 4) out.push(a + " on " + b);
    }));
    return out;
  });
  assert.deepEqual(hits, [], tag);
}

// Ending numbers match the engine, for ordinary and awkward cases.
const CASES = {
  cases: [[1e6, 4, 2000], [1e6, 4, 1996], [1e6, 4, 1929], [1e6, 4, 1930], [1e6, 4, 1973], [1e6, 4, 2008]],
  bigger: [[5e6, 7, 1968], [250000, 3, 1982], [2e7, 3, 1975], [2e7, 3, 1937], [1e7, 5, 1950]]
};
for (const [name, cases] of Object.entries(CASES)) await part(name, async () => {
  const { p, close } = await open(deck, small);
  for (const [savings, paycheckPct, startYear] of cases) {
    const tag = `${startYear} at ${paycheckPct}`;
    await p.evaluate(async v => { window.__set(v); await window.__end(); }, { savings, paycheckPct, startYear });
    const { s, caption } = await st(p), text = id => p.textContent("#" + id);
    assert.equal(await text("valA"), usd(s.seller.end), tag);
    assert.equal(await text("valB"), usd(s.owner.end), tag);
    assert.equal(await text("cvVal"), usd(s.owner.cvEnd), tag);
    assert.equal(await text("noteA"), s.seller.firstMissedYear ? `Paychecks ran short in ${s.seller.firstMissedYear}` : "", tag);
    assert.equal(await text("noteB"), s.owner.firstMissedYear ? `Paychecks ran short in ${s.owner.firstMissedYear}` : "", tag);
    assert.ok(caption.startsWith(String(s.lastYear)), tag);
    const line = await text("balance");
    assert.ok(line.includes(`in ${s.balance.sellerEndedHigher} of them`), tag);
    assert.equal(line.endsWith("The policy owner never ran out."), s.balance.ownerMissed === 0, tag);
    await p.waitForTimeout(150);
    await checkText(p, tag);
    note(await p.evaluate(() => Object.values(captions).map(c => c.text).join("\n")), tag);
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.waitForTimeout(250);
    await apart(p, tag);
    await p.screenshot({ path: `${shots}/end_${startYear}.png` });
    await p.setViewportSize({ width: 1024, height: 768 }); // an older square projector
    await p.waitForTimeout(250);
    await apart(p, tag + " on a square screen");
    await p.setViewportSize(small.viewport);
  }
  await close();
});

// Clicker, keys, notes and the client's own numbers.
await part("keys", async () => {
  const { p, close } = await open(deck, small);
  const on = async n => assert.equal((await st(p)).beat, n);
  await p.evaluate(() => window.__go(0));
  await p.keyboard.press("PageDown"); await on(1);
  await p.keyboard.press("PageDown"); await on(1); // finishes the beat first
  await p.waitForFunction(() => !window.__state().busy);
  await p.keyboard.press("ArrowRight"); await on(2);
  await p.keyboard.press("PageUp"); await on(1);
  await p.keyboard.press("a"); assert.ok(await p.isVisible("#notes")); await checkText(p, "notes"); await p.keyboard.press("a");
  await p.mouse.click(300, 60); await p.waitForFunction(() => !window.__state().busy);
  await p.mouse.click(300, 60); await on(2);
  await p.keyboard.press("n"); await on(9);
  await p.fill("#inSavings", "2500000"); await p.locator("#inPay").fill("50");
  await p.focus("#inYear"); await p.keyboard.press("ArrowLeft");
  assert.equal(await p.textContent("#outYear"), "1999");
  assert.equal(await p.textContent("#outPay"), "$125,000");
  assert.equal(await p.textContent("#valB"), "$2,500,000"); // the stack beside the questions follows along
  assert.equal(await p.textContent("#cvVal"), "$500,000");
  await p.click("#runMine"); await on(7);
  await p.keyboard.press("ArrowRight"); await p.waitForFunction(() => !window.__state().busy);
  const { s, input } = await st(p);
  assert.deepEqual(input, { savings: 2500000, paycheckPct: 5, startYear: 1999 });
  assert.equal(await p.textContent("#valB"), usd(s.owner.end));
  await p.keyboard.press("ArrowRight"); await on(8);
  await p.evaluate(() => window.__go(8));
  await p.keyboard.press("ArrowRight"); await on(10);
  assert.match(await p.evaluate(() => (window.__go(10), el("sub").textContent)), /\$2,500,000 saved/);
  await p.keyboard.press("Home"); await on(0);
  assert.equal((await st(p)).input.savings, 1000000);
  assert.equal(await p.evaluate(() => { try { return localStorage.length + sessionStorage.length; } catch { return 0; } }), 0);
  await close();
});

// The run plays by itself from start to finish.
await part("play", async () => {
  const { p, close } = await open(deck, { viewport: { width: 320, height: 180 } }, false);
  await p.evaluate(() => { window.__run(); });
  await p.waitForFunction(() => { const s = window.__state(); return s.beat === 7 && !s.busy; }, null, { timeout: 110000 });
  assert.equal(await p.textContent("#valA"), "$477,736");
  assert.equal(await p.textContent("#valB"), "$954,659");
  await close();
});

await part("phone", async () => {
  const { p, close } = await open(deck, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  for (const n of [1, 5, 7, 9, 10]) {
    await p.evaluate(n => window.__go(n), n);
    await p.waitForTimeout(300);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll on phone beat ${n}`);
    await p.screenshot({ path: `${shots}/phone_${n}.png` });
  }
  await p.tap("#prev");
  assert.equal((await st(p)).beat, 9);
  await close();
});

await part("sheet", async () => {
  const { p, close } = await open("one_bad_year_advisor_sheet.html", { viewport: { width: 900, height: 1100 }, deviceScaleFactor: 2 });
  clean(await p.evaluate(() => document.body.innerText), "advisor sheet");
  const pdf = await p.pdf({ path: `${shots}/advisor_sheet.pdf`, preferCSSPageSize: true, printBackground: true });
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
  assert.equal(pages, 1, `advisor sheet prints on ${pages} pages`);
  await p.screenshot({ path: `${shots}/advisor_sheet.png`, fullPage: true });
  await close();
});
await browser.close();

const hard = [...graded].filter(([s, { g }]) => g > 7.05 && !MANDATED.some(m => m.test(s))).sort((a, b) => b[1].g - a[1].g);
const client = hard.filter(([, { where }]) => where !== "disclosure");
console.log(`${graded.size} sentences graded. Above grade seven: ${client.length} on client screens, ${hard.length - client.length} on the disclosure page`);
for (const [s, { g, where }] of client) console.log(`  ${g.toFixed(1)} [${where}] ${s}`);
assert.equal(client.length, 0, "client sentences above grade seven");
