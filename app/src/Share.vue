<script setup>
import { computed, ref } from "vue";
import SceneLink from "./SceneLink.vue";
import { sourcePath } from "./remote.js";

const props = defineProps({
  source: { type: Object, required: true },
  scene: { type: Object, default: null }, // the open one, with the visitor's edits
  pinned: Boolean,
  modified: Boolean,
  feedback: URL,
  renderer: Boolean,
  position: Number,
});
const emit = defineEmits(["download"]);
const dialog = ref(null);
const copied = ref("");
const link = (revision) => new URL(import.meta.env.BASE_URL + sourcePath({ ...props.source, revision }), location.href).href;
const links = computed(() => {
  const items = [{ id: "latest", title: props.source.kind === "gist" ? "Always the newest version" : "Link", url: link(null) }];
  if (props.source.revision) items.push({ id: "permanent", title: "Exactly this version", url: link(props.source.revision) });
  return items;
});
const details = ref("");
function open() {
  // Snapshot the playhead on open, not while the visitor is selecting text.
  details.value = [
    link(props.source.revision),
    `Modified locally: ${props.modified ? "yes" : "no"}`,
    `Playground: ${import.meta.env.PLAYGROUND_BUILD}`,
    `Manim: ${import.meta.env.MANIM_BUILD}`,
    `Renderer: WebGPU (wgpu)${props.renderer ? "" : " — not initialized"}`,
    props.position != null && `Time: ${props.position.toFixed(2)} s`,
  ].filter(Boolean).join("\n");
  dialog.value.showModal();
}
async function copy(field) {
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    copied.value = "Copied";
  } catch {
    field.focus();
    copied.value = "Copy the selected text with your browser.";
  }
}
</script>

<template>
  <button type="button" class="share" aria-haspopup="dialog" @click="open">
    {{ feedback ? "Share & feedback" : "Share" }}
  </button>
  <dialog ref="dialog" aria-labelledby="share-heading" @close="copied = ''">
    <header>
      <h2 id="share-heading">Share {{ source.file ? "scene" : "collection" }}</h2>
      <button type="button" class="icon" aria-label="Close" @click="dialog.close()">×</button>
    </header>
    <template v-if="modified">
      <SceneLink :scene="scene" label="Your version" />
      <p>Or <button type="button" class="link" @click="emit('download')">download it as a .py file</button>.</p>
      <h3>The original</h3>
    </template>
    <p v-if="pinned">Viewing revision <code>{{ source.revision.slice(0, 7) }}</code>.</p>
    <form v-for="item in links" :key="item.id" class="row" @submit.prevent="copy($event.target.elements.link)">
      <label>{{ item.title }}
        <input name="link" readonly :value="item.url" @focus="$event.target.select()">
      </label>
      <button type="submit" :aria-label="`Copy ${item.id} link`">Copy</button>
    </form>
    <p v-if="source.kind === 'gist'">The first link follows the author’s changes. The second always opens the code as it is now.</p>
    <details v-if="source.file" class="details">
    <summary>Details for feedback and bug reports</summary>
    <form @submit.prevent="copy($event.target.elements.details)">
      <label>Scene details
        <textarea name="details" readonly rows="7" :value="details" @focus="$event.target.select()"></textarea>
      </label>
      <button type="submit">Copy scene details</button>
    </form>
    </details>
    <p role="status">{{ copied }}</p>
    <a v-if="feedback" :href="feedback.href" target="_blank" rel="noopener noreferrer">
      Give feedback · {{ feedback.host }} ↗
    </a>
  </dialog>
</template>

<style scoped>
.share { flex: none; margin-left: auto; }
dialog { margin: auto; padding: 18px; width: min(460px, calc(100vw - 24px)); border: 1px solid var(--line);
  border-radius: 12px; background: var(--surface); color: var(--text); font-size: 13px; }
dialog::backdrop { background: var(--backdrop); }
header, .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header h2 { font-weight: 700; font-size: 17px; }
h3 { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 14px; font-weight: 700; }
.row { margin-top: 12px; align-items: flex-end; }
label { font-weight: 600; min-width: 0; flex: 1; }
a { display: block; margin-top: 12px; color: var(--accent); overflow-wrap: anywhere; text-decoration: underline; }
.details { border-top: 1px solid var(--line); margin-top: 14px; padding-top: 12px; }
summary { cursor: pointer; color: var(--accent); font-weight: 600; }
textarea { resize: vertical; margin-bottom: 8px; overflow-wrap: anywhere; }
input, textarea { display: block; width: 100%; padding: 6px; margin-top: 4px; background: var(--editor);
  font: 12px/1.6 ui-monospace, monospace; border: 1px solid var(--line); border-radius: 6px; }
p { margin-top: 10px; color: var(--dim); }
</style>
