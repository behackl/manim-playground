// How far a render is, with the real worker. node tests/progress.js [URL]
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
const out = "test-results/progress";
mkdirSync(out, { recursive: true });
const long = `from manim import *

class Long(Scene):
    def construct(self):
        dots = VGroup(*[Dot() for _ in range(150)]).arrange_in_grid(10)
        self.add(dots)
        for angle in range(1, 13):
            self.play(Rotate(dots, PI / angle), run_time=2)
            self.wait(0.5)
`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  // See tests/examples.js.
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", ...process.platform === "linux"
    ? ["--use-webgpu-adapter=swiftshader", "--use-angle=swiftshader", "--use-vulkan=swiftshader"] : []],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const editor = page.locator(".cm-content");
  const key = (name) => page.keyboard.press(name);
  const idle = async () => {
    await page.locator("#run:enabled").waitFor({ timeout: 180_000 });
    assert.equal(await page.locator("#log").textContent(), "");
  };
  const replace = async (source) => {
    await editor.focus();
    await key("ControlOrMeta+a");
    await page.keyboard.insertText(source);
  };
  /** What the page says while it renders, until it is done. */
  const watchRender = async (name) => {
    await page.locator("#stop").waitFor();
    const seen = [];
    let pictured = false;
    while (await page.locator("#stop").count()) {
      const now = await page.evaluate(() => ({
        text: document.querySelector(".progress-text")?.textContent, status: document.getElementById("status").textContent,
        share: document.querySelector(".progress")?.getAttribute("aria-valuenow") }));
      if (now.text) seen.push(now);
      if (seen.length > 12 && !pictured) { pictured = true; await page.screenshot({ path: `${out}/${name}.png` }); }
      await page.waitForTimeout(50);
    }
    await idle();
    return seen;
  };
  await page.goto(base);
  await idle();

  // The first time, how long the scene will be is unknown: only how far it is.
  await replace(long);
  await page.evaluate(() => { // the starter scene's length says nothing about this one
    const key = "manim.playground.scenes.v1", saved = JSON.parse(localStorage.getItem(key));
    for (const scene of saved.list) delete scene.duration;
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  let seen = await watchRender("first");
  assert.ok(seen.length > 5, `progress was shown ${seen.length} times`);
  assert.ok(seen.every(({ share }) => share === null || share === undefined));
  const seconds = seen.map((s) => parseFloat(s.text));
  assert.deepEqual(seconds, [...seconds].sort((a, b) => a - b));
  assert.ok(seconds.at(-1) > 20, `the last was ${seconds.at(-1)} s`);
  assert.ok(seen.some(({ status }) => /^Rendering · animation \d+: Rotate$/.test(status)), seen.at(-1).status);
  assert.match(await page.locator("#status").textContent(), /^Long · rendered in/);
  await page.locator(".progress-text").waitFor({ state: "detached" }); // it fades

  // The next time, also after a reload, there is a bar.
  await page.reload();
  seen = await watchRender("again");
  const shares = seen.map(({ share }) => Number(share));
  assert.match(seen.at(-1).text, /of about 30\.0 s$/);
  assert.ok(shares.at(-1) > 80 && shares.every((s) => s <= 100), shares.join());

  // Longer than expected: no bar that stays full.
  await replace(long.replace("13)", "16)"));
  await key("ControlOrMeta+Enter");
  seen = await watchRender("longer");
  assert.match(seen.at(-1).text, /so far$/);
  assert.equal(seen.at(-1).share, undefined);
  assert.deepEqual(errors, []);
  console.log("Progress of first, repeated and longer renders passed.");
} finally {
  await browser.close();
}
