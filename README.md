# Manim Playground

Write a Manim scene and run it in the browser: Python in Pyodide, manim's wgpu
renderer on WebGPU. A static site (Vite, Vue 3, Tailwind CSS v4).

## Setup

```sh
git clone --recurse-submodules git@github.com:behackl/manim-playground.git
pnpm install
```

`vendor/manim` (branch `spike/wire-format`) and `vendor/manim-text` are
submodules; the app's build artifacts come from them.

## Build the artifacts

1. Build the manim-text Pyodide wheel in the manim-text checkout (see its
   README, "Building"); it lands in `dist-pyodide/`.
2. `pnpm build:artifacts` builds the WASM player into `src/player/` and
   manim's Python source into `public/`, and copies the wheel and the Inter
   fonts to `public/`.

Needs cargo with the `wasm32-unknown-unknown` target, the `wasm-bindgen` CLI
at the version in manim's `native/Cargo.lock`, `zip`, and `curl`.

To use other checkouts than the submodules (e.g. to work on manim and the
playground at once):

```sh
MANIM_DIR=~/code/manim-worktrees/wire MANIM_TEXT_DIR=~/code/manim-text pnpm build:artifacts
```

`INTER_FONTS` is the directory with Inter's variable fonts (default
`~/Library/Fonts`).

## Develop and build

```sh
pnpm dev      # http://localhost:5173/manim/web/
pnpm build    # dist/, for /manim/web/
```

## Tests

```sh
pnpm test              # unit tests (timeline, scenes)
pnpm test:examples     # runs every example in Chrome with WebGPU; needs pnpm dev
```

`test:examples` takes `--url` (default the dev server), `--out` (default
`test-results/examples`) and parts of example ids to run only those:
`pnpm test:examples text equations`.

`pnpm thumbnails` runs the same and writes the gallery's thumbnails to
`src/examples/thumbnails/`; commit them when an example changes.

Pages: `/` (examples), `/gist/#{id}[/{file}]`, `/gh/#{owner}/{repo}/{ref}/{path}`.
