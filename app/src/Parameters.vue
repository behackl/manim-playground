<script setup>
import { computed, ref, watch } from "vue";
import { parameters, replacement } from "./parameters.js";

const props = defineProps({ source: String, revision: Number });
const emit = defineEmits(["edit"]);
const fields = computed(() => parameters(props.source));
const preview = ref(null);
watch(fields, () => { preview.value = null; });

// Keep the native input and its readout in sync during a drag. Only
// "change" commits a new literal, so "input" alone never schedules a run.
const display = (field) => preview.value?.name === field.name ? preview.value.text : field.value;

function commit(field, input) {
  preview.value = null;
  if (!input.isConnected || !input.validity.valid) return;
  const value = field.type === "checkbox" ? input.checked :
                field.type === "range" ? input.valueAsNumber : input.value;
  const insert = replacement(field, value);
  if (insert !== null && insert !== field.literal) emit("edit", field, insert);
}
</script>

<template>
  <details v-if="fields.length" class="parameters" open>
    <summary>Parameters</summary>
    <!-- Discard open pickers on manual edits, but keep focus across keyboard steps. -->
    <div :key="revision" class="fields">
      <label v-for="field in fields" :key="field.name">
        <code>{{ field.name }}</code>
        <input :type="field.type" :aria-label="field.name" :min="field.min" :max="field.max"
               :step="field.step" :value="display(field)" :checked="field.value === true"
               @input="preview = { name: field.name, text: $event.target.value }"
               @change="commit(field, $event.target)" />
        <span v-if="field.type !== 'checkbox'">{{ display(field) }}</span>
      </label>
    </div>
  </details>
</template>

<style scoped>
.parameters { flex: none; padding: 0 13px; border-bottom: 1px solid var(--line); font-size: 13px; }
summary { cursor: pointer; color: var(--accent); font-weight: 600; padding: 8px 0; }
.fields { max-height: 22dvh; overflow: auto; padding: 0 3px 8px; }
label { display: grid; align-items: center; grid-template-columns: 31% minmax(0, 1fr) 8ch; gap: 10px;
  min-height: 32px; font-size: 12px; }
code { overflow-wrap: anywhere; }
input { accent-color: var(--accent); cursor: pointer; }
input[type=range] { width: 100%; min-width: 0; height: 28px; }
input[type=checkbox] { justify-self: start; width: 17px; height: 17px; }
input[type=color] { width: 100%; height: 28px; }
span { font-variant-numeric: tabular-nums; color: var(--dim); text-align: right; overflow-wrap: anywhere; }
</style>
