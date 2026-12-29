# Manim Playground

Write a Manim scene and run it in the browser: Python in Pyodide, manim's wgpu
renderer on WebGPU. A static site (Vite, Vue 3, Tailwind CSS v4).

## Setup

```sh
git clone --recurse-submodules git@github.com:behackl/manim-playground.git
pnpm install
```

`vendor/manim` (branch `spike/wire-format`) and `vendor/manim-text` are
submodules. Manim provides the Python library and WebAssembly player. The
playground supplies the Pyodide shims, packet and input adapter, Jedi
completion and example physics engine in `app/py/`.

## Build the artifacts

1. Build the manim-text Pyodide wheel in the manim-text checkout (see its
   README, "Building"); it lands in `dist-pyodide/`.
2. `pnpm build:artifacts` builds the WASM player into `app/src/player/` and
   bundles Manim and the modules in `app/py/` into `app/public/manim-src.zip`.
   It copies the wheel and the Inter fonts to `app/public/`, and downloads the
   dependencies Pyodide doesn't ship (pinned in `scripts/wheels.txt`) into
   `app/public/wheels/`. Rebuild the artifacts after editing `app/py/`.

Needs cargo with the `wasm32-unknown-unknown` target, the `wasm-bindgen` CLI
at the version in manim's `native/Cargo.lock`, `zip`, `curl` and Python 3 with pip.

To use other checkouts than the submodules (e.g. to work on manim and the
playground at once):

```sh
MANIM_DIR=~/code/manim-worktrees/wire MANIM_TEXT_DIR=~/code/manim-text pnpm build:artifacts
```

`INTER_FONTS` is the directory with Inter's variable fonts (default
`~/Library/Fonts`).

## Develop and build

`app/` is the Vite root (HTML pages, `src/` and `public/`). Run all commands
from the repository root.

```sh
pnpm dev      # http://localhost:5173/manim/web/
pnpm build    # dist/, for /manim/web/
```

## Tests

```sh
pnpm test              # unit tests (timeline, scenes, GitHub links)
pnpm test:python       # packet timing and checkpoints with desktop Manim
pnpm test:examples     # runs every example in Chrome with WebGPU; needs pnpm dev
pnpm test:collections  # Chrome with WebGPU and a mock gist; needs pnpm dev
pnpm test:local-collections  # one's own collections in Chrome; needs pnpm dev
pnpm test:features     # Manim features the limits page promises or rules out; needs pnpm dev
pnpm test:share        # links, copies and undo in Chrome; starts its own server
pnpm test:publish      # publishing to a mock GitHub in Chrome; starts its own server
pnpm test:editor       # rerenders and editing in Chrome; needs pnpm dev
pnpm test:progress     # how far a render is, in Chrome; needs pnpm dev
pnpm test:settings     # Vim's keys and the editor's other settings in Chrome; needs pnpm dev
pnpm test:parameters   # parameter controls in Chrome; needs pnpm dev
```

`test:python` uses `uv` to build an isolated Python 3.13 environment from
Manim's lockfile. It needs Manim's desktop build dependencies, but no
browser artifacts or running server. It also honors `MANIM_DIR`.

`test:examples` takes `--url` (default the dev server), `--out` (default
`test-results/examples`) and parts of example ids to run only those:
`pnpm test:examples text equations`.

`--browser firefox` or `--browser webkit` runs Playwright's builds of those
browsers instead of Chrome (install them with
`node node_modules/playwright-core/cli.js install firefox webkit`). Firefox
opens a window: headless, its WebGPU is blocklisted.

