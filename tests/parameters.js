// Exercise every control in one shared fixture with real CodeMirror, Jedi and Manim.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
const source = await readFile("tests/fixtures/gradient_controls.py", "utf8");
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://api.github.com/gists/abcd1", (route) => route.fulfill({ json: {
    files: [{ filename: "gradient.py", content: source }],
  } }));
  await page.addInitScript(() => {
    window.runs = [];
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.type === "run") window.runs.push(message.code);
      return send.call(this, message, ...args);
    };
  });
  const runs = () => page.evaluate(() => window.runs);
  const angle = page.getByRole("slider", { name: "Angle (°)" });
  const degrees = page.getByRole("spinbutton", { name: "Angle (°) value" });
  const opacity = page.getByRole("spinbutton", { name: "Opacity value" });
  const stroke = page.getByRole("checkbox", { name: "Show outline" });
  const width = page.getByRole("spinbutton", { name: "Outline width" });
  const end = page.getByRole("combobox", { name: "End color" });
  const start = page.getByLabel("Start color", { exact: true });
  const editor = page.locator(".cm-content");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const idle = async () => {
    await page.locator("#run:enabled").waitFor({ timeout: 180_000 });
    assert.equal(await page.locator("#log").textContent(), "");
  };
  await page.goto(`${base}gist/#abcd1/gradient.py`);
  await idle();
  const highlighted = editor.locator(".cm-parameter-line");
  await start.hover();
  assert.match(await highlighted.textContent(), /^start_color = RED/);
  await page.mouse.move(0, 0);
  await highlighted.waitFor({ state: "hidden" });
  await angle.focus();
  assert.match(await highlighted.textContent(), /^angle = 30/);
  await stroke.hover();
  assert.match(await highlighted.textContent(), /^show_stroke = True/);
  await page.mouse.move(0, 0);
  assert.match(await highlighted.textContent(), /^angle = 30/);
  await angle.press("ArrowRight");
  await angle.press("ArrowRight");
  assert.match(await highlighted.textContent(), /^angle = 60/);
  assert.equal(await angle.inputValue(), "60");
  assert.ok(await angle.evaluate((el) => document.activeElement === el));
  await editor.press("ControlOrMeta+z");
  assert.equal(await angle.inputValue(), "45");
  assert.equal(await degrees.inputValue(), "45");
  await degrees.fill("42"); // not on a step
  await degrees.blur();
  assert.equal(await degrees.inputValue(), "45");
  await degrees.fill("120");
  assert.match(await highlighted.textContent(), /^angle = 45/);
  await degrees.press("Enter");
  assert.equal(await angle.inputValue(), "120");
  assert.match(await highlighted.textContent(), /^angle = 120/);
  await editor.press("ControlOrMeta+z");
  assert.equal(await degrees.inputValue(), "45");
  await opacity.fill("0.65");
  await opacity.press("Tab");
  assert.equal(await page.getByRole("slider", { name: "Opacity" }).inputValue(), "0.65");
  assert.equal(await start.inputValue(), "#fc6255");
  await start.fill("#feac10");
  await end.selectOption("PURPLE");
  await width.fill("-1");
  await width.blur();
  assert.equal(await width.inputValue(), "5");
  await width.fill("7.5");
  await width.blur();
  await stroke.uncheck();
  const edited = source.replace("angle = 30", "angle = 45").replace("True", "False")
    .replace("opacity = 0.9", "opacity = 0.65")
    .replace("RED", '"#feac10"').replace("end_color = TEAL", "end_color = PURPLE")
    .replace("stroke_width = 5", "stroke_width = 7.5");
  await button("Share").click();
  const download = page.waitForEvent("download");
  await button("download it as a .py file").click();
  const file = await download;
  await file.saveAs("test-results/parameters/gradient.py");
  assert.equal(await readFile(await file.path(), "utf8"), edited);
  await page.keyboard.press("Escape");
  await button("Reset").click();
  assert.ok(await stroke.isChecked());
  assert.equal(await end.inputValue(), "TEAL");
  assert.equal(await width.inputValue(), "5");
  assert.equal(await start.inputValue(), "#fc6255");
  assert.equal(await angle.inputValue(), "30");
  assert.equal(await opacity.inputValue(), "0.9");

  // A stale event from an open picker must not overwrite newly typed code.
  await angle.evaluate((el) => {
    window.oldInput = el;
    el.value = "180";
    el.dispatchEvent(new Event("input"));
  });
  await editor.press("ControlOrMeta+a");
  await page.keyboard.insertText("# moved\n" + edited);
  await page.evaluate(() => window.oldInput.dispatchEvent(new Event("change")));
  assert.equal(await end.inputValue(), "PURPLE");
  assert.equal(await width.inputValue(), "7.5");
  await button("End color: go to assignment").click();
  assert.ok(await editor.evaluate((el) => document.activeElement === el));
  assert.equal(await page.evaluate(() => getSelection().toString()), "PURPLE");
  await page.mouse.move(0, 0);
  await highlighted.waitFor({ state: "hidden" });
  assert.equal(await angle.inputValue(), "45");
  assert.deepEqual(await runs(), []);
  await button("Render").click();
  await idle();
  assert.deepEqual(await runs(), ["# moved\n" + edited]);
  await angle.press("ArrowRight");
  await page.waitForTimeout(650);
  assert.equal((await runs()).length, 1);
  await page.getByLabel("Render on change").check();
  await angle.scrollIntoViewIfNeeded();
  const box = await angle.boundingBox();
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 10 });
  await page.waitForTimeout(650);
  assert.equal(await degrees.inputValue(), "360"); // live readout, no Python yet
  assert.equal((await runs()).length, 1);
  await page.mouse.up();
  await page.waitForFunction(() => window.runs.length === 2);
  await idle();
  assert.match((await runs())[1], /angle = 360/);
  await page.screenshot({ path: "test-results/parameters/desktop.png" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator(".parameters").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/parameters/phone.png" });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  assert.deepEqual(errors, []);
  console.log("Parameter edits, undo, download, review and Render on change passed.");
} finally {
  await browser.close();
}
