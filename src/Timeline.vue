<script setup>
import { computed, ref } from "vue";
import { rulerTicks, timelineMarks } from "./timeline.js";

const props = defineProps({
  timeline: { type: Object, default: () => ({ duration: 0, frame_rate: 30, entries: [] }) },
  position: { type: Number, default: 0 },
  enabled: { type: Boolean, default: false },
});
const emit = defineEmits(["seek"]);

const track = ref(null);
const ticks = computed(() => rulerTicks(props.timeline.duration));
const marks = computed(() => timelineMarks(props.timeline));
const playhead = computed(() =>
  props.timeline.duration ? 100 * props.position / props.timeline.duration : 0);
const frames = computed(() => Math.round(props.timeline.duration * props.timeline.frame_rate));

function seekFromPointer(e) {
  const box = track.value.getBoundingClientRect();
  if (box.width) emit("seek", (e.clientX - box.left) * props.timeline.duration / box.width);
}
function pointerdown(e) {
  if (!props.enabled || e.button !== 0 || !e.isPrimary) return;
  e.preventDefault();
  track.value.setPointerCapture(e.pointerId);
  seekFromPointer(e);
}
function pointermove(e) {
  if (props.enabled && track.value.hasPointerCapture(e.pointerId)) seekFromPointer(e);
}
</script>

<template>
  <div id="timeline" :aria-disabled="String(!enabled)">
    <div class="timeline-head">
      <strong>Timeline</strong>
      <span class="legend" aria-hidden="true">
        <span><i></i>Animation</span><span><i class="wait-key"></i>Wait</span>
      </span>
    </div>
    <div id="timeline-track" ref="track" aria-hidden="true"
         @pointerdown="pointerdown" @pointermove="pointermove">
      <div id="ruler">
        <span v-for="tick in ticks" :key="tick.left" class="ruler-tick"
              :style="{ left: `${tick.left}%`, transform: tick.flip ? 'translateX(-100%)' : undefined }">
          {{ tick.label }}
        </span>
      </div>
      <div id="sections">
        <span v-for="(section, i) in marks.sections" :key="i" class="section-mark"
              :style="{ left: `${section.left}%` }" :title="section.name"></span>
      </div>
      <div id="blocks">
        <span v-for="(block, i) in marks.blocks" :key="i"
              :class="['segment', block.kind, { skipped: block.skipped }]"
              :style="{ left: `${block.left}%`, width: `${block.width}%` }" :title="block.title">
          {{ block.label }}
        </span>
      </div>
      <span id="playhead" :style="{ left: `${playhead}%` }"></span>
    </div>
    <input id="scrub" type="range" min="0" :max="frames"
           :value="Math.round(position * timeline.frame_rate)"
           :aria-valuetext="`${position.toFixed(2)} seconds`" aria-label="Seek scene time"
           :disabled="!enabled" @input="emit('seek', Number($event.target.value) / timeline.frame_rate)">
  </div>
</template>
