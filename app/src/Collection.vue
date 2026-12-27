<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import Markdown from "./Markdown.vue";
import { displayName } from "./scenes.js";

// A collection of the user's scenes, in the code panel: its name and description,
// its scenes in reading order, and ways to add some. Opening one goes to the editor.
const props = defineProps({
  collection: { type: Object, required: true },
  scenes: { type: Array, required: true },
  others: { type: Array, required: true }, // the user's scenes in no collection
  examples: { type: Array, required: true },
  fresh: Boolean, // just made
  removed: { type: Object, default: null }, // the scene just deleted, to undo it
});
const emit = defineEmits(["rename", "describe", "open", "new", "add", "import", "move", "remove", "delete-scene", "restore", "delete"]);

const name = ref(null);
onMounted(() => {
  if (props.fresh) name.value.select();
});

const describing = ref(false);
const field = ref(null);
async function describe() {
  describing.value = true;
  await nextTick();
  field.value.focus();
}

const list = ref(null);
const error = ref("");

// The buttons move with their scene: keep the focus on the one pressed, or on
// its counterpart at the end of the list.
async function move(id, by) {
  emit("move", id, by);
  await nextTick();
  const row = list.value.querySelector(`[data-scene="${id}"]`);
  const pressed = row.querySelector(by < 0 ? ".up" : ".down");
  (pressed.disabled ? row.querySelector(by < 0 ? ".down" : ".up") : pressed).focus();
}

// The rest of what one can do with a scene, in words.
const menu = ref(null); // a scene's id
function closeMenu(event) {
  if (!menu.value || (event.type === "click" && event.target.closest(".menu"))) return;
  if (event.type === "keydown") {
    if (event.key !== "Escape") return;
    list.value.querySelector(`[data-scene="${menu.value}"] .menu > button`).focus();
  }
  menu.value = null;
}
document.addEventListener("click", closeMenu);
document.addEventListener("keydown", closeMenu);
onBeforeUnmount(() => {
  document.removeEventListener("click", closeMenu);
  document.removeEventListener("keydown", closeMenu);
});

// The row and its buttons go: focus what comes next.
const newScene = ref(null);
const undo = ref(null);
async function take(event, id) {
  const place = props.scenes.findIndex((scene) => scene.id === id);
  menu.value = null;
  emit(event, id);
  await nextTick();
  const rows = list.value?.querySelectorAll(".open") ?? [];
  (undo.value ?? rows[Math.min(place, rows.length - 1)] ?? newScene.value).focus();
}
async function restore() {
  const { id } = props.removed.scene;
  emit("restore");
  await nextTick();
  list.value.querySelector(`[data-scene="${id}"] .open`)?.focus();
}
function add(event) {
  emit("add", event.target.value);
  event.target.value = "";
}
async function importFiles(event) {
  const files = [...event.target.files];
  event.target.value = "";
  const large = files.find((file) => file.size > 1_000_000);
  error.value = large ? `${large.name} is too large for a scene (${Math.round(large.size / 1024)} kB).` : "";
  if (large) return;
  const order = new Intl.Collator("en", { numeric: true });
  files.sort((a, b) => order.compare(a.name, b.name));
  emit("import", await Promise.all(files.map(async (file) => ({ name: file.name, text: await file.text() }))));
}
function remove() {
  const count = props.scenes.length;
  const scenes = count ? ` and its ${count === 1 ? "scene" : `${count} scenes`}` : "";
  if (confirm(`Delete “${props.collection.title}”${scenes} from this browser?`)) emit("delete");
}
</script>

