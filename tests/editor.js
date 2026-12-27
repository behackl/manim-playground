// Rerender and edit a shared file with the real worker. node tests/editor.js [URL]
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
const source = `from manim import *

class Shapes(Scene):
    def construct(self):
        self.play(Create(Circle(color=RED)), run_time=2)
`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.route("https://api.github.com/gists/abcde", (route) => route.fulfill({ json: {
    files: [
      ...["one.py", "two.py"].map((filename) => ({ filename, content: source })),
      { filename: "z.py", content: source + `
class Helper(Circle): pass

class Last(Scene):
    def construct(self):
        self.add(Square())
        self.wait(1)
` },
    ],
  } }));
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    window.runs = [];
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.type === "run") {
        window.runs.push(message.code);
        if (window.hold) {
          window.hold = false;
          window.release = () => send.call(this, message, ...args);
          return;
        }
      }
      return send.call(this, message, ...args);
    };
  });
  const editor = page.locator(".cm-content");
  const auto = page.getByLabel("Render on change");
  const replace = async (text) => {
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(text);
  };
  const idle = async () => {
    await page.locator("#run:enabled").waitFor({ timeout: 180_000 });
    assert.equal(await page.locator("#log").textContent(), "");
  };
  const run = async () => { await page.click("#run"); await idle(); };
  const waitRuns = (count) => page.waitForFunction((n) => window.runs.length >= n, count);
  const runs = () => page.evaluate(() => window.runs);
  await page.goto(`${base}gist/#abcde/one.py`);
  await idle();
  assert.ok(await auto.isDisabled());

  // Help uses the real Jedi package and the exact Manim sources in the worker.
  const tip = page.locator(".python-help");
  const lookup = (text) => replace(`from manim import *\n${text}`);
  await lookup("LinearGradient([RED, BLUE], ");
  await tip.waitFor();
  assert.match(await tip.locator("strong").textContent(), /^opacities/);
  assert.match(await tip.textContent(), /direction/);
  await page.screenshot({ path: "test-results/collections/signature.png" });
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await page.keyboard.insertText("direction=RIGHT");
  assert.match(await tip.locator("strong").textContent(), /^direction/);
  await lookup("LinearGradient([RED, BLUE], opacities=[1, 0.5");
  assert.match(await tip.locator("strong").textContent(), /^opacities/);
  await lookup("Create(Circle(radius=");
  assert.match(await tip.locator("strong").textContent(), /^radius/);
  await replace(source.slice(0, source.indexOf("Create(")));
  assert.match(await tip.locator("strong").textContent(), /^\*args/);
  await lookup("LinearGradient");
  await page.keyboard.press("F1");
  assert.match(await tip.textContent(), /Evenly spaced color stops/);
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await editor.getByText("LinearGradient", { exact: true }).hover({ position: { x: 30, y: 10 } });
  assert.match(await tip.textContent(), /Evenly spaced color stops/);
  await page.mouse.move(0, 0);
  await tip.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Show documentation" }).click();
  assert.match(await tip.textContent(), /Evenly spaced color stops/);
  await page.screenshot({ path: "test-results/collections/docs.png" });
  await lookup("LinearGradie");
  await page.locator(".cm-tooltip-autocomplete [aria-selected=true]").filter({ hasText: "LinearGradient" }).waitFor();
  await page.keyboard.press("Tab");
  const lastLine = editor.locator(".cm-line").last();
  assert.equal(await lastLine.textContent(), "LinearGradient");
  await page.keyboard.press("Tab");
  assert.equal(await lastLine.textContent(), "    LinearGradient");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await lastLine.textContent(), "LinearGradient");
  assert.ok(await editor.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  assert.ok(await editor.evaluate((el) => el !== document.activeElement));
  await lookup("unknown_symbol");
  await page.keyboard.press("F1");
  assert.match(await tip.textContent(), /No documentation/);
  await page.keyboard.press("Escape");
  await page.getByText("Reset", { exact: true }).click();
  assert.equal((await runs()).length, 0);
  await run();
  assert.ok(!(await auto.isChecked()));
  await page.locator("#scrub").evaluate((el) => {
    el.value = "45";
    el.dispatchEvent(new Event("input"));
  });
  await replace(source.replace("RED", "BLUE"));
  await page.getByText("Show changes", { exact: true }).click();
  assert.match(await editor.locator(".cm-deletedChunk").textContent(), /RED/);
  assert.match(await editor.locator(".cm-changedLine").first().textContent(), /BLUE/);
  await page.screenshot({ path: "test-results/collections/diff.png" });
  await run();
  assert.doesNotMatch((await runs())[1], /RED/);
  await page.getByText("Hide changes", { exact: true }).click();
  assert.equal(await editor.locator(".cm-deletedChunk").count(), 0);
  assert.match(await page.locator("#time").textContent(), /1.50 \/ 2.00/);
  assert.equal(await page.locator("#play").getAttribute("aria-label"), "Play");
  await auto.check();
  await replace("not valid python!");
  await page.locator(".status-line[data-state=error]").waitFor();
  assert.match(await page.locator("#stale").textContent(), /previous/);
  assert.ok(await page.locator("#canvas").isVisible());
  await page.evaluate(() => { window.hold = true; });
  await replace(source.replace("RED", "GREEN"));
  await waitRuns(4);
  await lookup("LinearGradient");
  await page.keyboard.press("F1");
  assert.match(await tip.textContent({ timeout: 2000 }), /No documentation/);
  await replace("raise Exception('obsolete')");
  const short = source.replace("run_time=2", "run_time=1");
  await replace(short);
  await page.waitForTimeout(700); // debounce expires while the worker is busy
  await page.evaluate(() => window.release());
  await waitRuns(5);
  await idle();
  assert.deepEqual((await runs()).slice(3).map((text) => text.trimEnd()),
                   [source.replace("RED", "GREEN").trimEnd(), short.trimEnd()]);
  assert.match(await page.locator("#time").textContent(), /1.00 \/ 1.00/);
  await replace(source + "# don't run this after navigation");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.waitForTimeout(700);
  assert.equal((await runs()).length, 5);
  assert.ok(await auto.isDisabled());
  assert.ok(await page.locator("#canvas").isHidden());
  await run();
  assert.equal(await page.locator("#play").getAttribute("aria-label"), "Pause");
  await auto.check();
  await page.evaluate(() => { window.hold = true; });
  await replace(source + "# slow");
  await waitRuns(7);
  await replace(source + "# queued");
  await page.click("#stop");
  await idle();
  assert.ok(!(await auto.isChecked()));
  assert.equal((await runs()).length, 7);
  const picker = page.locator(".scene-picker select");
  assert.equal(await picker.count(), 0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  assert.deepEqual(await picker.locator("option").allTextContents(), ["Last scene (default)", "Shapes", "Last"]);
  await run();
  assert.match(await page.locator("#status").textContent(), /Last/);
  await picker.selectOption("Shapes");
  assert.ok(await page.locator("#canvas").isHidden());
  assert.equal(page.url(), `${base}gist/#abcde/z.py?scene=Shapes`);
  await run();
  assert.match(await page.locator("#status").textContent(), /Shapes/);
  await page.screenshot({ path: "test-results/collections/picker.png" });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  assert.equal(await page.getByLabel("Always the newest version", { exact: true }).inputValue(), page.url());
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  assert.equal(await picker.inputValue(), "Shapes");
  await replace(source.replace("Shapes", "Renamed"));
  assert.match(await page.locator(".scene-picker [role=alert]").textContent(), /not found/);
  assert.ok(await page.locator("#run").isDisabled());
  await picker.selectOption("");
  await replace("class Helper: pass");
  await page.click("#run");
  await page.locator(".status-line[data-state=error]").waitFor();
  assert.match(await page.locator("#log").textContent(), /No Scene subclass/);
  assert.deepEqual(errors, []);
  console.log("Editor help, playhead, Render on change, inline diff and class selection passed.");
} finally {
  await browser.close();
}
