"use strict";
const el = id => document.getElementById(id);
const STORY = { savings: 1000000, paycheckPct: 4, startYear: 2000 };
const LIMITS = { minSavings: 50000, maxSavings: 20000000 };
const story = runOneBadYear(STORY);
let input = { ...STORY }, result = story, captions = {}, zooms = [], ownNumbers = false, ran = null;
let beat = -1, token = 0, fast = false, busy = false;

// ---------- time ----------
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let fitted = "", jobs = [], raf = 0, last = 0, slow = 0, still = false, drift = 0, alive = 0;
function loop(now) {
  const dt = Math.min(120, now - last); last = now;
  // On a slow machine, give up a little sharpness to keep the motion smooth.
  slow = dt > 34 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 14 && (stage.sharp || 2) > .75) { stage.sharp = Math.min(stage.sharp || 2, devicePixelRatio || 1) * .75; slow = 0; still = true; sizeStage(); }
  jobs = jobs.filter(j => { j.t += dt; const p = clamp01(j.t / j.ms); j.fn(p); if (p >= 1) j.done(); return p < 1; });
  // The camera never quite stops, so the picture feels alive. It holds still under big numbers.
  if (!still && !calm) {
    alive += ((labels.a || labels.b ? 0 : 1) - alive) * Math.min(1, dt / 900);
    drift += dt; stage.sway = Math.sin(drift / 3600) * .045 * alive;
  }
  paint();
  raf = jobs.length || (!still && !calm) ? requestAnimationFrame(loop) : 0;
}
function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
const STOP = Symbol("stop");
function tween(ms, fn) {
  const mine = token;
  if (fast || calm) { fn(1); return fast ? Promise.resolve() : wait(Math.min(ms, 350)); }
  return new Promise((ok, no) => {
    jobs.push({ t: 0, ms, fn: p => { if (mine === token) fn(p); }, done: () => mine === token ? ok() : no(STOP) });
    wake();
  });
}
const wait = ms => {
  if (fast) return Promise.resolve();
  const mine = token;
  return new Promise((ok, no) => { jobs.push({ t: 0, ms, fn() {}, done: () => mine === token ? ok() : no(STOP) }); wake(); });
};
// Glides any of the stage numbers from wherever they are now.
function glide(ms, to, ease = smooth) {
  const from = {}; for (const k in to) from[k] = S[k];
  return tween(ms, p => { const e = ease(p); for (const k in to) S[k] = mix(from[k], to[k], e); });
}

// ---------- words over the picture ----------
function words(title, sub = "", cls = "") {
  const box = el("words"), key = title + "|" + sub;
  // {r|words} turn red, {b|words} blue, {big|words} large.
  const set = () => {
    el("title").replaceChildren(...title.split(/(\{\w+\|[^}]*\})/).filter(Boolean).map(t => {
      const m = t.match(/^\{(\w+)\|([^}]*)\}$/); if (!m) return t;
      const s = document.createElement("span"); s.className = m[1]; s.textContent = m[2]; return s;
    }));
    el("sub").textContent = sub; box.className = cls;
  };
  const same = box.dataset.key === key;
  box.dataset.key = key;
  if (fast || calm) return set();
  if (same) return; // already there, or already on its way
  box.classList.add("out");
  setTimeout(() => { if (box.dataset.key === key) set(); }, 260);
}
const show = (id, on) => el(id).classList.toggle("on", !!on);
const labels = { a: false, b: false, cv: false };

