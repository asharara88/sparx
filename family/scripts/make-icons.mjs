// Draws every image file of the brand from the one drawing in lib/brand/art.json (the bear and
// the name, traced from the logo file Mido supplied on 8 December 2026): the mark as SVG and
// PNG, the app icons, the push badge, the favicon, the iPhone launch screens and the share
// image. Run with `npm run icons` after the drawing or a colour changes, and commit the result.
// Needs Playwright (preinstalled in cloud sessions; on a laptop `npm i --no-save playwright`).
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const art = JSON.parse(readFileSync(join(root, "lib/brand/art.json"), "utf8"));
const { cocoa, ivory, bear, word } = art;
const PAGE = "#f9eee0"; // the app's page colour: what a launch screen hands over to

const bearSvg = (fill, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bear.viewBox}" ${attrs}><path d="${bear.d}" fill="${fill}" fill-rule="evenodd"/></svg>`;
const wordSvg = (fill, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${word.viewBox}" ${attrs}><path d="${word.d}" fill="${fill}" fill-rule="evenodd"/></svg>`;
/** The tile: an ivory bear on cocoa. `rx` 0 is the square iPhone and maskable icons want; `scale` is the bear's height as a share of the tile. */
const tile = ({ rx = 132, scale = 0.707, bg = cocoa, fg = ivory } = {}) => {
  const h = 512 * scale, w = (h * bear.width) / bear.height;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${rx}" fill="${bg}"/>${bearSvg(fg, `x="${(512 - w) / 2}" y="${(512 - h) / 2}" width="${w}" height="${h}"`)}</svg>`;
};

const out = (rel, data) => { const p = join(root, "public", rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
out("brand/mark.svg", tile() + "\n");
out("brand/mark-mono.svg", bearSvg("#000") + "\n");

const browser = await chromium.launch(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const page = await browser.newPage({ deviceScaleFactor: 1 });
/** One PNG of `html` at w by h pixels; `clear` keeps the background transparent. */
async function shot(rel, w, h, html, clear = false) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${w}px;height:${h}px;display:grid;place-items:center;overflow:hidden">${html}</body></html>`);
  const buf = await page.screenshot({ type: "png", omitBackground: clear });
  if (rel) out(rel, buf);
  return buf;
}
const sized = (svg, px) => svg.replace("<svg ", `<svg width="${px}" height="${px}" `);

await shot("brand/mark-64.png", 64, 64, sized(tile(), 64), true);
await shot("brand/mark-256.png", 256, 256, sized(tile(), 256), true);
await shot("icons/icon-192.png", 192, 192, sized(tile(), 192), true);
await shot("icons/icon-512.png", 512, 512, sized(tile(), 512), true);
// Android crops a maskable icon to a circle 80% wide: full bleed, smaller bear.
await shot("icons/icon-512-maskable.png", 512, 512, sized(tile({ rx: 0, scale: 0.56 }), 512));
await shot("icons/apple-touch-icon.png", 180, 180, sized(tile({ rx: 0 }), 180));
// The badge is a silhouette: Android paints every opaque pixel one colour.
await shot("icons/badge-96.png", 96, 96, bearSvg("#fff", 'height="84"'), true);
// At 32 px the bear fills more of the tile, or the face closes up.
const fav = await shot("favicon-32.png", 32, 32, sized(tile({ rx: 112, scale: 0.84 }), 32), true);
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); ico[6] = 32; ico[7] = 32; ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(fav.length, 14); ico.writeUInt32LE(22, 18);
out("favicon.ico", Buffer.concat([ico, fav]));

// iPhone launch screens: the same list as LAUNCH in app/layout.tsx.
const LAUNCH = ["750x1334", "1242x2208", "1125x2436", "828x1792", "1242x2688", "1170x2532", "1284x2778", "1179x2556", "1290x2796", "1206x2622", "1320x2868"];
for (const size of LAUNCH) {
  const [w, h] = size.split("x").map(Number);
  await shot(`splash/launch-${size}.png`, w, h, `<div style="position:fixed;inset:0;background:${PAGE}"></div><div style="position:relative">${sized(tile(), Math.round(w * 0.26))}</div>`);
}

// The share image (app/welcome/page.tsx, openGraph): the logo as supplied, bear above the name.
await shot("welcome/og.png", 1200, 630, `<div style="position:fixed;inset:0;background:${ivory}"></div><div style="position:relative;display:grid;justify-items:center;gap:34px">${bearSvg(cocoa, 'height="330"')}${wordSvg(cocoa, 'height="104"')}</div>`);

await browser.close();
console.log("brand images written under public/");
