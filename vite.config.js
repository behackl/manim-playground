import { resolve } from "node:path";
import { build, defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

const app = resolve(import.meta.dirname, "app");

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

// A multi-page build: every route is a real directory with an index.html,
// and its data follows in the hash, so the server needs no routing rules.
export default defineConfig({
  root: app,
  base: "/manim/web/",
  plugins: [vue(), tailwindcss(), mathjaxBundle()],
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
      },
      output: {
        // behackl.dev's nginx serves .mjs as application/octet-stream.
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
      },
    },
  },
});