function paint() {
  render();
  const place = (id, side, on) => {
    const tag = el(id); tag.classList.toggle("on", on);
    if (!on) return;
    const top = heightOf(S[side + "Inv"] + S[side + "Cv"]);
    const ghost = S[side + "Ghost"] > .02 ? heightOf(S[side + "GhostHi"]) : 0;
    const p = toScreen(S[side + "X"], Math.max(top, mix(top, Math.max(top, ghost), clamp01(S[side + "Ghost"] * 1.5))), 0);
    p.y -= Math.max(0, toScreen(S[side + "X"], top, 0).y - toScreen(S[side + "X"], top, -SLAB.d / 2).y); // clear of the far edge
    tag.style.transform = `translate(${p.x}px,${p.y}px)`;
  };
  place("tagA", "a", labels.a); place("tagB", "b", labels.b);
  el("valA").textContent = money(S.aInv + S.aCv);
  el("valB").textContent = money(S.bInv + S.bCv);
  // Long numbers shrink together, so the two never touch.
  const fit = String(Math.min(1, 10 / Math.max(el("valA").textContent.length, el("valB").textContent.length)));
  if (fit !== fitted) document.body.style.setProperty("--fit", fitted = fit);
  const cv = el("tagCv"); cv.classList.toggle("on", labels.cv);
  if (labels.cv) {
    const mid = heightOf(S.bCv) / 2, p = toScreen(S.bX + SLAB.w / 2, mid, SLAB.d / 2);
    p.x = Math.max(p.x, toScreen(S.bX + SLAB.w / 2, mid, -SLAB.d / 2).x);
    cv.style.transform = `translate(${p.x}px,${p.y}px)`;
    el("cvVal").textContent = money(S.bCv);
  }
  for (const [id, i] of [["first", 0], ["last", gridKinds.length - 1]]) {
    el(id).classList.toggle("on", beat === HONEST && S.grid >= 1);
    if (beat !== HONEST) continue;
    const g = gridSlot(i), p = toScreen(g.x, 0, g.z + (i ? .8 : -.95)); el(id).style.transform = `translate(${p.x}px,${p.y}px)`;
  }
  el("unit").textContent = `Each bundle is ${money(unit0 * Math.pow(2, Math.round(S.zoom)))}`;
}

// ---------- putting a run on the stage ----------
function useRun(r, inp) {
  result = r; captions = captionsFor(r); unit0 = inp.savings / 20;
  let top = inp.savings;
  zooms = r.years.map(y => { top = Math.max(top, y.seller.afterMarket, y.owner.afterMarket); return Math.max(0, Math.ceil(Math.log2(top / (unit0 * ROOM)) - 1e-9)); });
  const kind = (y, p) => p.missed ? "missed" : p.paidByPolicy ? "policy" : y.priorYearDown ? "bad" : "sold";
  paid = { a: r.years.map(y => kind(y, y.seller)), b: r.years.map(y => kind(y, y.owner)) };
}
function setYear(i) {
  const y = i === null ? null : result.years[i];
  show("year", y);
  const down = y && y.marketReturn < 0;
  if (y) { el("yearNum").textContent = y.year; el("year").classList.toggle("down", down); el("fell").textContent = down ? `The market fell ${(Math.abs(y.marketReturn) * 100).toFixed(1)} percent.` : ""; }
  mood(down && beat !== 6 ? "down" : beat === 6 ? "safe" : "");
}
const mood = m => { document.body.dataset.mood = m; };
async function rewind(ms = 900) {
  setYear(null); note("");
  flying = null;
  const y = result.years[0];
  S.tilesA = S.tilesB = 0;
  await glide(ms, { aInv: y.seller.start, aCv: 0, bInv: y.owner.invStart, bCv: y.owner.cvStart, zoom: 0, drop: 1, aGhost: 0, bGhost: 0 });
}
function note(text) { const c = el("caption"); if (c.textContent !== text) c.textContent = text; show("caption", text); }

async function playYear(i, { b = true, slow = 1, speak = true } = {}) {
  const y = result.years[i], a = y.seller, o = y.owner, down = y.marketReturn < 0;
  const cap = speak ? captions[i] : null;
  setYear(i);
  if (down) Object.assign(S, { aGhostHi: a.start, bGhostHi: o.start });
  const special = down || y.priorYearDown;
  await tween((special ? 520 : 300) * slow, p => {
    const e = outCubic(p);
    S.aInv = mix(a.start, a.afterMarket, e);
    S.bInv = mix(o.invStart, o.invAfterMarket, e); S.bCv = mix(o.cvStart, o.cvAfterCredit, e);
    S.zoom = mix(i ? zooms[i - 1] : 0, zooms[i], e);
    if (down) { S.aGhost = S.bGhost = 1; S.aGhostLo = S.aInv; S.bGhostLo = S.bInv + S.bCv; }
  });
  if (!b) S.bGhost = 0;
  if (cap) note(cap.text);
  if (down) await wait(160 * slow);
  const top = (side, dollars) => ({ x: S[side + "X"], y: heightOf(dollars) + .06, z: .3, s: 3.2 });
  flying = { p: 0, a: a.missed ? { ...tileSlot("a", i), s: .2 } : top("a", a.afterMarket) };
  if (b) flying.b = o.missed ? { ...tileSlot("b", i), s: .2 }
    : o.paidByPolicy ? { x: S.bX, y: heightOf(o.cvAfterCredit) * .55, z: SLAB.d / 2, s: 2.6 } : top("b", o.invAfterMarket + o.cvAfterCredit);
  await tween((special ? 620 : 300) * slow, p => {
    flying.p = p;
    const e = smooth(p);
    S.aInv = mix(a.afterMarket, a.end, e);
    S.bInv = mix(o.invAfterMarket, o.invEnd, e); S.bCv = mix(o.cvAfterCredit, o.cvEnd, e);
    S.aGhost = S.bGhost = down ? 1 - e : 0;
    if (!b) S.bGhost = 0;
  });
  flying = null; S.tilesA = i + 1; if (b) S.tilesB = i + 1;
  if (cap && cap.pause) await wait(1300);
}

