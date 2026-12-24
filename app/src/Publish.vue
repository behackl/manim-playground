<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { sourcePath } from "./remote.js";
import { beginPublishing, collectionFiles, fingerprint, publishProblem } from "./published.js";

// Publish a collection: a form to the service (publish/server.js) in a new tab,
// so this page keeps its Python session. The link shows up here afterwards.
const props = defineProps({
  collection: { type: Object, required: true },
  scenes: { type: Array, required: true },
  record: { type: Object, default: null }, // the last time it was published
});
const service = new URL(import.meta.env.VITE_PUBLISH_URL, location.href).href;
const privacy = new URL("privacy", service.replace(/\/?$/, "/")).href;
const dialog = ref(null);
const form = ref(null);
const payload = ref("");
const message = ref("");
const link = computed(() => props.record
  && new URL(import.meta.env.BASE_URL + sourcePath({ kind: "gist", id: props.record.gist }), location.href).href);
const problem = computed(() => publishProblem(props.collection, props.scenes));
const changed = computed(() => props.record?.print !== fingerprint(props.collection.title, collectionFiles(props.collection, props.scenes)));

watch(() => props.record?.at, () => { message.value = props.record ? "Published" : ""; });

async function publish(asNew) {
  message.value = "";
  try {
    payload.value = JSON.stringify(beginPublishing(props.collection, props.scenes, { asNew }));
  } catch {
    message.value = "Browser storage is full or off, so the link could not be kept. Nothing was sent.";
    return;
  }
  await nextTick();
  form.value.submit();
  payload.value = "";
  message.value = "Continue in the new tab.";
}
async function copy(event) {
  const field = event.target.elements.link;
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    message.value = "Copied";
  } catch {
    message.value = "Copy the selected text with your browser.";
  }
}
</script>

<template>
  <button type="button" class="publish" aria-haspopup="dialog" @click="dialog.showModal()">
    {{ record ? "Share" : "Publish" }}<span v-if="record && changed" class="dot-changed" title="Changed since you published it"></span>
  </button>
  <dialog ref="dialog" aria-labelledby="publish-heading" @close="message = ''">
    <header>
      <h2 id="publish-heading">{{ record ? "Share" : "Publish" }} “{{ collection.title }}”</h2>
      <button type="button" class="icon" aria-label="Close" @click="dialog.close()">×</button>
    </header>
    <template v-if="record">
      <form class="row" @submit.prevent="copy">
        <label>Link for everyone
          <input name="link" readonly :value="link" @focus="$event.target.select()">
        </label>
        <button type="submit">Copy</button>
      </form>
      <p v-if="changed"><strong>You changed this collection since publishing it.</strong>
        The link still shows the version from {{ new Date(record.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) }}.</p>
      <p v-else>The link shows this version. Publish again after changing something: the link stays the same.</p>
    </template>
    <p v-else>Get one link to these scenes, in this order. They are saved as an unlisted gist in
      your GitHub account; anyone with the link can read them. Readers don’t need an account.</p>
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
    <div class="actions">
      <button type="button" class="primary" :disabled="!!problem || (record && !changed)" @click="publish(false)">
        {{ record ? "Publish changes" : "Continue with GitHub" }}
      </button>
      <button v-if="record" type="button" class="link" :disabled="!!problem" @click="publish(true)">Publish as a new gist</button>
      <span role="status">{{ message }}</span>
    </div>
    <p class="privacy">Your collection passes through our publishing service, which keeps no copy.
      <a :href="privacy" target="_blank" rel="noopener">Data protection</a></p>
    <form ref="form" :action="service" method="post" enctype="multipart/form-data" target="_blank" rel="noopener" hidden>
      <input type="hidden" name="collection" :value="payload">
    </form>
  </dialog>
</template>

<style scoped>
.publish { flex: none; margin-left: auto; }
.dot-changed { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
dialog { margin: auto; padding: 18px; width: min(460px, calc(100vw - 24px)); border: 1px solid var(--line);
  border-radius: 12px; background: var(--surface); color: var(--text); font-size: 13px; }
dialog::backdrop { background: var(--backdrop); }
header, .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header h2 { font-weight: 700; font-size: 17px; overflow-wrap: anywhere; }
.row { margin-top: 12px; align-items: flex-end; }
label { font-weight: 600; min-width: 0; flex: 1; }
input { display: block; width: 100%; padding: 6px; margin-top: 4px; background: var(--editor);
  font: 12px/1.6 ui-monospace, monospace; border: 1px solid var(--line); border-radius: 6px; }
p { margin-top: 10px; color: var(--dim); }
.privacy { margin-top: 14px; font-size: 12px; }
.privacy a { color: var(--accent); text-decoration: underline; }
.problem { color: var(--error-text); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 14px; }
</style>
