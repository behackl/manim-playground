// Runs every example in Chrome with WebGPU and saves a screenshot of the
// canvas after each run. Fails if a run logs an error or shows nothing.
//
//   node tests/examples.js [--url URL] [--out DIR] [--thumbnails] [name ...]
//
// --url    the page; default the dev server (pnpm dev)
// --out    the screenshots; default test-results/examples
// --thumbnails   also write the gallery's thumbnails to app/src/examples/thumbnails/
// names    run only the examples whose id contains one of them
// --browser firefox|webkit: Playwright's builds of those instead
// (`node node_modules/playwright-core/cli.js install firefox`). Firefox runs in
// a window: headless, its WebGPU is blocklisted.
// Uses the installed Google Chrome (CHROME overrides the path).
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, firefox, webkit } from "playwright-core";

import { parseArgs } from "node:util";

const { values, positionals: only } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string", default: "http://localhost:5173/manim/web/" },
    out: { type: "string", default: "test-results/examples" },
    thumbnails: { type: "boolean", default: false },
    browser: { type: "string", default: "chrome" },
  },
});
const { url, out: outdir, thumbnails } = values;
mkdirSync(outdir, { recursive: true });

const browser = values.browser === "firefox"
  ? await firefox.launch({ headless: false, firefoxUserPrefs: { "dom.webgpu.enabled": true, "gfx.webgpu.ignore-blocklist": true } })
  : values.browser === "webkit"
    ? await webkit.launch({ headless: true })
    : await chromium.launch({
      executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      // Headless Chrome on Linux builds scenes but shows a black canvas, unless
      // everything is drawn in software.
      args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", ...process.platform === "linux"
        ? ["--use-webgpu-adapter=swiftshader", "--use-angle=swiftshader", "--use-vulkan=swiftshader"] : []],
      headless: true,
    });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

const idle = () => page.waitForFunction(
  () => document.getElementById("run")?.disabled === false, null, { timeout: 180_000 });

/** Whether there is anything but black on the canvas, inside its frame. */
const visible = (png) => page.evaluate(async (base64) => {
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  const [width, height] = [image.width - 40, image.height - 40];
  const context = new OffscreenCanvas(width, height).getContext("2d");
  context.drawImage(image, -20, -20);
  return context.getImageData(0, 0, width, height).data.some((value, i) => i % 4 < 3 && value > 60);
}, png.toString("base64"));

// A 480×270 WebP of a PNG screenshot, scaled in the page.
const toWebp = (png) => page.evaluate(async (base64) => {
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
  canvas.getContext("2d").drawImage(image, 0, 0, 480, 270);
  return canvas.toDataURL("image/webp", 0.82).split(",")[1];
}, png.toString("base64"));

await page.goto(url);
await idle();
await page.click(".scene-switch");
const ids = await page.$$eval(".card[data-example]", (cards) =>
  cards.map((c) => c.dataset.example));
const examples = await page.$$eval(".card[data-example]", (cards) => cards.map((card) => ({
  id: card.dataset.example,
  interactive: card.dataset.interactive === "true",
  thumbnailAt: card.dataset.thumbnailAt ? Number(card.dataset.thumbnailAt) : undefined,
})));
await page.keyboard.press("Escape");

// Thumbnails: a still near the end of a scene (or at its thumbnailAt), and
// for interactive scenes, the state after a few drags and clicks.
async function pose(example) {
  if (example.interactive) {
    const box = await page.locator("#canvas").boundingBox();
    const at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
    for (const [x, y] of [[0.3, 0.3], [0.5, 0.25], [0.7, 0.35]]) {
      await page.mouse.move(...at(x, y));
      await page.mouse.down();
      await page.mouse.move(...at(x + 0.1, y + 0.2), { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(250);
    }
    await page.mouse.move(...at(0.62, 0.62), { steps: 12 });
    await page.waitForTimeout(600);
    return;
  }
  const max = Number(await page.$eval("#scrub", (e) => e.max));
  const frame = Math.round(max * (example.thumbnailAt ?? 0.97));
  await page.$eval("#scrub", (e, value) => {
    e.value = String(value);
    e.dispatchEvent(new Event("input", { bubbles: true }));
  }, frame);
  await page.waitForTimeout(400);
}
await page.keyboard.press("Escape");
let failed = 0;
const webps = {}; // written at the end: new files under app/src/ reload the dev server's page
for (const id of ids) {
  if (only.length && !only.some((s) => id.includes(s))) continue;
  const before = errors.length;
  await page.click(".scene-switch");
  await page.click(`.card[data-example="${id}"]`); // opening an example runs it
  await idle();
  await page.waitForTimeout(1500);
  const status = await page.$eval("#status", (e) => e.textContent.trim());
  const log = await page.$eval("#log", (e) => e.textContent);
  if (thumbnails) await pose(examples.find((e) => e.id === id));
  const png = await page.locator("#canvas").screenshot({ path: `${outdir}/${id}.png` });
  if (thumbnails) {
    webps[id] = Buffer.from(await toWebp(png), "base64");
  }
  if (!await visible(png)) errors.push("The canvas is black.");
  const bad = log.trim() !== "" || errors.length > before;
  if (bad) failed++;
  console.log(`${bad ? "FAIL" : "ok  "} ${id} | ${status.slice(0, 90)}`);
  if (bad) console.log(log.slice(-800), errors.slice(before).join("\n").slice(0, 800));
}
await browser.close();
for (const [id, webp] of Object.entries(webps)) writeFileSync(`app/src/examples/thumbnails/${id}.webp`, webp);
process.exit(failed ? 1 : 0);
