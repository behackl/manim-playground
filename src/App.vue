<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { EXAMPLES, STARTER, exampleById } from "./examples/index.js";
import {
  chooseFile, fetchGist, fetchRepoFile, parseGhHash, parseGistHash, sourceLabel, sourcePath, sourceUrl,
} from "./remote.js";
import { displayName, useScenes } from "./scenes.js";
import { sceneError } from "./traceback.js";
import { createEditor } from "./editor.js";
import { Stopped, startPython } from "./python.js";
import { SIZE, createStage } from "./stage.js";
import { encodeVideo, videoFormat } from "./video.js";
import { setTheme, themeChoice } from "./theme.js";
import Gallery from "./Gallery.vue";
import Spinner from "./Spinner.vue";
import Timeline from "./Timeline.vue";

// "examples" (the main page), or where the page's hash points: "gist", "gh".
const props = defineProps({ source: { type: String, default: "examples" } });

const editorEl = ref(null);
const canvas = ref(null);

// -- status -----------------------------------------------------------------------
const statusText = ref("Loading runtime…");
const statusState = ref("loading"); // loading, building, ready, error
const announcement = ref("");
const log = ref("");
function setStatus(state, text, announce) {
  statusState.value = state;
  statusText.value = text;
  if (announce) announcement.value = announce;
}
function showError(message) {
  // An error in the scene's own code is marked at its line in the editor.
  const error = sceneError(message);
  const where = error ? ` · line ${error.line}: ${error.message}` : " · see details below";
  setStatus("error", `Render failed${where}`, `Render failed${error ? ` at line ${error.line}: ${error.message}` : ""}.`);
  log.value = message;
  editor?.showError(error);
  console.error(message);
}

// -- scenes and the editor -------------------------------------------------------
// The editor shows one of the user's scenes (scenes.js). A first visit gets a
// new scene from the starter; New and the examples add scenes.
const scenes = useScenes(EXAMPLES);
if (!scenes.current()) scenes.add(STARTER);
const importing = props.source !== "examples";
const code = ref(scenes.current().code);
const shownSource = ref(null);
const sceneName = ref("");
const gallery = ref(null);
const openMenu = ref(null); // "scene" or "download"
let editor = null;

const scene = computed(() => scenes.store.list.find((s) => s.id === scenes.store.current));
const example = computed(() => exampleById(scene.value?.example));
const changedFromExample = computed(() => example.value && code.value !== example.value.source);
const draftNote = computed(() => scenes.state.saved ? "Saved in this browser" : "Not saved: storage is full or off");
const stale = computed(() => shownSource.value !== null && shownSource.value !== code.value);
const THEMES = { system: "System theme", light: "Light theme", dark: "Dark theme" };
const NEXT_THEME = { system: "light", light: "dark", dark: "system" };
const themeLabel = computed(() =>
  `${THEMES[themeChoice.value]} · switch to ${THEMES[NEXT_THEME[themeChoice.value]].toLowerCase()}`);
const cycleTheme = () => setTheme(NEXT_THEME[themeChoice.value]);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const runKey = isMac ? "⌘ ↵" : "Ctrl ↵";
const modKey = isMac ? "⌘" : "Ctrl+";

