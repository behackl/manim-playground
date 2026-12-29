// The editor's settings (Vim's keys, text size, line wrapping), with the real
// worker. node tests/settings.js [URL]
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
const out = "test-results/settings";
mkdirSync(out, { recursive: true });
const short = `from manim import *

class Short(Scene):
    def construct(self):
        self.play(Create(Circle()))
`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  // See tests/examples.js.
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", ...process.platform === "linux"
    ? ["--use-webgpu-adapter=swiftshader", "--use-angle=swiftshader", "--use-vulkan=swiftshader"] : []],
});
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [], requested = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("request", (request) => requested.push(request.url()));
  const editor = page.locator(".cm-content");
  const key = (name) => page.keyboard.press(name);
  const text = () => editor.locator(".cm-line").allTextContents();
  const idle = async () => {
    await page.locator("#run:enabled").waitFor({ timeout: 180_000 });
    assert.equal(await page.locator("#log").textContent(), "");
  };
  const replace = async (source) => {
    await editor.focus();
    await key("ControlOrMeta+a");
    await page.keyboard.insertText(source);
  };
  await page.goto(base);
  await idle();

  // Settings.
  assert.ok(!requested.some((url) => /vim/i.test(url)), "Vim's keys load only when chosen");
  const gear = page.getByRole("button", { name: "Editor settings" });
  const size = () => editor.evaluate((el) => getComputedStyle(el).fontSize);
  await replace(short);
  await gear.click();
  assert.equal(await size(), "13px");
  await page.getByLabel("Text size").selectOption("18");
  assert.equal(await size(), "18px");
  await page.getByLabel("Text size").selectOption("13");
  await page.getByLabel("Wrap long lines").check();
  assert.ok(await editor.evaluate((el) => el.classList.contains("cm-lineWrapping")));
  await page.getByLabel("Key bindings").selectOption("vim");
  await page.locator(".cm-vimMode").waitFor();
  await page.screenshot({ path: `${out}/settings.png` });
  await key("Escape");
  assert.equal(await page.getByLabel("Key bindings").count(), 0);

  // Vim: motions, insert mode, undo.
  await editor.click();
  await page.keyboard.type("gg");
  await page.keyboard.type("dd");
  assert.equal((await text())[0], "");
  await page.keyboard.type("u");
  assert.equal((await text())[0], "from manim import *");
  await page.keyboard.type("O# hello");
  assert.equal((await text())[0], "# hello");
  await key("Escape");
  await page.keyboard.type("x");
  assert.equal((await text())[0], "# hell");
  await page.screenshot({ path: `${out}/vim.png` });
  // Completion: Escape closes the list or leaves insert mode, Tab accepts.
  await page.keyboard.type("Go");
  await page.keyboard.type("LinearGradie");
  await page.locator(".cm-tooltip-autocomplete [aria-selected=true]").filter({ hasText: "LinearGradient" }).waitFor();
  await key("Tab");
  assert.match((await text()).at(-1), /LinearGradient$/);
  await key("Escape");
  await page.keyboard.type("dd");
  assert.doesNotMatch((await text()).join("\n"), /LinearGradient/);
  // Ctrl+O is Vim's; it doesn't open the gallery.
  const before = await text();
  await key("Control+o");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.deepEqual(await text(), before);
  // Ctrl+Enter renders in both modes, without touching the code; so does :w.
  const renders = async (act) => {
    await act();
    await page.locator("#stop").waitFor({ timeout: 5000 });
    await idle();
    assert.deepEqual(await text(), before);
  };
  await renders(() => key("ControlOrMeta+Enter"));
  await page.keyboard.type("i");
  await renders(() => key("ControlOrMeta+Enter"));
  await key("Escape");
  await renders(async () => { await page.keyboard.type(":w"); await key("Enter"); });
  // The keyboard gets out of the editor, from both modes.
  for (const enter of ["", "i"]) {
    await editor.focus();
    await page.keyboard.type(enter);
    await key("Escape");
    await key("Tab");
    assert.ok(await editor.evaluate((el) => el !== document.activeElement), "Escape, then Tab leaves the editor");
    assert.deepEqual(await text(), before);
  }
  // Another scene, and a new visit, keep the settings.
  await key("ControlOrMeta+Shift+n");
  await page.locator(".cm-vimMode").waitFor();
  await page.reload();
  await page.locator(".cm-vimMode").waitFor();
  assert.ok(await editor.evaluate((el) => el.classList.contains("cm-lineWrapping")));
  await idle();

  // :w doesn't run a stranger's code.
  await page.route("https://api.github.com/gists/abcde", (route) => route.fulfill({ json: {
    files: [{ filename: "one.py", content: short }] } }));
  await page.goto(`${base}gist/#abcde/one.py`);
  await idle();
  await editor.click();
  await page.keyboard.type(":w");
  await key("Enter");
  await page.waitForTimeout(500);
  assert.equal(await page.locator("#stop").count(), 0);
  assert.match(await page.locator("#status").textContent(), /Press Render/);

  // Back to the standard keys, in this tab and in another one.
  const other = await context.newPage();
  await other.goto(base);
  await other.locator(".cm-vimMode").waitFor();
  await gear.click();
  await page.getByLabel("Key bindings").selectOption("standard");
  await page.locator(".cm-vimMode").waitFor({ state: "detached" });
  await other.locator(".cm-vimMode").waitFor({ state: "detached" });
  await key("Escape");

  // On a phone the menu fits.
  await page.setViewportSize({ width: 390, height: 844 });
  await gear.click();
  const box = await page.locator(".settings .menu-items").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  await page.screenshot({ path: `${out}/phone.png` });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log("Vim's keys, text size and line wrapping passed.");
} finally {
  await browser.close();
}
