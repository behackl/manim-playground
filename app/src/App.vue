<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from "vue";
import { EXAMPLES, exampleById, starterCode } from "./examples/index.js";
import {
  chooseFile, fetchGist, fetchRepoFile, parseGhHash, parseGistHash, sourceLabel, sourceName, sourcePath,
  sourceUrl,
} from "./remote.js";
import { KEY as SCENES_KEY, automaticName, displayName, useScenes } from "./scenes.js";
import { usePublished } from "./published.js";
import { docstring } from "./docstring.js";
import { parseSceneHash } from "./links.js";
import { sceneClasses, selectionError } from "./classes.js";
import { browserLimit, sceneError } from "./traceback.js";
import { createEditor } from "./editor.js";
import { Stopped, startPython } from "./python.js";
import { SIZE, createStage } from "./stage.js";
import { encodeVideo, videoFormat } from "./video.js";
import { setTheme, themeChoice } from "./theme.js";
import { animationLabel } from "./timeline.js";
import { useSettings } from "./settings.js";
import Collection from "./Collection.vue";
import CollectionNav from "./CollectionNav.vue";
import Gallery from "./Gallery.vue";
import Markdown from "./Markdown.vue";
import Parameters from "./Parameters.vue";
import Publish from "./Publish.vue";
import Settings from "./Settings.vue";
import Share from "./Share.vue";
import Spinner from "./Spinner.vue";
import Timeline from "./Timeline.vue";

// "examples" (the main page), or what the page's hash points to: "gist", "gh", or
// "link", a scene in the hash itself.
const props = defineProps({ source: { type: String, default: "examples" } });

const editorEl = ref(null);
const canvas = ref(null);