// ---------- camera ----------
const heightAt = (dollars, zoom) => dollars / unit0 / Math.pow(2, zoom) * SLAB.h;
// Wide screens put words beside the picture. Tall screens put them above it.
function view(name) {
  const tall = isTall();
  const top = Math.max(...result.years.map((y, i) => Math.max(y.seller.afterMarket, y.owner.afterMarket) / unit0 / Math.pow(2, zooms[i]))) * SLAB.h;
  const runH = Math.max(10.4, top + 6.6); // the floor stays put on screen, however tall the stacks get
  const lastYear = result.years[result.years.length - 1];
  const endTop = heightAt(Math.max(lastYear.seller.end, lastYear.owner.end), zooms[zooms.length - 1]);
  const endH = Math.max(7.6, endTop * 1.8 + 1.3); // moves in on what is left
  const V = {
    hero:  { w: 5.2, h: 5.0, ty: 2.9, tx: 0, tz: .2, az: -.62, el: .16, ox: .21, oy: .03 },
    one:   { w: 7, h: 9.2, ty: 2.7, tx: 0, tz: .6, az: -.42, el: .24, ox: .2, oy: .05 },
    tiles: { w: 4.6, h: 4.6, ty: .75, tx: 0, tz: 1.1, az: -.3, el: .5, ox: .2, oy: .06 },
    pair:  { w: 13.5, h: 10.8, ty: 2.5, tx: .1, tz: .6, az: -.16, el: .22, ox: 0, oy: .13 },
    base:  { w: 6.6, h: 5.9, ty: 1.4, tx: 3.1, tz: .8, az: -.26, el: .34, ox: .18, oy: .03 },
    run:   { w: 12.5, h: runH, ty: runH * .271 - .61, tx: .1, tz: .6, az: 0, el: .26, ox: 0, oy: .01 },
    grid:  { w: 11, h: 9.2, ty: 0, tx: GRID.x, tz: GRID.z, az: -.28, el: .72, ox: .19, oy: .03 },
    end:   { w: 14.5, h: endH, ty: endH * .271 - .61, tx: .1, tz: .6, az: 0, el: .26, ox: 0, oy: .01 },
    away:  { w: 11, h: 9.2, ty: 0, tx: GRID.x + 26, tz: GRID.z, az: 0, el: .6, ox: 0, oy: 0 }
  };
  const v = { ...V[name] };
  // On a squarer screen, step back so the picture keeps its place beside the words.
  if (!tall && name !== "run" && name !== "end") v.w = Math.max(v.w, v.h * 1.76);
  if (!tall && stage.h <= 480 && name === "end") v.oy = -.04;
  if (tall) {
    v.ox = 0; v.oy = { run: -.05, end: -.05, pair: .1 }[name] ?? .12;
    if (name === "base") v.tx = 2.6;
    const need = { hero: 4.4, one: 5, tiles: 4, pair: 8.2, base: 5.4, run: 8.6, end: 8.6, grid: 9.4, away: 9 }[name];
    v.w = need; v.h = Math.min(v.h * 1.5, need * 2.4);
  }
  return v;
}
const PAIR = () => isTall() ? { aX: -2, bX: 2 } : { aX: -2.9, bX: 3.1 };

