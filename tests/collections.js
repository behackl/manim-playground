// Exercise a gist against the real player and Python worker without using GitHub.
// node tests/collections.js [URL]  (default: pnpm dev)
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
const id = "abcd1234";
const url = `${base}gist/#${id}`;
const names = ["1_colors.py", "2 gradients.py", "10_materials.py"];
const files = names.map((filename, i) => ({ filename, content: `from manim import *

class Example${i}(Scene):
    def construct(self):
        self.add(Circle(color=RED))
        self.wait(1)
` }));
const titles = ["Which circle is filled?", "Where does the gradient start?", names[2]];
files[0].content = `"""${titles[0]}

Predict the result before pressing Run.
Try changing RED to BLUE.
"""

` + files[0].content;
files[1].content = `#!/usr/bin/env python
# Read this first.
"""${titles[1]}

<img src="no.png"> is plain text.
"""

` + files[1].content;
const gist = {
  description: "Exploring Paint", owner: { login: "artist" }, history: [{ version: "first" }],
  files: Object.fromEntries([...files].reverse().map((file) => [file.filename, file])),
};
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  let requests = 0, workers = 0;
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("worker", () => workers++);
  await page.route(`https://api.github.com/gists/${id}`, (route) => {
    requests++;
    return route.fulfill({ json: gist });
  });
  // Hold a run until we have navigated, rather than relying on machine speed.
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    window.runs = 0;
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.type === "run") {
        window.runs++;
        if (window.holdRun) {
          window.release = () => send.call(this, message, ...args);
          return;
        }
      }
      return send.call(this, message, ...args);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const select = page.getByRole("combobox", { name: "Jump to scene" });
  const editor = page.locator(".cm-content");
  const preview = page.locator("#canvas");
  const screenshot = (name) => page.screenshot({ path: `test-results/collections/${name}.png`, fullPage: true });
  const ready = async () => {
    await page.waitForSelector("#run:enabled, .status-line[data-state=error]", { timeout: 180_000 });
    assert.ok(await page.locator("#run:enabled").count(), await page.locator("#log").textContent());
  };
  const checkFile = async (index) => {
    await page.waitForURL(`${url}/${encodeURIComponent(names[index])}`);
    assert.equal(await select.inputValue(), names[index]);
    assert.equal(await page.locator(".scene-title h2").textContent(), titles[index].replace(/\.py$/, ""));
    // CodeMirror only mounts the lines near the viewport.
    assert.ok((await editor.textContent()).includes(files[index].content.split("\n")[0]));
    assert.equal(await button("Previous").isDisabled(), index === 0);
    assert.equal(await button("Next").isDisabled(), index === names.length - 1);
  };
  await page.goto(`${url}/2%20gradients.py`);
  await checkFile(1);
  const instructions = page.locator(".instructions p");
  assert.equal(await instructions.textContent(), '<img src="no.png"> is plain text.');
  assert.equal(await instructions.locator("img").count(), 0);
  assert.match(await editor.textContent(), /#!\/usr\/bin\/env python/);
  await page.locator(".instructions summary").click();
  assert.ok(await instructions.isHidden());
  await ready();
  assert.equal(await page.evaluate(() => window.runs), 0);
  await button("Previous").focus();
  await page.keyboard.press("Enter");
  await checkFile(0);
  assert.ok(await instructions.isVisible());
  assert.match(await instructions.textContent(), /Try changing RED to BLUE/);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.insertText("# local edit\n");
  await button("Next").click();
  await checkFile(1);
  await page.goBack();
  await checkFile(0);
  assert.match(await editor.textContent(), /local edit/);
  await page.goForward();
  await checkFile(1);
  await button("Previous").click();
  await checkFile(0);
  await screenshot("draft");
  await button("Copy original link").click();
  assert.equal(await page.evaluate(() => window.copied), `${url}/${names[0]}`);
  await button("Reset").click();
  assert.doesNotMatch(await editor.textContent(), /local edit/);
  await page.keyboard.press("ControlOrMeta+z");
  assert.match(await editor.textContent(), /local edit/);
  await button("All scenes").click();
  assert.deepEqual(await page.locator(".file-list strong").allTextContents(), titles);
  assert.deepEqual(await page.locator(".file-list small").allTextContents(), names.slice(0, 2));
  await screenshot("overview");
  await page.locator(".file-list button").first().click();
  assert.match(await editor.textContent(), /local edit/);
  assert.equal(await page.evaluate(() => window.runs), 0);
  await button("Run").click();
  await ready();
  assert.ok(await preview.isVisible());
  await screenshot("rendered");
  await page.evaluate(() => { window.holdRun = true; });
  await button("Run").click();
  await select.selectOption(names[2]);
  await checkFile(2);
  assert.equal(await instructions.count(), 0);
  assert.ok(await preview.isHidden());
  await page.evaluate(() => window.release());
  await ready();
  assert.ok(await preview.isHidden());
  assert.ok(await page.locator("#play").isDisabled());
  assert.match(await page.locator("#time").textContent(), /0\.00 \/ 0\.00/);
  await page.goBack();
  await checkFile(0);
  assert.equal(await page.evaluate(() => window.runs), 2);
  assert.equal(workers, 1);
  assert.equal(requests, 1);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("manim.playground.scenes.v1")).list.length), 1);

  // A new revision, even with the same filename, is a fresh, untrusted source.
  await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
  gist.history[0].version = "second";
  files[0].content = files[0].content.replace("Try changing RED to BLUE.", "Try changing RED to BLUE.\n".repeat(40));
  await page.reload();
  await checkFile(0);
  await page.locator(".trust").waitFor();
  assert.doesNotMatch(await editor.textContent(), /local edit/);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator(".spinner").waitFor({ state: "hidden" });
  await screenshot("phone");
  assert.match(await editor.textContent(), /class Example0/);
  await editor.locator(".cm-foldPlaceholder").click();
  assert.match(await editor.textContent(), /Predict the result/);
  assert.ok(await instructions.evaluate((el) => el.scrollHeight > el.clientHeight));
  assert.ok(await page.locator("#editor").evaluate((el) => el.clientHeight >= 250));
  assert.ok(await button("Download").isEnabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.addInitScript(() => {
    for (const key of ["sessionStorage", "localStorage"]) {
      Object.defineProperty(window, key, { get() { throw new Error("storage disabled"); } });
    }
  });
  await page.reload();
  await checkFile(0);
  await button("Next").click();
  await checkFile(1);
  await editor.focus();
  await page.keyboard.insertText("# in memory\n");
  await button("Next").click();
  await button("Previous").click();
  assert.match(await editor.textContent(), /in memory/);
  gist.files = { [names[0]]: files[0] };
  await button("All scenes").click();
  await page.reload();
  await page.waitForURL(`${url}/${names[0]}`);
  assert.equal(await select.count(), 0);
  assert.deepEqual(errors, []);
  console.log("Gist navigation, drafts, reset, late render and single-file shortcut passed.");
} finally {
  await browser.close();
}