// -- status -----------------------------------------------------------------------
const statusText = ref("Loading runtime…");
const statusState = ref("loading"); // loading, building, ready, error
const announcement = ref("");
const log = ref("");
const limited = ref(false); // the error is something the browser version can't do
function setStatus(state, text, announce) {
  statusState.value = state;
  statusText.value = text;
  if (announce) announcement.value = announce;
}
function showError(message) {
  // An error in the scene's own code is marked at its line in the editor.
  const error = sceneError(message);
  const limit = browserLimit(message);
  limited.value = !!limit;
  if (limit && error) error.message = limit;
  if (limit && !error) {
    setStatus("error", limit, limit);
    log.value = message;
    console.error(message);
    return;
  }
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
// An unedited scene goes when another is added, so its name is free again.
const addStarter = () => scenes.add(starterCode(scenes.store.list.filter((s) => !s.pristine).map((s) => s.name)));
if (!scenes.current()) addStarter();
const importing = props.source !== "examples";
const code = ref(scenes.current().code);
const shownSource = ref(null);
const gallery = ref(null);
const openMenu = ref(null); // "scene", "download", "settings", ...
let editor = null;
const { settings, sync: syncSettings } = useSettings();
const configureEditor = () => editor?.configure(settings).catch((error) => {
  // The chunk with Vim's keys could not be loaded.
  console.error(error);
  settings.keys = "standard";
  announcement.value = "Could not load the key bindings.";
});
watch(settings, configureEditor, { flush: "post" });
addEventListener("storage", syncSettings);
onBeforeUnmount(() => removeEventListener("storage", syncSettings));

const scene = computed(() => scenes.store.list.find((s) => s.id === scenes.store.current));
const candidates = computed(() => sceneClasses(code.value));
const selection = computed(() => scene.value?.selection || "");
const invalidSelection = computed(() => selectionError(candidates.value, selection.value));
const example = computed(() => exampleById(scene.value?.example));
const changedFromExample = computed(() => example.value && code.value !== example.value.source);
const draftNote = computed(() => scenes.state.saved ? "Saved in this browser" : "Not saved: storage is full or off");
// Whether the preview shows something else than the code, or nothing yet.
const outdated = computed(() => shownSource.value !== code.value);
const stale = computed(() => shownSource.value !== null && outdated.value);
const THEMES = { system: "System theme", light: "Light theme", dark: "Dark theme" };
const NEXT_THEME = { system: "light", light: "dark", dark: "system" };
const themeLabel = computed(() =>
  `${THEMES[themeChoice.value]} · switch to ${THEMES[NEXT_THEME[themeChoice.value]].toLowerCase()}`);
const cycleTheme = () => setTheme(NEXT_THEME[themeChoice.value]);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const runKey = isMac ? "⌘ ↵" : "Ctrl ↵";
const modKey = isMac ? "⌘" : "Ctrl+";

const editRevision = ref(0);
function onEdit(text, fromParameter) {
  if (!fromParameter) editRevision.value++;
  code.value = text;
  scenes.update(text, candidates.value);
  // Undo or Reset can restore code the visitor removed before their first Run.
  if (!scene.value.trusted) disableAutoRun();
  if (autoRun.value) scheduleRun();
}
// Another tab changed the scenes, maybe the code of the one open here.
function onStorage(event) {
  if (event.key !== SCENES_KEY || !event.newValue) return;
  scenes.sync(event.newValue);
  if (overview.value && !scenes.collection(overview.value)) show(scenes.current());
  else if (scene.value && scene.value.code !== code.value) editor?.replace(scene.value.code);
}
addEventListener("storage", onStorage);
onBeforeUnmount(() => removeEventListener("storage", onStorage));

function clearPreview() {
  comparing.value = false;
  disableAutoRun();
  stage.value?.clear();
  shownSource.value = null;
  if (!ready.value || restarting.value) return;
  log.value = "";
  if (playback.value.building) setStatus("building", "Finishing the previous scene…");
  else setStatus("ready", picking.value ? "Pick a scene" : "Ready · press Render");
}
function leaveRemote() {
  if (!remote.value) return;
  remote.value = null;
  history.replaceState(null, "", import.meta.env.BASE_URL);
}
// What was pressed may be gone from the page now, and the focus with it. Then
// go on from the scene bar, which names what is open. Not on a page just loaded.
// To be called after the change, so that nextTick waits for it.
function keepFocus() {
  if (!navigator.userActivation?.hasBeenActive) return;
  nextTick(() => {
    if (document.activeElement === document.body) document.querySelector(".scene-bar")?.focus({ preventScroll: true });
  });
}
function show(opened, { interactive = false, fromLink = false } = {}) {
  if (!fromLink) leaveRemote();
  removed.value = null;
  overview.value = null;
  clearPreview();
  code.value = opened.code;
  const doc = remote.value?.doc;
  editor.load(opened.code, doc?.instructions && !modified.value ? doc.line : null);
  openMenu.value = null;
  // Following a link, including Back/Forward, is never a request to run Python.
  if (!fromLink && opened.trusted !== false) run({ interactive, unasked: !interactive });
  keepFocus();
}
function newScene() {
  openMenu.value = null;
  show(addStarter());
  nextTick(() => editor.focus()); // a collection's page hides the editor until then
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
  if (picking.value || id !== scenes.store.current) show(scenes.open(id));
}
const removed = shallowRef(null); // the scene just deleted, until the gallery closes
function removeScene(id) {
  const wasCurrent = id === scenes.store.current;
  const gone = { ...scenes.remove(id), wasCurrent: wasCurrent && !overview.value };
  if (gone.wasCurrent) show(scenes.current() ?? addStarter());
  removed.value = gone;
}
function restoreScene() {
  const { scene: back, wasCurrent } = removed.value;
  scenes.restore(removed.value);
  removed.value = null;
  if (wasCurrent) show(scenes.open(back.id));
}

// -- the user's collections ------------------------------------------------------------
// Either the overview (Collection.vue) is open, or one of the scenes.
const overview = ref(null); // the id of the collection whose overview is open
const collection = computed(() => scenes.collection(overview.value ?? (remote.value ? null : scene.value?.collection)));
const collectionScenes = computed(() => collection.value ? scenes.members(collection.value.id) : []);
const looseScenes = computed(() => scenes.store.list.filter((s) => !s.collection));
const unnamed = ref(false); // the open collection was just made: ask for its name
function openCollection(id, { fresh = false } = {}) {
  leaveRemote();
  unnamed.value = fresh;
  removed.value = null;
  overview.value = id;
  clearPreview();
  openMenu.value = null;
  keepFocus();
}
function newCollection() {
  openCollection(scenes.addCollection().id, { fresh: true });
}
/** The open scene into a collection, or into a new one. */
function collect(event) {
  const id = event.target.value;
  event.target.value = "";
  const { id: scene } = scenes.current();
  if (id !== "new") return scenes.moveTo(scene, id);
  const target = scenes.addCollection().id;
  scenes.moveTo(scene, target);
  openCollection(target, { fresh: true });
}
/** From the overview's list, or previous, next and jump; null is the overview. */
function openMember(id) {
  if (id) show(scenes.open(id));
  else openCollection(collection.value.id);
}
function newMember() {
  const { id } = collection.value;
  const added = addStarter();
  scenes.moveTo(added.id, id);
  show(added);
  nextTick(() => editor.focus());
}
/** "add" in the overview: one of the user's scenes, or a copy of an example. */
function addMember(id) {
  const chosen = exampleById(id);
  scenes.moveTo(chosen ? scenes.add(chosen.source, chosen.id, null, chosen.title).id : id, overview.value);
}
function importMembers(files) {
  const { id } = collection.value;
  for (const { name, text } of files) {
    const title = docstring(text) ? "" : name.replace(/\.py$/i, "");
    scenes.moveTo(scenes.add(text, null, null, title).id, id);
  }
}
// What Share publishes when a scene of the user's own is in no collection. A copy
// of a gist with nothing else in it can go back there.
const ownScene = computed(() => {
  if (collection.value || !scene.value || (origin.value && origin.value.kind !== "link")) return null;
  const copied = scene.value.copied;
  return { id: scene.value.id, title: displayName(scene.value), single: true,
    source: copied?.only ? { gist: copied.id, owner: copied.owner, files: [copied.file] } : undefined };
});
const published = usePublished();
onBeforeUnmount(published.stop);
function removeCollection() {
  published.forget(collection.value.id);
  scenes.removeCollection(collection.value.id);
  show(scenes.current() ?? addStarter());
}
function restoreExample() {
  openMenu.value = null;
  if (!confirm(`Replace this scene with the original “${example.value.title}”?`)) return;
  editor.replace(example.value.source);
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
  // The automatic name typed back counts as no title: it then follows the code again.
  const title = nameDraft.value.trim();
  scenes.rename(title === automaticName(scene.value) ? "" : title);
}
// Keyboard: Mod+O opens the gallery, Mod+Shift+N a new scene (Mod+N is the
// browser's new window). Not while typing in a text field other than the editor.
function onShortcut(e) {
  if (e.defaultPrevented) return; // the editor used it (Vim's Ctrl+O)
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
// Keep the whole gist while navigating: one GitHub API request per visit.
let gistCache = null;
const picking = computed(() => !!overview.value || (!!remote.value && remote.value.state !== "ready"));
// From a link, the author's; in the user's own scenes, as they write it.
const instructions = computed(() => (remote.value ? remote.value.doc : docstring(code.value))?.instructions);
const modified = computed(() => scene.value?.original != null && scene.value.original !== code.value);
const firstRun = computed(() => remote.value?.state === "ready" && shownSource.value === null);
const review = computed(() => firstRun.value || (!picking.value && scene.value?.trusted === false));
const origin = computed(() => scene.value?.origin ?? null);
const copied = computed(() => scene.value?.copied ?? null);
// A copied link may only name a class from the original, not one added in a local edit.
const shareSource = computed(() => {
  if (!selection.value) return origin.value;
  const original = scene.value.original ?? remote.value?.original;
  if (!original || !sceneClasses(original).includes(selection.value)) return origin.value;
  return { ...origin.value, scene: selection.value };
});
const originName = computed(() => (origin.value ?? copied.value) && sourceName(origin.value ?? copied.value));
const originLabel = computed(() => (origin.value ?? copied.value) && sourceLabel(origin.value ?? copied.value)); // on hover
const originUrl = computed(() => (origin.value ?? copied.value) && sourceUrl(origin.value ?? copied.value));

// Someone else's scene or collection as the user's own, with the edits they
// already made. What they haven't run stays marked as such.
function copyScene() {
  const { code, title, selection, trusted } = scene.value;
  const only = origin.value.kind === "gist" && gistCache?.id === origin.value.id && gistCache.files.length === 1;
  const own = title === automaticName({ ...scene.value, title: "" }) ? "" : title;
  show(scenes.copy({ code, title: own, selection, trusted }, { ...origin.value, only }));
  announcement.value = "Copied. This scene is now yours: change it, name it, share it.";
}
function copyCollection() {
  const { id, owner, revision, description, readme, files } = gistCache;
  const target = scenes.addCollection(description || "Copied collection", {
    description: readme, source: { gist: id, owner, files: [...files.map((file) => file.name), ...(readme ? ["README.md"] : [])] },
  });
  for (const file of files) {
    const from = { kind: "gist", id, file: file.name, revision, owner };
    const draft = scenes.draftOf(from, file.content);
    const title = file.title && file.title !== file.doc?.title ? file.title : "";
    const copy = scenes.copy({ code: draft?.code ?? file.content, title, selection: draft?.selection ?? file.scene,
      trusted: draft?.trusted }, from);
    scenes.moveTo(copy.id, target.id);
  }
  openCollection(target.id);
}
const home = import.meta.env.BASE_URL;
// collections/welcome/, published. scripts/dev-publish.js has it in its mock.
const TOUR = { kind: "gist", id: import.meta.env.VITE_TOUR_GIST ?? "f6f073e71ce68cad4891a7ce59270e86" };

const HINT_KEY = "manim.playground.gist-file-hint";
function openSource(source) {
  try {
    if (source.fileHint) sessionStorage.setItem(HINT_KEY, source.fileHint);
  } catch { /* Without storage the gist opens at the overview. */ }
  location.href = home + sourcePath(source);
}
function takeHint() {
  try {
    const hint = sessionStorage.getItem(HINT_KEY);
    sessionStorage.removeItem(HINT_KEY);
    return hint;
  } catch { return null; }
}

async function loadRemote() {
  if (props.source === "link") {
    remote.value = { state: "loading", label: "the scene" };
    try {
      const shared = await parseSceneHash(location.hash);
      if (!remote.value) return;
      remote.value = { state: "ready", doc: docstring(shared.code), original: shared.code };
      show(scenes.openLink(shared), { fromLink: true });
    } catch (error) {
      if (remote.value) remote.value = { state: "error", message: error.message };
    }
    return;
  }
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
      if (!remote.value) return; // the visitor opened a local scene instead
      const { scene: requested, ...source } = parsed;
      const known = scenes.store.list.find((s) => !s.collection &&
        JSON.stringify(s.origin) === JSON.stringify(source) && s.code === text);
      const doc = docstring(text);
      const title = doc?.title || parsed.path.split("/").at(-1).replace(/\.py$/i, "");
      remote.value = { state: "ready", doc, original: text };
      const opened = known ? scenes.open(known.id) : scenes.add(text, null, source, title);
      if (requested) scenes.select(requested);
      show(opened, { fromLink: true });
      if (shareSource.value.scene) history.replaceState(null, "", home + sourcePath(shareSource.value));
      return;
    }
    const gist = await fetchGist(parsed.id, fetch, parsed);
    if (!remote.value) return;
    if (!gist.files.length) throw new Error("This gist has no Python (.py) files.");
    // The author's prompt belongs to the original, not to the editable draft.
    for (const file of gist.files) {
      file.doc = docstring(file.content);
      file.title ||= file.doc?.title;
      if (!sceneClasses(file.content).includes(file.scene)) file.scene = "";
    }
    gistCache = { id: parsed.id, ...gist, pinned: !!parsed.revision };
    selectGist(parsed.file, { hint: takeHint(), requested: parsed.scene });
  } catch (error) {
    if (remote.value) remote.value = { state: "error", message: error.message };
  }
}