// ---------- the beats ----------
const BEATS = [
  async function open() {
    words("One bad year", "What it can do to a retirement paycheck.", "hero");
    await Promise.all([glide(1500, { ...view("hero"), aX: 0, bX: 16 }), rewind(900)]);
  },
  async function retire() {
    S.drop = 0; S.bX = 16;
    words(`You retire with ${money(STORY.savings)}.`, "It took your whole life to stack it up.");
    await Promise.all([glide(1800, { ...view("one"), aX: 0 }), glide(1800, { drop: 1 }, p => p), rewind(1)]);
  },
  async function paycheck() {
    const pay = story.summary.paycheckYear;
    words(`Now you pay yourself. ${money(pay)} a year.`, "Each December you sell some investments to do it. Most years, that is fine.");
    await Promise.all([glide(1100, { ...view("one"), aX: 0, bX: 16 }), rewind(500)]);
    const kinds = paid; paid = { a: ["sold"], b: [] };
    flying = { p: 0, a: { x: S.aX, y: heightOf(STORY.savings) + .06, z: .3, s: 3.2 } };
    await tween(1300, p => { flying.p = p; S.aInv = STORY.savings - pay * smooth(p); });
    flying = null; S.tilesA = 1;
    paid = { a: ["sold"], b: kinds.b };
  },
  async function falls() {
    words("Then the market {r|falls.}", "2000. 2001. 2002. Three bad years in a row.");
    useRun(story, STORY);
    await Promise.all([glide(900, { ...view("one"), aX: 0, bX: 16 }), rewind(600)]);
    labels.a = true;
    for (let i = 0; i < 3; i++) await playYear(i, { b: false, slow: 1.9, speak: false });
  },
  async function badSale() {
    words("You still need the paycheck. So you {r|sell while it is down.}", "Red is a sale after a bad year. What you sell cannot grow back.", "long");
    toYear(2); S.bX = 16;
    setYear(null); mood("down"); labels.a = false;
    await glide(1500, { ...view("tiles"), aX: 0 });
  },
  async function second() {
    words(`Someone else starts with the same ${money(STORY.savings)}.`, `${money(story.summary.owner.cvStart)} of it is cash value in a whole life policy.`, "top");
    const p = PAIR();
    if (S.bX > 12) S.bX = 14;
    await Promise.all([rewind(1000), glide(1700, { ...view("pair"), ...p })]);
    labels.a = labels.b = labels.cv = true;
  },
  async function policyPays() {
    words("After a bad year, {b|the policy pays him.}", "Blue is a paycheck from the policy. He sells nothing.");
    await Promise.all([rewind(500), glide(1300, { ...view("base"), aX: -14, bX: PAIR().bX })]);
    labels.cv = true;
    for (let i = 0; i < 3; i++) await playYear(i, { slow: 1.7, speak: false });
  },
  async function run() {
    words("", "", "none");
    await Promise.all([rewind(900), glide(1400, { ...view("run"), ...PAIR() })]);
    labels.a = labels.b = labels.cv = true;
    note(`Same money. Same market. Same paychecks.`);
    setYear(0); el("year").classList.remove("down");
    await wait(1300);
    for (let i = 0; i < result.years.length; i++) await playYear(i);
    await wait(500);
    setYear(null);
    note(endCaption(result.summary));
    ended(true);
    await glide(1500, view("end"));
  },
  async function honest() {
    const b = result.summary.balance;
    gridKinds = b.sellerHigher;
    words(`{big|${b.sellerEndedHigher} of ${b.windows}} times, the seller ended with more.`,
      `Each tile is one 30 year retirement since 1926. Blue is where the policy owner ended with more. ${shortfall(b)}`, "long");
    S.grid = Math.min(S.grid, 0);
    await Promise.all([glide(1900, view("grid")), (async () => { await wait(700); await glide(1700, { grid: 1 }, p => p); })()]);
  },
  async function numbers() {
    words("Now run it on your numbers.", "", "ask");
    if (isTall()) { paintInputs(); return glide(1400, view("away")); }
    // Their own money, stacked beside the questions. It changes as they type.
    Object.assign(S, { aX: -30, bX: 0, tilesA: 0, tilesB: 0, zoom: 0, grid: 0, drop: 0 });
    paintInputs();
    labels.b = labels.cv = true;
    await Promise.all([glide(1500, view("one")), glide(1500, { drop: 1 }, p => p)]);
  },
  async function next() {
    const s = result.summary;
    words("So which December are you planning for?",
      `With ${money(input.savings)} saved and a ${money(s.paycheckYear)} paycheck, the policy in this picture held ${money(s.owner.cvStart)} of cash value on the day you retired. Building it takes premiums over many years.`, "long");
    S.grid = 0;
    await Promise.all([glide(1600, { ...view("one"), aX: -30, bX: 0 }), rewind(900)]);
    labels.cv = true;
  }
];
const RUN = 7, HONEST = 8, NUMBERS = 9, NEXT = 10;
const cvLabelBeats = new Set([5, 6, 7]);

