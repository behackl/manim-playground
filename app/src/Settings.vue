<script setup>
import { KEYS, TEXT_SIZES } from "./settings.js";

// The editor's settings, behind the gear beside "Code". `settings` is the
// reactive object of settings.js: the editor follows it.
defineProps({ settings: { type: Object, required: true }, open: { type: Boolean, default: false } });
defineEmits(["toggle"]);
</script>

<template>
  <div class="menu settings">
    <button type="button" class="icon quiet" aria-label="Editor settings" title="Editor settings"
            aria-haspopup="dialog" :aria-expanded="open" @click="$emit('toggle')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9m5 0h2M4 17h2m5 0h9" /><circle cx="15.5" cy="7" r="2.5" /><circle cx="8.5" cy="17" r="2.5" /></svg>
    </button>
    <div v-if="open" class="menu-items" role="dialog" aria-label="Editor settings">
      <label>Key bindings
        <select v-model="settings.keys">
          <option v-for="(label, value) in KEYS" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
      <p v-if="settings.keys === 'vim'" class="hint"><code>:w</code> renders the scene.</p>
      <label>Text size
        <select v-model.number="settings.textSize">
          <option v-for="(label, value) in TEXT_SIZES" :key="value" :value="Number(value)">{{ label }}</option>
        </select>
      </label>
      <label>Wrap long lines <input v-model="settings.wrap" type="checkbox"></label>
    </div>
  </div>
</template>
