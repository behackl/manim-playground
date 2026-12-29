<script setup>
// The logo's three shapes, placed as in manim's ManimBanner; every cycle they
// fly apart, turn once around their own centres, and settle back into place.
// `progress`, below the label: { text, share }, the share done (0 to 1) if known.
defineProps({ label: { type: String, default: "" }, progress: { type: Object, default: null } });
</script>

<template>
  <div class="spinner">
    <!-- ManimBanner's shapes (manim units ×10, y down): triangle behind,
         square, circle in front. The viewBox leaves room to fly out. -->
    <svg viewBox="-12 -12 62.66 54" aria-hidden="true">
      <g class="shape triangle"><path d="M30 10 38.66 25H21.34z" fill="#e07a5f" /></g>
      <g class="shape square"><path d="M10 0h20v20H10z" fill="#454866" /></g>
      <g class="shape circle"><circle cx="10" cy="20" r="10" fill="#81b29a" /></g>
    </svg>
    <span v-if="label" role="status">{{ label }}</span>
    <div v-if="progress?.share != null" class="progress" role="progressbar" aria-label="Rendered so far"
         aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(100 * progress.share)">
      <i :style="{ width: `${100 * progress.share}%` }"></i>
    </div>
    <span v-if="progress" class="progress-text">{{ progress.text }}</span>
  </div>
</template>

<style scoped>
.progress { width: min(240px, 60%); height: 8px; overflow: hidden; border-radius: 100px; background: #000000a0;
  box-shadow: 0 0 0 1px #ffffff40; }
.progress i { display: block; height: 100%; border-radius: inherit; background: var(--sage); transition: width 0.15s linear; }
.progress-text { font-variant-numeric: tabular-nums; }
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
  50% { transform: translate(0, -9px) rotate(180deg); }
  85%, 100% { transform: translate(0, 0) rotate(360deg); }
}
@keyframes circle {
  0%, 15% { transform: translate(0, 0) rotate(0); }
  50% { transform: translate(-8px, 6px) rotate(-180deg); }
  85%, 100% { transform: translate(0, 0) rotate(-360deg); }
}
@keyframes triangle {
  0%, 15% { transform: translate(0, 0) rotate(0); }
  50% { transform: translate(9px, 5px) rotate(180deg); }
  85%, 100% { transform: translate(0, 0) rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .shape { animation-duration: 6s; }
}
</style>
