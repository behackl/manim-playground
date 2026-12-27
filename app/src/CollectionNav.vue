<script setup>
import { computed } from "vue";

// `files` are { name, label? }: `name` identifies one, `label` is what people see.
const props = defineProps({
  files: { type: Array, required: true },
  current: { type: String, required: true },
});
defineEmits(["select"]);
const last = computed(() => index.value === props.files.length - 1);
const index = computed(() => props.files.findIndex((file) => file.name === props.current));
</script>

<template>
  <nav class="collection" aria-label="Collection">
    <button type="button" class="link" @click="$emit('select', null)">All scenes</button>
    <div class="steps">
      <button type="button" aria-label="Previous" :disabled="index === 0" @click="$emit('select', files[index - 1].name)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
        <span>Previous</span>
      </button>
      <select :value="current" aria-label="Jump to scene" @change="$emit('select', $event.target.value)">
        <option v-for="(file, i) in files" :key="file.name" :value="file.name">
          {{ i + 1 }} of {{ files.length }} · {{ file.label ?? file.name }}
        </option>
      </select>
      <button type="button" :aria-label="last ? 'Done: back to all scenes' : 'Next'" :title="last ? 'Back to all scenes' : null"
              @click="$emit('select', last ? null : files[index + 1].name)">
        <span>{{ last ? "Done" : "Next" }}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="last ? 'm5 13 4 4 10-10' : 'm9 6 6 6-6 6'" /></svg>
      </button>
    </div>
  </nav>
</template>

<style scoped>
/* A row of the page, above the scene's name; lines up with the panels. */
.collection { flex: none; display: flex; align-items: center; gap: 14px; width: min(100%, 1600px); margin: 0 auto;
  padding: 12px 24px 0; font-size: 12.5px; }
.collection > .link { flex: none; }
.collection svg { width: 15px; height: 15px; color: var(--dim); }
/* One control: previous, the current scene, next. */
.steps { display: flex; min-width: 0; }
.steps > * { border-radius: 0; background-color: var(--surface); }
.steps > * + * { margin-left: -1px; }
.steps > :first-child { border-radius: 8px 0 0 8px; }
.steps > :last-child { border-radius: 0 8px 8px 0; }
.steps > :is(:hover:not(:disabled), :focus-visible) { position: relative; z-index: 1; background-color: var(--raised-hover); }
.steps button { flex: none; gap: 3px; padding-inline: 8px 11px; }
.steps button:last-child { padding-inline: 11px 8px; }
.steps button:disabled { opacity: 1; color: var(--faint); }
.steps button:disabled svg { opacity: .45; }
.steps select { flex: 0 1 auto; width: 40ch; min-width: 0; padding-left: 12px; font-weight: 600; }
@media (max-width: 860px) {
  .collection { padding: 10px 12px 0; }
  .steps { flex: 1; }
  .steps select { flex: 1; }
}
@media (max-width: 480px) {
  .collection { gap: 10px; }
  .steps button, .steps button:last-child { min-width: 40px; padding: 0; }
  .steps button span { display: none; }
  .collection svg { width: 18px; height: 18px; }
}
</style>
