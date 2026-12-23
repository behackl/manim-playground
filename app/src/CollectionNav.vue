<script setup>
import { computed } from "vue";

// `files` are { name, label? }: `name` identifies one, `label` is what people see.
const props = defineProps({
  files: { type: Array, required: true },
  current: { type: String, required: true },
});
defineEmits(["select"]);
const index = computed(() => props.files.findIndex((file) => file.name === props.current));
</script>

<template>
  <nav class="collection" aria-label="Collection">
    <button type="button" class="link" @click="$emit('select', null)">All scenes</button>
    <button type="button" aria-label="Previous" :disabled="index === 0" @click="$emit('select', files[index - 1].name)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
      <span>Previous</span>
    </button>
    <select :value="current" aria-label="Jump to scene" @change="$emit('select', $event.target.value)">
      <option v-for="(file, i) in files" :key="file.name" :value="file.name">
        {{ i + 1 }} of {{ files.length }} · {{ file.label ?? file.name }}
      </option>
    </select>
    <button type="button" aria-label="Next" :disabled="index === files.length - 1" @click="$emit('select', files[index + 1].name)">
      <span>Next</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </button>
  </nav>
</template>

<style scoped>
.collection { display: flex; align-items: center; gap: 6px; padding: 7px 13px;
  border-bottom: 1px solid var(--line); font-size: 12px; }
.collection select { flex: 1; min-width: 0; text-overflow: ellipsis; }
.collection button { flex: none; gap: 2px; padding-inline: 6px; }
.collection .link { padding-left: 0; }
.collection svg { width: 14px; height: 14px; }
@media (max-width: 480px) {
  .collection { padding-inline: 9px; gap: 4px; }
  .collection button { min-width: 39px; min-height: 39px; }
  .collection button span { display: none; }
  .collection svg { width: 18px; height: 18px; }
}
</style>
