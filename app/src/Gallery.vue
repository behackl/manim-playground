<script setup>
import { computed, nextTick, ref } from "vue";
import { parseGithubUrl, sourceName } from "./remote.js";
import { displayName } from "./scenes.js";

// The scene picker. Its main view: ways to start (new, a file, GitHub), the
// user's scenes, the examples. "Open from GitHub" is a second view in the same
// dialog, not a dialog on top.
const props = defineProps({
  examples: { type: Array, required: true },
  scenes: { type: Array, required: true },
  current: { type: String, default: null },
  collections: { type: Array, required: true },
  collection: { type: String, default: null }, // the open one
  removed: { type: Object, default: null }, // the scene just deleted, to undo it
  saved: { type: Boolean, default: true },
});
const emit = defineEmits(["new", "example", "open", "remove", "restore", "forget-removed", "source", "file", "collection", "new-collection"]);

const dialog = ref(null);
const view = ref("main"); // "main" or "github"

function show() {
  if (!dialog.value.open) dialog.value.showModal();
}
function close() {
  dialog.value.close();
}
defineExpose({ show, close });

const limits = `${import.meta.env.BASE_URL}limits/`;
const groups = computed(() => [
  { id: "examples", title: "Examples", hint: "", examples: props.examples.filter((e) => !e.needs) },
  { id: "prototypes", title: "Prototypes", hint: "new ideas that are not in Manim yet: they may change or go away",
    examples: props.examples.filter((e) => e.needs) },
]);

// All of the user's scenes are kept: don't let a long list hide the examples.
const FEW = 9;
const all = ref(false);
const shown = computed(() => all.value || props.scenes.length <= FEW + 1 ? props.scenes : props.scenes.slice(0, FEW));

const undo = ref(null);
const list = ref(null);
async function remove(id) {
  emit("remove", id);
  await nextTick();
  undo.value?.focus(); // the button pressed is gone
}
async function restore() {
  const { id } = props.removed.scene;
  emit("restore");
  all.value = true;
  await nextTick();
  list.value?.querySelector(`[data-scene="${id}"]`)?.focus();
}

function onClose() {
  all.value = false;
  emit("forget-removed");
  view.value = "main";
  fileError.value = "";
}
// Escape in the GitHub view goes back; on the main view it closes.
function onCancel(event) {
  if (view.value !== "main") {
    event.preventDefault();
    showMain();
  }
}
function closeOnBackdrop(e) {
  if (e.target === dialog.value) close();
}
function pick(event, ...args) {
  close();
  emit(event, ...args);
}

// -- Open .py: a scene from a file on this device -----------------------------------
const fileInput = ref(null);
const fileError = ref("");
async function openFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (file.size > 1_000_000) {
    fileError.value = `${file.name} is too large for a scene (${Math.round(file.size / 1024)} kB).`;
    return;
  }
  fileError.value = "";
  const text = await file.text();
  close();
  emit("file", { name: file.name, text });
}

// -- Open from GitHub: a pasted gist or file URL goes to its page -------------------
const link = ref("");
const linkError = ref("");
const linkInput = ref(null);
const startTile = ref(null);

async function showGithub(text = null) {
  if (text !== null) link.value = text;
  linkError.value = "";
  view.value = "github";
  await nextTick();
  linkInput.value?.focus();
  if (text === null) linkInput.value?.select();
}
async function showMain() {
  view.value = "main";
  await nextTick();
  startTile.value?.focus();
}
function openLink() {
  const source = parseGithubUrl(link.value);
  if (!source) {
    linkError.value = "That is not a gist or a file on GitHub. See the examples above.";
    return;
  }
  if (source.kind === "gh" && !/\.py$/i.test(source.path)) {
    linkError.value = "That is not a Python (.py) file.";
    return;
  }
  linkError.value = "";
  close();
  emit("source", source);
}
// Pasting a GitHub URL while the main view is open (not into a field) goes to
// the GitHub view with it filled in; opening it still takes a click.
function onPaste(event) {
  if (view.value !== "main" || event.target.closest?.("input, textarea")) return;
  const text = event.clipboardData?.getData("text") ?? "";
  if (!parseGithubUrl(text)) return;
  event.preventDefault();
  showGithub(text.trim());
}

const ago = (time) => {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(time).toLocaleDateString();
};
const exampleTitle = (id, examples) => examples.find((e) => e.id === id)?.title;
</script>

