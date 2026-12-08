<script setup>
import { ref } from "vue";
import { parseGithubUrl, sourceLabel } from "./remote.js";

// The scene picker: the user's scenes, a new scene, and the examples.
defineProps({
  examples: { type: Array, required: true },
  scenes: { type: Array, required: true },
  current: { type: String, default: null },
});
const emit = defineEmits(["new", "example", "open", "remove", "source", "file"]);

// "Open .py": a scene from a file on this device.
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
  dialog.value.close();
  emit("file", { name: file.name, text });
}

// "Open from GitHub": a pasted gist or file URL goes to its page.
const link = ref("");
const linkError = ref("");
function openLink() {
  const source = parseGithubUrl(link.value);
  if (!source) {
    linkError.value = "Paste a gist (gist.github.com/…) or a file on GitHub (github.com/…/blob/…/scene.py).";
    return;
  }
  if (source.kind === "gh" && !/\.py$/i.test(source.path)) {
    linkError.value = "That is not a Python (.py) file.";
    return;
  }
  linkError.value = "";
  dialog.value.close();
  emit("source", source);
}

const dialog = ref(null);
defineExpose({
  show: () => { if (!dialog.value.open) dialog.value.showModal(); },
  close: () => dialog.value.close(),
});

function pick(event, ...args) {
  dialog.value.close();
  emit(event, ...args);
}
function closeOnBackdrop(e) {
  if (e.target === dialog.value) dialog.value.close();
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
  <dialog ref="dialog" class="gallery" aria-labelledby="gallery-heading" @click="closeOnBackdrop">
    <div class="gallery-body">
      <header class="gallery-head">
        <h2 id="gallery-heading">Scenes</h2>
        <button type="button" class="icon" aria-label="Close" @click="dialog.close()">✕</button>
      </header>

      <section v-if="scenes.length" aria-labelledby="yours-heading">
        <h3 id="yours-heading">Your scenes <span class="hint">saved in this browser</span></h3>
        <ul class="scene-list">
          <li v-for="scene in scenes" :key="scene.id" :class="{ current: scene.id === current }">
            <button type="button" class="scene-open" :data-scene="scene.id" @click="pick('open', scene.id)">
              <strong>{{ scene.name }}</strong>
              <span class="hint">
                {{ ago(scene.edited) }}<template v-if="exampleTitle(scene.example, examples)">
                  · from {{ exampleTitle(scene.example, examples) }}</template><template v-else-if="scene.origin">
                  · from {{ sourceLabel(scene.origin) }}</template>
              </span>
            </button>
            <button type="button" class="icon" :aria-label="`Delete ${scene.name}`" title="Delete"
                    @click="emit('remove', scene.id)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13" /></svg>
            </button>
          </li>
        </ul>
      </section>

      <section aria-labelledby="link-heading">
        <h3 id="link-heading">Open from GitHub</h3>
        <form class="link-form" @submit.prevent="openLink">
          <input v-model="link" type="url" inputmode="url" spellcheck="false" autocomplete="off"
                 placeholder="https://gist.github.com/… or https://github.com/…/blob/main/scene.py"
                 aria-label="Gist or GitHub file URL" @input="linkError = ''">
          <button type="submit" :disabled="!link.trim()">Open</button>
        </form>
        <p v-if="linkError" class="link-error" role="alert">{{ linkError }}</p>
        <p v-if="fileError" class="link-error" role="alert">{{ fileError }}</p>
      </section>

      <section aria-labelledby="examples-heading">
        <h3 id="examples-heading">Start from</h3>
        <ul class="cards">
          <li>
            <button type="button" class="card new" data-example="new" @click="pick('new')">
              <span class="thumb"><span class="plus" aria-hidden="true">+</span></span>
              <strong>New scene</strong>
              <span class="hint">A circle that turns into a square, to edit.</span>
            </button>
          </li>
          <li>
            <button type="button" class="card new" data-example="file" @click="fileInput.click()">
              <span class="thumb">
                <svg class="plus" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M14 3H6v18h12V7zM14 3v4h4M12 11v6m-3-3 3-3 3 3" />
                </svg>
              </span>
              <strong>Open .py</strong>
              <span class="hint">A scene from a file on this device.</span>
            </button>
            <input ref="fileInput" type="file" accept=".py,text/x-python,text/plain" hidden @change="openFile">
          </li>
          <li v-for="example in examples" :key="example.id">
            <button type="button" class="card" :data-example="example.id"
                    :data-interactive="example.interactive" :data-thumbnail-at="example.thumbnailAt"
                    @click="pick('example', example.id)">
              <span class="thumb">
                <img v-if="example.thumbnail" :src="example.thumbnail" alt="" loading="lazy">
                <span class="tag">{{ example.tag }}</span>
              </span>
              <strong>{{ example.title }}</strong>
              <span class="hint">{{ example.description }}</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </dialog>
</template>
