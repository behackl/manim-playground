<script setup>
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { DEFAULT_EXAMPLE, EXAMPLES, fileName, isInteractive } from "./examples/index.js";
import { loadDrafts, saveDrafts } from "./drafts.js";
import { createEditor } from "./editor.js";
import { loadPython } from "./python.js";
import { createStage } from "./stage.js";
import { colorScheme, setTheme, themeChoice } from "./theme.js";
import Timeline from "./Timeline.vue";

defineProps({ source: { type: String, default: "examples" } });

const editorEl = ref(null);
const canvas = ref(null);

// -- status -----------------------------------------------------------------------
const statusText = ref("Loading runtime…");
const statusState = ref("loading"); // loading, building, ready, error
const announcement = ref("");
const log = ref("");
function setStatus(state, text, announce) {
  statusState.value = state;
  statusText.value = text;
  if (announce) announcement.value = announce;
}
function showError(message) {
  setStatus("error", "Render failed · see details below", "Render failed. Details are below the timeline.");
  log.value = message;
  console.error(message);
}

// -- editor and drafts ------------------------------------------------------------
const saved = loadDrafts(EXAMPLES, DEFAULT_EXAMPLE);
const selected = ref(saved.selected);
const code = ref(saved.drafts[selected.value] ?? EXAMPLES[selected.value]);
const canSave = ref(true);
const shownSource = ref(null);
const sceneName = ref("");
let editor = null;

const isDraft = computed(() => code.value !== EXAMPLES[selected.value]);
const draftNote = computed(() => !isDraft.value ? "Unmodified example"
  : canSave.value ? "Draft saved on this device" : "Draft not saved on this device");
const previewName = computed(() => shownSource.value === null ? "No render yet"
  : shownSource.value === code.value ? (sceneName.value || "Current source")
  : "Source changed · run to update");
const runKey = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ ↵" : "Ctrl ↵";