// Direct links, buttons and browser history all select from the same snapshot.
// Only explicit navigation adds a history entry.
function selectGist(name, { push = false, hint = null, requested } = {}) {
  const { id, files, owner, revision } = gistCache;
  const file = chooseFile(files, name, hint);
  if (name && !file) {
    remote.value = { state: "error", message: `This gist has no file ${name}.` };
    clearPreview();
    return;
  }
  const source = { kind: "gist", id, file: file?.name ?? null, revision, owner };
  const opened = file && scenes.openGist(source, file.content, file.title, file.scene);
  if (file && requested) scenes.select(requested);
  const address = home + sourcePath({ ...source, revision: gistCache.pinned ? revision : null,
    scene: file ? shareSource.value.scene : null });
  if (location.pathname + location.hash !== address) {
    if (push) history.pushState(null, "", address);
    else history.replaceState(null, "", address);
  }
  if (!file) {
    remote.value = { state: "choose", gist: gistCache };
    clearPreview();
    keepFocus();
    return;
  }
  remote.value = { state: "ready", gist: gistCache, owner, doc: file.doc };
  show(opened, { fromLink: true });
}
function chooseGistFile(name) {
  selectGist(name, { push: true });
}
function onAddressChange() {
  if (!importing) return;
  if (gistCache && location.pathname === home + "gist/") {
    const parsed = parseGistHash(location.hash);
    if (parsed.id === gistCache.id && parsed.revision === (gistCache.pinned ? gistCache.revision : undefined)) {
      return selectGist(parsed.file, { requested: parsed.scene });
    }
  }
  location.reload();
}