`node tests/safari.js [URL]` runs every example in the real Safari through
`safaridriver` (start it with `safaridriver -p 4444`; Safari needs "Allow
remote automation" in its Developer settings). Playwright's WebKit misses
some Safari-only behaviour, so check Safari before deploying.

`pnpm thumbnails` runs the same and writes the gallery's thumbnails to
`app/src/examples/thumbnails/`; commit them when an example changes.

## Pages

| Address | Opens |
|---|---|
| `/manim/web/` | your scenes and the examples |
| `/manim/web/gist/#{id}[/{file}]` | a GitHub gist; with several `.py` files, a list to pick from |
| `/manim/web/scene/#1{data}z` | a scene whose code is in the link itself |
| `/manim/web/limits/` | what works in the browser version, and what doesn't |
| `/manim/web/published/` | the link, after publishing a scene or collection |
| `/manim/web/gh/#{owner}/{repo}/{ref}/{path}` | a `.py` file in a public repository |

The gallery's "Open from GitHub" takes the URLs people copy (gist pages, `github.com/…/blob/…`,
raw URLs) and goes to these pages.

Code from a link is shown but not run until you press Render: code in the
playground can reach the page (`import js`). Gists come from GitHub's API,
which allows 60 requests an hour per IP without a token; repository files come
from `raw.githubusercontent.com`, which has no such limit.

**Tab** accepts a suggestion or indents the line. **Shift+Tab** unindents.
To leave the editor by keyboard, press **Escape**, then **Tab**.

Hover over a Python name for documentation, or place the cursor on it and
press **F1** or the book button beside **Code**. While editing a call, the
current parameter is highlighted. **Escape** dismisses the hint. These lookups
use Jedi in the Python worker and may be unavailable while a scene renders.

The button with the sliders beside **Code** has the editor's settings, saved in
the browser: Vim's key bindings, the text size and whether long lines wrap. In
Vim, `:w` renders the scene. **Ctrl+Enter** still renders, **Ctrl+O** is Vim's
while the editor has the focus.

While a scene renders, the page shows how many seconds of the animation are done
and which one it is at. How long a scene will be is only known at its end,
so there is a bar from the second time on, measured by the last length.

Rerunning a scene keeps the current time and whether it was playing or paused.
After the first time, enable **Render on change** to rerender after a pause in
typing. This is off by default and switches off when you leave the scene,
press Stop or enter interactive mode.

If a file defines several scenes, use **Scene** above the editor to pick one,
then press Render. The default is still the last scene. The picker looks for
top-level classes whose bases end in `Scene` or inherit from a class it
recognizes. It doesn't execute Python to find aliases or dynamic definitions.
A shared file link can select a class, e.g. `gist/#<id>/demo.py?scene=Circles`.

## Parameter controls

Try **Graph with an updater** to change the damping of a wave, **3D surface**
to adjust the material’s roughness, or **Many dots** to reshape the spiral.
Turn on **Render on change** to see the result after releasing a slider.

The controls edit Python assignments in the editor. Hover over a control
or focus it to highlight the corresponding line. Click its label to select
the assigned value in the editor.
Undo, local drafts and downloads use that same source.
**Share** has a link with the values as you set them. A shared file still needs a
first Render.

Add a comment to a single top-level assignment per variable. All controls
accept an optional `label="…"` keyword. Otherwise `surface_color` becomes
**Surface color**, for example.

```python
surface_color = BLUE  # @color
roughness = 0.35      # @slider(0, 1, step=0.05)
rotate_camera = True  # @checkbox
easing = linear       # @select(linear, smooth, there_and_back)
sample_x = 2          # @number(min=-6, max=6, step=0.1, label="Dot x-coordinate")
```

- `@slider(min, max, step=1)` accepts positional and keyword arguments.
  Drag the slider or type a value beside it and press Enter or leave the field.
  Both inputs use the same bounds and steps, starting at the minimum.
- `@number` accepts decimals. Its `min`, `max` and `step` are all optional.
- `@select` offers a list of bare Python names or simple literals, e.g.
  `@select(linear, smooth)` or `@select("circle", "square")`. The current
  value must be one of the choices.
- `@color` recognizes Manim color constants and quoted six-digit hex colors.
  Picking a new color writes a quoted hex string.
- `@checkbox` switches between `True` and `False`.

The editor parses these comments without running Python. Calls, computed
expressions, duplicate assignments and malformed controls stay ordinary code.

## Your scenes, and sharing them

Your scenes are saved in this browser until you delete them. Unedited examples and
new scenes make room for the next one. A deleted scene can be brought back with
**Undo** until you close the list.