function remember() {
  saved.selected = selected.value;
  canSave.value = saveDrafts(saved);
}
function onEdit(text) {
  code.value = text;
  if (text === EXAMPLES[selected.value]) delete saved.drafts[selected.value];
  else saved.drafts[selected.value] = text;
  remember();
}
function loadExample(name) {
  selected.value = name;
  code.value = saved.drafts[name] ?? EXAMPLES[name];
  editor.load(code.value);
  remember();
}
function chooseExample(name) {
  loadExample(name);
  run({ interactive: isInteractive(name) && !Object.hasOwn(saved.drafts, name) });
}
function restore() {
  if (!confirm("Discard the saved draft and restore this example?")) return;
  delete saved.drafts[selected.value];
  loadExample(selected.value);
  editor.focus();
}
function download() {
  const url = URL.createObjectURL(new Blob([code.value], { type: "text/x-python;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName(selected.value) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// -- running ----------------------------------------------------------------------
const stage = shallowRef(null);
const ready = ref(false);
const playback = computed(() => stage.value?.state);
const busy = computed(() => !ready.value || playback.value?.building);

async function run({ interactive = false } = {}) {
  if (!stage.value || busy.value) return;
  log.value = "";
  setStatus("building", "Building scene…", "Building scene.");
  const source = code.value;
  const scene = await stage.value.run(source, { interactive });
  if (scene) {
    shownSource.value = source;
    sceneName.value = scene;
    setStatus("ready", playback.value.info, `${scene} built.`);
  }
}
watch(() => playback.value?.info, (info) => {
  if (info && statusState.value === "ready") statusText.value = info;
});
function toggleLive(on) {
  if (on) stage.value.startLive();
  else stage.value.stopLive();
}

watch(colorScheme, (scheme) => editor?.setDark(scheme === "dark"));

onMounted(async () => {
  editor = createEditor(editorEl.value, {
    doc: code.value, dark: colorScheme.value === "dark", onChange: onEdit, onRun: () => run(),
  });
  remember();
  if (!navigator.gpu) {
    setStatus("error", "WebGPU is unavailable. Try a recent Chrome or Edge.",
              "WebGPU is unavailable. Try a recent Chrome or Edge.");
    return;
  }
  const started = performance.now();
  let python;
  try {
    python = await loadPython((text) => setStatus("loading", text));
  } catch (error) {
    setStatus("error", "Could not load the Python runtime.", "Could not load the Python runtime.");
    log.value = String(error);
    return;
  }
  try {
    stage.value = await createStage(canvas.value, python, { onError: showError });
  } catch (error) {
    setStatus("error", "Could not start the WebGPU renderer.", "Could not start the WebGPU renderer.");
    log.value = String(error);
    return;
  }
  ready.value = true;
  setStatus("ready", `Ready in ${((performance.now() - started) / 1000).toFixed(1)} s · press Run`);
  run({ interactive: isInteractive(selected.value) && !Object.hasOwn(saved.drafts, selected.value) });
});
</script>

<template>
  <header class="top">
    <div class="top-inner">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 42 36">
            <circle cx="11" cy="24" r="10" fill="#81b29a" />
            <path d="M12 2h20v20H12z" fill="#454866" />
            <path d="M29 12 41 34H17z" fill="#e07a5f" />
          </svg>
        </div>
        <h1>Manim Playground</h1>
      </div>
      <div class="top-tools">
        <div class="stack" aria-label="Technology"><span>WebGPU</span><span>Pyodide</span></div>
        <label class="sr-only" for="theme">Color theme</label>
        <select id="theme" title="Color theme" :value="themeChoice"
                @change="setTheme($event.target.value)">
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </div>
    </div>
  </header>
  <main>
    <section class="panel code" aria-labelledby="editor-heading">
      <div class="panel-head">
        <div class="panel-label">
          <span class="panel-count" aria-hidden="true">01</span>
          <h2 id="editor-heading">Scene editor</h2>
        </div>
        <button id="run" type="button" class="primary" aria-keyshortcuts="Control+Enter Meta+Enter"
                :disabled="busy" @click="run()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path class="play-icon" d="M8 5v14l11-7z" /></svg>
          {{ playback?.building ? "Building…" : "Run scene" }}
        </button>
      </div>
      <div class="bar editor-tools">
        <label class="sr-only" for="examples">Example scene</label>
        <select id="examples" :value="selected" :disabled="busy"
                @change="chooseExample($event.target.value)">
          <option v-for="name in Object.keys(EXAMPLES)" :key="name">{{ name }}</option>
        </select>
        <button id="restore" type="button" title="Restore this example’s original source"
                :disabled="!isDraft" @click="restore">Reset</button>
        <button id="download" type="button" title="Download current Python source" @click="download">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>
          <span>.py</span>
        </button>
      </div>
      <div id="editor" ref="editorEl"></div>
      <div class="editor-foot">
        <span id="draft-note" aria-live="polite">{{ draftNote }}</span>
        <span class="shortcut"><kbd>{{ runKey }}</kbd> run</span>
      </div>
    </section>
    <section class="panel scene" aria-labelledby="preview-heading">
      <div class="panel-head">
        <div class="panel-label">
          <span class="panel-count" aria-hidden="true">02</span>
          <h2 id="preview-heading">Preview</h2>
        </div>
        <span id="preview-name">{{ previewName }}</span>
      </div>
      <div id="stage">
        <canvas id="canvas" ref="canvas" width="1280" height="720" aria-label="Rendered Manim scene"
                :class="{ live: playback?.live }"></canvas>
      </div>
      <div class="bar transport">
        <button id="previous-frame" type="button" aria-label="Previous frame" title="Previous frame"
                :disabled="!playback?.canSeek" @click="stage.stepFrame(-1)">‹</button>
        <button id="play" type="button" :aria-label="playback?.playing ? 'Pause' : 'Play'"
                title="Play or pause" :class="{ playing: playback?.playing }"
                :disabled="!playback?.canSeek" @click="stage.togglePlay()">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path class="play-icon" d="M8 5v14l11-7z" /><path class="pause-icon" d="M9 5v14m6-14v14" />
          </svg>
        </button>
        <button id="next-frame" type="button" aria-label="Next frame" title="Next frame"
                :disabled="!playback?.canSeek" @click="stage.stepFrame(1)">›</button>
        <output id="time" aria-live="off">
          {{ (playback?.position ?? 0).toFixed(2) }} / {{ (playback?.timeline.duration ?? 0).toFixed(2) }} s
        </output>
        <div class="controls-end">
          <label class="toggle">
            <input id="loop" type="checkbox" :checked="playback?.loop ?? true"
                   @change="playback.loop = $event.target.checked"> Loop
          </label>
          <label class="toggle interactive">
            <input id="live" type="checkbox" :checked="playback?.live" :disabled="busy"
                   @change="toggleLive($event.target.checked)"> Interactive
          </label>
        </div>
      </div>
      <Timeline :timeline="playback?.timeline" :position="playback?.position ?? 0"
                :enabled="!!playback?.canSeek" @seek="stage.seek($event)" />
      <div class="status-line" :data-state="statusState">
        <span class="lamp" aria-hidden="true"></span><span id="status">{{ statusText }}</span>
      </div>
      <div class="sr-only" role="status">{{ announcement }}</div>
      <pre id="log" v-show="log" tabindex="0" aria-label="Render error details">{{ log }}</pre>
    </section>
  </main>
</template>