function onEdit(text) {
  code.value = text;
  scenes.update(text);
}
function show(opened, { interactive = false } = {}) {
  // Leaving a link's page state (an error, the file list) for another scene;
  // the address then no longer names what is open.
  if (remote.value && remote.value.state !== "ready") {
    remote.value = null;
    history.replaceState(null, "", import.meta.env.BASE_URL);
  }
  code.value = opened.code;
  editor.load(opened.code);
  openMenu.value = null;
  // Code from a link waits for the user's Run (see remote).
  if (opened.trusted !== false) run({ interactive });
}
function newScene() {
  show(scenes.add(STARTER));
  editor.focus();
}
/** A scene from a file the user picked (the gallery's "Open .py"); their own, so it runs. */
function openFile({ text }) {
  show(scenes.add(text));
}
function openExample(id) {
  const chosen = exampleById(id);
  show(scenes.add(chosen.source, chosen.id), { interactive: chosen.interactive });
}
function openScene(id) {
  if (id !== scenes.store.current) show(scenes.open(id));
}
function removeScene(id) {
  const wasCurrent = id === scenes.store.current;
  scenes.remove(id);
  if (!wasCurrent) return;
  show(scenes.current() ?? scenes.add(STARTER));
}
function restoreExample() {
  openMenu.value = null;
  if (!confirm(`Replace this scene with the original “${example.value.title}”?`)) return;
  editor.load(example.value.source);
  onEdit(example.value.source);
  editor.focus();
}
function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** A file name from the scene's name: "Spiral study" → spiral_study, MyScene → my_scene. */
function fileStem() {
  return displayName(scene.value).replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "") || "scene";
}
function downloadCode() {
  openMenu.value = null;
  save(new Blob([code.value], { type: "text/x-python;charset=utf-8" }), `${fileStem()}.py`);
}

// -- the scene's name, in the code panel's header ------------------------------------
const renaming = ref(false);
const nameDraft = ref("");
const nameInput = ref(null);
async function startRename() {
  nameDraft.value = scene.value?.title || displayName(scene.value);
  renaming.value = true;
  await nextTick();
  nameInput.value?.focus();
  nameInput.value?.select();
}
function finishRename(keep) {
  if (!renaming.value) return;
  renaming.value = false;
  if (!keep) return;
  // The class name typed back counts as no title: it then follows the code again.
  const title = nameDraft.value.trim();
  scenes.rename(title === scene.value?.name ? "" : title);
}
// Keyboard: Mod+O opens the gallery, Mod+Shift+N a new scene (Mod+N is the
// browser's new window). Not while typing in a text field other than the editor.
function onShortcut(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const inField = e.target.closest?.("input, textarea, select") && !e.target.closest(".cm-editor");
  if (inField) return;
  const key = e.key.toLowerCase();
  if (key === "o" && !e.shiftKey) {
    e.preventDefault();
    gallery.value?.show();
  } else if (key === "n" && e.shiftKey) {
    e.preventDefault();
    newScene();
  }
}
function closeMenu(e) {
  if (e.type === "keydown" ? e.key === "Escape" : !e.target.closest(".menu")) openMenu.value = null;
}
const toggleMenu = (name) => { openMenu.value = openMenu.value === name ? null : name; };

// -- code from GitHub (gist/ and gh/ pages) ----------------------------------------
// The page fetches the code and adds it as a scene that is not run until the
// user presses Run: code in the playground can reach the page (`import js`),
// so a link must not run code nobody has read.
const remote = ref(null); // { state: "loading" | "choose" | "ready" | "error", ... }
// The gist of this page, kept for its file list: Back and "All files" show the
// list again without another API request (60 an hour).
let gistCache = null;
// Nothing of the user's own to show while the page is about a link (loading,
// the file list, an error): no run, an empty preview.
const picking = computed(() => !!remote.value && remote.value.state !== "ready");
const otherFiles = computed(() =>
  remote.value?.state === "ready" && gistCache && origin.value?.kind === "gist"
  && origin.value.id === gistCache.id && gistCache.files.length > 1);
const untrusted = computed(() => scene.value?.trusted === false && (!remote.value || remote.value.state === "ready"));
const origin = computed(() => scene.value?.origin ?? null);
const originLabel = computed(() => origin.value && sourceLabel(origin.value));
const originUrl = computed(() => origin.value && sourceUrl(origin.value));
const home = import.meta.env.BASE_URL;

