"use strict";
const el = id => document.getElementById(id);
const DEFAULTS = { savings: 1000000, paycheckPct: 4, startYear: 1996 };
const LIMITS = { minSavings: 50000, maxSavings: 20000000 };
const CHIPS = [250000, 500000, 1000000, 2000000, 5000000];
const SLATE = "#4B5563", BLUE = "#5C79A6", LINE = "#E5E7EB", GRAY = "#6B7280";

let input = { ...DEFAULTS };
let result = null, captions = {}, zoom = [];
let screen = "numbers", backTo = "numbers";

// ---------- numbers ----------
function recompute() {
  result = runOneBadYear(input);
  captions = captionsFor(result);
  zoom = zoomLevels();
  resetRun();
  paintNumbers();
  paintNext();
}

function paintNumbers() {
  const s = result.summary;
  if (document.activeElement !== el("savings")) el("savings").value = money(input.savings);
  document.querySelectorAll("[data-savings]").forEach(b =>
    b.setAttribute("aria-pressed", String(+b.dataset.savings === input.savings)));
  el("pct").value = Math.round(input.paycheckPct * 10);
  el("pct").style.setProperty("--fill", (input.paycheckPct - 3) / 4);
  const pay = `${money(s.paycheckYear)} a year, about ${money(s.paycheckMonth)} a month`;
  el("payYear").textContent = `${money(s.paycheckYear)} a year,`;
  el("payMonth").textContent = `about ${money(s.paycheckMonth)} a month`;
  el("pctText").textContent = `${input.paycheckPct.toFixed(1)} percent of savings`;
  el("pct").setAttribute("aria-valuetext", pay);

  const onStrip = input.startYear <= BALANCE_LAST_START;
  el("yearText").textContent = input.startYear;
  el("yearInput").value = Math.min(input.startYear, BALANCE_LAST_START);
  el("yearInput").setAttribute("aria-valuetext", String(input.startYear));
  el("historyText").textContent = `${s.yearsOfHistory} years of history, ${s.firstYear} to ${s.lastYear}.`;
  document.querySelectorAll("[data-year]").forEach(b =>
    b.setAttribute("aria-pressed", String(+b.dataset.year === input.startYear)));
  document.querySelectorAll("#ticks i").forEach(t =>
    t.classList.toggle("on", onStrip && +t.dataset.y === input.startYear));
  el("earlier").disabled = input.startYear <= MARKET_FIRST_YEAR;
  el("later").disabled = input.startYear >= BALANCE_LAST_START;
}

function paintNext() {
  const s = result.summary;
  el("nextLine").textContent = `With ${money(input.savings)} saved and a ${money(s.paycheckYear)} paycheck, ` +
    `the policy in this picture held ${money(s.owner.cvStart)} of cash value on the day you retired.`;
}

function setInput(patch) {
  const next = { ...input, ...patch };
  next.savings = Math.min(LIMITS.maxSavings, Math.max(LIMITS.minSavings, Math.round(next.savings)));
  next.paycheckPct = Math.min(70, Math.max(30, Math.round(next.paycheckPct * 10))) / 10;
  next.startYear = Math.min(2008, Math.max(MARKET_FIRST_YEAR, Math.round(next.startYear)));
  if (Object.values(next).some(Number.isNaN)) return;
  input = next;
  recompute();
}

function buildInputs() {
  el("savingsChips").innerHTML = CHIPS.map(v =>
    `<button type="button" class="chip" data-savings="${v}">${v >= 1e6 ? "$" + v / 1e6 + "M" : "$" + v / 1e3 + "K"}</button>`).join("");
  el("savingsChips").onclick = e => { const b = e.target.closest("[data-savings]"); if (b) setInput({ savings: +b.dataset.savings }); };
  const field = el("savings");
  const parse = () => { const d = field.value.split(".")[0].replace(/\D/g, ""); return d ? +d : NaN; };
  field.oninput = () => { const v = parse(); if (v >= LIMITS.minSavings && v <= LIMITS.maxSavings) setInput({ savings: v }); };
  field.onchange = () => { const v = parse(); if (!Number.isNaN(v)) setInput({ savings: v }); field.value = money(input.savings); };
  field.onfocus = () => field.select();
  el("pct").oninput = e => setInput({ paycheckPct: e.target.value / 10 });

  const span = BALANCE_LAST_START - MARKET_FIRST_YEAR;
  let ticks = "";
  for (let y = MARKET_FIRST_YEAR; y <= BALANCE_LAST_START; y++) {
    ticks += `<i data-y="${y}" class="${marketReturn(y) < 0 ? "down" : ""}" style="--p:${(y - MARKET_FIRST_YEAR) / span}"></i>`;
  }
  el("ticks").innerHTML = ticks;
  el("yearInput").oninput = e => setInput({ startYear: +e.target.value });
  // From 2000 or 2008 the strip is parked at its end, so a tap there fires no input event.
  el("yearInput").onclick = e => { if (input.startYear > BALANCE_LAST_START) setInput({ startYear: +e.target.value }); };
  el("earlier").onclick = () => setInput({ startYear: Math.min(input.startYear - 1, BALANCE_LAST_START) });
  el("later").onclick = () => setInput({ startYear: input.startYear + 1 });
  el("yearChips").onclick = e => { const b = e.target.closest("[data-year]"); if (b) setInput({ startYear: +b.dataset.year }); };
}

