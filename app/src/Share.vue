<script setup>
import { computed, ref } from "vue";
import { sourcePath } from "./remote.js";

const props = defineProps({
  source: { type: Object, required: true },
  pinned: Boolean,
  modified: Boolean,
});
const dialog = ref(null);
const copied = ref("");
const link = (revision) => new URL(import.meta.env.BASE_URL + sourcePath({ ...props.source, revision }), location.href).href;
const links = computed(() => {
  const items = [{ title: "Latest", url: link(null) }];
  if (props.source.revision) items.push({ title: "Permanent", url: link(props.source.revision) });
  return items;
});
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
  <button type="button" class="share" aria-haspopup="dialog" @click="dialog.showModal()">Share</button>
  <dialog ref="dialog" aria-labelledby="share-heading" @close="copied = ''">
    <header>
      <h2 id="share-heading">Share {{ source.file ? "scene" : "collection" }}</h2>
      <button type="button" class="icon" aria-label="Close" @click="dialog.close()">×</button>
    </header>
    <p v-if="modified"><strong>Original links only.</strong> Your local edits are not included.</p>
    <p v-if="pinned">Viewing revision <code>{{ source.revision.slice(0, 7) }}</code>.</p>
    <form v-for="item in links" :key="item.title" class="row" @submit.prevent="copy($event.target.elements.link)">
      <label>{{ item.title }}
        <input name="link" readonly :value="item.url" @focus="$event.target.select()">
      </label>
      <button type="submit" :aria-label="`Copy ${item.title.toLowerCase()} link`">Copy</button>
    </form>
    <p>Latest follows changes on GitHub. A permanent link pins the source, not the playground runtime.</p>
    <p role="status">{{ copied }}</p>
  </dialog>
</template>

<style scoped>
.share { flex: none; margin-left: auto; }
dialog { margin: auto; padding: 18px; width: min(460px, calc(100vw - 24px)); border: 1px solid var(--line);
  border-radius: 12px; background: var(--surface); color: var(--text); font-size: 13px; }
dialog::backdrop { background: var(--backdrop); }
header, .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header h2 { font-weight: 700; font-size: 17px; }
.row { margin-top: 12px; align-items: flex-end; }
label { font-weight: 600; min-width: 0; flex: 1; }
input { display: block; width: 100%; padding: 6px; margin-top: 4px; background: var(--editor);
  font: 12px/1.6 ui-monospace, monospace; border: 1px solid var(--line); border-radius: 6px; }
p { margin-top: 10px; color: var(--dim); }
</style>