async function loadRemote() {
  const parsed = props.source === "gist" ? parseGistHash(location.hash) : parseGhHash(location.hash);
  if (parsed.error) {
    remote.value = { state: "error", message: parsed.error };
    return;
  }
  remote.value = { state: "loading", label: sourceLabel(parsed) };
  try {
    if (parsed.kind === "gh") {
      if (!/\.py$/i.test(parsed.path)) throw new Error(`${parsed.path} is not a Python file.`);
      const text = await fetchRepoFile(parsed);
      openRemote(text, parsed);
      return;
    }
    const gist = gistCache?.id === parsed.id ? gistCache : { id: parsed.id, ...(await fetchGist(parsed.id)) };
    gistCache = gist;
    if (!gist.files.length) throw new Error("This gist has no Python (.py) files.");
    // A file named only by a pasted gist URL's #file-… anchor (openSource).
    const hint = sessionStorage.getItem(HINT_KEY);
    sessionStorage.removeItem(HINT_KEY);
    const file = chooseFile(gist.files, parsed.file, hint);
    if (parsed.file && !file) throw new Error(`This gist has no file ${parsed.file}.`);
    if (file) openRemote(file.content, { ...parsed, file: file.name }, gist.owner);
    else showFileList(gist, parsed);
  } catch (error) {
    remote.value = { state: "error", message: error.message };
  }
}
function showFileList(gist, parsed) {
  remote.value = { state: "choose", gist, parsed };
  stage.value?.clear();
  shownSource.value = null;
  if (ready.value) setStatus("ready", `${gist.files.length} Python files in this gist · pick one`);
}
function openRemote(text, source, owner = null, { fromList = false } = {}) {
  // The same link again: open the scene it made, unless that was edited away.
  const known = scenes.store.list.find((s) =>
    JSON.stringify(s.origin) === JSON.stringify(source) && s.code === text);
  // Named after the file: in a gist of several scenes, that tells them apart.
  const title = source.kind === "gist" ? source.file.replace(/\.py$/i, "")
    : source.path.split("/").at(-1).replace(/\.py$/i, "");
  const opened = known ? scenes.open(known.id) : scenes.add(text, null, source, title);
  remote.value = { state: "ready", owner };
  // The address names what is open. A file picked from the list gets its own
  // history entry, so Back returns to the list.
  const address = home + sourcePath(source);
  if (location.pathname + location.hash !== address) {
    if (fromList) history.pushState({ fromList: true }, "", address);
    else history.replaceState(history.state, "", address);
  }
  show(opened);
}
// Another scene on a gist/gh page: the address no longer names what is open.
watch(() => scenes.store.current, () => {
  const source = scene.value?.origin;
  const here = location.pathname.slice(home.length) + location.hash;
  if (importing && remote.value?.state === "ready" && (!source || sourcePath(source) !== here)) {
    history.replaceState(null, "", home);
  }
});
function chooseGistFile(file) {
  const { parsed, gist } = remote.value;
  openRemote(file.content, { ...parsed, file: file.name }, gist.owner, { fromList: true });
}
/** Back to the gist's file list: Back in history if the file came from it. */
function allFiles() {
  if (history.state?.fromList) {
    history.back();
    return;
  }
  history.pushState(null, "", `${home}gist/#${gistCache.id}`);
  showFileList(gistCache, { kind: "gist", id: gistCache.id, file: null });
}
// Back, Forward, or an edited address: within this page's gist, from the
// cache; anything else loads anew.
function onAddressChange() {
  if (!importing) return;
  if (props.source === "gist" && gistCache) {
    const parsed = parseGistHash(location.hash);
    if (!parsed.error && parsed.id === gistCache.id) {
      const file = parsed.file && gistCache.files.find((f) => f.name === parsed.file);
      if (file) openRemote(file.content, { ...parsed, file: file.name }, gistCache.owner);
      else showFileList(gistCache, parsed);
      return;
    }
  }
  location.reload();
}
const HINT_KEY = "manim.playground.gist-file-hint";
function openSource(source) {
  if (source.fileHint) sessionStorage.setItem(HINT_KEY, source.fileHint);
  location.href = home + sourcePath(source);
}

// -- running ----------------------------------------------------------------------
const stage = shallowRef(null);
const ready = ref(false);
const playback = computed(() => stage.value?.state);
const busy = computed(() => !ready.value || playback.value?.building || playback.value?.exporting);
let python = null;
const restarting = ref(false);

