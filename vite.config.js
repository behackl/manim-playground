import { resolve } from "node:path";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

// A multi-page build: every route is a real directory with an index.html,
// and its data follows in the hash, so the server needs no routing rules.
export default defineConfig({
  base: "/manim/web/",
  plugins: [vue(), tailwindcss()],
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
  // The Python worker is a module, so it can load parts (MathJax) on demand.
  worker: {
    format: "es",
    rollupOptions: { output: { entryFileNames: "assets/[name]-[hash].js", chunkFileNames: "assets/[name]-[hash].js" } },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        gist: resolve(import.meta.dirname, "gist/index.html"),
        gh: resolve(import.meta.dirname, "gh/index.html"),
      },
      output: {
        // behackl.dev's nginx serves .mjs as application/octet-stream.
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
      },
    },
  },
});
