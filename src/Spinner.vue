<script setup>
// The logo's three shapes as in the logo; every cycle they fly apart, turn
// once around their own centres, and settle back into place.
defineProps({ label: { type: String, default: "" } });
</script>

<template>
  <div class="spinner" role="status">
    <svg viewBox="-12 -10 66 56" aria-hidden="true">
      <!-- In the logo's order: square behind, circle, triangle in front. -->
      <g class="shape square"><path d="M12 2h20v20H12z" fill="#454866" /></g>
      <g class="shape circle"><circle cx="11" cy="24" r="10" fill="#81b29a" /></g>
      <g class="shape triangle"><path d="M29 12 41 34H17z" fill="#e07a5f" /></g>
    </svg>
    <span v-if="label">{{ label }}</span>
  </div>
</template>

<style scoped>
.shape {
  transform-box: fill-box;
  transform-origin: center;
  animation: 2.2s cubic-bezier(0.65, 0, 0.35, 1) infinite;
}
/* Out along the line from the logo's centre, a full turn, back. */
.square { animation-name: square; }
.circle { animation-name: circle; animation-delay: 0.08s; }
.triangle { animation-name: triangle; animation-delay: 0.16s; }
@keyframes square {
  0%, 15% { transform: translate(0, 0) rotate(0); }
  50% { transform: translate(1px, -9px) rotate(180deg); }
  85%, 100% { transform: translate(0, 0) rotate(360deg); }
}
@keyframes circle {
  0%, 15% { transform: translate(0, 0) rotate(0); }
  50% { transform: translate(-9px, 5px) rotate(-180deg); }
  85%, 100% { transform: translate(0, 0) rotate(-360deg); }
}
@keyframes triangle {
  0%, 15% { transform: translate(0, 0) rotate(0); }
  50% { transform: translate(9px, 6px) rotate(180deg); }
  85%, 100% { transform: translate(0, 0) rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .shape { animation-duration: 6s; }
}
</style>