// ---------- the picture ----------
const MARKET_MS = 400, PAY_MS = 300, PAUSE_MS = 1200, STACK_ROOM = 42.5;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const run = { state: "idle", index: -1, t: 0, last: 0, raf: 0 };
let geo = null;

const lerp = (a, b, p) => a + (b - a) * p;
const ease = p => 1 - Math.pow(1 - p, 3);

// Blocks start at a twentieth of savings. When a stack would outgrow the picture,
// each block doubles in value for both stacks and stays there.
function zoomLevels() {
  let top = input.savings;
  return result.years.map(y => {
    top = Math.max(top, y.seller.afterMarket, y.owner.afterMarket);
    return Math.max(0, Math.ceil(Math.log2(top / (input.savings * 2)) - 1e-9));
  });
}

function layout(retry) {
  const canvas = el("canvas"), box = el("people").getBoundingClientRect();
  if (!box.width) {
    geo = null;
    if (!retry) requestAnimationFrame(() => { if (layout(true)) draw(); });
    return false;
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(box.width * dpr);
  canvas.height = Math.round(box.height * dpr);
  const rel = id => { const r = el(id).getBoundingClientRect(); return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }; };
  geo = { dpr, w: box.width, h: box.height,
    seller: { bar: rel("sellerBar"), tray: rel("sellerTray") },
    owner: { bar: rel("ownerBar"), tray: rel("ownerTray") } };
  return true;
}

// What the picture shows at this moment. Values are engine values, or a glide between two of them.
function moment() {
  const ys = result.years;
  if (run.index < 0) {
    const a = ys[0];
    return { seller: a.seller.start, inv: a.owner.invStart, cv: a.owner.cvStart, zoom: 0, done: 0, fall: null };
  }
  const y = ys[run.index], z0 = run.index ? zoom[run.index - 1] : 0, z1 = zoom[run.index];
  if (run.t < MARKET_MS) {
    const p = reduceMotion ? 1 : ease(run.t / MARKET_MS);
    return { seller: lerp(y.seller.start, y.seller.afterMarket, p), inv: lerp(y.owner.invStart, y.owner.invAfterMarket, p),
      cv: lerp(y.owner.cvStart, y.owner.cvAfterCredit, p), zoom: lerp(z0, z1, p), done: run.index, fall: null };
  }
  const p = reduceMotion ? 1 : ease(Math.min(1, (run.t - MARKET_MS) / PAY_MS));
  return { seller: lerp(y.seller.afterMarket, y.seller.end, p), inv: lerp(y.owner.invAfterMarket, y.owner.invEnd, p),
    cv: lerp(y.owner.cvAfterCredit, y.owner.cvEnd, p), zoom: z1, done: p >= 1 ? run.index + 1 : run.index, fall: p < 1 ? p : null };
}

