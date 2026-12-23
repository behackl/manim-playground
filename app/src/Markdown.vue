<script>
import { shallowRef } from "vue";

// Shared by all descriptions on the page; null until first needed.
const markdown = shallowRef(null);
const tex = shallowRef(null);
</script>

<script setup>
import { computed, watchEffect } from "vue";

const props = defineProps({ text: { type: String, required: true }, breaks: Boolean });
if (!markdown.value) {
  import("./markdown.js").then((module) => { markdown.value = module; }, () => { /* The plain text stays. */ });
}
const rendered = computed(() => markdown.value?.renderMarkdown(props.text, { tex: tex.value, breaks: props.breaks }));
watchEffect(() => {
  if (rendered.value?.math && !tex.value) {
    markdown.value.loadTex().then((render) => { tex.value = render; }, () => { /* The TeX stays. */ });
  }
});
</script>

<template>
  <!-- renderMarkdown escapes HTML in the text. -->
  <div v-if="rendered" class="markdown" v-html="rendered.html"></div>
  <div v-else class="markdown plain">{{ text }}</div>
</template>
