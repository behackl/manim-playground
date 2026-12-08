// Runs every example in Chrome with WebGPU and saves a screenshot of the
// canvas after each run. Fails if a run logs an error.
//
//   node tests/examples.js [URL] [OUTDIR] [name-substring ...]
//
// URL defaults to the dev server (pnpm dev), OUTDIR to test-results/examples.
// Uses the installed Google Chrome (CHROME overrides the path).
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const [
  url = "http://localhost:5173/manim/web/",
  outdir = "test-results/examples",
  ...only
] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

const idle = () => page.waitForFunction(
  () => !document.getElementById("run").disabled, null, { timeout: 180_000 });

await page.goto(url);
await idle();
const names = await page.$$eval("#examples option", (options) => options.map((o) => o.value));
let failed = 0;
for (const [index, name] of names.entries()) {
  if (only.length && !only.some((s) => name.includes(s))) continue;
  const before = errors.length;
  await page.selectOption("#examples", name); // selecting runs it
  await idle();
  await page.waitForTimeout(1500);
  const status = await page.$eval("#status", (e) => e.textContent.trim());
  const log = await page.$eval("#log", (e) => e.textContent);
  await page.locator("#canvas").screenshot({ path: `${outdir}/${String(index).padStart(2, "0")}.png` });
  const bad = log.trim() !== "" || errors.length > before;
  if (bad) failed++;
  console.log(`${bad ? "FAIL" : "ok  "} ${name} | ${status.slice(0, 90)}`);
  if (bad) console.log(log.slice(-800), errors.slice(before).join("\n").slice(0, 800));
}
await browser.close();
process.exit(failed ? 1 : 0);