function draw() {
  if (!result) return;
  const m = moment();
  const y = result.years[Math.max(0, run.index)];
  el("sellerValue").textContent = money(m.seller);
  el("ownerValue").textContent = money(m.inv + m.cv);
  el("cvValue").textContent = money(m.cv);
  el("year").textContent = y.year;
  el("yearBox").classList.toggle("down", run.index >= 0 && y.marketReturn < 0);
  const unit = input.savings / 20 * Math.pow(2, Math.round(m.zoom));
  el("blockText").textContent = `Each block is ${money(unit)}`;
  el("missedKey").hidden = !result.years.slice(0, m.done).some(q => q.seller.missed || q.owner.missed);
  if (!geo) return;

  const c = el("canvas").getContext("2d");
  c.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
  c.clearRect(0, 0, geo.w, geo.h);
  const px = geo.seller.bar.h / (input.savings / 20 * STACK_ROOM * Math.pow(2, m.zoom)); // pixels per dollar

  const sellerTop = stack(c, geo.seller.bar, 0, m.seller, unit, px, SLATE);
  const cvTop = stack(c, geo.owner.bar, 0, m.cv, unit, px, BLUE);
  const ownerTop = stack(c, geo.owner.bar, m.cv, m.inv, unit, px, SLATE);
  // The value rides on top of its stack.
  el("sellerValue").style.transform = `translateY(${Math.max(0, sellerTop - geo.seller.bar.y)}px)`;
  el("ownerValue").style.transform = `translateY(${Math.max(0, ownerTop - geo.owner.bar.y)}px)`;
  for (const side of ["seller", "owner"]) {
    const b = geo[side].bar;
    c.fillStyle = GRAY;
    c.fillRect(b.x, b.y + b.h, b.w, 1);
  }

  const total = result.years.length;
  for (let i = 0; i < total; i++) {
    for (const side of ["seller", "owner"]) {
      const slot = traySlot(geo[side].tray, i);
      const p = result.years[i][side];
      const color = side === "owner" && p.paidByPolicy ? BLUE : SLATE;
      if (i < m.done) {
        if (p.missed) { c.strokeStyle = GRAY; c.lineWidth = 1; c.strokeRect(slot.x + .5, slot.y + .5, slot.w - 1, slot.h - 1); }
        else { c.fillStyle = color; c.fillRect(slot.x, slot.y, slot.w, slot.h); }
      } else {
        c.fillStyle = LINE;
        c.fillRect(slot.x, slot.y + slot.h - 1, slot.w, 1);
        if (i === run.index && m.fall !== null && !p.missed) {
          const bar = geo[side].bar;
          const top = side === "seller" ? sellerTop : p.paidByPolicy ? cvTop : ownerTop;
          const w = lerp(bar.w * .5, slot.w, m.fall), h = lerp(12, slot.h, m.fall);
          const x = lerp(bar.x + bar.w * .25, slot.x, m.fall), yy = lerp(top - 12, slot.y, m.fall);
          c.fillStyle = "#fff"; c.fillRect(x - 1.5, yy - 1.5, w + 3, h + 3);
          c.fillStyle = color; c.fillRect(x, yy, w, h);
        }
      }
    }
  }
}

// Draws `dollars` as blocks sitting on `below` dollars. Returns the y of the top edge.
function stack(c, bar, below, dollars, unit, px, color) {
  const base = bar.y + bar.h - below * px;
  c.fillStyle = color;
  const step = unit * px, gap = step >= 5 ? 1.25 : .75;
  for (let d = 0; d < dollars; d += unit) {
    const h = Math.min(unit, dollars - d) * px;
    if (h > .3) c.fillRect(bar.x, base - d * px - h, bar.w, Math.max(.5, h - (h > gap + .5 ? gap : 0)));
  }
  return base - dollars * px;
}

function traySlot(t, i) {
  const w = t.w / 15, h = t.h / 2;
  return { x: t.x + (i % 15) * w, y: t.y + Math.floor(i / 15) * h, w: w - 2, h: h - 3 };
}

const yearLength = i => MARKET_MS + PAY_MS + (captions[i] && captions[i].pause ? PAUSE_MS : 0);

function frame(now) {
  if (run.state !== "running") return;
  run.t += Math.min(100, now - run.last);
  run.last = now;
  if (run.t >= MARKET_MS && captions[run.index]) say(captions[run.index].text);
  if (run.t >= yearLength(run.index)) {
    if (run.index === result.years.length - 1) return finish();
    run.t = Math.min(16, run.t - yearLength(run.index));
    run.index++;
  }
  draw();
  run.raf = requestAnimationFrame(frame);
}

function say(text) { if (el("caption").textContent !== text) el("caption").textContent = text; }

function resetRun() {
  cancelAnimationFrame(run.raf);
  Object.assign(run, { state: "idle", index: -1, t: 0 });
  paintRun();
  draw();
}

function start() {
  resetRun();
  run.index = 0;
  run.last = performance.now();
  run.state = "running";
  paintRun();
  run.raf = requestAnimationFrame(frame);
}

function togglePause() {
  if (run.state === "running") { run.state = "paused"; cancelAnimationFrame(run.raf); }
  else if (run.state === "paused") { run.state = "running"; run.last = performance.now(); run.raf = requestAnimationFrame(frame); }
  paintRun();
}