function shortfall(b) {
  const s = b.sellerRanOut ? `The seller ran out of money in ${b.sellerRanOut}.` : "The seller never ran out of money.";
  const o = b.ownerMissed ? `The policy owner ran out of money for paychecks in ${b.ownerMissed}.` : "The policy owner never ran out.";
  return `${s} ${o}`;
}
// Puts the stage at the end of year i without playing it.
function toYear(i) {
  const y = result.years[i];
  Object.assign(S, { aInv: y.seller.end, aCv: 0, bInv: y.owner.invEnd, bCv: y.owner.cvEnd, zoom: zooms[i], aGhost: 0, bGhost: 0, drop: 1, tilesA: i + 1, tilesB: i + 1 });
  flying = null;
}
function ended(on) {
  document.body.classList.toggle("ended", on);
  const s = result.summary;
  const stop = (id, m) => { el(id).textContent = on && m ? `Paychecks ran short in ${m}` : ""; };
  stop("noteA", s.seller.firstMissedYear); stop("noteB", s.owner.firstMissedYear);
  el("balance").textContent = balanceLine(s.balance);
  show("balance", on);
}

async function go(n, { quick = false } = {}) {
  if (n < 0 || n >= BEATS.length) return;
  token++; jobs = [];
  const mine = token;
  beat = n; busy = true; fast = quick;
  if (n === 0) { ownNumbers = false; input = { ...STORY }; } // a fresh start for the next client
  // Story beats always tell the 2000 story. From the run on, it is the numbers on screen.
  if (n < RUN) useRun(story, STORY); else useRun(ownNumbers ? runOneBadYear(input) : story, ownNumbers ? input : STORY);
  labels.a = n === 5 || n === 4 ? labels.a : false; labels.b = labels.cv = false;
  if (!cvLabelBeats.has(n)) labels.b = false;
  document.body.dataset.beat = n;
  setYear(null); note(""); ended(false); flying = null; S.aGhost = S.bGhost = 0;
  show("panel", n === NUMBERS); show("key", n >= 5 && n <= RUN); show("unit", (n >= 1 && n <= 3) || n === 5 || n === RUN || n === NUMBERS);
  el("bar").style.width = `${(n + 1) / BEATS.length * 100}%`;
  el("prev").disabled = n === 0; el("next").disabled = n === NEXT;
  el("noteSay").textContent = NOTES[n].say; el("noteAsk").textContent = NOTES[n].ask; el("noteAskBox").hidden = !NOTES[n].ask;
  try { await BEATS[n](); } catch (e) { if (e !== STOP) throw e; return; }
  if (mine === token) { busy = false; fast = false; paint(); if (!still && !calm) wake(); }
}
// A click during a beat finishes it. The next click moves on.
function forward() {
  if (busy) return go(beat, { quick: true });
  // New numbers run the picture again, then go on to the next step.
  const shown = ownNumbers ? ran : STORY;
  if (beat === NUMBERS) return Object.keys(STORY).some(k => input[k] !== shown[k]) ? runMine() : go(NEXT);
  if (beat === HONEST && ownNumbers) return go(NEXT);
  go(beat + 1);
}
const back = () => go(beat - 1);