// -- video ------------------------------------------------------------------------
// The last run, frame by frame, encoded in the browser (video.js).
const video = ref(null); // the format the browser can write: { extension, ... }
videoFormat(SIZE).then((format) => { video.value = format; }, () => {});
const exportProgress = ref(0);
const canExport = computed(() => !!video.value && !busy.value && !playback.value?.live && shownSource.value !== null);
async function downloadVideo() {
  openMenu.value = null;
  if (!canExport.value) return;
  const name = fileStem();
  exportProgress.value = 0;
  setStatus("building", "Encoding video…", "Encoding video.");
  const started = performance.now();
  try {
    const { blob, extension } = await encodeVideo(stage.value.eachFrame, SIZE, (done, count) => {
      exportProgress.value = done / count;
    });
    save(blob, `${name}.${extension}`);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    const mb = (blob.size / 1024 / 1024).toFixed(1);
    setStatus("ready", `${name}.${extension} · ${mb} MB · encoded in ${seconds} s`, `${name}.${extension} downloaded.`);
  } catch (error) {
    showError(String(error));
  }
}

async function run({ interactive = false } = {}) {
  if (!stage.value || busy.value || picking.value) return;
  editor?.showError(null);
  if (scene.value?.trusted === false) scenes.trust(scene.value.id);
  log.value = "";
  setStatus("building", "Building scene…", "Building scene.");
  const source = code.value;
  const built = await stage.value.run(source, { interactive });
  if (restarting.value) return;
  if (built) {
    shownSource.value = source;
    sceneName.value = built;
    setStatus("ready", playback.value.info, `${built} built.`);
  }
}
/**
 * Stops Python: a scene that is building, or interactive mode whose scene
 * hangs. The worker goes, a fresh one loads; the last run stays playable.
 */
// Over the canvas while there is nothing to show yet: Python loading, a scene
// building, a restart after Stop. Short builds don't flash it.
const spinnerDelayed = ref(false);
let spinnerTimer = 0;
const spinnerWanted = computed(() => (statusState.value === "loading" && remote.value?.state !== "choose"
    && remote.value?.state !== "error") || restarting.value
  || playback.value?.building || playback.value?.stalled);
watch(spinnerWanted, (on) => {
  clearTimeout(spinnerTimer);
  if (on) spinnerTimer = setTimeout(() => { spinnerDelayed.value = true; }, 250);
  else spinnerDelayed.value = false;
}, { immediate: true });
const spinner = computed(() => {
  if (!spinnerWanted.value) return null;
  if (statusState.value === "loading") return statusText.value;
  if (!spinnerDelayed.value) return null;
  if (restarting.value) return "Restarting Python…";
  if (playback.value?.stalled) return "The scene is not answering…";
  return "Building scene…";
});
const canStop = computed(() => playback.value?.building || playback.value?.stalled);
async function stop() {
  if (!canStop.value) return;
  restarting.value = true;
  const started = performance.now();
  if (playback.value.live) stage.value.stopLive({ tellPython: false });
  python.stop();
  try {
    await python.ready;
    setStatus("ready", `Stopped · Python restarted in ${((performance.now() - started) / 1000).toFixed(1)} s`,
              "Stopped. Python restarted.");
  } catch (error) {
    setStatus("error", "Could not restart Python.", "Could not restart Python.");
    log.value = String(error);
  } finally {
    restarting.value = false;
  }
}
watch(() => playback.value?.info, (info) => {
  if (info && statusState.value === "ready") statusText.value = info;
});
function toggleLive(on) {
  if (on) stage.value.startLive();
  else stage.value.stopLive();
}