function chooseClass(name) {
  scenes.select(name);
  clearPreview();
  editor.showError(null);
  if (remote.value?.state === "ready" && origin.value.kind !== "link") {
    const source = shareSource.value;
    const revision = remote.value.gist?.pinned ? source.revision : null;
    history.replaceState(null, "", home + sourcePath({ ...source, revision }));
  }
}

// Tabs and bookmarks: what is open comes first.
watchEffect(() => {
  const name = overview.value ? collection.value?.title : remote.value?.state === "choose" ? remote.value.gist.description
    : picking.value ? "" : displayName(scene.value);
  document.title = name ? `${name} · Manim Playground` : "Manim Playground";
});

const comparing = ref(false);
watch(modified, (changed) => { if (!changed) comparing.value = false; });
watch(comparing, (show) => editor.compare(show ? scene.value.original : null));

function resetFile() {
  editor.replace(scene.value.original);
  editor.focus();
}
// -- running ----------------------------------------------------------------------
const stage = shallowRef(null);
const ready = ref(false);
const playback = computed(() => stage.value?.state);
const busy = computed(() => !ready.value || restarting.value || playback.value?.building || playback.value?.exporting);
let python = null;
const restarting = ref(false);

// Run on change is an opt-in for this visit only. Keep at most one pending
// run, using the editor contents when Python becomes available, not a snapshot.
const autoRun = ref(false);
const autoRunReady = computed(() => shownSource.value !== null && !review.value);
const queued = ref(false);
let editTimer;
function cancelRun() {
  clearTimeout(editTimer);
  queued.value = false;
}
function disableAutoRun() {
  autoRun.value = false;
  cancelRun();
}
function scheduleRun() {
  cancelRun();
  editTimer = setTimeout(() => { queued.value = true; }, 500);
}
watch([queued, busy], () => {
  if (queued.value && !busy.value) {
    queued.value = false;
    if (autoRun.value && !playback.value.live && scene.value.trusted) run();
  }
}, { flush: "post" });