<template>
  <dialog ref="dialog" class="gallery" aria-labelledby="gallery-heading"
          @click="closeOnBackdrop" @close="onClose" @cancel="onCancel" @paste="onPaste">
    <div v-if="view === 'main'" class="gallery-body">
      <header class="gallery-head">
        <h2 id="gallery-heading">Scenes</h2>
        <button type="button" class="icon" aria-label="Close" @click="close">✕</button>
      </header>

      <section aria-label="Start a scene">
        <ul class="starts">
          <li>
            <button ref="startTile" type="button" class="start" data-start="new" @click="pick('new')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              <span><strong>New scene</strong><span class="hint">A circle that turns into a square.</span></span>
            </button>
          </li>
          <li>
            <button type="button" class="start" data-start="file" @click="fileInput.click()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M12 11v6m-3-3 3-3 3 3" /></svg>
              <span><strong>Open .py</strong><span class="hint">A file on this device.</span></span>
            </button>
            <input ref="fileInput" type="file" accept=".py,text/x-python,text/plain" hidden @change="openFile">
          </li>
          <li>
            <button type="button" class="start" data-start="github" @click="showGithub()">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 19c-4 1.3-4-2-6-2.5m12 5v-3.4a3 3 0 0 0-.8-2.3c2.7-.3 5.6-1.4 5.6-6a4.7 4.7 0 0 0-1.3-3.2 4.4 4.4 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6 0C6.6 2.3 5.6 2.6 5.6 2.6a4.4 4.4 0 0 0-.1 3.2 4.7 4.7 0 0 0-1.3 3.2c0 4.6 2.9 5.7 5.6 6a3 3 0 0 0-.8 2.3V22" />
              </svg>
              <span><strong>Open from GitHub</strong><span class="hint">A gist or a file in a repository.</span></span>
            </button>
          </li>
        </ul>
        <p v-if="fileError" class="link-error" role="alert">{{ fileError }}</p>
      </section>

      <section aria-labelledby="collections-heading">
        <h3 id="collections-heading">Your collections <span class="hint">scenes in order, to work through or share</span></h3>
        <ul class="scene-list">
          <li v-for="item in collections" :key="item.id" :class="{ current: item.id === collection }">
            <button type="button" class="scene-open" :data-collection="item.id" @click="pick('collection', item.id)">
              <strong>{{ item.title }}</strong>
              <span class="hint">{{ item.order.length }} {{ item.order.length === 1 ? "scene" : "scenes" }}</span>
            </button>
          </li>
          <li>
            <button type="button" class="scene-open new-collection" data-start="collection" @click="pick('new-collection')">
              <strong>+ New collection</strong>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="scenes.length || removed" aria-labelledby="yours-heading">
        <h3 id="yours-heading">Your scenes <span class="hint">saved in this browser</span></h3>
        <p v-if="!saved" class="link-error" role="alert">Browser storage is full or off, so changes are not saved. Download
          what you need, then delete scenes here.</p>
        <ul ref="list" class="scene-list">
          <li v-for="scene in shown" :key="scene.id" :class="{ current: scene.id === current }">
            <button type="button" class="scene-open" :data-scene="scene.id" @click="pick('open', scene.id)">
              <strong>{{ displayName(scene) }}<code v-if="displayName(scene) !== (scene.selection || scene.name)"
                class="class-name">{{ scene.selection || scene.name }}</code></strong>
              <span class="hint">
                {{ ago(scene.edited) }}<template v-if="exampleTitle(scene.example, examples)">
                  · from {{ exampleTitle(scene.example, examples) }}</template><template v-else-if="scene.origin">
                  · from {{ sourceName(scene.origin) }}</template><template v-else-if="scene.copied">
                  · copy</template>
              </span>
            </button>
            <button type="button" class="icon" :aria-label="`Delete ${displayName(scene)}`" title="Delete"
                    @click="remove(scene.id)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13" /></svg>
            </button>
          </li>
        </ul>
        <button v-if="shown.length < scenes.length" type="button" class="link show-all" @click="all = true">
          Show all {{ scenes.length }} scenes
        </button>
        <p v-if="removed" class="undo" role="status">
          Deleted “{{ displayName(removed.scene) }}”.
          <button ref="undo" type="button" class="link" @click="restore">Undo</button>
        </p>
      </section>

      <section v-for="group in groups" :key="group.id" :aria-labelledby="`${group.id}-heading`">
        <h3 :id="`${group.id}-heading`">{{ group.title }} <span class="hint">{{ group.hint }}</span></h3>
        <ul class="cards">
          <li v-for="example in group.examples" :key="example.id">
            <button type="button" class="card" :data-example="example.id"
                    :data-interactive="example.interactive" :data-thumbnail-at="example.thumbnailAt"
                    @click="pick('example', example.id)">
              <span class="thumb">
                <img v-if="example.thumbnail" :src="example.thumbnail" alt="" loading="lazy">
                <span class="tag">{{ example.tag }}</span>
              </span>
              <strong>{{ example.title }}</strong>
              <span class="hint">{{ example.description }}</span>
              <span v-if="example.needs" class="needs">{{ example.needs }}</span>
            </button>
          </li>
        </ul>
      </section>
      <p class="limits-link"><a :href="limits" target="_blank">What works in the browser, and what doesn’t yet</a></p>
    </div>

    <div v-else class="gallery-body github-view">
      <header class="gallery-head">
        <button type="button" class="back" @click="showMain">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          <h2 id="gallery-heading">Open from GitHub</h2>
        </button>
        <button type="button" class="icon" aria-label="Close" @click="close">✕</button>
      </header>
      <form class="link-form" @submit.prevent="openLink">
        <input ref="linkInput" v-model="link" type="url" inputmode="url" spellcheck="false" autocomplete="off"
               placeholder="Paste a link" aria-label="Gist or GitHub file URL"
               aria-describedby="link-help" @input="linkError = ''">
        <button type="submit" class="primary" :disabled="!link.trim()">Open</button>
      </form>
      <p v-if="linkError" class="link-error" role="alert">{{ linkError }}</p>
      <div id="link-help" class="link-help">
        <p>Links that work:</p>
        <ul>
          <li>a gist: <code>gist.github.com/<i>user</i>/<i>id</i></code>, also with <code>#file-<i>name</i>-py</code>
            for one file</li>
          <li>a file in a repository: <code>github.com/<i>owner</i>/<i>repo</i>/blob/<i>branch</i>/scene.py</code></li>
          <li>the raw address of either (<code>gist.githubusercontent.com/…</code>,
            <code>raw.githubusercontent.com/…</code>)</li>
        </ul>
        <p class="hint">
          The code opens in the editor but runs only when you press Render: read it first, it runs with access to this
          page. GitHub allows 60 gist requests an hour from your network; files in repositories have no such limit.
        </p>
      </div>
    </div>
  </dialog>
</template>