// ---------- your numbers ----------
function setInput(patch) {
  const n = { ...input, ...patch };
  n.savings = Math.min(LIMITS.maxSavings, Math.max(LIMITS.minSavings, Math.round(n.savings)));
  n.paycheckPct = Math.min(70, Math.max(30, Math.round(n.paycheckPct * 10))) / 10;
  n.startYear = Math.min(2008, Math.max(MARKET_FIRST_YEAR, Math.round(n.startYear)));
  if (Object.values(n).some(Number.isNaN)) return;
  input = n; paintInputs();
}
function paintInputs() {
  const s = runOneBadYear(input).summary;
  if (document.activeElement !== el("inSavings")) el("inSavings").value = money(input.savings);
  el("inPay").value = Math.round(input.paycheckPct * 10);
  el("outPay").textContent = money(s.paycheckYear);
  el("helpPay").textContent = `About ${money(s.paycheckMonth)} a month. That is ${input.paycheckPct.toFixed(1)} percent.`;
  el("inPay").setAttribute("aria-valuetext", `${money(s.paycheckYear)} a year`);
  el("inYear").value = input.startYear;
  el("outYear").textContent = input.startYear;
  el("helpYear").textContent = `${s.yearsOfHistory} years of real history, to ${s.lastYear}.`;
  document.querySelectorAll("#ticks i").forEach(t => t.classList.toggle("on", +t.dataset.y === input.startYear));
  if (beat === NUMBERS && !isTall()) { unit0 = input.savings / 20; S.bInv = input.savings - s.owner.cvStart; S.bCv = s.owner.cvStart; paint(); }
}
function runMine() { document.activeElement.blur(); ownNumbers = true; ran = { ...input }; go(RUN); }

function wire() {
  initStage(el("scene"));
  let ticks = "";
  for (let y = MARKET_FIRST_YEAR; y <= 2008; y++) ticks += `<i data-y="${y}" class="${marketReturn(y) < 0 ? "down" : ""}" style="--p:${(y - MARKET_FIRST_YEAR) / (2008 - MARKET_FIRST_YEAR)}"></i>`;
  el("ticks").innerHTML = ticks;
  const f = el("inSavings"), read = () => { const d = f.value.split(".")[0].replace(/\D/g, ""); return d ? +d : NaN; };
  f.oninput = () => { const v = read(); if (v >= LIMITS.minSavings && v <= LIMITS.maxSavings) setInput({ savings: v }); };
  f.onblur = () => { const v = read(); if (!Number.isNaN(v)) setInput({ savings: v }); f.value = money(input.savings); };
  f.onfocus = () => f.select();
  el("inPay").oninput = e => setInput({ paycheckPct: e.target.value / 10 });
  el("inYear").oninput = e => setInput({ startYear: +e.target.value });
  el("runMine").onclick = runMine;
  el("next").onclick = forward; el("prev").onclick = back;
  el("howLink").onclick = e => { e.preventDefault(); el("how").showModal(); };
  el("howClose").onclick = () => el("how").close();
  document.addEventListener("click", e => { if (beat === NUMBERS || e.target.closest("a,button,input,dialog,label,.notes")) return; forward(); });
  addEventListener("keydown", e => {
    if (el("how").open || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const k = e.key, t = e.target;
    if (t.matches("input")) { if (k === "Enter") { e.preventDefault(); runMine(); } if (!t.matches("[type=range]") || /^Arrow|Home|End/.test(k)) return; }
    if ((k === "Enter" || k === " ") && t.closest("a,button")) return;
    if (["ArrowRight", "PageDown", " ", "Enter", "ArrowDown"].includes(k)) { e.preventDefault(); forward(); }
    else if (["ArrowLeft", "PageUp", "ArrowUp"].includes(k)) { e.preventDefault(); back(); }
    else if (k === "Home") go(0);
    else if (/^r$/i.test(k)) go(beat);
    else if (/^n$/i.test(k)) go(NUMBERS);
    else if (/^a$/i.test(k)) el("notes").hidden = !el("notes").hidden;
    else if (/^f$/i.test(k)) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  });
  addEventListener("resize", () => {
    sizeStage();
    if (busy) go(beat, { quick: true });
    else { const n = { 0: "hero", 1: "one", 2: "one", 3: "one", 4: "tiles", 5: "pair", 6: "base", 7: document.body.classList.contains("ended") ? "end" : "run", 8: "grid", 9: isTall() ? "away" : "one", 10: "one" }[beat]; Object.assign(S, view(n)); if (beat === 5 || beat === RUN) Object.assign(S, PAIR()); paint(); }
  });
}
// Testing hooks. Nothing on screen uses them.
window.__go = (n, quick = true) => { still = quick; return go(n, { quick }); };
window.__set = p => { setInput(p); ownNumbers = true; ran = { ...input }; };
window.__run = () => go(RUN);
window.__end = () => window.__go(RUN);
window.__state = () => ({ beat, busy, input: { ...input }, result, webgl: stage.ok, caption: el("caption").textContent });

wire();
Object.assign(S, view("hero"), { az: -1.1, el: .3, aX: 0, bX: 16 });
go(0);
document.fonts.ready.then(() => paint());