// -- video ------------------------------------------------------------------------
// The last run, frame by frame, encoded in the browser (video.js).
const video = ref(null); // the format the browser can write: { extension, ... }
videoFormat(SIZE).then((format) => { video.value = format; }, () => {});
const exportProgress = ref(0);
const canExport = computed(() => !!video.value && !stale.value && !busy.value && !playback.value?.live && shownSource.value !== null);
async function downloadVideo() {
  openMenu.value = null;
  if (!canExport.value) return;
  const name = selection.value || fileStem();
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

// Starting on its own is for people who don't mind motion; pressing Run or Play always plays.
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
async function run({ interactive = false, unasked = false } = {}) {
  if (!stage.value || busy.value || picking.value || invalidSelection.value) return;
  cancelRun();
  editor?.showError(null);
  if (scene.value?.trusted === false) scenes.trust(scene.value.id);
  log.value = "";
  setStatus("building", "Rendering…", "Rendering.");
  const source = code.value;
  const built = await stage.value.run(source, {
    sceneName: selection.value, interactive, play: !(unasked && reducedMotion.matches), resume: shownSource.value !== null,
    applicable: () => source === code.value,
  });
  if (restarting.value) return;
  if (built) {
    if (source === code.value) scenes.rendered(scene.value.id, playback.value.timeline.duration);
    // A successful build without frames must not uncover the old canvas.
    shownSource.value = playback.value.canSeek || playback.value.live ? source : null;
    if (playback.value.live) await nextTick(() => canvas.value?.focus({ preventScroll: true }));
    setStatus("ready", playback.value.info, `${built} rendered.`);
  } else if (statusState.value === "building" && !playback.value.building) {
    // The visitor edited or left this scene while Python was busy.
    setStatus("ready", picking.value ? "Pick a scene" : "Ready · press Render");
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
const spinnerWanted = computed(() => (statusState.value === "loading" && !remote.value) || restarting.value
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
  return "Rendering…";
});
// How far a build is. The length of a scene is only known at its end, so what to
// expect is how long it was the last time, as long as it isn't longer now.
const progress = computed(() => {
  const done = playback.value?.building && playback.value.progress;
  if (!done || restarting.value) return null;
  const expected = scene.value?.duration;
  if (!expected || done.seconds > expected) return { text: `${done.seconds.toFixed(1)} s of animation so far` };
  return { share: done.seconds / expected, text: `${done.seconds.toFixed(1)} of about ${expected.toFixed(1)} s` };
});
watch(() => playback.value?.progress, (done) => {
  if (!done || statusState.value !== "building" || restarting.value) return;
  const names = done.animations.map(animationLabel).join(" + ");
  setStatus("building", `Rendering · animation ${done.play}${names ? `: ${names}` : ""}`);
});
const canStop = computed(() => playback.value?.building || playback.value?.stalled);
async function stop() {
  if (!canStop.value) return;
  disableAutoRun();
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
  if (on) {
    disableAutoRun();
    stage.value.startLive();
  } else stage.value.stopLive();
}


// Python must not outlive the page: a worker left running (a scene in a loop,
// a page replaced by the dev server, a tab kept in Safari's back-forward
// cache) keeps a CPU busy and slows every page sharing its process.
function shutDown() {
  disableAutoRun();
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
    // Who saves out of habit has not asked to run a stranger's code.
    onSave: () => { if (review.value) setStatus("ready", "Press Render to run this scene"); else run(); },
  });
  configureEditor();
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
  // Python can fail before the GPU is ready. Observe that rejection now,
  // even when renderer startup also fails.
  const runtimeError = python.ready.then(() => null, (error) => error);
  try {
    stage.value = await createStage(canvas.value, python, {
      // A stopped run's error is not one: stop() reports it.
      onError: (message) => { if (!message.includes(Stopped.name)) showError(message); },
    });
  } catch (error) {
    python.close();
    setStatus("error", "Could not start the WebGPU renderer.", "Could not start the WebGPU renderer.");
    log.value = String(error);
    return;
  }
  const error = await runtimeError;
  if (error) {
    python.close();
    setStatus("error", "Could not load the Python runtime.", "Could not load the Python runtime.");
    log.value = String(error);
    return;
  }
  ready.value = true;
  setStatus("ready", remote.value?.state === "choose"
    ? `Ready in ${((performance.now() - started) / 1000).toFixed(1)} s · pick a file`
    : `Ready in ${((performance.now() - started) / 1000).toFixed(1)} s · press Render`);
  if (!picking.value && !remote.value && scene.value?.trusted !== false) run({ unasked: true });
});
// The code to show doesn't wait for Python.
if (importing) loadRemote();
addEventListener("popstate", onAddressChange);
</script>