// Python must not outlive the page: a worker left running (a scene in a loop,
// a page replaced by the dev server, a tab kept in Safari's back-forward
// cache) keeps a CPU busy and slows every page sharing its process.
function shutDown() {
  python?.close();
  stage.value?.close();
}
// From the back-forward cache, the page comes back without its worker.
function onPageShow(event) {
  if (event.persisted) location.reload();
}
addEventListener("pagehide", shutDown);
addEventListener("pageshow", onPageShow);
onBeforeUnmount(() => {
  removeEventListener("pagehide", shutDown);
  removeEventListener("pageshow", onPageShow);
  shutDown();
});

onMounted(async () => {
  editor = createEditor(editorEl.value, {
    doc: code.value, onChange: onEdit, onRun: () => run(),
  });
  document.addEventListener("click", closeMenu);
  document.addEventListener("keydown", closeMenu);
  document.addEventListener("keydown", onShortcut);
  if (!navigator.gpu) {
    setStatus("error", "WebGPU is unavailable in this browser. Try a recent Chrome, Edge, Safari or Firefox.",
              "WebGPU is unavailable in this browser. Try a recent Chrome, Edge, Safari or Firefox.");
    return;
  }
  const started = performance.now();
  // Python loads in its worker while the player starts here.
  python = startPython((text) => setStatus("loading", text), (text) => setStatus("building", text));
  try {
    stage.value = await createStage(canvas.value, python, {
      // A stopped run's error is not one: stop() reports it.
      onError: (message) => { if (!message.includes(Stopped.name)) showError(message); },
    });
  } catch (error) {
    setStatus("error", "Could not start the WebGPU renderer.", "Could not start the WebGPU renderer.");
    log.value = String(error);
    return;
  }
  try {
    await python.ready;
  } catch (error) {
    setStatus("error", "Could not load the Python runtime.", "Could not load the Python runtime.");
    log.value = String(error);
    return;
  }
  ready.value = true;
  setStatus("ready", remote.value?.state === "choose"
    ? `Ready in ${((performance.now() - started) / 1000).toFixed(1)} s · pick a file`
    : `Ready in ${((performance.now() - started) / 1000).toFixed(1)} s · press Run`);
  // On a link's page, what to run is the link's scene (openRemote runs it if
  // it may), not the scene open before.
  if (!importing && scene.value?.trusted !== false) run();
  else if (importing && remote.value?.state === "ready" && scene.value?.trusted !== false) run();
});
// The code to show doesn't wait for Python.
if (importing) loadRemote();
addEventListener("popstate", onAddressChange);
</script>

