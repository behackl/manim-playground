<script setup>
defineProps({ source: { type: String, default: "examples" } });
</script>

<template>
  <main class="mx-auto max-w-5xl p-6 font-sans">
    <h1 class="text-2xl font-semibold text-navy">Manim Playground</h1>
    <p class="mt-2 text-sm">Scaffold. Source: <code class="text-coral">{{ source }}</code></p>
  </main>
</template>
