<script setup>
import { ref, watch } from "vue";
import { LONG_LINK, scenePath } from "./links.js";

// The link with a scene's code in it, as the scene is now.
const props = defineProps({
  scene: { type: Object, required: true },
  label: { type: String, default: "Link to this scene" },
  publishable: Boolean, // the dialog also offers a short link
});
const link = ref("");
const message = ref("");
let latest = 0;
// Made ahead of the click: browsers let a page write to the clipboard only
// right after one.
watch(() => [props.scene.code, props.scene.title, props.scene.selection], async () => {
  const turn = ++latest;
  message.value = "";
  const path = await scenePath(props.scene);
  if (turn === latest) link.value = new URL(import.meta.env.BASE_URL + path, location.href).href;
}, { immediate: true });

async function copy(event) {
  const field = event.target.elements.scene;
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    message.value = "Copied";
  } catch {
    message.value = "Copy the selected text with your browser.";
  }
}
</script>

<template>
  <form class="scene-link" @submit.prevent="copy">
    <label>{{ label }}
      <input name="scene" readonly :value="link" @focus="$event.target.select()">
    </label>
    <button type="submit" class="primary" :disabled="!link">Copy link</button>
  </form>
  <p>
    <span role="status"><strong v-if="message">{{ message }}. </strong></span>The code is in the link itself, so nobody needs an
    account. Later changes are not included.
    <template v-if="link.length > LONG_LINK">This link is long ({{ link.length.toLocaleString() }} characters), and some chat
      apps cut long links.{{ publishable ? " The short link below avoids that." : "" }}</template>
  </p>
</template>

<style scoped>
.scene-link { display: flex; align-items: flex-end; gap: 8px; margin-top: 12px; }
label { flex: 1; min-width: 0; font-weight: 600; }
input { display: block; width: 100%; min-height: 34px; padding: 6px; margin-top: 4px; background: var(--editor);
  color: var(--text); font: 12px/1.6 ui-monospace, monospace; border: 1px solid var(--line); border-radius: 6px; }
p { margin-top: 6px; color: var(--dim); font-size: 12px; }
</style>