**Share → Copy link** gives a link to the scene as it is now. The code is in the link
(`scene/#1…`, compressed), so nobody needs an account and nothing is stored anywhere,
but later changes need a new link. Most scenes make links of 400 to 1,000 characters;
above 2,000 the dialog warns that some chat apps cut them. **Publish with GitHub**
makes a short link that can be updated, as for collections below.

**Make a copy** turns a scene or a whole collection you opened from a link into your
own, with the changes you made. What you haven't rendered stays marked for review. If a
copied collection was yours to begin with, for example on another computer, **Share →
Update the original gist** publishes to the same link again; GitHub allows that only
for your own gists.

## Your own collections

**New → Collection** groups scenes in reading order, or **Add to collection…** beside a
scene's name. Add new scenes, your existing ones, copies of the examples or `.py` files,
and reorder them with the arrows. A scene is
in at most one collection; removing it there moves it back to **Your scenes**.
The description takes Markdown and LaTeX; published, it is the gist's `README.md`.
With the playground open in several tabs,
each takes over the others' changes.

**Share → Publish with GitHub** saves the collection as an unlisted gist in your GitHub
account and gives you a link. With a scene open, Share offers both that scene and the
whole collection. Publishing again updates the same gist, so the link stays the
same; GitHub keeps the earlier versions. Files you added to the gist on GitHub
stay. Deleting a collection here doesn't delete its gist. Publishing is offered
only in builds with a publish service (below).

`collections/welcome/` is the source of the introduction to the playground: one file
per scene, and the description. `pnpm dev:publish` shows it at `gist/#ca11ab1e`. To
publish it, make a collection of the files with **Add .py files** and paste the
description.

## Publish service

`publish/server.js` is a small Node server without dependencies. GitHub gives
out tokens only against an app's secret, which a static page can't keep, so the
playground submits a collection to the service in a new tab. The service asks for
confirmation, sends the visitor to GitHub to sign in, saves the gist, and returns to
`/manim/web/published/`. It forgets the token right away, and the token expires after
eight hours. It isn't revoked, because GitHub would then ask for approval every time.
Submissions wait in memory for at most ten minutes. The service stores nothing and
logs no requests, codes or tokens.

To try it without a GitHub app, with a mock GitHub:

```sh
pnpm dev:publish
```

To deploy it with Docker, copy `publish/` to the server (or clone this repository
there), and:

1. Choose its address, e.g. `https://manim-publish.behackl.dev`. Give it a host name
   of its own rather than a path beside the playground: scenes are other people's
   code and can send requests to the playground's own origin.
