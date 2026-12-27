// Build a collection of one's own scenes in Chrome. node tests/local-collections.js [URL]
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
});
const file = (name, title, cls) => ({ name, mimeType: "text/x-python", buffer: Buffer.from(
  `"""${title}\n\nPress Run.\n"""\nfrom manim import *\n\nclass ${cls}(Scene):\n    def construct(self):\n        self.play(Create(Circle()))\n`) });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("dialog", (dialog) => dialog.accept());
  const button = (name, on = page) => on.getByRole("button", { name, exact: true });
  const titles = (on = page) => on.locator(".collection-view .open strong").allTextContents();
  const screenshot = (name) => page.screenshot({ path: `test-results/collections/${name}.png` });
  const status = (text) => page.waitForFunction((t) => document.querySelector("#status").textContent.includes(t), text,
                                               { timeout: 90000 });

  await page.goto(base);
  await status("rendered in");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  assert.doesNotMatch(await page.locator("#run").getAttribute("class"), /primary/); // nothing to render
  await page.keyboard.type("\n# my edit\n");

  // The old picture says so, and offers the new one.
  await page.getByText("Showing the previous version").waitFor();
  assert.match(await page.locator("#run").getAttribute("class"), /primary/);
  await button("Render the current version").click();
  await page.getByText("Showing the previous version").waitFor({ state: "detached" });
  await page.locator("#run:enabled:not(.primary)").waitFor();

  // An empty collection, then a new scene, one of the user's, and files.
  await button("New").click();
  await page.getByRole("menuitem", { name: "Collection" }).click();
  await page.keyboard.type("Intro to updaters"); // the name is selected
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".scene-bar h2").first().textContent(), "Intro to updaters");
  await screenshot("own-empty");
  const existing = page.getByLabel("Add a scene you have, or an example");
  await existing.selectOption({ label: "MyScene" });
  await page.locator(".collection-view input[type=file]").setInputFiles([
    file("10_last.py", "Follow the dot", "Follow"), file("2_first.py", "What is an updater?", "What")]);
  await page.waitForFunction(() => document.querySelectorAll(".collection-view li").length === 3);
  assert.deepEqual(await titles(), ["MyScene", "What is an updater?", "Follow the dot"]);
  assert.equal(await existing.getByRole("group", { name: "Your scenes" }).count(), 0);

  // A copy of an example, which moves out again and is then deleted, with a change of mind.
  await existing.selectOption({ label: "Solving an equation" });
  assert.equal((await titles()).at(-1), "Solving an equation");
  await button("More for Solving an equation").click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  assert.equal((await titles()).length, 3);
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Undo");
  await page.keyboard.press("Enter");
  assert.equal((await titles()).at(-1), "Solving an equation");
  // The example's own bar: its actions stand together at the right end.
  await page.locator(".collection-view .open", { hasText: "Solving an equation" }).click();
  await status("Equations");
  const actions = await page.locator(".scene-actions > *").evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect().toJSON()));
  assert.equal(actions.length, 2); // Share and the menu
  assert.ok(actions[1].left - actions[0].right < 16, "a gap between the actions");
  assert.ok(await page.locator(".scene-bar").evaluate((e) => e.getBoundingClientRect().right) - actions[1].right < 30);
  await button("All scenes").click();
  await button("More for Solving an equation").click();
  await screenshot("own-menu");
  await page.getByRole("menuitem", { name: "Move out" }).click();
  assert.equal((await titles()).length, 3);
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Follow the dot/); // the nearest row

  // Reordering keeps the focus, so the keyboard can move a scene several places.
  await button("Move Follow the dot up").click();
  await page.keyboard.press("Enter");
  assert.deepEqual(await titles(), ["Follow the dot", "MyScene", "What is an updater?"]);
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), "Move Follow the dot down");
  const row = await page.locator(".collection-view li").first().boundingBox();
  assert.ok(row.height < 60, `a scene takes one line, not ${row.height}px`);
  await screenshot("own-overview");

  // A description in Markdown and TeX, as one writes it.
  await button("Add a description").click();
  await page.getByLabel("Description", { exact: true }).last().fill(
    "Updaters run **every frame**: $\\boxed{f(x)}$\n\n$$\n\\frac{d}{dt} x(t) = v(t)\n$$\n\n- for $x \\ge 0$\n- see [the docs](https://docs.manim.community)\n\n<img src=x onerror=alert(1)>");
  const description = page.locator(".description .markdown");
  await description.locator(".math.block svg").waitFor();
  await button("Done").click();
  assert.equal(await description.locator("strong").textContent(), "every frame");
  assert.equal(await description.locator(".math svg").count(), 3);
  assert.equal(await description.locator("img").count(), 0);
  await screenshot("own-description");

  // Work through it: a scene runs, Next goes on, All scenes comes back.
  await page.locator(".collection-view .open").first().focus();
  await page.keyboard.press("Enter");
  await status("Follow");
  assert.equal(await page.evaluate(() => document.activeElement.className), "scene-bar"); // not lost
  assert.match(await page.locator(".cm-content").textContent(), /class Follow/);
  // Its docstring shows as instructions, live, and names the scene.
  assert.match(await page.locator(".instructions .markdown").textContent(), /Press Run/);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("End");
  await page.keyboard.type(" closely");
  assert.equal(await page.locator(".scene-title h2").textContent(), "Follow the dot closely");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.type(" It draws $x^2 + y^2 = r^2$.");
  await page.locator(".instructions .math svg").waitFor();
  const nav = await page.locator(".collection").boundingBox();
  assert.ok(nav.y < (await page.locator(".scene-title").boundingBox()).y, "navigation above the title");
  await screenshot("own-instructions");
  await button("Next").click();
  await status("MyScene");
  assert.match(await page.locator(".cm-content").textContent(), /# my edit/);
  await screenshot("own-scene");
  await button("Next").click();
  await button("Done: back to all scenes").click();
  await page.locator(".collection-view .open").nth(1).click();
  await page.reload();
  await page.getByRole("combobox", { name: "Jump to scene" }).waitFor();
  assert.match(await page.locator(".scene-meta").textContent(), /in Intro to updaters/);

  // A second tab: both tabs' changes survive.
  const other = await context.newPage();
  await other.goto(base);
  await other.locator(".cm-content").click();
  await other.keyboard.press("Control+End");
  await other.keyboard.type("# from the other tab");
  await page.waitForFunction(() => document.querySelector(".cm-content").textContent.includes("from the other tab"));
  await button("All scenes").click();
  await button("More for MyScene").click();
  await page.getByRole("menuitem", { name: "Move out" }).click();
  await other.waitForFunction(() => !document.querySelector(".collection"));
  await other.close();
  assert.deepEqual(await titles(), ["Follow the dot closely", "What is an updater?"]);

  await page.setViewportSize({ width: 390, height: 780 });
  await screenshot("own-phone");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator(".scene-switch").click();
  await screenshot("own-gallery");
  assert.equal(await page.locator("[data-scene]", { hasText: "MyScene" }).count(), 1);
  await button("Close").click();

  await button("Delete collection").click();
  await page.locator("#editor").waitFor({ state: "visible" });
  await page.locator(".scene-switch").click();
  assert.equal(await page.locator("[data-collection]").count(), 0);
  assert.deepEqual(errors, []);
  console.log("ok: local collections");
} finally {
  await browser.close();
}