function finish() {
  cancelAnimationFrame(run.raf);
  run.index = result.years.length - 1;
  run.t = MARKET_MS + PAY_MS;
  run.state = "ended";
  paintRun();
  layout();
  draw();
}

function paintRun() {
  const s = result.summary, ended = run.state === "ended";
  if (run.state === "idle") say(`Both start with ${money(input.savings)}. Watch where each paycheck comes from.`);
  if (ended) say(endCaption(s));
  el("runBtn").textContent = { idle: "Run it", running: "Pause", paused: "Resume", ended: "Next" }[run.state];
  el("again").hidden = !ended;
  el("balance").textContent = balanceLine(s.balance);
  el("sellerRead").hidden = el("ownerRead").hidden = !ended;
  el("sellerLeft").textContent = money(s.seller.end);
  el("ownerLeft").textContent = money(s.owner.end);
  el("ownerPaid").textContent = s.owner.policyPayments;
  const someoneOut = s.seller.missedPaychecks || s.owner.missedPaychecks;
  document.querySelectorAll(".lasted").forEach(r => { r.hidden = !someoneOut; });
  el("sellerLasted").textContent = `${s.seller.yearsLasted} of ${s.yearsOfHistory}`;
  el("ownerLasted").textContent = `${s.owner.yearsLasted} of ${s.yearsOfHistory}`;
}

function runButton() {
  if (run.state === "idle") start();
  else if (run.state === "ended") show("next");
  else togglePause();
}

// ---------- screens ----------
function show(name) {
  if (name === "how" && screen !== "how") backTo = screen;
  if (run.state === "running" && name !== "picture") togglePause();
  screen = name;
  document.querySelectorAll("[data-screen]").forEach(s => { s.hidden = s.dataset.screen !== name; });
  el("footer").hidden = name === "how";
  if (NOTES[name] && el("noteSay")) { el("noteSay").textContent = NOTES[name].say; el("noteAsk").textContent = NOTES[name].ask; }
  window.scrollTo(0, 0);
  const h = document.querySelector(`[data-screen="${name}"] [data-focus]`);
  if (h) h.focus({ preventScroll: true });
  if (name === "picture") { layout(); draw(); }
}

function wire() {
  buildInputs();
  document.addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) { e.preventDefault(); show(b.dataset.go === "back" ? backTo : b.dataset.go); } });
  el("runBtn").onclick = runButton;
  el("again").onclick = start;
  el("startOver").onclick = () => { input = { ...DEFAULTS }; recompute(); show("numbers"); };
  addEventListener("resize", () => { if (screen === "picture") { layout(); draw(); } });
  if (BUILD === "desktop") wireDesktop();
}

function wireDesktop() {
  el("people").onclick = () => { if (run.state === "running" || run.state === "paused") togglePause(); };
  const advance = () => {
    if (screen === "numbers") show("picture");
    else if (screen === "how") show(backTo);
    else if (screen === "picture") { if (run.state === "idle") start(); else if (run.state === "ended") show("next"); else finish(); }
  };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target, k = e.key;
    if (t.matches("input[type=text]")) { if (k === "Enter") { t.blur(); advance(); } return; }
    if (k === "Enter") { if (!t.closest("button, a")) { e.preventDefault(); advance(); } return; }
    if (t.matches("input[type=range]") && k.startsWith("Arrow")) return;
    if (k === "ArrowRight") { e.preventDefault(); advance(); }
    else if (k === "ArrowLeft") { if (screen === "next") show("picture"); else if (screen === "picture") show("numbers"); else if (screen === "how") show(backTo); }
    else if (k === "r" || k === "R") { if (screen === "picture") { if (run.state === "running" || run.state === "paused") togglePause(); else start(); } }
    else if (k === "a" || k === "A") { el("notes").hidden = !el("notes").hidden; layout(); draw(); }
    else if (k === "f" || k === "F") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  });
}

// Testing hooks. Nothing on screen uses them.
window.__set = patch => setInput(patch);
window.__run = () => { if (screen !== "picture") show("picture"); start(); };
window.__end = () => { if (screen !== "picture") show("picture"); finish(); };
window.__state = () => ({ screen, input: { ...input }, run: run.state, index: run.index, caption: el("caption").textContent, captions, result });

wire();
recompute();
show("numbers");
document.fonts.ready.then(() => { if (screen === "picture") { layout(); draw(); } });