<template>
  <div class="remote collection-view">
    <label class="title">Collection name
      <input ref="name" :value="collection.title" maxlength="100" @change="emit('rename', $event.target.value)"
             @keydown.enter="$event.target.blur()">
    </label>
    <section class="description" aria-label="Description">
      <label v-if="describing">Description
        <textarea ref="field" :value="collection.description" rows="7" aria-describedby="description-help"
                  placeholder="What is this collection about?" @input="emit('describe', $event.target.value)"></textarea>
      </label>
      <p v-if="describing" id="description-help" class="hint">
        Markdown, with LaTeX formulas in <code>$…$</code> or <code>$$…$$</code>.
      </p>
      <Markdown v-if="collection.description.trim()" :text="collection.description" />
      <button v-if="describing" type="button" @click="describing = false">Done</button>
      <button v-else type="button" class="link" @click="describe">
        {{ collection.description.trim() ? "Edit description" : "Add a description" }}
      </button>
    </section>
    <p v-if="!scenes.length" class="hint">
      A collection is a set of scenes in reading order. Add the first one below.
    </p>
    <ol v-else ref="list" class="file-list">
      <li v-for="(scene, i) in scenes" :key="scene.id" :data-scene="scene.id">
        <button type="button" class="open" @click="emit('open', scene.id)">
          <span><span class="hint">{{ i + 1 }}.</span> <strong>{{ displayName(scene) }}</strong></span>
          <span class="hint">{{ scene.code.split("\n").length }} lines</span>
        </button>
        <button type="button" class="icon up" :disabled="i === 0" title="Move up"
                :aria-label="`Move ${displayName(scene)} up`" @click="move(scene.id, -1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
        </button>
        <button type="button" class="icon down" :disabled="i === scenes.length - 1" title="Move down"
                :aria-label="`Move ${displayName(scene)} down`" @click="move(scene.id, 1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <div class="menu">
          <button type="button" class="icon" :aria-label="`More for ${displayName(scene)}`" title="Move out or delete"
                  aria-haspopup="menu" :aria-expanded="menu === scene.id" @click="menu = menu === scene.id ? null : scene.id">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
          </button>
          <div v-if="menu === scene.id" class="menu-items" role="menu">
            <button type="button" role="menuitem" @click="take('remove', scene.id)">
              <span>Move out</span><span class="hint">back to your scenes</span>
            </button>
            <button type="button" role="menuitem" @click="take('delete-scene', scene.id)">Delete</button>
          </div>
        </div>
      </li>
    </ol>
    <p v-if="removed" class="undo" role="status">
      Deleted “{{ displayName(removed.scene) }}”.
      <button ref="undo" type="button" class="link" @click="restore">Undo</button>
    </p>
    <div class="add">
      <button ref="newScene" type="button" @click="emit('new')">New scene</button>
      <select aria-label="Add a scene you have, or an example" @change="add">
        <option value="">Add existing…</option>
        <optgroup v-if="others.length" label="Your scenes">
          <option v-for="scene in others" :key="scene.id" :value="scene.id">{{ displayName(scene) }}</option>
        </optgroup>
        <optgroup label="Examples (as a copy)">
          <option v-for="example in examples" :key="example.id" :value="example.id">{{ example.title }}</option>
        </optgroup>
      </select>
      <label class="button">Add .py files
        <input type="file" class="sr-only" multiple accept=".py,text/x-python,text/plain" @change="importFiles">
      </label>
      <button type="button" class="link delete" @click="remove">Delete collection</button>
    </div>
    <p v-if="error" class="link-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.title { display: block; font-size: 12px; font-weight: 600; }
.title input { display: block; width: 100%; min-height: 38px; margin-top: 4px; padding: 5px 10px; font: inherit;
  font-size: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--editor); color: var(--text); }
.file-list { margin-top: 14px; }
.description { margin-top: 12px; }
.description label { font-size: 12px; font-weight: 600; }
.description textarea { display: block; width: 100%; margin-top: 4px; padding: 7px 10px; resize: vertical;
  font: 12.5px/1.55 ui-monospace, monospace; border: 1px solid var(--line); border-radius: 7px;
  background: var(--editor); color: var(--text); }
.description .hint { margin: 4px 0 10px; font-size: 12px; }
.description button { margin-top: 8px; font-size: 12px; }
.collection-view > p.hint { margin: 14px 0; }
.file-list li { display: flex; gap: 6px; min-width: 0; }
.file-list .open { flex: 1; min-width: 0; }
.file-list .icon { flex: none; width: 34px; padding: 5px; justify-content: center; } /* over .file-list button */
.icon svg { width: 16px; height: 16px; }
.menu .icon { height: 100%; }
.menu .icon svg { stroke-width: 3.2; }
.menu-items { left: auto; right: 0; }
.menu-items button { padding: 5px 10px; }
.add { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; }
.add select { min-width: 0; max-width: 24ch; }
.button { display: inline-flex; align-items: center; min-height: 34px; padding: 5px 10px; cursor: pointer;
  border: 1px solid var(--line); border-radius: 7px; background: var(--raised); }
.button:hover { border-color: var(--line-strong); background: var(--raised-hover); }
.button:focus-within { outline: 2px solid var(--accent); outline-offset: 3px; }
.delete { margin-left: auto; font-size: 12px; }
</style>
