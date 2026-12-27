// Share single scenes, copy what others shared, and undo a deletion, in Chrome.
// node tests/share.js [URL]   (default: starts scripts/dev-publish.js)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const port = 5186;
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
const errors = [];
/** A visitor with a browser of their own. */
async function visitor(viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  return page;
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const shot = (page, name) => page.screenshot({ path: `test-results/collections/${name}.png` });
const type = async (page, text) => {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
};
/** The code of the open scene. The editor only mounts the lines in view. */
const editor = (page) => page.evaluate(() => {
  const { list, current } = JSON.parse(localStorage.getItem("manim.playground.scenes.v1"));
  return list.find((scene) => scene.id === current).code;
});
const copied = (page) => page.evaluate(() => navigator.clipboard.readText());
try {
  // One's own scene: Share, Copy link.
  const author = await visitor();
  await author.goto(base);
  await type(author, "\n# hello from me");
  await author.locator(".scene-title").click();
  await author.getByLabel("Scene name").fill("My circle");
  await author.getByLabel("Scene name").press("Enter");
  await button(author, "Share").click();
  await button(author, "Copy link").click();
  await author.getByText("Copied").waitFor();
  await shot(author, "share-own");
  const link = await copied(author);
  assert.match(link, /\/scene\/#1[\w-]+z$/);
  await button(author, "Close").click();

  // Into a new collection from there; it can't be published without a name.
  await author.getByLabel("Add this scene to a collection").selectOption({ label: "+ New collection" });
  await author.locator(".collection-view .open", { hasText: "My circle" }).waitFor();
  await button(author, "Share").click();
  await author.getByText("Give the collection a name first").waitFor();
  assert.ok(await button(author, "Publish with GitHub").isDisabled());

  // Someone else opens it: the code is there, and doesn't run by itself.
  const reader = await visitor();
  await reader.goto(link);
  await reader.locator(".scene-title h2", { hasText: "My circle" }).waitFor();
  assert.match(await editor(reader), /# hello from me/);
  await reader.getByText("Only render scenes from people you trust").waitFor();
  await shot(reader, "share-reader");
  // Their edit is a draft of this link, also after a reload.
  await type(reader, "\n# my answer");
  await reader.getByText("Modified locally").waitFor();
  await reader.reload();
  await reader.getByText("Modified locally").waitFor();
  // Sending the changed version back.
  await button(reader, "Share").click();
  await button(reader, "Copy link").click();
  await author.goto(await copied(reader));
  await author.waitForFunction(() => localStorage.getItem("manim.playground.scenes.v1").includes("# my answer"));

  // A cut off link explains itself.
  await reader.goto("about:blank");
  await reader.goto(link.slice(0, -30));
  await reader.getByText(/This link is incomplete/).waitFor();

  // A published collection: share one's changes to a scene, and copy it.
  const student = await visitor();
  await student.goto(`${base}gist/#ca11ab1e/3_see_a_proof.py`);
  await type(student, "\n# solved");
  await button(student, "Share").click();
  await student.getByLabel("Your version").waitFor();
  await shot(student, "share-edited-gist");
  await button(student, "Copy link").click();
  assert.match(await copied(student), /\/scene\/#1/);
  await button(student, "Close").click();
  await button(student, "Make a copy").click();
  await student.waitForFunction(() => /copy of/.test(document.querySelector(".scene-meta").textContent));
  assert.equal(new URL(student.url()).pathname, new URL(base).pathname);
  assert.match(await editor(student), /# solved/);
  await student.getByText("Only render scenes from people you trust").waitFor(); // still not theirs to trust
  await shot(student, "copy-scene");

  // The whole collection, with that edit; the original gist can be updated from it.
  await student.goto(`${base}gist/#ca11ab1e`);
  await button(student, "Make a copy").click();
  await student.locator(".collection-view li").nth(5).waitFor();
  assert.equal(await student.getByLabel("Collection name").inputValue(), "Welcome to the Manim Playground");
  await student.locator(".description .math svg").first().waitFor();
  await student.locator(".collection-view .open").nth(2).click();
  assert.match(await editor(student), /# solved/);
  await button(student, "Share").click();
  await student.getByRole("heading", { name: "The whole collection" }).waitFor();
  await shot(student, "share-in-collection");
  const opened = student.context().waitForEvent("page");
  await button(student, "Update the original gist").click();
  const tab = await opened;
  await tab.getByRole("heading", { name: "Update “Welcome to the Manim Playground”?" }).waitFor();
  await tab.getByRole("button").click();
  await tab.getByRole("link", { name: "Approve as @mock-user" }).click();
  await tab.getByRole("heading", { name: "Updated: Welcome" }).waitFor();
  assert.match(await tab.getByLabel("Link to share").inputValue(), /#ca11ab1e$/);

  // Deleting a scene can be undone, with the keyboard too.
  const page = await visitor();
  await page.goto(base);
  await type(page, "\n# precious");
  await page.locator(".scene-switch").click();
  await button(page, "Delete MyScene").focus();
  await page.keyboard.press("Enter");
  await page.getByText("Deleted “MyScene”.").waitFor();
  await shot(page, "undo");
  await page.keyboard.press("Enter"); // the focus is on Undo
  await page.keyboard.press("Escape");
  assert.match(await editor(page), /# precious/);
  assert.deepEqual(errors, []);
  console.log("ok: links, copies, undo");
} finally {
  await browser.close();
  dev?.kill();
}
