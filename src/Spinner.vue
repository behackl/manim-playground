<script setup>
// The logo's three shapes, transformed into each other as in a manim
// Transform: circle (sage) → square (navy) → triangle (coral) → circle.
// Every shape is four cubic curves, so SVG can tween the paths.
defineProps({ label: { type: String, default: "" } });

const CIRCLE = "M-21.21 -21.21C-9.50 -32.93 9.50 -32.93 21.21 -21.21C32.93 -9.50 32.93 9.50 21.21 21.21" +
  "C9.50 32.93 -9.50 32.93 -21.21 21.21C-32.93 9.50 -32.93 -9.50 -21.21 -21.21Z";
const SQUARE = "M-26 -26C-8.67 -26 8.67 -26 26 -26C26 -8.67 26 8.67 26 26" +
  "C8.67 26 -8.67 26 -26 26C-26 8.67 -26 -8.67 -26 -26Z";
const TRIANGLE = "M0 -30C5.33 -20.67 10.67 -11.33 16 -2C21.33 7.33 26.67 16.67 32 26" +
  "C10.67 26 -10.67 26 -32 26C-21.33 7.33 -10.67 -11.33 0 -30Z";
// Hold a shape, move to the next (smoothed like manim's `smooth`), hold, ...
const values = [CIRCLE, CIRCLE, SQUARE, SQUARE, TRIANGLE, TRIANGLE, CIRCLE].join(";");
const keyTimes = "0;0.18;0.33;0.51;0.66;0.84;1";
const ease = "0 0 1 1;0.65 0 0.35 1;0 0 1 1;0.65 0 0.35 1;0 0 1 1;0.65 0 0.35 1";
const colors = "#81b29a;#81b29a;#454866;#454866;#e07a5f;#e07a5f;#81b29a";
</script>

<template>
  <div class="spinner" role="status">
    <svg viewBox="-40 -40 80 80" aria-hidden="true">
      <path :d="CIRCLE" fill="#81b29a">
        <animate attributeName="d" dur="2.4s" repeatCount="indefinite" calcMode="spline"
                 :values="values" :keyTimes="keyTimes" :keySplines="ease" />
        <animate attributeName="fill" dur="2.4s" repeatCount="indefinite" calcMode="spline"
                 :values="colors" :keyTimes="keyTimes" :keySplines="ease" />
        <animateTransform attributeName="transform" type="rotate" dur="2.4s" repeatCount="indefinite"
                          calcMode="spline" values="0;0;90;90;120;120;360" :keyTimes="keyTimes" :keySplines="ease" />
      </path>
    </svg>
    <span v-if="label">{{ label }}</span>
  </div>
</template>
