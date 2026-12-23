<script setup>
import { computed, ref, watch } from "vue";
import { parameters, replacement } from "./parameters.js";

const props = defineProps({ source: String, revision: Number });
const emit = defineEmits(["edit", "highlight", "jump"]);
const fields = computed(() => parameters(props.source, import.meta.env.MANIM_COLORS));
const preview = ref(null);
watch(fields, () => { preview.value = null; });

// Resolve the name against the current source, not a pre-edit offset.
const hovered = ref(null), focused = ref(null);
const active = computed(() => fields.value.find((f) => f.name === (hovered.value ?? focused.value)));
watch(active, (field) => emit("highlight", field));
function clearHighlight() {
  hovered.value = focused.value = null;
}
watch(() => props.revision, clearHighlight);

function focusField(name) {
  if (hovered.value !== name) hovered.value = null;
  focused.value = name;
}

// Keep the native input and its readout in sync during a drag. Only
// "change" commits a new literal, so "input" alone never schedules a run.
const display = (field) => preview.value?.name === field.name ? preview.value.text : field.value;

function commit(field, input) {
  preview.value = null;
  if (!input.isConnected) return;
  const value = field.type === "checkbox" ? input.checked :
                field.type === "range" || field.type === "number" ? input.valueAsNumber : input.value;
  const insert = input.validity.valid ? replacement(field, value) : null;
  if (insert == null || value === field.value) {
    if (input.type === "number") input.value = field.value;
    return;
  }
  emit("edit", field, insert);
}
</script>

<template>
  <details v-if="fields.length" class="parameters" open @toggle="!$event.target.open && clearHighlight()">
    <summary>Parameters</summary>
    <!-- Discard open pickers on manual edits, but keep focus across keyboard steps. -->
    <div :key="revision" class="fields">
      <div v-for="field in fields" :key="field.name" class="field"
           @pointerenter="hovered = $event.pointerType === 'touch' ? null : field.name" @pointerleave="hovered = null"
           @focusin="focusField(field.name)" @focusout="focused = null">
        <button type="button" class="link jump" :title="`Go to ${field.name} in the editor`"
                :aria-label="`${field.label}: go to assignment`" @click="emit('jump', field)">
          <span>{{ field.label }}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18" /></svg>
        </button>
        <select v-if="field.type === 'select'" :aria-label="field.label"
                :value="field.value" @change="commit(field, $event.target)">
          <option v-for="option in field.options" :key="option.literal" :value="option.literal">{{ option.title }}</option>
        </select>
        <input v-else-if="field.type !== 'number'" :type="field.type" :aria-label="field.label"
               :min="field.min" :max="field.max"
               :step="field.step" :value="display(field)" :checked="field.value === true"
               @input="preview = { name: field.name, text: $event.target.value }"
               @change="commit(field, $event.target)" />
        <input v-if="field.type === 'number' || field.type === 'range'" type="number" required
               :class="{ readout: field.type === 'range' }"
               :aria-label="field.type === 'range' ? field.label + ' value' : field.label"
               :min="field.min" :max="field.max" :step="field.step" :value="display(field)"
               @change="commit(field, $event.target)" />
        <span v-if="field.type === 'color'" class="value">{{ display(field) }}</span>
      </div>
    </div>
  </details>
</template>

<style scoped>
.parameters { flex: none; padding: 0 13px; border-bottom: 1px solid var(--line); font-size: 13px; }
summary { cursor: pointer; color: var(--accent); font-weight: 600; padding: 8px 0; }
.fields { max-height: 27dvh; overflow: auto; padding: 4px 4px 8px; }
.field { display: grid; align-items: center; grid-template-columns: 31% minmax(0, 1fr) 10ch; gap: 10px;
  min-height: 32px; font-size: 12px; }
span { overflow-wrap: anywhere; }
button.jump { justify-content: flex-start; text-align: left; min-height: 28px; gap: 5px; }
.jump svg { flex: none; width: 13px; height: 13px; color: var(--dim); }
select, input[type=number] { grid-column: 2 / -1; width: 100%; min-width: 0; min-height: 28px;
  padding: 3px 7px; color: var(--text); background-color: var(--raised); border: 1px solid var(--line); border-radius: 6px; }
select { padding-right: 28px; } /* the chevron */
input[type=number] { cursor: text; font-variant-numeric: tabular-nums; }
input.readout { grid-column: 3; text-align: right; padding-inline: 5px; }
input[type=number]:invalid { border-color: var(--error); }
input { accent-color: var(--accent); cursor: pointer; }
input[type=range] { width: 100%; min-width: 0; height: 28px; }
input[type=checkbox] { justify-self: start; width: 17px; height: 17px; }
input[type=color] { width: 100%; height: 28px; }
.value { font-variant-numeric: tabular-nums; color: var(--dim); text-align: right; }
</style>
