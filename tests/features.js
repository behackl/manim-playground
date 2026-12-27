// What app/limits/index.html says about Manim in the browser: these render and
// show something, those fail with a sentence people understand.
// node tests/features.js [URL]  (default: pnpm dev)
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const WORKS = {
  // Text, with Manim's own arguments (app/py/browser_shims.py)
  "Text": `Text("Hello", t2c={"H": RED}, t2w={"llo": BOLD}, font_size=60)`,
  "Text gradient": `Text("Hello world", gradient=(RED, BLUE), t2g={"world": (GREEN, YELLOW)}, stroke_width=1, height=1.5)`,
  "Text letters": `VGroup(*[c.copy().shift(UP) for c in Text("a b").chars], Text("any font", font="Comic Sans MS"))`,
  "Paragraph": `Paragraph("one", "two three", alignment="right")`,
  "Code": `Code(code_string="def f(x):\\n    return x != 1", language="python", background="window")`,
  "Table": `Table([["This", "is a"], ["simple", "table"]], row_labels=[Text("1"), Text("2")])`,
  "SVG": `(open("/tmp/a.svg", "w").write("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'><circle cx='4' cy='4' r='4' fill='red'/></svg>"), SVGMobject("/tmp/a.svg"))[1]`,
  // Formulas
  "MathTex aligned": `MathTex(r"a &= b + c \\\\ &= d")`,
  "MathTex aligned in parts": `MathTex("x", r"&= 1 \\\\", "y", "&= 2").set_color_by_tex("y", YELLOW)`,
  "MathTex cases": `MathTex(r"f(x) = \\begin{cases} 1 & x > 0 \\\\ 0 & x \\le 0 \\end{cases}")`,
  "Tex": `Tex(r"Hello $x^2$ \\textbf{bold}")`,
  "Matrix": `Matrix([[1, 2], [3, 4]])`,
  "BulletedList": `BulletedList("one", "two")`,
  // Graphs and geometry
  "Axes": `(lambda a: VGroup(a, a.plot(np.sin), a.get_area(a.plot(np.sin), [0, 2], color=[BLUE, GREEN])))(Axes(axis_config={"include_numbers": True}))`,
  "BarChart": `BarChart([1, 2, 3], bar_names=["a", "b", "c"])`,
  "Graph": `Graph([1, 2, 3], [(1, 2), (2, 3)], labels=True)`,
  "ComplexPlane": `ComplexPlane().add_coordinates()`,
  "Vector field": `ArrowVectorField(lambda p: np.sin(p[1]) * RIGHT + np.cos(p[0]) * UP)`,
  "StreamLines in one color": `StreamLines(lambda p: p[1] * RIGHT - p[0] * UP, color=BLUE)`,
  "Cutout": `Cutout(Square(), Circle().scale(0.5), fill_opacity=1)`,
  "Gradients": `Square(fill_opacity=1).set_color([RED, BLUE])`,
  // 3D
  "Solids": `Group(Cube(), Sphere().shift(RIGHT * 2.5), Torus().shift(LEFT * 4), Dodecahedron().shift(UP * 2))`,
  "Surface": `Surface(lambda u, v: np.array([u, v, u * v]), u_range=[-1, 1], v_range=[-1, 1], checkerboard_colors=[RED, BLUE], resolution=8)`,
};
const FAILS = {
  "ImageMobject": [`ImageMobject(np.uint8([[0, 100], [200, 255]]))`, "can’t draw images yet"],
  "StreamLines": [`StreamLines(lambda p: p[1] * RIGHT - p[0] * UP)`, "can’t draw lines or areas whose color varies this way yet"],
  "Surface colorscale": [`ThreeDAxes().plot_surface(lambda u, v: u * v, u_range=[-1, 1], v_range=[-1, 1], resolution=8, colorscale=[RED, GREEN])`,
    "can’t draw colors that vary across a triangle yet"],
  "Union": [`Union(Circle(), Square())`, "doesn’t have boolean operations"],
  "Difference": [`Difference(Circle(), Square().shift(RIGHT))`, "doesn’t have boolean operations"],
  "MarkupText": [`MarkupText("<b>Hi</b>")`, "doesn’t have MarkupText (but Text works)"],
  "Other packages": [`__import__("pandas")`, "doesn’t have the Python package “pandas”"],
};
const source = (made) => `from manim import *

class Feature(ThreeDScene):
    def construct(self):
        if ${/Cube|Surface|plot_surface/.test(made) ? "True" : "False"}:
            self.set_camera_orientation(phi=1, theta=-1)
        made = ${made}
        self.add(made)
        self.wait(0.1)
`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  // See tests/examples.js.
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", ...process.platform === "linux"
    ? ["--use-webgpu-adapter=swiftshader", "--use-angle=swiftshader", "--use-vulkan=swiftshader"] : []],
});
try {
  const base = process.argv[2] ?? "http://localhost:5173/manim/web/";
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(base);
  await page.locator("#run:enabled").waitFor({ timeout: 180_000 });
  const render = async (made) => {
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(source(made));
    await page.locator("#run.primary:enabled").click();
    await page.waitForFunction(() => {
      const { state } = document.querySelector(".status-line").dataset;
      return state === "error" || (state === "ready" && document.querySelector("#run:not(.primary):not(:disabled)"));
    }, null, { timeout: 60_000 });
    return page.locator(".status-line").getAttribute("data-state");
  };
  /** Pixels on the canvas, inside its frame, that aren't black. */
  const lit = async () => {
    await page.waitForTimeout(250);
    const png = await page.locator("#canvas").screenshot();
    return page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const [width, height] = [image.width - 40, image.height - 40];
      const context = new OffscreenCanvas(width, height).getContext("2d");
      context.drawImage(image, -20, -20);
      return context.getImageData(0, 0, width, height).data.reduce((n, value, i) => n + (i % 4 < 3 && value > 60), 0);
    }, png.toString("base64"));
  };

  let failed = 0;
  const check = async (name, test) => {
    try { await test(); } catch (error) {
      failed++;
      console.log(`FAIL ${name}: ${error.message.split("\n")[0]}`);
    }
  };
  for (const [name, made] of Object.entries(WORKS)) {
    await check(name, async () => {
      assert.equal(await render(made), "ready", (await page.locator("#log").textContent()).trim().split("\n").at(-1));
      assert.ok(await lit() > 100, "nothing to see");
    });
  }
  for (const [name, [made, message]] of Object.entries(FAILS)) {
    await check(name, async () => {
      // If it works by now: good news for the limits page, and this list.
      assert.equal(await render(made), "error", "works now");
      assert.ok((await page.locator("#status").textContent()).includes(message), await page.locator("#status").textContent());
      assert.ok(await page.getByRole("link", { name: "What works in the browser" }).isVisible());
    });
  }
  // The page that says so is as long as its text, also in a low window.
  await page.setViewportSize({ width: 1100, height: 500 });
  await page.goto(`${base}limits/`);
  const text = page.locator("main > :last-child");
  await text.waitFor();
  const [box, last] = [await page.locator("main").boundingBox(), await text.boundingBox()];
  assert.ok(last.y + last.height <= box.y + box.height, "the text runs out of its box");
  assert.equal(failed, 0, `${failed} features are not as the limits page says`);
  console.log(`ok: ${Object.keys(WORKS).length} features work, ${Object.keys(FAILS).length} say why not`);
} finally {
  await browser.close();
}
