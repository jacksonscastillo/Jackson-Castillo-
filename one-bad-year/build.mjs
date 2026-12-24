// Builds the presentation and the advisor sheet from src/. No dependencies: node one-bad-year/build.mjs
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
const out = {
  "one_bad_year.html": fill(src("show.html"), {
    ...shared, CSS: src("show.css"), DISCLOSURE: src("disclosure.html").trimEnd(),
    THREE: src("vendor/three.min.js").trim(), STAGE: src("stage.js").trim(), SHOW: src("show.js").trim(),
  }),
  "one_bad_year_advisor_sheet.html": fill(src("sheet.html"), shared),
};
for (const [name, html] of Object.entries(out)) {
  writeFileSync(new URL(name, import.meta.url), html);
  console.log(name, Math.round(html.length / 1024) + " KB");
}