<template>
  <header class="top">
    <div class="top-inner">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <!-- ManimBanner's shapes: triangle behind, square, circle in front. -->
          <svg viewBox="0 0 38.66 30">
            <path d="M30 10 38.66 25H21.34z" fill="#e07a5f" />
            <path d="M10 0h20v20H10z" fill="#454866" />
            <circle cx="10" cy="20" r="10" fill="#81b29a" />
          </svg>
        </div>
        <h1>Manim Playground</h1>
      </div>
      <nav class="scene-tools" aria-label="Scene">
        <button type="button" class="scene-switch" :title="`Your scenes and the examples (${modKey}O)`"
                aria-keyshortcuts="Control+O Meta+O"
                aria-haspopup="dialog" @click="gallery.show()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z" /></svg>
          <span class="wide">Open Scene</span><span class="narrow">Open</span>
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
        </button>
        <button id="new" type="button" :title="`New scene (${modKey}⇧N)`"
                aria-keyshortcuts="Control+Shift+N Meta+Shift+N" @click="newScene">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <span>New</span>
        </button>
      </nav>
      <div class="top-tools">
        <button id="theme" type="button" class="icon theme" :title="themeLabel" :aria-label="themeLabel"
                @click="cycleTheme">
          <svg v-if="themeChoice === 'light'" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
          <svg v-else-if="themeChoice === 'dark'" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
          </svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8m-4-4v4" />
          </svg>
        </button>
      </div>
    </div>
  </header>
  <div class="scene-bar">
    <form v-if="renaming" class="rename" @submit.prevent="finishRename(true)">
      <input ref="nameInput" v-model="nameDraft" maxlength="80" aria-label="Scene name"
             :placeholder="scene?.name" @blur="finishRename(true)"
             @keydown.escape.prevent="finishRename(false)">
    </form>
    <button v-else type="button" class="scene-title" title="Rename this scene" @click="startRename">
      <h2 class="scene-name">{{ displayName(scene) }}</h2>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>
    </button>
    <span class="scene-meta">
      <template v-if="example">from the example {{ example.title }}<span class="dot">·</span></template>
      <template v-else-if="origin">from <a :href="originUrl" target="_blank" rel="noopener">{{ originLabel }}</a><span class="dot">·</span></template>
      <template v-if="scene?.title && scene.title !== scene.name">class <code>{{ scene.name }}</code><span class="dot">·</span></template>
      <span aria-live="polite">{{ draftNote }}</span>
    </span>
    <div v-if="example" class="menu">
      <button type="button" class="icon" aria-label="More" aria-haspopup="menu"
              :aria-expanded="openMenu === 'scene'" @click="toggleMenu('scene')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
      </button>
      <div v-if="openMenu === 'scene'" class="menu-items" role="menu">
        <button type="button" role="menuitem" :disabled="!changedFromExample"
                @click="restoreExample">Restore the original example</button>
      </div>
    </div>
  </div>
  <main>
    <section class="panel code" aria-labelledby="editor-heading">
      <div class="panel-head">
        <div class="panel-label"><h2 id="editor-heading">Code</h2></div>
        <button v-if="canStop || restarting" id="stop" type="button" class="primary stop"
                :disabled="restarting" @click="stop">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect class="play-icon" x="7" y="7" width="10" height="10" rx="1" /></svg>
          {{ restarting ? "Restarting…" : "Stop" }}
        </button>
        <button v-else id="run" type="button" class="primary" aria-keyshortcuts="Control+Enter Meta+Enter"
                :disabled="busy || picking" @click="run()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path class="play-icon" d="M8 5v14l11-7z" /></svg>
          Run
        </button>
      </div>
      <div v-if="remote && remote.state !== 'ready'" class="remote" :data-state="remote.state">
        <template v-if="remote.state === 'loading'">
          <Spinner :label="`Loading ${remote.label}…`" />
        </template>
        <template v-else-if="remote.state === 'error'">
          <h3>Could not open this link</h3>
          <p>{{ remote.message }}</p>
          <p><a :href="home">Go to the playground</a></p>
        </template>
        <template v-else-if="remote.state === 'choose'">
          <h3>Which scene?</h3>
          <p class="hint">
            {{ remote.gist.description || "This gist" }} has {{ remote.gist.files.length }} Python files<template
              v-if="remote.gist.owner"> (by @{{ remote.gist.owner }})</template>.
          </p>
          <ul class="file-list">
            <li v-for="file in remote.gist.files" :key="file.name">
              <button type="button" @click="chooseGistFile(file)">
                <strong>{{ file.name }}</strong>
                <span class="hint">{{ file.content.split("\n").length }} lines</span>
              </button>
            </li>
          </ul>
        </template>
      </div>
      <div v-if="otherFiles" class="origin-bar">
        <button type="button" class="link" @click="allFiles">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          All files in this gist
        </button>
        <span class="hint">{{ origin.file }} · {{ gistCache.files.findIndex((f) => f.name === origin.file) + 1 }}
          of {{ gistCache.files.length }}</span>
      </div>
      <div v-if="untrusted" class="trust" role="note">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4m0 3h.01" /></svg>
        <span>
          From <a :href="originUrl" target="_blank" rel="noopener">{{ originLabel }}</a><template
            v-if="remote?.owner"> by @{{ remote.owner }}</template>.
          Read the code, then press Run: it runs with access to this page.
        </span>
      </div>
      <div id="editor" ref="editorEl" v-show="!remote || remote.state === 'ready'"></div>
      <div class="editor-foot">
        <span class="shortcut"><kbd>{{ runKey }}</kbd> run<span class="dot">·</span><kbd>{{ modKey }}O</kbd> open<span class="dot">·</span><kbd>{{ modKey }}⇧N</kbd> new</span>
      </div>
    </section>
    <section class="panel scene" aria-labelledby="preview-heading">
      <div class="panel-head">
        <div class="panel-label"><h2 id="preview-heading">Preview</h2></div>
        <div class="head-tools">
          <span v-if="stale" id="stale">Code changed · run to update</span>
          <div class="menu">
            <button id="download" type="button" aria-haspopup="menu" :aria-expanded="openMenu === 'download'"
                    :disabled="!ready" @click="toggleMenu('download')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>
              <span v-if="playback?.exporting">{{ Math.round(exportProgress * 100) }}%</span>
              <span v-else>Download</span>
            </button>
            <div v-if="openMenu === 'download'" class="menu-items" role="menu">
              <button type="button" role="menuitem" :disabled="!canExport" @click="downloadVideo">
                <span>Video <span class="hint">.{{ video?.extension ?? "mp4" }}</span></span>
                <span class="hint">{{ video ? `${SIZE.width}×${SIZE.height}, ${SIZE.frameRate} fps` : "not in this browser" }}</span>
              </button>
              <button type="button" role="menuitem" @click="downloadCode">
                <span>Code <span class="hint">.py</span></span>
                <span class="hint">the scene as in the editor</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <div id="stage">
        <Transition name="fade"><Spinner v-if="spinner" :label="spinner" /></Transition>
        <div v-if="picking && !spinner" class="stage-empty">
          <span>{{ remote.state === "choose" ? "Pick a file to see it here" : "Nothing to show" }}</span>
        </div>
        <canvas id="canvas" ref="canvas" width="1280" height="720" aria-label="Rendered Manim scene"
                :class="{ live: playback?.live }"></canvas>
      </div>
      <div class="bar transport">
        <button id="previous-frame" type="button" aria-label="Previous frame" title="Previous frame"
                :disabled="!playback?.canSeek" @click="stage.stepFrame(-1)">‹</button>
        <button id="play" type="button" :aria-label="playback?.playing ? 'Pause' : 'Play'"
                title="Play or pause" :class="{ playing: playback?.playing }"
                :disabled="!playback?.canSeek" @click="stage.togglePlay()">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path class="play-icon" d="M8 5v14l11-7z" /><path class="pause-icon" d="M9 5v14m6-14v14" />
          </svg>
        </button>
        <button id="next-frame" type="button" aria-label="Next frame" title="Next frame"
                :disabled="!playback?.canSeek" @click="stage.stepFrame(1)">›</button>
        <output id="time" aria-live="off">
          {{ (playback?.position ?? 0).toFixed(2) }} / {{ (playback?.timeline.duration ?? 0).toFixed(2) }} s
        </output>
        <div class="controls-end">
          <label class="toggle">
            <input id="loop" type="checkbox" :checked="playback?.loop ?? true"
                   @change="playback.loop = $event.target.checked"> Loop
          </label>
          <label class="toggle interactive">
            <input id="live" type="checkbox" :checked="playback?.live" :disabled="busy"
                   @change="toggleLive($event.target.checked)"> Interactive
          </label>
        </div>
      </div>
      <Timeline :timeline="playback?.timeline" :position="playback?.position ?? 0"
                :enabled="!!playback?.canSeek" @seek="stage.seek($event)" />
      <div class="status-line" :data-state="statusState">
        <span class="lamp" aria-hidden="true"></span><span id="status">{{ statusText }}</span>
      </div>
      <div class="sr-only" role="status">{{ announcement }}</div>
      <pre id="log" v-show="log" tabindex="0" aria-label="Render error details">{{ log }}</pre>
    </section>
  </main>
  <Gallery ref="gallery" :examples="EXAMPLES" :scenes="scenes.store.list" :current="scenes.store.current"
           @new="newScene" @example="openExample" @open="openScene" @remove="removeScene"
           @source="openSource" @file="openFile" />
</template>