<template>
  <header class="top">
    <div class="top-inner">
      <a class="brand" :href="home" title="To your scenes">
        <div class="brand-mark" aria-hidden="true">
          <!-- ManimBanner's shapes: triangle behind, square, circle in front. -->
          <svg viewBox="0 0 38.66 30">
            <path d="M30 10 38.66 25H21.34z" fill="#e07a5f" />
            <path d="M10 0h20v20H10z" fill="#454866" />
            <circle cx="10" cy="20" r="10" fill="#81b29a" />
          </svg>
        </div>
        <h1>Manim Playground</h1>
      </a>
      <nav class="scene-tools" aria-label="Scene">
        <button type="button" class="scene-switch" :title="`Your scenes and the examples (${modKey}O)`"
                aria-keyshortcuts="Control+O Meta+O"
                aria-haspopup="dialog" @click="gallery.show()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z" /></svg>
          <span>Scenes</span>
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
        </button>
        <div class="menu new-menu">
          <button id="new" type="button" aria-label="New" title="New scene or collection"
                  aria-haspopup="menu" :aria-expanded="openMenu === 'new'" @click="toggleMenu('new')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            <span>New</span>
            <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </button>
          <div v-if="openMenu === 'new'" class="menu-items" role="menu">
            <button type="button" role="menuitem" aria-keyshortcuts="Control+Shift+N Meta+Shift+N" @click="newScene">
              <span>Scene</span><span class="hint">{{ modKey }}⇧N</span>
            </button>
            <button type="button" role="menuitem" @click="newCollection">
              <span>Collection</span><span class="hint">scenes in order, to share</span>
            </button>
          </div>
        </div>
      </nav>
      <div class="top-tools">
        <a v-if="remote?.gist?.id !== TOUR.id" class="tour" :href="home + sourcePath(TOUR)">
          <span class="wide">New here? </span>Take the tour</a>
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
  <CollectionNav v-if="remote?.state === 'ready' && remote.gist?.files.length > 1"
                 :files="remote.gist.files.map((f) => ({ name: f.name, label: f.title }))" :current="origin.file" @select="chooseGistFile" />
  <CollectionNav v-else-if="collection && !overview" :current="scene.id"
                 :files="collectionScenes.map((s) => ({ name: s.id, label: displayName(s) }))" @select="openMember" />
  <div v-if="overview" class="scene-bar" tabindex="-1" role="group" :aria-label="`Collection: ${collection.title}`">
    <h2 class="scene-name">{{ collection.title }}</h2>
    <span class="scene-meta">
      {{ collectionScenes.length }} {{ collectionScenes.length === 1 ? "scene" : "scenes" }}<span class="dot">·</span>
      <span aria-live="polite">{{ draftNote }}</span>
    </span>
    <div class="scene-actions">
      <Publish :key="collection.id" :collection="collection" :scenes="collectionScenes"
               :record="published.records[collection.id]" />
    </div>
  </div>
  <div v-else-if="picking" class="scene-bar" tabindex="-1" role="group" aria-label="Shared scenes">
    <h2 class="scene-name">{{ remote.state === "choose" ? remote.gist.description || "Choose a scene" : source === "link" ? "Shared scene" : "Open from GitHub" }}</h2>
    <div class="scene-actions">
      <button v-if="remote.gist" type="button" class="make-copy" title="Your own version of all scenes, to change and share"
              @click="copyCollection">Make a copy</button>
      <Share v-if="remote.gist" :source="{ kind: 'gist', id: remote.gist.id, revision: remote.gist.revision }"
             :pinned="remote.gist.pinned" :feedback="remote.gist.feedback" />
    </div>
  </div>
  <div v-else class="scene-bar" tabindex="-1" role="group" :aria-label="`Scene: ${displayName(scene)}`">
    <form v-if="renaming" class="rename" @submit.prevent="finishRename(true)">
      <input ref="nameInput" v-model="nameDraft" maxlength="80" aria-label="Scene name"
             :placeholder="scene?.name" @blur="finishRename(true)"
             @keydown.escape.prevent="finishRename(false)">
    </form>
    <button v-else type="button" class="scene-title" title="Rename this scene" @click="startRename">
      <h2 class="scene-name" :class="{ question: remote?.doc || scene?.heading }">{{ displayName(scene) }}</h2>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>
    </button>
    <span class="scene-meta">
      <template v-if="collection">in {{ collection.title }}<span class="dot">·</span></template>
      <template v-if="example">from the example {{ example.title }}<span class="dot">·</span></template>
      <template v-else-if="origin || copied">{{ origin ? "from" : "copy of" }}
        <a v-if="originUrl" :href="originUrl" :title="originLabel" target="_blank" rel="noopener">{{ originName }}</a><template v-else>{{ originName }}</template><span class="dot">·</span></template>
      <template v-if="scene && displayName(scene) !== (selection || scene.name)">class <code>{{ selection || scene.name }}</code><span class="dot">·</span></template>
      <span aria-live="polite">{{ draftNote }}</span>
    </span>
    <div class="scene-actions">
      <button v-if="origin && !collection" type="button" class="make-copy" title="Your own version, to change, name and share"
              @click="copyScene">Make a copy</button>
      <Share v-if="origin && origin.kind !== 'link' && !collection" :key="scene.id" :source="shareSource" :scene="scene" :pinned="remote?.gist?.pinned"
             :modified="modified" :feedback="remote?.gist?.feedback" :renderer="!!stage" @download="downloadCode"
             :position="shownSource !== null && !playback?.live ? playback.position : null" />
      <Publish v-if="collection" :key="collection.id" :collection="collection" :scenes="collectionScenes" :scene="scene"
               :record="published.records[collection.id]" />
      <select v-if="ownScene && !origin" class="collect" aria-label="Add this scene to a collection" @change="collect">
        <option value="">Add to collection…</option>
        <option v-for="item in scenes.store.collections" :key="item.id" :value="item.id">{{ item.title }}</option>
        <option value="new">+ New collection</option>
      </select>
      <Publish v-if="ownScene" :key="scene.id" :collection="ownScene" :scenes="[scene]" :scene="scene"
               :record="published.records[scene.id]" :gist="!origin" />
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
  </div>
  <main :class="{ picking }">
    <section class="panel code" aria-labelledby="editor-heading">
      <div class="panel-head">
        <div class="panel-label">
          <h2 id="editor-heading">Code</h2>
          <button v-if="!picking" type="button" class="icon docs" aria-label="Show documentation"
                  title="Documentation at the cursor (F1)" aria-keyshortcuts="F1"
                  @mousedown.prevent @click="editor.docs()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14" />
            </svg>
          </button>
          <Settings v-if="!picking" :settings="settings" :open="openMenu === 'settings'" @toggle="toggleMenu('settings')" />
        </div>
        <label v-if="!picking && !playback?.live" class="toggle auto-run"
               :title="autoRunReady ? 'Renders again shortly after you change something' : 'Press Render once first'">
          <input type="checkbox" v-model="autoRun" :disabled="!autoRunReady" @change="cancelRun">
          Render on change
        </label>
        <button v-if="canStop || restarting" id="stop" type="button" class="primary stop"
                :disabled="restarting" @click="stop">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect class="play-icon" x="7" y="7" width="10" height="10" rx="1" /></svg>
          {{ restarting ? "Restarting…" : "Stop" }}
        </button>
        <button v-else id="run" type="button" :class="{ primary: outdated }"
                :title="outdated ? 'Turn the code into an animation' : 'The preview is up to date. Render it again'" aria-keyshortcuts="Control+Enter Meta+Enter"
                :aria-describedby="review ? 'source-note' : undefined" :disabled="busy || picking || !!invalidSelection" @click="run()">
          <!-- A clapperboard: this makes the film. The triangle is for playing it. -->
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h16v9H4zM4 11 3.2 7.4 18.8 3.6l.8 3.5zM8.6 6.1l2.6 3.1M13.4 4.9l2.6 3.1" /></svg>
          Render
        </button>
      </div>
      <div v-if="review" id="source-note" class="trust" role="note">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4m0 3h.01" /></svg>
        <span>
          {{ origin ? "From" : "Copied from" }}
          <a v-if="originUrl" :href="originUrl" :title="originLabel" target="_blank" rel="noopener">{{ originName }}</a><template
            v-else>{{ originName }}</template>.
          Only render scenes from people you trust: their code can access this page.
        </span>
      </div>
      <Collection v-if="overview" :key="overview" :collection="collection" :scenes="collectionScenes" :others="looseScenes"
                  @rename="scenes.renameCollection(overview, $event)" @describe="scenes.describe(overview, $event)" @open="openMember" @new="newMember"
                  :examples="EXAMPLES" :fresh="unnamed" @add="addMember" @import="importMembers" @move="scenes.reorder"
                  @remove="scenes.moveTo($event, null)" :removed="removed"
                  @delete-scene="removeScene" @restore="restoreScene" @delete="removeCollection" />
      <div v-else-if="picking" class="remote" :data-state="remote.state">
        <template v-if="remote.state === 'loading'">
          <Spinner :label="`Loading ${remote.label}…`" />
        </template>
        <template v-else-if="remote.state === 'error'">
          <h3>Could not open this link</h3>
          <p>{{ remote.message }}</p>
          <p><a :href="home">Go to the playground</a></p>
        </template>
        <template v-else-if="remote.state === 'choose'">
          <p class="hint">
            <template v-if="remote.gist.owner">by @{{ remote.gist.owner }} · </template>
            {{ remote.gist.files.length }} scenes
          </p>
          <Markdown v-if="remote.gist.readme" :text="remote.gist.readme" />
          <ul class="file-list">
            <li v-for="file in remote.gist.files" :key="file.name">
              <button type="button" @click="chooseGistFile(file.name)">
                <span>
                  <strong>{{ file.title || file.name }}</strong>
                  <small v-if="file.title" class="hint">{{ file.name }}</small>
                </span>
                <span class="hint">{{ file.content.split("\n").length }} lines</span>
              </button>
            </li>
          </ul>
        </template>
      </div>
      <details v-if="!picking && instructions" :key="scene.id" class="instructions" open>
        <summary>Instructions</summary>
        <Markdown :text="instructions" breaks tabindex="0" />
      </details>
      <div v-if="!picking && modified" class="draft-bar">
        <strong>{{ scenes.state.saved ? "Modified locally" : "Modified locally · not saved" }}</strong>
        <button type="button" class="link" :aria-pressed="comparing" @click="comparing = !comparing">
          {{ comparing ? "Hide changes" : "Show changes" }}
        </button>
        <button type="button" class="link" title="Restore this file (undoable)" @click="resetFile">Reset</button>
      </div>
      <div v-if="!picking && (candidates.length > 1 || invalidSelection)" class="scene-picker">
        <label>Scene
          <select :value="selection" @change="chooseClass($event.target.value)">
            <option value="">Last scene (default)</option>
            <option v-if="selection && !candidates.includes(selection)" :value="selection" disabled>{{ selection }}</option>
            <option v-for="name in new Set(candidates)" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <span v-if="invalidSelection" role="alert">{{ invalidSelection }}</span>
      </div>
      <Parameters v-if="!picking" :key="`params-${scene.id}`" :source="code" :revision="editRevision"
                  @highlight="editor.highlightParameter($event)" @jump="editor.goToParameter($event)"
                  @edit="(field, insert) => editor.parameter(field, insert)" />
      <div id="editor" ref="editorEl" v-show="!picking" :style="{ '--text-size': `${settings.textSize}px` }"></div>
      <span class="sr-only" id="editor-tab">Tab completes or indents. Press Escape then Tab to leave the editor.</span>
      <div class="editor-foot">
        <span class="shortcut"><kbd>{{ runKey }}</kbd> render<span class="dot">·</span><kbd>{{ modKey }}O</kbd> open<span class="dot">·</span><kbd>{{ modKey }}⇧N</kbd> new<span class="dot">·</span><kbd>Esc</kbd> then <kbd>Tab</kbd> leave editor</span>
      </div>
    </section>
    <section class="panel scene" :class="{ empty: firstRun || picking }" aria-labelledby="preview-heading">
      <div class="panel-head">
        <div class="panel-label"><h2 id="preview-heading">Preview</h2></div>
        <div class="head-tools">
          <button v-if="firstRun" type="button" @click="downloadCode">Download .py</button>
          <div v-else class="menu">
            <button id="download" type="button" aria-haspopup="menu" :aria-expanded="openMenu === 'download'"
                    :disabled="picking" @click="toggleMenu('download')">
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
        <p v-if="stale && (!autoRun || statusState === 'error') && !busy && !playback?.live" id="stale">
          Showing the previous version
          <button type="button" class="link" aria-label="Render the current version"
                  :disabled="!!invalidSelection" @click="run()">Render</button>
        </p>
        <Transition name="fade"><Spinner v-if="spinner" :label="spinner" :progress="progress" /></Transition>
        <div v-if="firstRun && !spinner" class="first-run">
          <div>
            <h3>{{ displayName(scene) }}</h3>
            <p v-if="!ready && statusState === 'error'">
              Preview unavailable. You can still read, edit and download the Python file.
            </p>
            <p v-else>Press <strong>Render</strong> in the code panel to turn this code into an animation, right in your browser.</p>
            <button type="button" @click="editor.focus()">Review code</button>
          </div>
        </div>
        <div v-else-if="shownSource === null && !spinner" class="stage-empty">
          <span v-if="overview || remote?.state === 'choose'">Pick a scene to see it here</span>
          <span v-else-if="!picking && ready">Press Render to see this scene</span>
          <span v-else-if="!picking && statusState === 'error'">Preview unavailable</span>
        </div>
        <canvas id="canvas" ref="canvas" width="1280" height="720" aria-label="Rendered Manim scene"
                :style="{ visibility: shownSource === null ? 'hidden' : 'visible' }"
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
          <label class="toggle interactive" :title="stale ? 'Press Render first: the code changed'
            : shownSource === null ? 'Press Render first' : 'Use the mouse and keyboard in the scene, if it reacts to them'">
            <input id="live" type="checkbox" :checked="playback?.live" :disabled="busy || stale || shownSource === null"
                   @change="toggleLive($event.target.checked)"> Interactive
          </label>
        </div>
      </div>
      <Timeline :timeline="playback?.timeline" :position="playback?.position ?? 0"
                :enabled="!!playback?.canSeek" @seek="stage.seek($event)" />
      <div class="status-line" :data-state="statusState" :aria-live="firstRun && !progress ? 'polite' : 'off'">
        <span class="lamp" aria-hidden="true"></span><span id="status" :title="statusState === 'ready' ? playback?.details : null">{{ statusText }}</span>
      </div>
      <div class="sr-only" role="status">{{ announcement }}</div>
      <p v-if="log && limited" class="limits-note">This is a limit of the browser version.
        <a :href="`${home}limits/`" target="_blank">What works in the browser</a></p>
      <pre id="log" v-show="log" tabindex="0" aria-label="Render error details">{{ log }}</pre>
    </section>
  </main>
  <Gallery ref="gallery" :examples="EXAMPLES" :scenes="looseScenes" :current="scenes.store.current"
           :collections="scenes.store.collections" :collection="collection?.id"
           :removed="removed" :saved="scenes.state.saved" @restore="restoreScene" @forget-removed="removed = null"
           @collection="openCollection" @new-collection="newCollection"
           @new="newScene" @example="openExample" @open="openScene" @remove="removeScene"
           @source="openSource" @file="openFile" />
</template>
