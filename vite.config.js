import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build, defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

const app = resolve(import.meta.dirname, "app");

function revision(dir) {
  try {
    const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
    const commit = git("rev-parse", "--short=12", "HEAD");
    return git("status", "--porcelain", "--untracked-files=no") ? commit + "-dirty" : commit;
  } catch {
    return "unknown";
  }
}

// Artifacts may come from MANIM_DIR rather than the pinned submodule.
const manifest = resolve(app, "public/artifacts.json");
const artifacts = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) : {};

// Read the constants from the same Manim as the player without importing
// Python. The picker also works before the worker starts or in code-only mode.
function manimColors() {
  const file = "manim/utils/color/manim_colors.py";
  let source;
  try {
    source = execFileSync("unzip", ["-p", resolve(app, "public/manim-src.zip"), file],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    const path = resolve(process.env.MANIM_DIR ?? resolve(app, "../vendor/manim"), file);
    if (!existsSync(path)) return {};
    source = readFileSync(path, "utf8");
  }
  const colors = {};
  for (const [, name, hex] of source.matchAll(/^(\w+) = ManimColor\(["'](#[\da-f]{6})["']\)/gim)) colors[name] = hex;
  return colors;
}

// MathJax for the Python worker, as one self-contained file (assets/mathjax.js)
// that the worker imports by URL on first use. Bundled with the worker, it
// would share a chunk that imports the worker's own file, and Safari runs a
// module imported that way a second time (a second Pyodide in the worker).
function mathjaxBundle() {
  let outDir;
  return {
    name: "mathjax-bundle",
    apply: "build",
    configResolved(config) { outDir = resolve(config.root, config.build.outDir, "assets"); },
    async closeBundle() {
      await build({
        configFile: false,
        logLevel: "warn",
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false, // public/ is the site's, copied once by the outer build
          lib: { entry: resolve(app, "src/mathjax.js"), formats: ["es"], fileName: () => "mathjax.js" },
          rollupOptions: { output: { inlineDynamicImports: true } },
        },
      });
    },
  };
}

// What link previews (Discord, Bluesky, LinkedIn, …) show. Their servers never see
// what follows the # of a link, so every scene has the same preview. No og:url:
// services that link to it instead of the shared address would lose the scene.
const PREVIEWS = {
  "/index.html": ["Manim Playground", "Write, render and share math animations in your browser. Nothing to install."],
  "/scene/index.html": ["A Manim scene", "Open it to see its code, watch the animation and change it, right in your browser."],
  "/limits/index.html": ["What works in the browser", "What Manim Playground can do, and what it can’t do yet."],
  "/gist/index.html": ["A collection of Manim scenes", "Open it to watch the animations, read their code and change them, right in your browser."],
};
PREVIEWS["/gh/index.html"] = PREVIEWS["/gist/index.html"];

function linkPreviews() {
  const image = "https://behackl.dev/manim/web/preview.png"; // has to be a whole address
  return {
    name: "link-previews",
    transformIndexHtml(html, { path }) {
      if (!PREVIEWS[path]) return;
      const [title, description] = PREVIEWS[path];
      const tag = (attrs) => ({ tag: "meta", attrs, injectTo: "head" });
      const og = (property, content) => tag({ property: `og:${property}`, content });
      return [
        tag({ name: "description", content: description }),
        og("type", "website"), og("site_name", "Manim Playground"),
        og("title", title), og("description", description),
        og("image", image), og("image:width", "1200"), og("image:height", "630"),
        og("image:alt", "Manim Playground: a star, drawn by rotating circles"),
        tag({ name: "twitter:card", content: "summary_large_image" }),
      ];
    },
  };
}

// A multi-page build: every route is a real directory with an index.html,
// and its data follows in the hash, so the server needs no routing rules.
export default defineConfig({
  root: app,
  envDir: import.meta.dirname, // .env files beside this one
  define: {
    "import.meta.env.MANIM_COLORS": JSON.stringify(manimColors()),
    "import.meta.env.PLAYGROUND_BUILD": JSON.stringify(revision(import.meta.dirname)),
    "import.meta.env.MANIM_BUILD": JSON.stringify(artifacts.manimRevision ??
      revision(resolve(import.meta.dirname, "vendor/manim")) + " (checkout)"),
  },
  base: "/manim/web/",
  plugins: [vue(), tailwindcss(), mathjaxBundle(), linkPreviews()],
  optimizeDeps: {
    // Pyodide loads its runtime from indexURL itself; pre-bundling breaks that.
    exclude: ["pyodide"],
    // Only the Python worker imports MathJax. Pre-bundled at startup, the dev
    // server doesn't find it late and reload the page under a loading worker.
    include: [
      "mathjax-full/js/mathjax.js", "mathjax-full/js/input/tex.js", "mathjax-full/js/output/svg.js",
      "mathjax-full/js/adaptors/liteAdaptor.js", "mathjax-full/js/handlers/html.js",
      "mathjax-full/js/input/tex/AllPackages.js",
    ],
  },
  // The Python worker is a module: it loads MathJax on demand.
  worker: {
    format: "es",
    rollupOptions: { output: { entryFileNames: "assets/[name]-[hash].js", chunkFileNames: "assets/[name]-[hash].js" } },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(app, "index.html"),
        gist: resolve(app, "gist/index.html"),
        gh: resolve(app, "gh/index.html"),
        scene: resolve(app, "scene/index.html"),
        limits: resolve(app, "limits/index.html"),
        published: resolve(app, "published/index.html"),
      },
      output: {
        // behackl.dev's nginx serves .mjs as application/octet-stream.
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
      },
    },
  },
});