2. Register an [OAuth app](https://github.com/settings/applications/new). Its callback
   URL is the address plus `/callback`. An app has one callback URL, so use a second
   app for a service on another address.
3. Fill in the settings and start it. The log shows the callback URL it expects.

   ```sh
   cd publish
   cp .env.example .env && chmod 600 .env   # then edit .env
   docker compose up -d --build
   docker compose logs
   ```

   `CONTACT_NAME` and `CONTACT_EMAIL` appear in the data protection statement at
   `/privacy`, which the Publish dialog and the confirmation page link to. Read it: it
   describes the service as it is, with the nginx settings below, and names the Austrian
   authority. `LOG_DAYS` is how long your web server keeps its error log.

4. Put the web server in front of it. The service limits submissions per address,
   which it takes from `X-Real-IP`, so the proxy must set that. GitHub's codes are in
   the callback's query, so keep requests out of the access log:

   ```nginx
   server {
     listen 80;
     server_name manim-publish.behackl.dev;
     access_log off;
     return 301 https://$host$request_uri;
   }
   server {
     listen 443 ssl;
     server_name manim-publish.behackl.dev;
     ssl_certificate     /etc/letsencrypt/live/manim-publish.behackl.dev/fullchain.pem;
     ssl_certificate_key /etc/letsencrypt/live/manim-publish.behackl.dev/privkey.pem;
     access_log off;
     client_max_body_size 600k;
     location / {
       proxy_pass http://127.0.0.1:8787;
       proxy_set_header X-Real-IP $remote_addr;
     }
   }
   ```

5. Tell the playground, in `.env.production.local` beside this file (or `.env.local`
   for `pnpm dev`), and deploy it:

   ```sh
   VITE_PUBLISH_URL=https://manim-publish.behackl.dev/
   ```

To try the service before the live playground offers it, set
`PLAYGROUND_URL=http://localhost:5173/manim/web/` in `publish/.env` and
`VITE_PUBLISH_URL` in `.env.local`, then run `pnpm dev`. A service works with one
playground at a time.

To update, copy the new files and run `docker compose up -d --build` again. If the
playground changed too, update the service first. A restart forgets submissions under
way; their authors press Publish again.

## Collections from GitHub

Put one runnable scene per Python file in a gist. Number the files to set the
reading order (`2_gradients.py` comes before `10_materials.py`). No config file
is needed. Share the gist link for the overview, or pick a scene and copy the
address to start there. A `README.md` appears as the description above the scenes.

To give a scene a title and optional instructions, start the file with a Python
module docstring. Its first nonempty line is the title, and the remaining lines
appear as collapsible instructions. This works in your own scenes too, unless you
rename them. For example:

```python
"""Which circle will be filled?

Predict the result before pressing Render.
Try changing the opacity on the left circle.
"""

from manim import *


class TwoCircles(Scene):
    def construct(self):
        left = Circle().set_fill(RED)
        right = Circle().set_fill(RED, opacity=1)
        self.add(VGroup(left, right).arrange(RIGHT))
```

A shebang, comments and blank lines can precede the docstring. Use ordinary
quotes and actual line breaks, not escape sequences. Files without a supported
docstring are listed by filename.

Titles can also be in the gist's `pyproject.toml`, where they win over docstrings.
`scene` names the class to show from a file with several:

```toml
[tool.manim-playground.scenes]
"1_circles.py" = { title = "Which circle will be filled?", scene = "TwoCircles" }
```

Publishing from the playground writes these entries for scenes you renamed or
picked a class in. It only replaces its own marked lines in that file, and leaves
a `scenes` table you wrote yourself alone.

Instructions and descriptions are Markdown with LaTeX formulas in `$…$` and
`$$…$$`, rendered by MathJax. Start a docstring with `r"""` if it has backslashes.
HTML is shown as text, and images as links, so opening a collection contacts no
other sites. Line breaks in docstrings are kept.

Previous, Next and browser history keep the same Python session open. Edits
stay in this browser, with your other scenes. **Show changes** compares
the editor with the original without changing what runs. Reset restores the imported
file; Undo brings back your edits. If the gist changes, its new revision opens
separately. Look for older edits in **Scenes**.

**Share** offers a latest link and a permanent link to the current revision
(`gist/#{id}@{revision}/{file}`). Both share the original, not your local edits.
A permanent link pins the gist source, not the playground or Manim runtime.
For a specific revision, paste the revision page from GitHub. Raw URLs can
contain file hashes rather than revision IDs; a file hash can only be resolved
when the same file still matches the latest gist.

To invite feedback, add an optional `pyproject.toml` to the gist:

```toml
[tool.manim-playground]
feedback-url = "https://github.com/owner/repo/discussions/123"
```

**Share & feedback** shows the destination host before opening the HTTPS link.
**Copy scene details** (in Share, under **Details for feedback and bug reports**) includes the original file link, local edit status,
builds, renderer and playback time when available. It does not include edited
code or post anything. Older artifact bundles without a recorded Manim revision
show the local checkout revision labelled as such.

## Deploy

```sh
pnpm deploy          # build, then a dry run: what would change on the server
pnpm deploy --go     # build and copy dist/ to behackl.dev/manim/web/
```

Link previews (Open Graph tags) are in `vite.config.js`. Their picture,
`app/public/preview.png`, is a 1200×630 screenshot of `scripts/preview-card.html`.

The server directory gets exactly `dist/`: files that aren't in it are
deleted. `DEPLOY_TARGET` overrides the rsync target.

