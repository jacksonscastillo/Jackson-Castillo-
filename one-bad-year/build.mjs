// Builds the three One Bad Year files from src/. No dependencies: node one-bad-year/build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const src = f => readFileSync(new URL(`src/${f}`, import.meta.url), "utf8");
const face = (family, file, weight) => {
  const data = readFileSync(new URL(`src/fonts/${file}-latin-${weight}-normal.woff2`, import.meta.url)).toString("base64");
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
};
const FONTS = [400, 600].flatMap(w => [face("Source Serif 4", "source-serif-4", w), face("Source Sans 3", "source-sans-3", w)]).join("\n");
const shared = { FONTS, ENGINE: src("engine.js").trim(), COPY: src("copy.js").trim() };
const fill = (html, parts) => html.replace(/\{\{(\w+)\}\}/g, (_, k) => {
  if (!(k in parts)) throw new Error(`Missing part ${k}`);
  return parts[k];
});
const page = (build, extra) => fill(src("page.html"), {
  ...shared, BUILD: build, CSS: src("base.css") + src(`${build}.css`), APP: src("app.js").trim(),
  CONTACT: src(`contact-${build}.html`).trim(), DISCLOSURE: src("disclosure.html").trimEnd(), NOTESBAR: "", ...extra,
});
const NOTESBAR = `<aside class="notes" id="notes" aria-label="Advisor notes" hidden><span><b>Say</b><span id="noteSay"></span></span><span><b>Ask</b><span id="noteAsk"></span></span></aside>`;

const out = {
  "one_bad_year_desktop.html": page("desktop", { NOTESBAR }),
  "one_bad_year.html": page("phone"),
  "one_bad_year_advisor_sheet.html": fill(src("sheet.html"), shared),
};
for (const [name, html] of Object.entries(out)) {
  writeFileSync(new URL(name, import.meta.url), html);
  console.log(name, Math.round(html.length / 1024) + " KB");
}
