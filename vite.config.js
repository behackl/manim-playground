import { resolve } from "node:path";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

// A multi-page build: every route is a real directory with an index.html,
// and its data follows in the hash, so the server needs no routing rules.
export default defineConfig({
  base: "/manim/web/",
  plugins: [vue(), tailwindcss()],
  // Pyodide loads its runtime from indexURL itself; pre-bundling breaks that.
  optimizeDeps: { exclude: ["pyodide"] },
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
