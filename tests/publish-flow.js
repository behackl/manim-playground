// Publish a collection to a mock GitHub, read it, update it, in Chrome.
// node tests/publish-flow.js [URL]   (default: starts scripts/dev-publish.js)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const port = 5183;
const base = process.argv[2] ?? `http://localhost:${port}/manim/web/`;
const dev = process.argv[2] ? null
  : spawn(process.execPath, ["scripts/dev-publish.js", "--port", String(port)], { stdio: ["ignore", "pipe", "inherit"] });
if (dev) {
  await new Promise((resolve, reject) => {
    dev.stdout.on("data", (text) => { if (String(text).includes("playground:")) resolve(); });
    dev.on("exit", () => reject(new Error("the dev server did not start")));
  });
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
});
const file = (name, title, cls) => ({ name, mimeType: "text/x-python", buffer: Buffer.from(
  `"""${title}\n\nPress Run.\n"""\nfrom manim import *\n\nclass ${cls}(Scene):\n    def construct(self):\n        self.play(Create(Circle()))\n`) });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const errors = [];
  context.on("page", (p) => p.on("pageerror", (error) => errors.push(String(error))));
  page.on("pageerror", (error) => errors.push(String(error)));
  let workers = 0;
  page.on("worker", () => workers++);
  const button = (name, on = page) => on.getByRole("button", { name, exact: true });
  const shot = (on, name) => on.screenshot({ path: `test-results/collections/${name}.png` });

  await page.goto(base);
  await page.locator(".scene-switch").click();
  await page.locator('[data-start="collection"]').click();
  await page.getByLabel("Collection name").fill("Intro to updaters");
  await page.getByLabel("Collection name").press("Enter");
  await button("Publish").click();
  await page.getByText("Add a scene first.").waitFor();
  assert.ok(await button("Continue with GitHub").isDisabled());
  await button("Close").click();
  await page.locator(".collection-view input[type=file]").setInputFiles([
    file("1.py", "What is an updater?", "What"), file("2.py", "Follow the dot", "Follow")]);
  await page.locator(".collection-view li").nth(1).waitFor();

  // A title of one's own, and the first of two classes.
  await page.locator(".collection-view .open").nth(1).click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\nclass Later(Scene): pass\n");
  await page.getByRole("combobox", { name: "Scene", exact: true }).selectOption("Follow");
  await page.locator(".scene-title").click();
  await page.getByLabel("Scene name").fill('Follow "the" dot!');
  await page.getByLabel("Scene name").press("Enter");
  await button("All scenes").click();
  await button("Add a description").click();
  await page.getByLabel("Description", { exact: true }).last().fill("All about $f'(x)$.");
  await button("Done").click();

  // Publish: a new tab goes through the service and GitHub, and comes back.
  async function publish(name) {
    const opened = context.waitForEvent("page");
    await button(name).click();
    const tab = await opened;
    await tab.getByRole("heading", { name: "“Intro to updaters”?" }).waitFor();
    return tab;
  }
  await button("Publish").click();
  await shot(page, "publish-dialog");
  const statement = context.waitForEvent("page");
  await page.getByRole("link", { name: "Data protection" }).click();
  await (await statement).getByRole("heading", { name: "Who is responsible" }).waitFor();
  await (await statement).screenshot({ path: "test-results/collections/publish-privacy.png", fullPage: true });
  await (await statement).close();
  let tab = await publish("Continue with GitHub");
  await shot(tab, "publish-confirm");
  await tab.getByRole("button", { name: "Continue with GitHub" }).click();
  await tab.getByRole("link", { name: "Approve as @mock-user" }).click();
  await tab.getByRole("heading", { name: "Published: Intro to updaters" }).waitFor();
  await shot(tab, "publish-done");
  assert.doesNotMatch(tab.url(), /ref=/);
  await tab.getByText("Saved in the GitHub account @mock-user").waitFor();
  await tab.reload();
  await tab.getByRole("heading", { name: "Intro to updaters" }).waitFor();
  const link = await tab.getByLabel("Link to the collection").inputValue();
  assert.match(link, /\/gist\/#[0-9a-f]{32}$/);
  await tab.close();

  // The first tab knows, without a reload.
  const field = page.getByLabel("Link for everyone");
  await field.waitFor();
  assert.equal(await field.inputValue(), link);
  assert.ok(await button("Publish changes").isDisabled());
  await shot(page, "publish-share");
  await button("Close").click();
  assert.equal(workers, 1, "the Python session stays");

  // A reader elsewhere: scenes in order, and nothing runs by itself.
  const reader = await (await browser.newContext()).newPage();
  await reader.goto(link);
  const scenes = reader.locator(".file-list strong");
  await scenes.nth(1).waitFor();
  assert.deepEqual(await scenes.allTextContents(), ["What is an updater?", 'Follow "the" dot!']);
  await reader.locator(".remote > .markdown .math svg").waitFor();
  await shot(reader, "publish-reader");
  await scenes.first().click();
  await reader.getByText("Review the code before pressing Run").waitFor();
  await button("Next", reader).click();
  await reader.locator(".scene-title h2", { hasText: 'Follow "the" dot!' }).waitFor();
  assert.equal(await reader.getByRole("combobox", { name: "Scene", exact: true }).inputValue(), "Follow");
  await shot(reader, "publish-reader-scene");

  // Reorder and update: GitHub doesn't ask again, the link stays, no old files are left.
  await button('Move Follow "the" dot! up').click();
  await page.locator(".dot-changed").waitFor();
  await page.locator(".publish").click();
  tab = await publish("Publish changes");
  await tab.getByRole("button", { name: "Continue with GitHub" }).click();
  await tab.getByRole("heading", { name: "Updated: Intro to updaters" }).waitFor();
  assert.equal(await tab.getByLabel("Link to the collection").inputValue(), link);
  await tab.close();
  await page.waitForFunction(() => !document.querySelector(".dot-changed"));
  await reader.goto("about:blank");
  await reader.goto(link);
  await scenes.nth(1).waitFor();
  assert.deepEqual(await scenes.allTextContents(), ['Follow "the" dot!', "What is an updater?"]);

  // A crafted link to published/ changes nothing.
  const lure = await context.newPage();
  await lure.goto(`${base}published/#gist=abcdef012345&ref=0123456789abcdef0123`);
  await lure.getByText("Nothing was published from here").waitFor();
  assert.equal(await field.inputValue(), link);
  assert.deepEqual(errors, []);
  console.log("ok: publish, read, update");
} finally {
  await browser.close();
  dev?.kill();
}
