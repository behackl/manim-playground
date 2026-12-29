// Python (Pyodide) with manim, off the page's thread: a long or endless scene
// leaves the page responsive, and Stop terminates this worker.
//
// Messages from the page: { id, type, ...arguments }; answers: { id, result }
// or { id, error }. Unasked: { type: "status", text }, { type: "names", names }
// (manim's names, for completion before Jedi), { type: "packet", id, bytes }
// for every frame of a run, and { type: "progress", id, ... } on how far it is.
import { loadPyodide, version } from "pyodide";
import helpSource from "./help.py?raw";

const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`;
const base = new URL(import.meta.env.BASE_URL, self.location.origin);
const post = (message, transfer = []) => self.postMessage(message, transfer);
// Timings of the loading steps, for the browser console (debugging slow loads).
const t0 = performance.now();
const mark = (what) => console.info(`[python] ${what}: ${((performance.now() - t0) / 1000).toFixed(2)} s`);
const status = (text) => { mark(text); post({ type: "status", text }); };

async function fetchBytes(path, options) {
  const response = await fetch(new URL(path, base), options);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

// MathJax typesets MathTex/Tex (browser_shims.install_math), here without a DOM:
// SVG output with the glyphs as paths (no font cache), \cssId for MathTex's
// parts, textmacros for $...$ inside Tex.
//
// It is large (about 600 kB gzipped) and most scenes don't need it, so it
// loads on first use. Python calls manimTexToSvg synchronously and can't wait
// for a download: the first call without MathJax fails with MATH_MISSING, the
// run handler loads MathJax and runs the scene again. Code that mentions Tex
// loads it before the run, so that only indirect uses (axis numbers, ...) pay
// for a second run.
const MATH_MISSING = "manim-playground: MathJax is not loaded yet";
let texToSvg = null;
let mathJaxLoading = null;
self.manimTexToSvg = (tex, display) => {
  if (!texToSvg) throw new Error(MATH_MISSING);
  return texToSvg(tex, display);
};
function loadMathJax() {
  mathJaxLoading ??= importMathJax().then(() => mark("MathJax loaded"));
  return mathJaxLoading;
}
// A font for code, only when a scene seems to need one: Code, or font="Monospace".
let monospaceLoading = null;
function loadMonospace() {
  monospaceLoading ??= (async () => {
    pyodide.FS.writeFile("/tmp/JetBrainsMono.ttf", await fetchBytes("fonts/JetBrainsMono.ttf"));
    pyodide.runPython('browser_shims.add_font("/tmp/JetBrainsMono.ttf")');
  })();
  monospaceLoading.catch(() => { monospaceLoading = null; });
  return monospaceLoading;
}
async function importMathJax() {
  // A bundle of its own (vite.config.js, mathjaxBundle): a chunk shared with
  // this worker would import the worker's file, which Safari then runs again.
  texToSvg = (await import(/* @vite-ignore */ MATHJAX_URL)).texToSvg;
}
// In development, the dev server serves the module; built, its own file.
const MATHJAX_URL = import.meta.env.DEV
  ? new URL("./mathjax.js", import.meta.url).href
  : new URL(`${import.meta.env.BASE_URL}assets/mathjax.js`, self.location.origin).href;

const toJs = (proxy) => {
  try {
    return proxy.toJs({ dict_converter: Object.fromEntries });
  } finally {
    proxy.destroy();
  }
};

let pyodide;
let live = null, liveFrame = null;

async function load() {
  // Everything that doesn't need Python starts at once.
  // These two keep their names when they change: ask the server whether the
  // browser's copies are still those that belong to this version of the page.
  const current = { cache: "no-cache" };
  const artifacts = fetch(new URL("artifacts.json", base), current).then((r) => r.json());
  // Pyodide's package list (it fetches it too; the browser's cache serves both).
  const lockfile = fetch(PYODIDE_CDN + "pyodide-lock.json").then((r) => r.json());
  const files = (async () => {
    const { wheel } = await artifacts;
    const [zip, wheelBytes, ...fonts] = await Promise.all([
      fetchBytes("manim-src.zip", current), fetchBytes(wheel),
      fetchBytes("fonts/Inter.ttf"), fetchBytes("fonts/Inter-Italic.ttf"),
    ]);
    return { zip, wheel, wheelBytes, fonts };
  })();

  status("Loading Python (Pyodide)…");
  pyodide = await loadPyodide({ indexURL: PYODIDE_CDN });
  mark("Pyodide started");
  // What manim imports. Not jedi (completion loads it on first use, see
  // "warmUp") and not networkx's declared dependencies: Pyodide's networkx
  // lists matplotlib (about 9 MB with its own), which networkx doesn't import
  // and manim doesn't use. A wheel's URL installs that wheel only.
  const networkx = PYODIDE_CDN + (await lockfile).packages.networkx.file_name;
  // manim's pure-Python dependencies that Pyodide doesn't ship, from this site
  // (scripts/wheels.txt), so no PyPI lookups.
  const { dependencies = [] } = await artifacts;
  await pyodide.loadPackage([
    "micropip", "numpy", "scipy", "pillow", "pygments", "rich", "decorator", "beautifulsoup4", "tqdm",
    "typing-extensions", networkx, ...dependencies.map((name) => new URL(`wheels/${name}`, base).href),
  ]);
  mark("packages loaded");
  status("Loading Manim…");
  const { zip, wheel, wheelBytes, fonts } = await files;
  mark("files fetched");
  pyodide.unpackArchive(zip.buffer, "zip", { extractDir: "/home/pyodide/site" });
  // Text: manim-text (Rust) as a Pyodide wheel, and Inter (OFL) to lay out with.
  pyodide.FS.writeFile("/tmp/" + wheel, wheelBytes);
  pyodide.FS.writeFile("/tmp/Inter.ttf", fonts[0]);
  pyodide.FS.writeFile("/tmp/Inter-Italic.ttf", fonts[1]);
  await pyodide.runPythonAsync(`
