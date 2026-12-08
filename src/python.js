import { loadPyodide, version } from "pyodide";
import { completeFromList } from "@codemirror/autocomplete";
import { completion } from "./editor.js";

// Pyodide's own packages come from its CDN; manim, the browser helpers,
// manim-text and the fonts from this site (scripts/build-artifacts.sh).
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`;
const MATHJAX = "https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg-full.js";
const base = import.meta.env.BASE_URL;

async function fetchBytes(path) {
  const response = await fetch(base + path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

// MathJax typesets MathTex/Tex (manim_web's install_math): SVG output with
// the glyphs as paths (no font cache), \cssId for MathTex's parts, and
// textmacros for $...$ inside Tex.
function loadMathJax() {
  window.MathJax = {
    tex: { packages: { "[+]": ["html", "textmacros"] } },
    svg: { fontCache: "none" },
    startup: { typeset: false },
  };
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = MATHJAX;
    script.onload = () => window.MathJax.startup.promise.then(resolve, reject);
    script.onerror = () => reject(new Error("Could not load MathJax."));
    document.head.append(script);
  });
}

/** Loads Python, manim and its browser helpers. `status` gets progress messages. */
export async function loadPython(status) {
  const mathJax = loadMathJax();
  const artifacts = fetch(base + "artifacts.json").then((r) => r.json());
  status("Loading Python (Pyodide)…");
  const pyodide = await loadPyodide({ indexURL: PYODIDE_CDN });
  await pyodide.loadPackage(["micropip", "numpy", "scipy", "pillow", "networkx", "pygments",
    "rich", "decorator", "beautifulsoup4", "tqdm", "typing-extensions", "jedi"]);
  status("Installing Manim’s Python dependencies…");
  await pyodide.runPythonAsync(`
import micropip
await micropip.install(["click>=8.5", "cloup", "svgelements", "isosurfaces", "screeninfo"], reinstall=True)
`);
  status("Loading Manim…");
  await mathJax;
  window.manimTexToSvg = (tex, display) =>
    window.MathJax.tex2svg(tex, { display: !!display }).querySelector("svg").outerHTML;
  pyodide.unpackArchive((await fetchBytes("manim-src.zip")).buffer, "zip",
                        { extractDir: "/home/pyodide/site" });
  // Text: manim-text (Rust) as a Pyodide wheel, and Inter (OFL) to lay out with.
  const { wheel } = await artifacts;
  pyodide.FS.writeFile("/tmp/" + wheel, await fetchBytes(wheel));
  for (const font of ["Inter.ttf", "Inter-Italic.ttf"]) {
    pyodide.FS.writeFile("/tmp/" + font, await fetchBytes("fonts/" + font));
  }
  await pyodide.runPythonAsync(`
import micropip
await micropip.install("emfs:/tmp/${wheel}")
`);
  pyodide.runPython(`
import sys; sys.path.insert(0, "/home/pyodide/site")
import browser_shims; browser_shims.install()
import tqdm; tqdm.tqdm.monitor_interval = 0
import manim, manim_web
browser_shims.install_text(["/tmp/Inter.ttf", "/tmp/Inter-Italic.ttf"])
import js
browser_shims.install_math(js.manimTexToSvg)
`);

  const names = pyodide.runPython(`
import manim, inspect
sorted(
    (name, "class" if inspect.isclass(value) else "function" if callable(value) else "constant")
    for name, value in vars(manim).items()
    if not name.startswith("_") and not inspect.ismodule(value)
)`).toJs();
  completion.fromNames = completeFromList(
    names.map(([label, type]) => ({ label, type, boost: type === "class" ? 1 : 0 })));
  pyodide.runPython("import completion");
  // Index manim in the background (about a second), then switch to Jedi.
  setTimeout(() => {
    try {
      const module = pyodide.globals.get("completion");
      module.warm_up();
      completion.jedi = (code, line, column) => {
        const found = module.complete(code, line, column);
        try { return found.toJs({ dict_converter: Object.fromEntries }); } finally { found.destroy(); }
      };
    } catch (error) {
      console.warn("Jedi is not available; completing from manim's names", error);
    }
  }, 500);

  const toJs = (proxy) => {
    try { return proxy.toJs({ dict_converter: Object.fromEntries }); } finally { proxy.destroy(); }
  };
  return {
    /** Renders the last scene in `code`; every packet goes to `sink`. */
    run(code, sink, { width, height, frameRate, checkpointEvery }) {
      pyodide.globals.set("_code", code);
      pyodide.globals.set("_sink", sink);
      return toJs(pyodide.runPython(
        `manim_web.run(_code, None, _sink, ${width}, ${height}, ${frameRate}, ${checkpointEvery})`));
    },
    /** Interactive mode for the scene of the last run. */
    startLive(sink) {
      pyodide.globals.set("_sink", sink);
      const error = pyodide.runPython(`
_live = manim_web.start_live()
if isinstance(_live, manim_web.Live):
    _live.renderer.sink = _sink
None if isinstance(_live, manim_web.Live) else _live["error"]`);
      if (error) throw new Error(error);
      const live = pyodide.globals.get("_live");
      return {
        step(dt, events) {
          const pyEvents = pyodide.toPy(events);
          try { return toJs(live.step(dt, pyEvents)); } finally { pyEvents.destroy(); }
        },
        destroy: () => live.destroy(),
      };
    },
  };
}