import micropip
await micropip.install("emfs:/tmp/${wheel}")
`);
  mark("manim-text installed");
  pyodide.runPython(`
import sys; sys.path.insert(0, "/home/pyodide/site")
import browser_shims; browser_shims.install()
import tqdm; tqdm.tqdm.monitor_interval = 0
import manim, manim_web
browser_shims.install_text(["/tmp/Inter.ttf", "/tmp/Inter-Italic.ttf"])
import js
browser_shims.install_math(js.manimTexToSvg)
`);
  post({
    type: "names",
    names: pyodide.runPython(`
import manim, inspect
sorted(
    (name, "class" if inspect.isclass(value) else "function" if callable(value) else "constant")
    for name, value in vars(manim).items()
    if not name.startswith("_") and not inspect.ismodule(value)
)`).toJs(),
  });
  mark("manim imported");
}

// Completion (app/py/completion.py, Jedi): loaded when the editor is first
// used (warmUp), not at startup: jedi and parso are 1.7 MB, and many visitors
// only watch. Until then the editor completes from manim's names.
let completionLoading = null;
let latestHelp = 0;
function loadCompletion() {
  completionLoading ??= (async () => {
    await ready;
    await pyodide.loadPackage(["jedi"]);
    pyodide.runPython("import completion\ncompletion.warm_up()");
    pyodide.runPython(helpSource);
    mark("completion ready");
  })();
  return completionLoading;
}

const ready = load();

const handlers = {
  ready() {},

  /** Renders the selected scene, or the last one by default. */
  async run({ code, sceneName, width, height, frameRate, checkpointEvery }, id) {
    live?.destroy();
    live = null;
    if (/Tex\b|Tex\(/.test(code)) await loadMathJax();
    if (/\bCode\b|mono|courier|consolas|menlo/i.test(code)) await loadMonospace();
    pyodide.globals.set("_code", code);
    pyodide.globals.set("_scene_name", sceneName || "");
    pyodide.globals.set("_sink", (packet) => {
      // Copied out of Python's memory (it is reused for the next packet), then moved.
      const bytes = packet.toJs();
      packet.destroy?.();
      post({ type: "packet", id, bytes }, [bytes.buffer]);
    });
    pyodide.globals.set("_progress", (seconds, play, animations) => {
      post({ type: "progress", id, seconds, play, animations: animations ? animations.split(" ") : [] });
    });
    const runOnce = () => toJs(pyodide.runPython(
      `manim_web.run(_code, _scene_name or None, _sink, ${width}, ${height}, ${frameRate}, ${checkpointEvery}, _progress)`));
    let result = runOnce();
    if (result.error?.includes(MATH_MISSING)) {
      // The scene typesets math after all (axis numbers, a DecimalNumber, ...).
      post({ type: "progress", id, text: "Loading MathJax…" });
      await loadMathJax();
      post({ type: "packet", id, bytes: null }); // the page drops this run's packets
      result = runOnce();
    }
    if (!result.error && sceneName && result.scene !== sceneName) {
      return { error: `Expected scene “${sceneName}”, but Python resolved it to “${result.scene}”.` };
    }
    return result;
  },

  /** The editor was used: load completion in the background. */
  warmUp() {
    loadCompletion().catch((error) => console.warn("Jedi is not available", error));
  },

  /** Completions at the cursor, or null while completion is loading. */
  complete({ code, line, column }) {
    if (!completionLoading) loadCompletion().catch(() => {});
    if (!pyodide.globals.has("completion")) return null;
    const module = pyodide.globals.get("completion");
    try {
      return toJs(module.complete(code, line, column));
    } finally {
      module.destroy();
    }
  },

  async help({ code, line, column, kind }, id) {
    latestHelp = id;
    await loadCompletion();
    if (id !== latestHelp || live) return null;
    const lookup = pyodide.globals.get("editor_help");
    try {
      const result = lookup(code, line, column, kind);
      return result ? toJs(result) : null;
    } finally {
      lookup.destroy();
    }
  },

  /** Interactive mode for the scene of the last run. */
  startLive() {
    live?.destroy();
    live = null;
    pyodide.globals.set("_sink", (packet) => {
      liveFrame = packet.toJs();
      packet.destroy?.();
    });
    const error = pyodide.runPython(`
_live = manim_web.start_live()
if isinstance(_live, manim_web.Live):
    _live.renderer.sink = _sink
None if isinstance(_live, manim_web.Live) else _live["error"]`);
    if (error) throw new Error(error);
    live = pyodide.globals.get("_live");
  },

  /** One frame of interactive mode: the input since the last, and the packet it drew. */
  step({ dt, events }) {
    if (!live) return { error: "Interactive mode is off." };
    const started = performance.now();
    const pyEvents = pyodide.toPy(events);
    let step;
    try {
      step = toJs(live.step(dt, pyEvents));
    } finally {
      pyEvents.destroy();
    }
    const frame = liveFrame;
    liveFrame = null;
    return { error: step.error, frame, ms: performance.now() - started };
  },

  stopLive() {
    live?.destroy();
    live = null;
  },
};

self.onmessage = async ({ data: { id, type, ...args } }) => {
  try {
    await ready;
    const result = await handlers[type](args, id);
    post({ id, result }, result?.frame ? [result.frame.buffer] : []);
  } catch (error) {
    post({ id, error: String(error?.message ?? error) });
  }
};
const failed = (error) => post({ type: "failed", error: String(error?.stack ?? error?.message ?? error) });
ready.catch(failed);
self.addEventListener("unhandledrejection", (event) => failed(event.reason));
